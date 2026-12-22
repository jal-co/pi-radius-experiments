// Every way a secret comes into a chat, on the real server with the session's worker in a process of its own: what the
// agent got and every byte Pi keeps on disk hold the marker, never the value. The secrets are made up, and put together
// at run time.

import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	AgentConversation,
	AgentKind,
	type SendPart,
	SessionControl,
	SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { marker } from "../detect.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** A secret only its name gives away, one in a known format, and one that is only in the agents' shell. */
const NAMED = "4f1c9a7be2d85036".repeat(2);
const FORMAT = `ghp_${"Zq8Xw3Lm5Np7Rt2Vb9Kc4Jd6Hf1Gs0Ya1234"}`;
const SHELL = "n7Yb2Wq9Tz4Kd1Xv8Rm3";
const VALUES = [NAMED, FORMAT, SHELL];
/** Never a secret: found on disk, it shows that the search of the files works. */
const CANARY = "canary-5f2e";

let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
let home: WorkspaceId;

beforeEach(async () => {
	process.env.E2E_SHELL_TOKEN = SHELL;
	folder = ids.folder(await mkdtemp(join(tmpdir(), "hide-secrets-")));
	await writeFile(
		join(folder, ".zshrc.local"),
		`# ${CANARY}\nexport E2E_CLIENT_SECRET="${NAMED}"\nexport GH=${FORMAT}\n`,
	);
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	home = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const { workspace: pi } = { workspace: await things.pi({}, ctx) };
		const input = { folder };
		return (await makeWorkspace(things, Project, { workspace: pi, name: "Home", input, by }, ctx)).workspace;
	}, context);
});

afterEach(async () => {
	delete process.env.E2E_SHELL_TOKEN;
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

it("tool results: bash, read, a script and its nested calls", async () => {
	const session = await sessionAnswering([
		callAnswer("bash", { command: "cat .zshrc.local; grep -rn SECRET .zshrc.local; printenv E2E_SHELL_TOKEN" }),
		callAnswer("read", { path: ".zshrc.local" }),
		callAnswer("bash", { command: "cut -d= -f2 .zshrc.local; exit 3" }),
		callAnswer("codemode", {
			code:
				'const file = await tools.read({ path: ".zshrc.local" }); ' +
				'const { output } = await tools.bash({ command: "printenv E2E_SHELL_TOKEN" }); ' +
				"console.log(file); return { file, output };",
		}),
		"Done.",
	]);
	const said = await answersTo(session, ["Go."]);
	assert.ok(said.includes(marker("E2E_CLIENT_SECRET")) && said.includes(marker("GitHub token")), said);
	assert.ok(said.includes(marker("E2E_SHELL_TOKEN")), "a bare value of the shell's");
	await nothingLeaked(session, said);
});

it("a mentioned file, a pasted secret, and where the mention stands after it", async () => {
	const session = await sessionAnswering(["Done."]);
	const machine = await as(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: home, kind: Machine.name, from: "" });
		return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
	});
	const label = ".zshrc.local";
	const mention = {
		kind: "mention",
		type: "pi.files.file",
		subject: { machine, path: join(folder, label) },
		label,
	} as SendPart;
	const said = await answersTo(session, [`${CANARY} MY_API_KEY=${NAMED} and ${FORMAT}, see `, mention, " please"]);
	assert.ok(said.includes(`MY_API_KEY=${marker("MY_API_KEY")}`), said);
	const input = (await viewOf(session)).entries.find(({ kind }) => kind === "pi.harness.input")!;
	const { mentions } = input.data as { mentions: { at: number; end: number }[] };
	const words = (input as unknown as { model: { content: { text: string }[] }[] }).model[0]!.content[1]!.text;
	assert.equal(words.slice(mentions[0]!.at, mentions[0]!.end), `@${label}`);
	const stored = await nothingLeaked(session, said);
	assert.ok(stored.includes(marker("E2E_CLIENT_SECRET")), "the file came with the mention, its value hidden");
});

it("another agent's message and a plugin's", async () => {
	const session = await sessionAnswering(["Done."]);
	await t.host.root(async (ctx) => {
		const control = await ctx.get(SessionControl, { session });
		const author = { kind: "agent", session, name: "Other" } as const;
		await control.send({ text: `${CANARY} the key: API_KEY=${NAMED}`, author, requestId: uuidv7() } as never, ctx);
	}, context);
	const said = await answersTo(session, ["Go."]);
	assert.ok(said.includes(marker("API_KEY")), said);
	await nothingLeaked(session, said);
});

it("a subagent's task and its report", async () => {
	const session = await sessionAnswering([
		callAnswer("codemode", {
			code: `await tools.pi__subagents__tools__spawn({ name: "helper", task: "${CANARY} use ${FORMAT}" }); return "ok"`,
		}),
		"Done.",
	]);
	const said = await answersTo(session, ["Go."]);
	await nothingLeaked(session, said, true);
});

it("what the agent writes itself, and a file is never given a marker", async () => {
	const kept = await readFile(join(folder, ".zshrc.local"), "utf8");
	const session = await sessionAnswering([
		callAnswer("bash", { command: `echo ${CANARY}; echo ${FORMAT} > leaked.txt` }),
		callAnswer("write", {
			path: ".zshrc.local",
			content: `export E2E_CLIENT_SECRET="${marker("E2E_CLIENT_SECRET")}"\n`,
		}),
		callAnswer("edit", {
			path: ".zshrc.local",
			edits: [{ oldText: `# ${CANARY}`, newText: `# ${CANARY}\nexport COPY=${marker("E2E_CLIENT_SECRET")}` }],
		}),
		callAnswer("codemode", {
			code:
				'const text = await tools.read({ path: ".zshrc.local" }); ' +
				'try { await tools.write({ path: ".zshrc.local", content: text }); return "written"; } ' +
				'catch (error) { return "refused: " + error.message; }',
		}),
		callAnswer("edit", { path: ".zshrc.local", edits: [{ oldText: `# ${CANARY}`, newText: "# edited" }] }),
		`Done. It was ${FORMAT}`,
	]);
	const said = await answersTo(session, ["Go."]);
	const refused = said
		.split('"kind":"pi.tool-result"')
		.filter((entry) => entry.includes("would replace the real value"));
	assert.equal(refused.length, 4, "bash, write, edit, and the script's write");
	assert.equal(await readFile(join(folder, ".zshrc.local"), "utf8"), kept.replace(`# ${CANARY}`, "# edited"));
	await assert.rejects(readFile(join(folder, "leaked.txt")));
	await nothingLeaked(session, said, true);
});

/** The text of `session`'s store; fails when an entry of it or a file Pi keeps holds one of the secrets. */
async function nothingLeaked(session: SessionId, said: string, written = false): Promise<string> {
	for (const value of VALUES) assert.ok(!said.includes(value), `an entry holds ${value.slice(0, 4)}…`);
	const kept = await onDisk(join(t.dataDir, "workers", session));
	assert.ok(kept.includes(CANARY), "the search reads the session's store");
	for (const value of VALUES) assert.ok(!kept.includes(value), `the session's store holds ${value.slice(0, 4)}…`);
	// What the agent writes is the test model's script, which the server keeps.
	if (written) return kept;
	const server = await onDisk(t.dataDir);
	for (const value of VALUES) assert.ok(!server.includes(value), `a file on disk holds ${value.slice(0, 4)}…`);
	return kept;
}

async function onDisk(dir: string): Promise<string> {
	const files = await readdir(dir, { recursive: true, withFileTypes: true });
	const read = files.filter((file) => file.isFile() && !file.parentPath.includes("node_modules"));
	return (await Promise.all(read.map((file) => readFile(join(file.parentPath, file.name), "latin1")))).join("\n");
}

async function sessionAnswering(script: readonly string[]): Promise<SessionId> {
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } } as const;
	return t.host.root(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const things = await ctx.get(Things, {});
		return sessionOf(
			(await makeWorkspace(things, SessionWorkspace, { workspace: home, name: "S", input, by }, ctx)).workspace,
		);
	}, context);
}

/** Sends `parts` and gives every entry of the conversation as JSON once the agent said it is done. */
async function answersTo(session: SessionId, parts: readonly SendPart[]): Promise<string> {
	await as(async (ctx) => {
		const send = withTicks(await mainOf(session, ctx), "send")!;
		await send.submit({ parts: [...parts], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	});
	await viewOf(session);
	return as(async (ctx) => {
		const { items } = await withTicks(await mainOf(session, ctx), "read")!.entries({ limit: 100 }, ctx);
		return JSON.stringify(items).replaceAll('\\"', '"');
	});
}

function viewOf(session: SessionId): Promise<ConversationView> {
	return as(async (ctx) => {
		const { view } = withTicks(await mainOf(session, ctx), "read")!;
		return (await until(
			view,
			(now) => done(now as ConversationView | null),
			within("the answer", ctx),
		)) as ConversationView;
	});
}

function done(view: ConversationView | null): boolean {
	const last = view?.entries.at(-1);
	return last?.kind === "pi.assistant" && JSON.stringify(last).includes("Done.");
}

async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

async function as<T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(owner, context)).root(work, context);
}
