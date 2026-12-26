// One Claude relay on the server: whose turn it is, and that account's own auth for a request.
import {
	BACKGROUND_CONTEXT,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	type FacetHost,
	invalid,
	type JsonValue,
	method,
	NO_TIME,
	nul,
	obj,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	PluginError,
	reportError,
	unknown,
} from "@earendil-works/pi-roam/v1";
import {
	builtInKindOf,
	ModelId,
	ModelProvider,
	ModelsRefreshedAt,
	ProviderId,
	RequestAuth,
} from "@earendil-works/pi-roam/v1/providers";
import { ServerRuntime, Things, thingAs } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions, ModelRows, modelRows } from "@earendil-works/pi-roam/v1/server/providers";
import { Order, RelayId, RelayModels } from "./contract.ts";
import { offeredBy } from "./first-account.ts";
import { Ledger } from "./ledger.ts";
import { type ExtraUsage, heldUntil, readExtraUsage } from "./limit.ts";
import { messages } from "./messages.ts";
import { ACCOUNT_ENV, REFUSAL_ENV, RELAY_ENV } from "./own.ts";
import { relayPlugin } from "./plugin.ts";
import { type Account, Accounts, checkDue, type Standing, standing, unseen } from "./standing.ts";

// pi-ai ships an Anthropic provider, so its kind exists.
export const ANTHROPIC = builtInKindOf("anthropic")!.name;
/** What pi-ai knows a subscription's sign-in by; an API key is billed by use. */
const SUBSCRIPTION_TOKEN = "sk-ant-oat";
const CHECK_MS = 5_000;

/** It checks no caller: `server.ts` does. */
export const Relay = relayPlugin.local("relay", {
	version: 1,
	params: { relay: RelayId },
	members: {
		order: Order,
		accounts: Accounts,
		rows: ModelRows,
		refreshedAt: ModelsRefreshedAt,
		definition: method(obj({ model: ModelId }), unknown()),
		authorize: method(obj({}), RequestAuth),
		setAccounts: method(obj({ accounts: Order }), nul()),
		checkAccounts: method(obj({}), nul()),
		refreshModels: method(obj({}), nul()),
		limited: method(obj({ account: ProviderId, until: EpochMs }), bool()),
		pays: method(obj({ account: ProviderId })),
	},
});

export const OrderValue = relayPlugin.thingValue(RelayModels, "accounts", { version: 1, schema: Order, empty: [] });

type Server = Ctx<PiRoamPrincipal>;
type Signed =
	| { readonly kind: "signed"; readonly auth: RequestAuth; readonly token: string }
	| { readonly kind: "out"; readonly problem: Account["problem"] };

export function serveRelay(host: FacetHost<PiRoamPrincipal>): void {
	/** One read of an account's extra usage at a time, for all relays. */
	const reading = new Map<ProviderId, Promise<Account>>();

	host.serve(Relay, ({ relay }, self) => {
		const runtime = self.registry(ServerRuntime);
		const definitions = self.registry(ModelDefinitions);
		const things = self.get(Things, {});
		const ledger = self.get(Ledger, {});
		const asProvider = thingAs(self, ModelProvider);
		const order = OrderValue.at(self, relay);
		const now = () => order.value.value;
		const first = offeredBy(self, () => now()[0]);
		self.on(order.value, () => first.changed());

		const asServer = <T>(run: (server: Server) => Promise<T>, ctx: Server): Promise<T> =>
			runtime.value.host.root(run, ctx);

		/** `account`'s own auth for one request, refreshed by it when it expired. */
		const signed = async (account: ProviderId, server: Server): Promise<Signed> => {
			const out = (problem: Account["problem"]): Signed => ({ kind: "out", problem });
			const kind = await things.kindOf({ thing: account }, server);
			if (kind === null) return out("gone");
			if (kind !== ANTHROPIC) return out("notSubscription");
			const ref = await asProvider({ workspace: PI_WORKSPACE, thing: account }, server);
			if (ref.info.value.method !== "oauth") return out("notSubscription");
			try {
				const auth = await ref.authorize?.({}, server);
				const token = auth?.auth.apiKey;
				if (auth === undefined || token === undefined || !token.includes(SUBSCRIPTION_TOKEN))
					return out("notSubscription");
				return { kind: "signed", auth, token };
			} catch (error) {
				server.abortSignal?.throwIfAborted();
				// It has an address, key or headers of its own.
				if (error instanceof PluginError && error.code === "pi.providers.needs-model")
					return out("notSubscription");
				return out(ref.info.value.status === "signInAgain" ? "signIn" : "none");
			}
		};

		const readUsage = async (account: ProviderId, token: string, server: Server): Promise<Account> => {
			const triedAt = epochNow();
			const extraUsage: ExtraUsage = await readExtraUsage(token, AbortSignal.timeout(CHECK_MS)).catch(
				() => "unknown" as const,
			);
			const told = extraUsage === "unknown" ? {} : { extraUsage, checkedAt: epochNow() };
			return ledger.note({ account, triedAt, problem: "none", ...told }, server);
		};

		/** `account` with its extra usage read again where that is due, or `always`. */
		const checked = (account: Account, token: string, always: boolean, server: Server): Promise<Account> => {
			const under = reading.get(account.account);
			if (under !== undefined) return under;
			if (!always && !checkDue(account, Date.now())) return Promise.resolve(account);
			const read = (async () => {
				// Another request may have read it since `account` was.
				const latest = await ledger.read({ account: account.account }, server);
				return always || checkDue(latest, Date.now()) ? readUsage(account.account, token, server) : latest;
			})().finally(() => reading.delete(account.account));
			reading.set(account.account, read);
			return read;
		};

		/** `account` as it stands now, with its auth when it may answer. */
		const asked = async (account: ProviderId, always: boolean, server: Server) => {
			const known = await ledger.read({ account }, server);
			if (!always && standing(known, Date.now()) === "limited") return { standing: "limited" as const, known };
			const sign = await signed(account, server);
			if (sign.kind === "out") {
				if (sign.problem !== known.problem) await ledger.note({ account, problem: sign.problem }, server);
				const why: Standing = sign.problem === "none" ? "unconfirmed" : sign.problem;
				return { standing: why, known };
			}
			const cleared = known.problem === "none" ? known : await ledger.note({ account, problem: "none" }, server);
			const told = await checked(cleared, sign.token, always, server);
			return { standing: standing(told, Date.now()), known: told, auth: sign.auth };
		};

		const authorize = async (server: Server): Promise<RequestAuth> => {
			const why: string[] = [];
			for (const account of now()) {
				const { standing: stands, known, auth } = await asked(account, false, server);
				if (stands === "ready" && auth !== undefined)
					return { ...auth, env: { ...auth.env, [RELAY_ENV]: relay, [ACCOUNT_ENV]: account } };
				const name = (await things.nameOf({ thing: account }, server)) ?? "An account";
				why.push(`${name} ${reason(stands, known)}`);
			}
			const text =
				why.length === 0
					? "Claude relay has no accounts yet. Add them in its Settings."
					: `Claude relay: no account can answer now. ${why.join(". ")}.`;
			// pi-ai asks for a key before it runs the worker's code, which sends nothing and shows the text.
			return { auth: { apiKey: "none" }, env: { [REFUSAL_ENV]: text } };
		};

		/** Everything read again, a held limit forgotten: it may have been one model's, or have ended early. */
		const checkAll = (ctx: Server) =>
			asServer(
				(server) =>
					Promise.all(
						now().map(async (account) => {
							await ledger.note({ account, exhaustedUntil: NO_TIME }, server);
							return asked(account, true, server);
						}),
					),
				ctx,
			);

		const pooled = (account: ProviderId) => {
			if (!now().includes(account)) throw invalid("args", `claude-relay: ${account} is not one of its accounts`);
		};

		return {
			order: order.value,
			accounts: self.derive([order.value, ledger.accounts], ([accounts, known]) =>
				accounts.map((account) => known.find((each) => each.account === account) ?? unseen(account)),
			),
			rows: modelRows(
				self,
				self.derive([first.offered], ([{ models }]) => [...models]),
			),
			refreshedAt: self.derive([first.offered], ([{ refreshedAt }]) => refreshedAt),
			definition: async ({ model }, ctx) => {
				const account = now()[0];
				if (account === undefined) return null;
				const source = definitions.value.get(ANTHROPIC)?.value;
				return ((await asServer(async (server) => source?.definition(account, model, server), ctx)) ??
					null) as JsonValue;
			},
			authorize: (_args, ctx) => asServer(authorize, ctx),
			setAccounts: async ({ accounts }, ctx) => {
				if (new Set(accounts).size !== accounts.length)
					throw invalid("args", "claude-relay: an account is listed twice");
				const before = now();
				await asServer(async (server) => {
					for (const account of accounts) {
						if (before.includes(account)) continue;
						const sign = await signed(account, server);
						if (sign.kind === "out" && (sign.problem === "gone" || sign.problem === "notSubscription"))
							throw invalid("args", `claude-relay: ${account} is no Claude subscription's sign-in`, {
								message: messages.message("notSubscription"),
							});
					}
				}, ctx);
				await order.update(() => [...accounts], ctx);
				if (accounts.some((account) => !before.includes(account)))
					void runtime.value.host
						.root(
							(server) => Promise.all(accounts.map((account) => asked(account, false, server))),
							BACKGROUND_CONTEXT,
						)
						.catch((error: unknown) => reportError("claude-relay: a check of its accounts", error, ctx));
				return null;
			},
			checkAccounts: async (_args, ctx) => {
				await checkAll(ctx);
				return null;
			},
			refreshModels: (_args, ctx) =>
				asServer(async (server) => {
					const account = now()[0];
					const ref =
						account === undefined
							? undefined
							: await asProvider({ workspace: PI_WORKSPACE, thing: account }, server);
					if (ref?.refreshModels === undefined || ref.modelsRefreshedAt.value.kind === "none")
						throw invalid("args", "claude-relay: nothing to refresh", { message: messages.message("noRefresh") });
					return ref.refreshModels({}, server);
				}, ctx),
			limited: async ({ account, until }, ctx) => {
				pooled(account);
				const at = Date.now();
				await ledger.note({ account, exhaustedUntil: heldUntil(until, at) as typeof until }, ctx);
				const others = await Promise.all(
					now()
						.filter((other) => other !== account)
						.map((other) => ledger.read({ account: other }, ctx)),
				);
				// One that isn't confirmed yet is asked at the next try.
				return others.some((other) => ["ready", "unconfirmed"].includes(standing(other, at)));
			},
			pays: async ({ account }, ctx) => {
				pooled(account);
				const at = epochNow();
				await ledger.note({ account, extraUsage: "on", checkedAt: at, triedAt: at }, ctx);
				return null;
			},
		};
	});
}

/** The time in the server's own zone and language. */
const at = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function reason(stands: Standing, known: Account): string {
	switch (stands) {
		case "limited":
			return `is at its limit until ${at(known.exhaustedUntil)}`;
		case "paid":
			return "has extra usage on, so it isn't used";
		case "signIn":
			return "needs you to sign in again";
		case "gone":
			return "is no longer on this Pi";
		case "notSubscription":
			return "isn't a subscription's sign-in";
		default:
			return "isn't used until Anthropic confirms that its extra usage is off";
	}
}
