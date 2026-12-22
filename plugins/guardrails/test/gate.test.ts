// The gate on a real server with real session workers and the test model, for the agent and for the reviewer. The
// rules here are about `touch`, so nothing real can happen. Its helpers are those of Pi Roam's approvals recipe.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
	Request,
	RequestInbox,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const RULES = {
	reviewer: { model: "faux-1" },
	rules: [
		{ pattern: "\\btouch\\b", label: "Touch" },
		{ pattern: "\\btouch\\b.*777", level: "convention", label: "Open to all", message: "Use 644." },
	],
};
const says = (decision: string, reason = "Because.") => JSON.stringify({ decision, reason });

let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
let home: WorkspaceId;
let config: string;

beforeEach(async () => {
	folder = ids.folder(await mkdtemp(join(tmpdir(), "guardrails-")));
	config = join(folder, "config.json");
	process.env.PI_AUTO_PERMISSIONS_CONFIG = config;
	await writeFile(config, JSON.stringify(RULES));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	home = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const pi = await things.pi({}, ctx);
		return (await makeWorkspace(things, Project, { workspace: pi, name: "Home", input: { folder }, by }, ctx)).workspace;
	});
});

afterEach(async () => {
	delete process.env.PI_AUTO_PERMISSIONS_CONFIG;
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

const made = (name: string) => existsSync(join(folder, name));
const answer = (request: string, allow: boolean) =>
	as(owner, async (ctx) => (await ctx.get(Request, { request: request as never })).answer!({ answer: { allow } }, ctx));

it("leaves a command no rule is about alone", async () => {
	await send(await session("echo hello > free.txt"));
	assert.ok(made("free.txt"));
});

it("runs what the reviewer finds asked for, asking nobody", async () => {
	await send(await session("touch yes.txt", says("approve")));
	assert.ok(made("yes.txt"));
	assert.equal(await inboxCount(), 0);
});

it("sends back what breaks a wish, with why", async () => {
	const view = await send(await session("touch no.txt", says("revise", "They wanted another name.")));
	assert.ok(!made("no.txt"));
	assert.match(lastToolResult(view), /They wanted another name/);
	assert.equal(await inboxCount(), 0);
});

it("waits for a yes, and runs then", async () => {
	const id = await session("touch asked.txt", says("ask_user"));
	const done = send(id);
	const request = await asked();
	assert.ok(!made("asked.txt"));
	assert.equal(await cardIn(id), request);
	await answer(request, true);
	await done;
	assert.ok(made("asked.txt"));
});

it("doesn't run after a no", async () => {
	const done = send(await session("touch refused.txt", says("ask_user")));
	await answer(await asked(), false);
	assert.match(lastToolResult(await done), /said not to run/);
	assert.ok(!made("refused.txt"));
});

it("runs a command answered after a restart, checked once", async () => {
	const id = await session("touch later.txt", says("ask_user"));
	send(id).catch(() => {});
	const request = await asked();
	t = await t.restart(context);
	await answer(request, true);
	await answerIn(id);
	assert.ok(made("later.txt"));
});

it("asks when the reviewer answers nonsense or isn't there", async () => {
	const done = send(await session("touch unsure.txt", "I think so?"));
	await answer(await asked(), false);
	await done;
	await writeFile(config, JSON.stringify({ ...RULES, reviewer: { model: "gone" } }));
	const second = send(await session("touch unsure.txt"));
	await answer(await asked(), false);
	await second;
	assert.ok(!made("unsure.txt"));
});

it("refuses by a convention, and everything while the rules can't be read", async () => {
	assert.match(lastToolResult(await send(await session("touch -m 777 x.txt"))), /Use 644/);
	await writeFile(config, "{");
	assert.match(lastToolResult(await send(await session("echo hi > broken.txt"))), /can't read its rules/);
	assert.ok(!made("broken.txt"));
});

/** A session whose model runs `command`, then says "Done.". The session's own provider gives the
 * reviewer no verdict (its script starts over for it), so the next one that has the model is asked: `review`. */
async function session(command: string, ...review: string[]): Promise<SessionId> {
	const script = [callAnswer("bash", { command }), "Done."];
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	if (review.length > 0) await testModelProvider(t, { workspace: home, by: owner, script: review, name: "Reviewer" }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const input = { workspace: home, name: "Errands", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, input, ctx)).workspace);
	});
}

/** Sends the owner's input to `session` and waits for the agent's answer; the conversation's window then. */
async function send(session: SessionId): Promise<ConversationView> {
	await as(owner, async (ctx) => {
		const feed = await mainOf(session, ctx);
		await withTicks(feed, "send")!.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
	return answerIn(session);
}

/** Waits for the agent's answer in `session`'s main conversation; the conversation's window then. */
function answerIn(session: SessionId): Promise<ConversationView> {
	return as(owner, async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		return (await until(read.view, (view) => answered(view as ConversationView | null), within("the answer", ctx)))!;
	}) as Promise<ConversationView>;
}

/** `session`'s main conversation, as the caller of `ctx` holds it. */
async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

/** The request of the card placed in `session`'s main conversation: waits for it. */
function cardIn(session: SessionId) {
	return as(owner, async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		const card = (view: unknown) =>
			(view as ConversationView | null)?.entries.find((entry) => entry.kind === "pi.things.request");
		const view = await until(read.view, (now) => card(now) !== undefined, within("the request's card", ctx));
		return (card(view)?.data as { request: string }).request;
	});
}

/** The approval request the owner is asked to answer: waits for it in their Inbox. */
function asked() {
	return as(owner, async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			for (;;) {
				const revision = inbox.revision.value;
				const [row] = (await inbox.actionablePage({ limit: 10 }, ctx)).rows;
				if (row !== undefined) return row.request;
				await until(inbox.revision, (now) => now !== revision, within("the approval request", ctx));
			}
		} finally {
			await watching.stop();
		}
	});
}

/** How many requests the owner may answer now. */
function inboxCount() {
	return as(owner, async (ctx) => (await ctx.get(RequestInbox, {})).count({}, ctx));
}

/** Whether a conversation's window holds the agent's final answer. */
function answered(view: ConversationView | null): boolean {
	return view?.entries.some((entry) => entry.kind === "pi.assistant" && textOf(entry) === "Done.") ?? false;
}

/** The text of the window's last tool result. */
function lastToolResult(view: ConversationView): string {
	const results = view.entries.filter((entry) => entry.kind === "pi.tool-result");
	const message = (results.at(-1) as EntryRecord | undefined)?.model?.[0];
	if (message?.role !== "toolResult") return "";
	return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/** An answer's text: its message's text parts, joined. */
function textOf(entry: EntryRecord): string | undefined {
	const message = entry.model?.[0];
	if (message?.role !== "assistant") return undefined;
	return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

function asServer<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return t.host.root(fn, context);
}

async function as<T>(who: PagePerson, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(who, context)).root(fn, context);
}
