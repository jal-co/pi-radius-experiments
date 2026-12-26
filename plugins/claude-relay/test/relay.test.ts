// The relay on a real Pi with Anthropic sign-ins made through Pi's own flow; Anthropic is a stand-in in this process.
import assert from "node:assert/strict";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochOf,
	type KindName,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	sessionOf,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type AttemptId, CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { builtInKindOf, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	modelProviderCases,
	owner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type RelayId, RelayModels } from "../contract.ts";
import { ACCOUNT_ENV, REFUSAL_ENV, RelayReports } from "../own.ts";
import { type Account, standing } from "../standing.ts";

type RoamCtx = Ctx<PiRoamPrincipal>;
type Relay = Reference<typeof RelayModels.contract>;

const Anthropic = builtInKindOf("anthropic")!;
const HOUR = 3_600_000;

/** Anthropic's sign-in and usage pages: each account's extra usage by the code it signed in with. */
const anthropic = { extra: new Map<string, boolean | "down">(), reads: 0 };
const realFetch = globalThis.fetch;
before(() => {
	globalThis.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.pathname === "/v1/oauth/token") {
			const { code } = JSON.parse(String(init?.body)) as { code: string };
			return Response.json({ access_token: `sk-ant-oat-${code}`, refresh_token: code, expires_in: 28_800 });
		}
		if (url.hostname === "api.anthropic.com" && url.pathname === "/api/oauth/usage") {
			anthropic.reads++;
			const code = new Headers(init?.headers).get("authorization")!.replace("Bearer sk-ant-oat-", "");
			const extra = anthropic.extra.get(code);
			if (extra === "down") return Response.json({}, { status: 429 });
			return Response.json({ extra_usage: { is_enabled: extra ?? false } });
		}
		if (url.hostname.endsWith("anthropic.com")) return Response.json({}, { status: 404 });
		return realFetch(input, init);
	};
});
after(() => {
	globalThis.fetch = realFetch;
});

class World {
	#folder!: string;
	server!: TestServer;
	owner!: PagePerson;
	pi!: WorkspaceId;
	relay!: RelayId;
	session!: SessionId;

	async open(): Promise<this> {
		anthropic.extra.clear();
		anthropic.reads = 0;
		// A copy without `node_modules`: loaded in place, its imports would resolve inside the folder.
		this.#folder = await realpath(await mkdtemp(join(tmpdir(), "claude-relay-")));
		const plugin = join(this.#folder, "claude-relay");
		await cp(fileURLToPath(new URL("..", import.meta.url)), plugin, {
			recursive: true,
			filter: (path) => basename(path) !== "node_modules",
		});
		this.server = await testServer({ plugins: [plugin] }, context);
		this.owner = await owner(this.server, context);
		const by = { kind: "person", person: this.owner.person } as const;
		await this.server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			this.pi = await things.pi({}, ctx);
			// A sign-in is kept in the vault that Pi seeds as it starts.
			const vault = await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName });
			await until(vault.thing, (thing) => thing !== "", within("the vault", ctx));
			this.relay = (
				await makeThing(things, RelayModels, { workspace: this.pi, by, name: "Relay", input: {} }, ctx)
			).thing;
			const made = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: this.pi, by, name: "Work", input: {} },
				ctx,
			);
			this.session = sessionOf(made.workspace);
		}, context);
		return this;
	}

	async close(): Promise<void> {
		await this.server?.close(context);
		await rm(this.#folder, { recursive: true, force: true });
	}

	/** An Anthropic provider signed in as `code`. */
	async signIn(code: string, name = code): Promise<ProviderId> {
		const attempt = await this.server.host.root(
			async (ctx): Promise<AttemptId> => {
				const auth = await ctx.get(CredentialSignIn, {});
				const way = { kind: "option", option: "copy_code" } as const;
				const id = await auth.start({ flow: flowOf(Anthropic), method: "oauth", way }, ctx);
				const asks = await until(
					auth.attempt,
					(now) => now?.attempt === id && now.status === "working" && now.prompt?.type === "manual_code",
					within("the code's question", ctx),
				);
				assert.ok(asks?.status === "working" && asks.prompt);
				await auth.answer({ prompt: asks.prompt.prompt, value: code }, ctx);
				await until(auth.attempt, (now) => now?.status === "done", within("the sign-in", ctx));
				return id;
			},
			context,
			{ principal: this.owner },
		);
		return this.server.host.root(async (ctx) => {
			const by = { kind: "person", person: this.owner.person } as const;
			const args = { workspace: this.pi, by, name, input: { attempt } };
			return (await makeThing(await ctx.get(Things, {}), Anthropic, args, ctx)).thing;
		}, context);
	}

	as<T>(principal: PiRoamPrincipal, fn: (relay: Relay, ctx: RoamCtx) => Promise<T>): Promise<T> {
		return this.server.host.root(
			async (ctx) => {
				const workspace = principal.kind === "worker" ? (this.session as WorkspaceId) : this.pi;
				return fn(await ctx.get(RelayModels.contract, { workspace, thing: this.relay }), ctx);
			},
			context,
			{ principal },
		);
	}

	get agent(): Extract<PiRoamPrincipal, { kind: "worker" }> {
		return { kind: "worker", session: this.session };
	}

	set(...accounts: ProviderId[]): Promise<unknown> {
		return this.as(this.owner, (relay, ctx) => withTicks(relay, "editAccounts")!.setAccounts({ accounts }, ctx));
	}

	/** Whose token the next request gets, or why there is none. */
	async next(): Promise<string> {
		const { auth, env } = await this.as(this.agent, (relay, ctx) => relay.authorize!({}, ctx));
		if (env?.[REFUSAL_ENV] !== undefined) return env[REFUSAL_ENV];
		assert.ok(env?.[ACCOUNT_ENV]);
		return auth.apiKey!.replace("sk-ant-oat-", "");
	}

	reports<T>(fn: (reports: Reference<typeof RelayReports>, ctx: RoamCtx) => Promise<T>, by?: PiRoamPrincipal) {
		return this.server.host.root(
			async (ctx) => fn(await ctx.get(RelayReports, { relay: this.relay }), ctx),
			context,
			{ principal: by ?? this.agent },
		);
	}

	limited(account: ProviderId, ms = HOUR): Promise<boolean> {
		return this.reports((reports, ctx) => reports.limited({ account, until: epochOf(Date.now() + ms) }, ctx));
	}

	accounts(ready: (accounts: readonly Account[]) => boolean): Promise<readonly Account[]> {
		return this.as(this.owner, (relay, ctx) =>
			until(withTicks(relay, "editAccounts")!.accounts, ready, within("the accounts", ctx)),
		);
	}
}

let w: World;

describe("the relay", () => {
	beforeEach(async () => {
		w = await new World().open();
	});
	afterEach(() => w.close());

	it("offers the first account's models and gives its own auth", async () => {
		assert.match(await w.next(), /no accounts yet/);
		const [a, b] = [await w.signIn("a"), await w.signIn("b")];
		await w.set(a, b);
		const models = await w.as(w.owner, (relay, ctx) =>
			until(relay.models, ({ rows }) => rows.length > 0, within("the models", ctx)),
		);
		assert.ok(models.rows.some(({ model }) => model.startsWith("claude-")));
		assert.equal(await w.next(), "a");
	});

	it("goes on with the next account at a limit, and says why when none is left", async () => {
		const [a, b] = [await w.signIn("a", "Work"), await w.signIn("b", "Home")];
		await w.set(a, b);
		assert.equal(await w.next(), "a");
		assert.equal(await w.limited(a), true);
		assert.equal(await w.next(), "b");
		assert.equal(await w.limited(b), false);
		assert.match(await w.next(), /Work is at its limit until .*Home is at its limit until/);
		await w.as(w.owner, (relay, ctx) => withTicks(relay, "editAccounts")!.checkAccounts({}, ctx));
		assert.equal(await w.next(), "a");
	});

	it("never uses an account with extra usage on, or one that Anthropic doesn't tell of", async () => {
		anthropic.extra.set("a", true).set("b", "down");
		const [a, b, c] = [await w.signIn("a"), await w.signIn("b"), await w.signIn("c")];
		await w.set(a, b);
		assert.match(await w.next(), /a has extra usage on.*b isn't used until Anthropic confirms/);
		await w.set(a, b, c);
		assert.equal(await w.next(), "c");
		await w.reports((reports, ctx) => reports.pays({ account: c }, ctx));
		assert.match(await w.next(), /c has extra usage on/);
	});

	it("reads extra usage once for many requests, and again when asked to", async () => {
		const a = await w.signIn("a");
		await w.set(a);
		await Promise.all([w.next(), w.next(), w.next()]);
		await w.accounts(([account]) => account?.extraUsage === "off");
		assert.equal(await w.next(), "a");
		assert.equal(anthropic.reads, 1);
		anthropic.extra.set("a", true);
		await w.as(w.owner, (relay, ctx) => withTicks(relay, "editAccounts")!.checkAccounts({}, ctx));
		const [account] = await w.accounts(([now]) => now?.extraUsage === "on");
		assert.equal(standing(account!, Date.now()), "paid");
	});

	it("goes past an account that was removed", async () => {
		const [a, b] = [await w.signIn("a"), await w.signIn("b")];
		await w.set(a, b);
		await (await thingsStore(w.server.host, context)).remove({ workspace: w.pi, thing: a }, context);
		assert.equal(await w.next(), "b");
	});

	it("is set up by an owner alone, and keeps no credential", async () => {
		const a = await w.signIn("a");
		await w.as(w.agent, async (relay) => assert.equal(withTicks(relay, "editAccounts"), undefined));
		const store = await thingsStore(w.server.host, context);
		const admin = await person(w.server, { name: "Ada", in: [store.pi], role: "admin" }, context);
		await w.as(admin, async (relay, ctx) => {
			const editing = withTicks(relay, "editAccounts")!;
			await assert.rejects(async () => editing.setAccounts({ accounts: [a] }, ctx), /only an owner/i);
		});
		await assert.rejects(w.set(w.relay), /no Claude subscription/);
		await assert.rejects(w.set(a, a), /twice/);
		await w.set(a);
		assert.ok(!JSON.stringify(await w.accounts(([account]) => account !== undefined)).includes("sk-ant"));
	});

	it("takes reports from its own agents alone, about its own accounts", async () => {
		const [a, b] = [await w.signIn("a"), await w.signIn("b")];
		await w.set(a);
		await assert.rejects(w.limited(b), /not one of its accounts/);
		await assert.rejects(
			w.reports(async () => {}, w.owner),
			/not an agent/,
		);
	});
});

modelProviderCases(RelayModels.name, async (t) => {
	const own = await new World().open();
	t.after(() => own.close());
	await own.set(await own.signIn("a"));
	await own.as(own.owner, (relay, ctx) =>
		until(relay.models, ({ rows }) => rows.length > 0, within("the models", ctx)),
	);
	return {
		host: own.server.host,
		Kind: RelayModels,
		workspace: own.session as WorkspaceId,
		provider: own.relay,
		maker: own.owner,
		reader: await person(own.server, { name: "Bob", in: [own.pi], role: "viewer" }, context),
		outsider: await person(own.server, { name: "Carl" }, context),
		agent: own.agent,
	};
});
