// Claude (pool) on the server: the accounts and their tokens, which account a request gets, where the command is, and the
// models it lists. One pool for the Pi: every Claude (pool) provider shares it.
import {
	type Admission,
	type AdmitSelf,
	type Api,
	allow,
	arr,
	BACKGROUND_CONTEXT,
	bool,
	constant,
	defineFacet,
	deny,
	EpochMs,
	epochNow,
	epochOf,
	type FacetHost,
	invalid,
	type JsonValue,
	type MessageData,
	type Model,
	map,
	method,
	NO_TIME,
	nul,
	num,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	PluginError,
	reportError,
	type Static,
	str,
	unknown,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_PROMPT_CACHE,
	ModelId,
	type ModelInfo,
	type ModelProviderInfo,
	ModelsRefreshedAt,
	PromptCache,
	type ProviderTypeId,
} from "@earendil-works/pi-roam/v1/providers";
import { callerOfPrincipal, givesTo, loadProvider, thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	CheckSchedule,
	ModelDefinitions,
	ModelRows,
	modelDefinition,
	modelInfo,
	modelRows,
	setPromptCache,
} from "@earendil-works/pi-roam/v1/server/providers";
import { ShellVariableFollowers } from "@earendil-works/pi-roam/v1/server/shell-env";
import { usageCreditsAllowed } from "./cli/billing.ts";
import { captureProcess, conflictingEnvironment, discoverClaudeModels, getClaudeStatus } from "./cli/claude-cli.ts";
import { type DiscoveredClaudeModel, modelFromDiscovery } from "./cli/model-catalog.ts";
import { AccountSource, AccountView, PoolModels, PoolStatus, type ReadProblem, UsageReading } from "./contract.ts";
import { sweepRunFolders } from "./folders.ts";
import { messages } from "./messages.ts";
import { knowAnthropic, Leased, PoolRequests, withRow } from "./own.ts";
import { poolPlugin } from "./plugin.ts";
import { block, fingerprintOf, keepOnly, NO_ROUTING, type Readable, RoutingNow, select } from "./routing.ts";
import { readWithOp, TokenUnreadable, tokenReader } from "./tokens.ts";

const CHECK_MS = 4 * 60 * 60 * 1000;
/** After a check that got no answer. */
const RETRY_MS = 5 * 60 * 1000;
/** Longer than a login shell that hangs takes to be given up. */
const SHELL_MS = 30_000;

/** What finds the command, `op` and the command's folder, as a terminal would have them. */
const VARIABLES = ["PATH", "CLAUDE_CONFIG_DIR"] as const;

const Discovered = obj({
	value: str(),
	resolvedModel: opt(str()),
	displayName: str(),
	description: str(),
	supportsEffort: opt(bool()),
	supportedEffortLevels: opt(arr(oneOf("low", "medium", "high", "xhigh", "max"))),
	supportsAdaptiveThinking: opt(bool()),
});

const FoundNow = obj({
	status: PoolStatus,
	models: arr(Discovered),
	/** When the models were listed; 0: never. */
	at: EpochMs,
	/** `VARIABLES` as the login shell has them; none where it couldn't be read. */
	env: map(str()),
});

/** What the last checks found, kept so that a restarted server offers the same models at once. */
const Found = poolPlugin.document("found", {
	version: 1,
	schema: FoundNow,
	initial: () => ({ status: { state: "checking" as const, variables: [] }, models: [], at: epochOf(0), env: {} }),
	persist: true,
	checkpointWhen: () => true,
});

const CommandNow = obj({ version: str(), path: str(), checkedAt: EpochMs });

/** What else a check learned of the command, and when it was. */
const Command = poolPlugin.document("command", {
	version: 1,
	schema: CommandNow,
	initial: () => ({ version: "", path: "", checkedAt: NO_TIME }),
	persist: true,
	checkpointWhen: () => true,
});

/** The accounts as their Admins set them: names and 1Password references, never tokens. */
const Sources = poolPlugin.document("sources", {
	version: 1,
	schema: obj({ accounts: arr(AccountSource) }),
	initial: () => ({ accounts: [] }),
	persist: true,
	checkpointWhen: () => true,
});

/** Which session has which account, and which accounts are set aside until when. */
const Routing = poolPlugin.document("routing", {
	version: 1,
	schema: RoutingNow,
	initial: () => structuredClone(NO_ROUTING),
	persist: true,
	checkpointWhen: () => true,
});

const NO_USAGE: UsageReading = { at: NO_TIME, windows: [] };

/** Each account's newest reading of its plan's limits, the fingerprint of the token it was for, and its last answer. */
const Usage = poolPlugin.document("usage", {
	version: 1,
	schema: map(obj({ reading: UsageReading, fingerprint: str(), lastUsed: EpochMs })),
	initial: () => ({}),
	persist: true,
	checkpointWhen: () => true,
});

/** How each account's last read of its token went, in this server's memory. */
type ReadState =
	| { readonly kind: "read"; readonly fingerprint: string }
	| { readonly kind: "unreadable"; readonly problem: ReadProblem };

/** The pool on this machine: one object for every provider. */
const Pool = poolPlugin.local("pool", {
	version: 1,
	params: {},
	members: {
		status: PoolStatus,
		rows: ModelRows,
		refreshedAt: ModelsRefreshedAt,
		env: map(str()),
		command: CommandNow,
		accounts: arr(AccountView),
		sources: arr(AccountSource),
		definition: method(obj({ model: ModelId }), unknown()),
		check: method(obj({})),
		setAccounts: method(obj({ accounts: arr(AccountSource, { max: 16 }) }), nul()),
		lease: method(obj({ session: str(), excluded: arr(str()) }), Leased),
		blocked: method(obj({ account: str(), fingerprint: str(), reason: oneOf("quota", "auth"), until: num() })),
		usage: method(obj({ account: str(), reading: UsageReading })),
	},
});

const PromptCacheValue = poolPlugin.thingValue(PoolModels, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});

/** An error whose text a session shows as it is, so it is a whole sentence. */
const refused = (text: string, message: MessageData) =>
	new PluginError(poolPlugin.id("refused"), text, { message, details: "" });

const MISSING = "Claude (pool): there is no claude command on the PATH of this machine's login shell.";
const NO_ACCOUNTS = "Claude (pool): no accounts yet. Add one in the provider's Settings.";

/** The version `command` says it has; empty when it says none. */
async function versionOf(command: string, env: Record<string, string>, signal?: AbortSignal): Promise<string> {
	try {
		const { stdout } = await captureProcess(command, ["--version"], env, signal);
		return /^\d+\.\d+\.\d+[\w.+-]*/.exec(stdout.trim())?.[0] ?? "";
	} catch (error) {
		if (signal?.aborted) throw error;
		return "";
	}
}

/** What is kept of the command's row of a model: a stored value has no other fields. */
const kept = (row: DiscoveredClaudeModel): Static<typeof Discovered> => ({
	value: row.value,
	displayName: row.displayName,
	description: row.description,
	...(row.resolvedModel !== undefined && { resolvedModel: row.resolvedModel }),
	...(row.supportsEffort !== undefined && { supportsEffort: row.supportsEffort }),
	...(row.supportedEffortLevels !== undefined && { supportedEffortLevels: row.supportedEffortLevels }),
	...(row.supportsAdaptiveThinking !== undefined && { supportsAdaptiveThinking: row.supportsAdaptiveThinking }),
});

/**
 * The models offered: those listed last, also while the command can't answer, so that a session's request is refused with
 * the reason and not because its model is gone. Of two rows of one model (`opus` and `opus[1m]`) the plain one
 * counts, whatever their order: a model is listed once.
 */
function offered({ models }: Static<typeof FoundNow>) {
	const byId = new Map<string, Model<Api>>();
	for (const row of models.toSorted((a, b) => Number(a.value.endsWith("[1m]")) - Number(b.value.endsWith("[1m]")))) {
		const model = modelFromDiscovery(row);
		if (!byId.has(model.id)) byId.set(model.id, withRow(model, row));
	}
	return [...byId.values()];
}

/** The time `ms` for a sentence of the server's: its own time zone and language. */
const at = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const PROBLEM: Record<ReadProblem, string> = {
	noOp: "there is no op command on the PATH of this machine's login shell",
	timeout: "op took longer than 10 seconds",
	failed: "op couldn't read it",
	empty: "its field in 1Password is empty",
	duplicate: "it is the same token as another account's",
};

function servePool(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Pool, (_params, self) => {
		const found = self.document(Found);
		const command = self.document(Command);
		const sources = self.document(Sources);
		const routing = self.document(Routing);
		const usage = self.document(Usage);
		const schedule = new CheckSchedule();
		schedule.dueIn(SHELL_MS);
		/** Aborted as the object ends, so that no check holds up the server's stop. */
		const ended = new AbortController();
		const told = new Map<string, string | undefined>();
		/** Counts what a check has to answer: one asked for while another runs still comes after it. */
		let asked = 0;
		const ask = () => {
			asked++;
			schedule.dueAt(0);
		};
		/** Whether pi-ai's models are known: a model's limits and prices are read from them. */
		const known = self.writable(false);
		/** How each account's last read went, by name. */
		const reads = self.writable<Record<string, ReadState>>({});

		const shellEnv = () => {
			const env: Record<string, string> = {};
			for (const [name, value] of told) if (value !== undefined && value !== "") env[name] = value;
			return env;
		};
		const tokens = tokenReader((reference) => readWithOp(reference, { ...process.env, ...shellEnv() }));

		/** Every account's token as far as it can be read now, in the accounts' order; their read states noted. */
		const readAll = async (): Promise<Readable[]> => {
			const list = sources.value.accounts;
			const results = await Promise.allSettled(list.map(({ tokenRef }) => tokens.read(tokenRef)));
			const states: Record<string, ReadState> = {};
			const readable: Readable[] = [];
			results.forEach((result, index) => {
				const { id } = list[index]!;
				if (result.status === "rejected") {
					const problem = result.reason instanceof TokenUnreadable ? result.reason.problem : "failed";
					states[id] = { kind: "unreadable", problem };
				} else if (readable.some(({ token }) => token === result.value)) {
					states[id] = { kind: "unreadable", problem: "duplicate" };
				} else {
					states[id] = { kind: "read", fingerprint: fingerprintOf(result.value) };
					readable.push({ id, token: result.value });
				}
			});
			reads.set(states);
			return readable;
		};

		const check = async (signal?: AbortSignal) => {
			await sweepRunFolders();
			const env = shellEnv();
			const all: NodeJS.ProcessEnv = { ...process.env, ...env };
			const variables = conflictingEnvironment(all);
			const readable = sources.value.accounts.length === 0 ? [] : await readAll();
			const first = readable[0];
			// The command is asked with an account's token: it has no login of its own here.
			const withToken = first === undefined ? all : { ...all, CLAUDE_CODE_OAUTH_TOKEN: first.token };
			const now = await getClaudeStatus(withToken, signal);
			const path = now.command ?? "";
			const version = path === "" ? "" : await versionOf(path, all as Record<string, string>, signal);
			const state = !now.available
				? "missing"
				: variables.length > 0
					? "conflict"
					: sources.value.accounts.length === 0
						? "noAccounts"
						: first === undefined
							? "unreadable"
							: now.diagnostic || !now.loggedIn
								? "unknown"
								: "ready";
			await self.tx(async (tx) => {
				const draft = await tx.draft(found);
				Object.assign(await tx.draft(command), { version, path, checkedAt: epochNow() });
				draft.status = { state, variables };
				draft.env = env;
			}, BACKGROUND_CONTEXT);
			if (state !== "ready") return false;
			const models = (await discoverClaudeModels(withToken, signal)).map(kept);
			await self.tx(async (tx) => {
				const draft = await tx.draft(found);
				draft.models = models;
				draft.at = epochOf(Date.now());
			}, BACKGROUND_CONTEXT);
			return true;
		};
		// One at a time: a person's Refresh waits for the check under way, then asks again.
		let line: Promise<unknown> = Promise.resolve();
		const checked = () => {
			const run = line.then(async () => {
				const before = asked;
				let listed = false;
				try {
					listed = await check(ended.signal);
				} finally {
					schedule.dueIn(asked !== before ? 0 : listed ? CHECK_MS : RETRY_MS);
				}
			});
			line = run.catch(() => {});
			return run;
		};

		self.contribute(ShellVariableFollowers, [
			{
				follower: poolPlugin.id("shell"),
				names: constant([...VARIABLES]),
				changed: async (name, value) => {
					told.set(name, value);
					if (told.size === VARIABLES.length) ask();
				},
				// The shell can't be read: the server's own variables have to do.
				notFollowed: async (names) => {
					if (names.length === 0) return;
					told.clear();
					ask();
				},
			},
		]);
		self.open(
			async (ctx) => {
				ctx.abortSignal?.addEventListener("abort", () => ended.abort(ctx.abortSignal?.reason), { once: true });
				knowAnthropic(await loadProvider("anthropic"));
				known.set(true);
			},
			() => {},
		);
		self.onLive((ctx) =>
			schedule.run(
				(ctx) =>
					checked().catch((error: unknown) => {
						if (ctx.abortSignal?.aborted !== true) reportError("claude-pool: a check of the command", error, ctx);
					}),
				ctx,
			),
		);

		/** How each account stands, for everyone who sees a provider. */
		const accounts = self.derive(
			[sources, routing, usage, reads],
			([{ accounts: list }, { accounts: rows }, used, read]): AccountView[] =>
				list.map(({ id }) => {
					const state = read[id];
					const row = rows.find((each) => each.id === id);
					const current = state?.kind === "read" && row?.fingerprint === state.fingerprint ? row : undefined;
					const kept = used[id];
					const sameToken = kept !== undefined && state?.kind === "read" && kept.fingerprint === state.fingerprint;
					const view: AccountView = {
						id,
						state: "unknown",
						until: NO_TIME,
						problem: "none",
						usage: sameToken ? kept.reading : NO_USAGE,
						lastUsed: kept?.lastUsed ?? NO_TIME,
					};
					if (state?.kind === "unreadable") return { ...view, state: "unreadable", problem: state.problem };
					if (state === undefined) return view;
					if (current?.reason === "auth" && current.blockedUntil > Date.now())
						return { ...view, state: "refused" };
					if (current?.reason === "quota" && current.blockedUntil > Date.now())
						return { ...view, state: "cooling", until: epochOf(current.blockedUntil) };
					return { ...view, state: "ready" };
				}),
		);

		const lease = async (session: string, excluded: readonly string[], ctx: Parameters<typeof self.tx>[1]) => {
			const list = sources.value.accounts;
			if (list.length === 0) return { kind: "none", text: NO_ACCOUNTS } satisfies Static<typeof Leased>;
			const readable = await readAll();
			const now = Date.now();
			const chosen = await self.tx(async (tx) => {
				const draft = await tx.draft(routing);
				const picked = select(draft, readable, session, new Set(excluded), now);
				if (picked !== undefined) {
					const kept = (await tx.draft(usage))[picked.id];
					const lastUsed = epochOf(now);
					const fingerprint = fingerprintOf(picked.token);
					if (kept === undefined)
						(await tx.draft(usage))[picked.id] = { reading: NO_USAGE, fingerprint, lastUsed };
					else Object.assign(kept, { lastUsed });
				}
				// Plain copies: a draft's rows end with its transaction.
				const rows = draft.accounts.map(({ id, reason, blockedUntil }) => ({ id, reason, blockedUntil }));
				return { picked, rows };
			}, ctx);
			if (chosen.picked !== undefined) {
				const { id, token } = chosen.picked;
				return { kind: "lease", account: id, token, fingerprint: fingerprintOf(token) } satisfies Static<
					typeof Leased
				>;
			}
			// Why each one can't: the sentence a session shows.
			const why = list.map(({ id }) => {
				const read = reads.value[id];
				if (read?.kind === "unreadable") return `${id}: its token can't be read (${PROBLEM[read.problem]})`;
				const row = chosen.rows.find((each) => each.id === id);
				if (row?.reason === "auth" && row.blockedUntil > now)
					return `${id}: Anthropic refused its token; replace it in 1Password`;
				if (row?.reason === "quota" && row.blockedUntil > now)
					return `${id}: its limit is reached until ${at(row.blockedUntil)}`;
				return excluded.includes(id) ? `${id}: already tried for this request` : `${id}: not available`;
			});
			return {
				kind: "none",
				text: `Claude (pool): no account can answer now. ${why.join("; ")}. Nothing is paid from usage credits instead.`,
			} satisfies Static<typeof Leased>;
		};

		return {
			status: self.derive([found], ([{ status }]) => status),
			rows: modelRows(
				self,
				self.derive([found, known], ([now, known]): ModelInfo[] => (known ? offered(now).map(modelInfo) : [])),
			),
			refreshedAt: self.derive(
				[found],
				([{ at }]): ModelsRefreshedAt => (at === 0 ? { kind: "never" } : { kind: "refreshed", at }),
			),
			env: self.derive([found], ([{ env }]) => env),
			command,
			accounts,
			sources: self.derive([sources], ([{ accounts }]) => accounts),
			definition: async ({ model }) => {
				const definition = offered(found.value).find(({ id }) => id === model);
				return definition === undefined ? null : modelDefinition(definition);
			},
			check: async (_args, ctx) => {
				try {
					await checked();
				} catch (error) {
					reportError("claude-pool: a refresh of the models", error, ctx);
					throw refused("Claude (pool): the claude command didn't list its models.", messages.message("noModels"));
				}
				return null;
			},
			setAccounts: async ({ accounts: list }, ctx) => {
				const ids = new Set(list.map(({ id }) => id));
				if (ids.size !== list.length)
					throw invalid("args", "claude-pool: two accounts have one name", {
						message: messages.message("sameName"),
					});
				if (new Set(list.map(({ tokenRef }) => tokenRef)).size !== list.length)
					throw invalid("args", "claude-pool: two accounts have one reference", {
						message: messages.message("sameRef"),
					});
				const before = sources.value.accounts;
				await self.tx(async (tx) => {
					(await tx.draft(sources)).accounts = list.map(({ id, tokenRef }) => ({ id, tokenRef }));
					keepOnly(await tx.draft(routing), [...ids]);
					const used = await tx.draft(usage);
					for (const id of Object.keys(used)) if (!ids.has(id)) delete used[id];
				}, ctx);
				// A changed reference is read again; one that is gone is forgotten.
				for (const { id, tokenRef } of before)
					if (!list.some((each) => each.id === id && each.tokenRef === tokenRef)) tokens.forget(tokenRef);
				tokens.keepOnly(list.map(({ tokenRef }) => tokenRef));
				reads.set(Object.fromEntries(Object.entries(reads.value).filter(([id]) => ids.has(id))));
				ask();
				return null;
			},
			lease: ({ session, excluded }, ctx) => lease(session, excluded, ctx),
			blocked: async ({ account, fingerprint, reason, until }, ctx) => {
				await self.tx(async (tx) => block(await tx.draft(routing), account, fingerprint, reason, until), ctx);
				// A refused token is read again at the next request: one changed in 1Password works at once.
				if (reason === "auth") {
					const source = sources.value.accounts.find(({ id }) => id === account);
					if (source !== undefined) tokens.forget(source.tokenRef);
				}
				return null;
			},
			usage: async ({ account, reading }, ctx) => {
				await self.tx(async (tx) => {
					const used = await tx.draft(usage);
					const read = reads.value[account];
					if (read?.kind !== "read") return;
					const kept = used[account];
					const now = epochNow();
					// Sessions report at once and in any order: the newest reading stays. One "from later" is of a clock set back.
					if (
						kept !== undefined &&
						kept.fingerprint === read.fingerprint &&
						reading.at < kept.reading.at &&
						kept.reading.at <= now
					)
						return;
					const fresh = { at: reading.at > now ? now : reading.at, windows: reading.windows };
					used[account] = { reading: fresh, fingerprint: read.fingerprint, lastUsed: kept?.lastUsed ?? now };
				}, ctx);
				return null;
			},
		};
	});
}

const NOT_USING: Admission<never> = deny("claude-pool: not an agent that may use Claude (pool)");
const USING: Admission<Record<string, never>> = allow({});

/** Admits a session's agents while they may use a provider of this kind. */
function admitUsing(
	_params: unknown,
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	const caller = callerOfPrincipal(principal);
	if (caller.kind !== "agent") return constant(NOT_USING);
	return self.derive([givesTo(self, caller.session, caller)], ([answers]) =>
		Object.values(answers).some(({ kind, ticks }) => kind === PoolModels.name && ticks.includes("use"))
			? USING
			: NOT_USING,
	);
}

export default defineFacet((host, self) => {
	servePool(host);
	host.serve(
		PoolRequests,
		(_params, _principal, _admitted, self) => {
			const pool = self.get(Pool, {});
			return {
				lease: (args, ctx) => pool.lease(args, ctx),
				blocked: (args, ctx) => pool.blocked(args, ctx),
				usage: (args, ctx) => pool.usage(args, ctx),
			};
		},
		{ admit: admitUsing },
	);
	thingServer(host, PoolModels, {
		policy: { restrict: {} },
		values: [PromptCacheValue],
		implement: ({ thing, self }) => {
			const pool = self.get(Pool, {});
			const promptCache = PromptCacheValue.at(self, thing);
			return {
				pool: self.derive([pool.status], ([status]) => status),
				accounts: self.derive([pool.accounts], ([accounts]) => accounts),
				about: self.derive([pool.command], ([{ version, checkedAt }]) => ({
					version,
					checkedAt,
					credits: usageCreditsAllowed(process.env),
				})),
				sources: () => self.derive([pool.sources], ([sources]) => sources),
				setAccounts: (args, ctx) => pool.setAccounts(args, ctx),
				info: self.derive(
					[pool.status],
					([{ state }]): ModelProviderInfo => ({
						providerType: "claude-pool" as ProviderTypeId,
						providerName: "Claude (pool)",
						method: "oauth",
						status:
							state === "missing" || state === "conflict" || state === "noAccounts" || state === "unreadable"
								? "signInAgain"
								: "signedIn",
						catalog: { kind: "listed" },
					}),
				),
				models: self.list("models", pool.rows).value,
				modelsRefreshedAt: self.derive([pool.refreshedAt], ([at]) => at),
				authorize: async () => {
					const { state, variables } = pool.status.value;
					if (state === "missing") throw refused(MISSING, messages.message("missing"));
					if (state === "noAccounts") throw refused(NO_ACCOUNTS, messages.message("noAccounts"));
					// A token that couldn't be read at the last check may be readable now: each request reads again
					// (`PoolRequests.lease`), and says per account why not.
					if (state === "conflict") {
						const names = variables.join(", ");
						const text = `Claude (pool): this Pi was started with ${names}, which makes claude log in or be paid another way. Start it without.`;
						throw refused(text, messages.message("conflict", names));
					}
					// Each request gets its account's token from the pool (`PoolRequests`); pi-ai wants a key named.
					return { auth: { apiKey: "claude-pool" }, env: pool.env.value, source: "Claude (pool)" };
				},
				signInAgain: async () => {
					throw invalid("args", "claude-pool: no sign-in here", { message: messages.message("noSignIn") });
				},
				refreshModels: (_args, ctx) => pool.check({}, ctx),
				promptCache: promptCache.value,
				setPromptCache: (change, ctx) => setPromptCache(promptCache, change, ctx),
			};
		},
	});
	self.contribute(ModelDefinitions, [
		{
			kind: PoolModels.name,
			definition: async (_thing, model, ctx) =>
				((await (await ctx.get(Pool, {})).definition({ model }, ctx)) ?? undefined) as JsonValue | undefined,
		},
	]);
});
