// The provider on a real Pi with a fake `claude` and a fake `op`: its accounts, which account each session's request
// goes to, what happens when one can't answer, and who sees what. Nothing here needs a login or the network.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	sessionOf,
	until,
	uuidv7,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { type AccountView, PoolModels, type PoolStatus } from "../contract.ts";
import { PoolRequests } from "../own.ts";
import { eventually, Fake } from "./fake.ts";
import { repositoryCopy } from "./repository.ts";

type RoamCtx = Ctx<PiRoamPrincipal>;

const NAMES = ["HOME", "SHELL", "PATH", "TMPDIR", "FAKE_CLAUDE", "CLAUDE_CONFIG_DIR"] as const;
const FOUND = 'export PATH="BIN:$PATH"\n';
const opRef = (item: string) => `op://Vault/${item}/credential`;

/** A Pi whose own PATH has neither `claude` nor `op`, and whose person's shell finds both. */
class World {
	readonly fake = new Fake();
	readonly #was = NAMES.map((name) => [name, process.env[name]] as const);
	#copy!: Awaited<ReturnType<typeof repositoryCopy>>;
	server!: TestServer;
	owner!: PagePerson;
	provider!: string;

	async open(profile = FOUND): Promise<this> {
		const home = join(this.fake.folder, "home");
		mkdirSync(home);
		writeFileSync(join(home, ".bash_profile"), profile.replaceAll("BIN", this.fake.bin));
		Object.assign(process.env, {
			HOME: home,
			SHELL: "/bin/bash",
			PATH: "/usr/bin:/bin",
			TMPDIR: this.fake.temp,
			FAKE_CLAUDE: this.fake.folder,
		});
		delete process.env.CLAUDE_CONFIG_DIR;
		this.#copy = await repositoryCopy();
		this.server = await testServer({ plugins: [this.#copy.dir] }, context);
		this.owner = await owner(this.server, context);
		this.provider = await this.asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: this.owner.person } as const;
			const made = { workspace: await things.pi({}, ctx), by, name: "Claude (pool)", input: {} };
			return (await makeThing(things, PoolModels, made, ctx)).thing;
		});
		return this;
	}

	async close(): Promise<void> {
		await this.server?.close(context);
		await this.#copy?.remove();
		for (const [name, value] of this.#was)
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		await eventually("no claude process is left", () => this.fake.running().length === 0);
		this.fake.remove();
	}

	asServer<T>(fn: (ctx: RoamCtx) => Promise<T>): Promise<T> {
		return this.server.host.root(fn, context);
	}

	/** Holds the provider as its owner. */
	held<T>(fn: (ref: Reference<typeof PoolModels.contract>, ctx: RoamCtx) => Promise<T>): Promise<T> {
		return this.server.host.root(
			async (ctx) => {
				const workspace = await this.asServer(async (own) => (await own.get(Things, {})).pi({}, own));
				return fn(await ctx.get(PoolModels.contract, { workspace, thing: this.provider as never }), ctx);
			},
			context,
			{ principal: this.owner },
		);
	}

	/** Sets the accounts, as the provider's owner, by their items' names (each its token, `Fake`'s `op` says). */
	accounts(...items: string[]): Promise<unknown> {
		const accounts = items.map((item, index) => ({ id: `sub-${index + 1}`, tokenRef: opRef(item) }));
		return this.held((ref, ctx) => withTicks(ref, "editAccounts")!.setAccounts({ accounts }, ctx));
	}

	/** What the provider says once it says `state`. */
	says(state: PoolStatus["state"], ms = 30_000) {
		return this.held(async (ref, ctx) => {
			const pool = await until(
				ref.pool,
				(now) => now.state === state,
				withAbortSignal(AbortSignal.timeout(ms), ctx),
			);
			const models = await until(
				ref.models,
				(list) => state !== "ready" || list.rows.length > 0,
				within("models", ctx),
			);
			return { pool, models: models.rows, status: ref.info.value.status };
		});
	}

	/** The accounts as the provider shows them once `ready` holds of them. */
	shown(ready: (accounts: readonly AccountView[]) => boolean) {
		return this.held((ref, ctx) => until(ref.accounts, ready, within("the accounts", ctx)));
	}

	session(model = "claude-haiku-5-5"): Promise<SessionId> {
		return this.asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const input = {
				model: { provider: this.provider as never, model: model as ModelId, thinking: "off" as const },
			};
			const by = { kind: "person", person: this.owner.person } as const;
			const args = { workspace: await things.pi({}, ctx), name: "Work", input, by };
			return sessionOf((await makeWorkspace(things, SessionWorkspace, args, ctx)).workspace);
		});
	}

	/** Sends `text` and answers the session's transcript once `done` is in it. */
	async ask(session: SessionId, text: string, done: string): Promise<string> {
		const client = await this.server.client(this.owner, context);
		return client.root(async (ctx) => {
			const feed = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
			await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "followUp", requestId: uuidv7() }, ctx);
			const read = withTicks(feed, "read")!;
			const has = (view: unknown) => JSON.stringify((view as ConversationView | null)?.entries ?? []).includes(done);
			try {
				return JSON.stringify(await until(read.view, has, withAbortSignal(AbortSignal.timeout(30_000), ctx)));
			} catch (error) {
				// What the transcript holds instead, to say why.
				throw new Error(`no "${done}" in ${JSON.stringify(read.view.value).slice(-1500)}`, { cause: error });
			}
		}, context);
	}

	/** The tokens the command's turns ran with, in order. */
	turns(): string[] {
		return this.fake.calls("turns").map(({ token }) => token);
	}
}

let w: World;
beforeEach(() => {
	w = new World();
});
afterEach(() => w.close());

describe("the accounts", () => {
	it("are none at first: the provider says so, and so does a session's request", async () => {
		await w.open();
		const { models, status } = await w.says("noAccounts");
		assert.deepEqual([models, status], [[], "signInAgain"]);
	});

	it("give new sessions their accounts in turn, and each session's next turn its own", async () => {
		await w.open();
		await w.accounts("tok-a", "tok-b");
		const { status } = await w.says("ready");
		assert.equal(status, "signedIn");
		const [one, two] = [await w.session(), await w.session()];
		// By the process that answered: a session's next turn may go on in the one of its last, which starts none.
		const answeredBy = (seen: string, said: string) => {
			const pid = Number(new RegExp(`pid (\\d+), turn \\d+: ${said}`).exec(seen)?.[1]);
			return w.fake.calls("turns").find((call) => call.pid === pid)?.token;
		};
		assert.equal(answeredBy(await w.ask(one, "hello", ": hello"), "hello"), "tok-a");
		assert.equal(answeredBy(await w.ask(two, "hi", ": hi"), "hi"), "tok-b");
		assert.equal(answeredBy(await w.ask(one, "again", ": again"), "again"), "tok-a");
		const accounts = await w.shown((list) => list.every(({ lastUsed }) => lastUsed > 0));
		assert.deepEqual(
			accounts.map(({ id, state }) => [id, state]),
			[
				["sub-1", "ready"],
				["sub-2", "ready"],
			],
		);
		assert.ok(!JSON.stringify(accounts).includes("tok-"), "no token shown");
	});

	it("hand a request on when one's limit is reached, show its cooldown and usage, and leave it out until then", async () => {
		await w.open();
		await w.accounts("full-a", "tok-b");
		await w.says("ready");
		await w.ask(await w.session(), "hello", ": hello");
		await w.ask(await w.session(), "hi", ": hi");
		assert.deepEqual(w.turns(), ["full-a", "tok-b", "tok-b"]);
		const [full] = await w.shown(([first]) => first?.state === "cooling" && first.usage.windows.length > 0);
		assert.ok(full!.until > Date.now() + 50 * 60_000, "until its reset, an hour away");
		assert.equal(full!.usage.windows[0]!.reached, true);
	});

	it("hand a request on past a refused token, and say which one", async () => {
		await w.open();
		await w.accounts("bad-a", "tok-b");
		await w.says("ready");
		await w.ask(await w.session(), "hello", ": hello");
		assert.deepEqual(w.turns(), ["bad-a", "tok-b"]);
		await w.shown(([first]) => first?.state === "refused");
	});

	it("that all can't answer give the reasons, and nothing is paid from usage credits", async () => {
		await w.open();
		await w.accounts("full-a", "bad-b");
		await w.says("ready");
		const seen = await w.ask(await w.session(), "hello", "no account can answer now");
		assert.match(seen, /sub-1: its limit is reached until/);
		assert.match(seen, /sub-2: Anthropic refused its token/);
		assert.ok(!seen.includes("full-a") && !seen.includes("bad-b"), "no token in the words");
	});

	it("keep working with one whose token can't be read, and say why", async () => {
		await w.open();
		await w.accounts("missing-a", "tok-b");
		await w.says("ready");
		await w.ask(await w.session(), "hello", ": hello");
		assert.deepEqual(w.turns(), ["tok-b"]);
		const [missing] = await w.shown(([first]) => first?.state === "unreadable");
		assert.equal(missing!.problem, "failed");
	});

	it("are refused with two of one name, and their references are their Admins' alone", async () => {
		await w.open();
		await w.says("noAccounts");
		await assert.rejects(
			w.held((ref, ctx) =>
				withTicks(ref, "editAccounts")!.setAccounts(
					{
						accounts: [
							{ id: "a", tokenRef: opRef("x") },
							{ id: "a", tokenRef: opRef("y") },
						],
					},
					ctx,
				),
			),
			/same name|one name/,
		);
		await w.accounts("tok-a");
		const store = await thingsStore(w.server.host, context);
		const viewer = await person(w.server, { name: "Bob", in: [store.pi], role: "viewer" }, context);
		await w.server.host.root(
			async (ctx) => {
				const reference = await ctx.get(PoolModels.contract, { workspace: store.pi, thing: w.provider as never });
				assert.equal(withTicks(reference, "editAccounts"), undefined);
				assert.deepEqual(
					reference.accounts.value.map(({ id }) => id),
					["sub-1"],
				);
				await assert.rejects(ctx.get(PoolRequests, {}), /not an agent/);
			},
			context,
			{ principal: viewer },
		);
		const sources = await w.held(async (ref) => withTicks(ref, "editAccounts")!.sources.value);
		assert.deepEqual(sources, [{ id: "sub-1", tokenRef: opRef("tok-a") }]);
	});
});

describe("the command", () => {
	it("is found through the login shell, and the provider says when there is none", async () => {
		await w.open("true\n");
		await w.accounts("tok-a");
		const { status } = await w.says("missing");
		assert.equal(status, "signInAgain");
	});

	it("names what the Pi was started with that would pay another way", async () => {
		process.env.ANTHROPIC_AUTH_TOKEN = "x";
		try {
			await w.open();
			await w.accounts("tok-a");
			const { pool, status } = await w.says("conflict");
			assert.deepEqual([pool.variables, status], [["ANTHROPIC_AUTH_TOKEN"], "signInAgain"]);
			assert.deepEqual(w.fake.calls("models"), []);
		} finally {
			delete process.env.ANTHROPIC_AUTH_TOKEN;
		}
	});

	it("carries a session through a tool and back", async () => {
		await w.open();
		await w.accounts("tok-a", "tok-b");
		await w.says("ready");
		const session = await w.session();
		await w.ask(session, 'TOOL mcp__pi__bash {"command":"echo from-$((40+2))"}', "result: from-42");
		assert.deepEqual([...new Set(w.turns())], ["tok-a"]);
	});
});

modelProviderCases(PoolModels.name, async (t) => {
	const own = new World();
	t.after(() => own.close());
	await own.open();
	await own.accounts("tok-a");
	await own.says("ready");
	const store = await thingsStore(own.server.host, context);
	const session = await own.session();
	return {
		host: own.server.host,
		Kind: PoolModels,
		workspace: session,
		provider: own.provider as never,
		maker: own.owner,
		reader: await person(own.server, { name: "Bob", in: [store.pi], role: "viewer" }, context),
		outsider: await person(own.server, { name: "Carl" }, context),
		agent: { kind: "worker", session },
	};
});
