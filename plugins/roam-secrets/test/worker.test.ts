// The secret tools on a real session worker with the test model: `request` parks the tool call until the person
// answers in the dialog, the answer carries only metadata (never the value), `run` executes a command with the
// secret in its environment and redacts the value from output, and a once-used secret is gone afterwards. A test
// model provider scripts the calls; the owner answers through `SecretAnswer` from the Inbox.

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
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
	type RequestId,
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
import { SecretAnswer } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
let home: WorkspaceId;

beforeEach(async () => {
	folder = ids.folder(await mkdtemp(join(tmpdir(), "roam-secrets-e2e-")));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	home = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const pi = await things.pi({}, ctx);
		const { workspace } = await makeWorkspace(
			things,
			Project,
			{ workspace: pi, name: "Home", input: { folder }, by },
			ctx,
		);
		return workspace;
	});
});

afterEach(async () => {
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

it("parks request until answered, never returns the value, and redacts run output", async () => {
	const requestCode = 'return await tools.roam__secrets__secret__request({ name: "root_pw", reason: "SSH login" });';
	const runCode =
		'return await tools.roam__secrets__secret__run({ name: "root_pw", ' +
		'command: "printf \'got=%s\\n\' \\"$ROAM_SECRET\\"" });';
	const listCode = "return await tools.roam__secrets__secret__list({});";
	const session = await sessionCalling([requestCode, runCode, listCode]);
	const answering = send(session);
	const request = await asked();
	await as(owner, async (ctx) => {
		const answer = await ctx.get(SecretAnswer, {});
		try {
			await answer.submit({ request, value: "hunter2-secret", scope: "conversation", lifetime: "once" }, ctx);
		} finally {
			answer.release();
		}
	});
	const view = await answering;
	const results = toolResults(view);
	assert.equal(results.length, 3);
	assert.ok(results[0]!.includes("root_pw") && results[0]!.includes("conversation"), results[0]);
	assert.ok(!results[0]!.includes("hunter2-secret"), "the value never reaches the model");
	assert.ok(results[1]!.includes("got=••••••"), `the secret is redacted: ${results[1]}`);
	assert.ok(!results[1]!.includes("hunter2-secret"), "the value never appears in run output");
	assert.ok(!results[2]!.includes("root_pw"), `the once-used secret is gone: ${results[2]}`);
});

it("closes the request and fails the call after its timeout (slow)", async () => {
	// Waits out the product's minimum request timeout (5 s).
	const code =
		'return await tools.roam__secrets__secret__request({ name: "late", reason: "Slow", timeoutSeconds: 5 });';
	const session = await sessionCalling([code]);
	const sending = send(session);
	await asked();
	const view = await sending;
	assert.match(toolResults(view).at(-1) ?? "", /timed out after 5 seconds/);
	await as(owner, async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		assert.equal(await inbox.count({}, ctx), 0, "the request is closed when the wait times out");
	});
});

it("refuses the call when the person declines", async () => {
	const code = 'return await tools.roam__secrets__secret__request({ name: "refused", reason: "No" });';
	const session = await sessionCalling([code]);
	const sending = send(session);
	const request = await asked();
	await as(owner, async (ctx) => {
		const held = await ctx.get(Request, { request });
		try {
			await held.decline!({}, ctx);
		} finally {
			held.release();
		}
	});
	const view = await sending;
	assert.match(toolResults(view).at(-1) ?? "", /declined to provide the secret/);
});

/** A session in Home whose model calls codemode with each script and then answers "Done.". */
async function sessionCalling(codes: readonly string[]): Promise<SessionId> {
	const provider = await testModelProvider(
		t,
		{
			workspace: home,
			by: owner,
			script: [...codes.map((code) => callAnswer("codemode", { code })), "Done."],
		},
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: home, name: "Secrets", input: { model }, by },
			ctx,
		);
		return sessionOf(made.workspace);
	});
}

/** Sends the owner's input to `session` and waits for the agent's answer. */
async function send(session: SessionId): Promise<ConversationView> {
	await as(owner, async (ctx) => {
		const feed = await mainOf(session, ctx);
		await withTicks(feed, "send")!.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
	return as(owner, async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		return (await until(
			read.view,
			(view) => answered(view as ConversationView | null),
			within("the answer", ctx),
		)) as ConversationView;
	});
}

/** `session`'s main conversation, as the caller of `ctx` holds it. */
async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

/** The open secret request the owner may answer: waits for it in their Inbox. */
function asked(): Promise<RequestId> {
	return as(owner, async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			for (;;) {
				const revision = inbox.revision.value;
				const [row] = (await inbox.actionablePage({ limit: 10 }, ctx)).rows;
				if (row !== undefined) return row.request;
				await until(inbox.revision, (now) => now !== revision, within("the secret request", ctx));
			}
		} finally {
			await watching.stop();
		}
	});
}

/** Whether a conversation's window holds the agent's final answer. */
function answered(view: ConversationView | null): boolean {
	return view?.entries.some((entry) => entry.kind === "pi.assistant" && textOf(entry) === "Done.") ?? false;
}

/** Tool result texts in order. */
function toolResults(view: ConversationView): string[] {
	return view.entries
		.filter((entry) => entry.kind === "pi.tool-result")
		.map((entry) => {
			const message = (entry as EntryRecord).model?.[0];
			if (message?.role !== "toolResult") return "";
			return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
		});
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
