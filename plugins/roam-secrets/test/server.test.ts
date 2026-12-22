// The secret request, value storage and use on the server: a person submits a value through `SecretAnswer`, the
// request settles with metadata only (never the value), the session's worker takes the value through `SecretUse`,
// once-used secrets are gone after one take, and list/forget see names only. One server serves all cases; each case
// makes its own session and people.

import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, Request, type SessionId, until, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner,
	person,
	type TestServer,
	testServer,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { SecretAnswer, SecretAsk, SecretsBoard, SecretUse } from "../contract.ts";
import { roamSecretsPlugin } from "../plugin.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let server: TestServer;
before(async () => {
	server = await testServer({ plugins: [ROOT] }, context);
	// The built-in file vault is seeded when its kind registers; a put waits for it.
	await server.host.root(async (root) => {
		const vault = (await root.get(OneThing, { kind: FileVaultKind.name })).thing;
		await until(vault, (id) => id !== "", within("the file vault", context));
	}, context);
});
after(() => server?.close(context));

async function raise(session: SessionId, name: string) {
	return server.host.root(async (root) => {
		const things = await root.get(Things, {});
		return raiseAsServer(
			things,
			SecretAsk,
			{
				workspace: session,
				input: { name, reason: "Needed for the test", timeoutSeconds: 60 },
				why: "Needed for the test",
				by: { kind: "agent", session },
			},
			root,
		);
	}, context);
}

async function newSession(): Promise<SessionId> {
	const store = await thingsStore(server.host, context);
	const workspace = await store.makeWorkspace(
		{
			kind: ids.kind("pi.sessions.session"),
			workspace: store.pi,
			name: "Secrets test",
			input: {},
			by: { kind: "plugin", plugin: roamSecretsPlugin.name },
		},
		context,
	);
	return workspace as SessionId;
}

it("settles with metadata only and burns a once-used secret after one take", async () => {
	const session = await newSession();
	const ann = await person(server, { name: "Ann", in: [session], role: "participant" }, context);
	const raised = await raise(session, "root_password");
	assert.equal(raised.status, "open");

	const client = await server.client(ann, context);
	const answer = await client.get(SecretAnswer, {}, context);
	await answer.submit(
		{ request: raised.request, value: "hunter2-secret", scope: "conversation", lifetime: "once" },
		context,
	);
	answer.release();

	const request = await client.get(Request, { request: raised.request }, context);
	try {
		const view = await withTicks(request, "view")!.read({}, context);
		assert.equal(view.outcome?.kind, "resolved");
		assert.ok(!JSON.stringify(view).includes("hunter2-secret"), "the value never appears in the request view");
	} finally {
		request.release();
	}

	// The session's worker reads the value once; a second read fails.
	const worker = await server.client({ kind: "worker", session }, context);
	const use = await worker.get(SecretUse, { session }, context);
	const taken = await use.use({ name: "root_password" }, context);
	assert.equal(taken.value, "hunter2-secret");
	assert.equal(taken.scope, "conversation");
	assert.equal(taken.lifetime, "once");
	assert.deepEqual(await use.list({}, context), []);
	await assert.rejects(use.use({ name: "root_password" }, context));
	use.release();
});

it("shares a project-scoped secret with another session in the same project", async () => {
	const store = await thingsStore(server.host, context);
	const machineOwner = await owner(server, context);
	const project = await store.makeWorkspace(
		{
			kind: Project.name,
			workspace: store.pi,
			name: "Proj",
			input: { folder: ids.folder(server.home) },
			by: { kind: "person", person: machineOwner.person },
		},
		context,
	);
	const sessionIn = (name: string) =>
		store.makeWorkspace(
			{
				kind: ids.kind("pi.sessions.session"),
				workspace: project,
				name,
				input: {},
				by: { kind: "plugin", plugin: roamSecretsPlugin.name },
			},
			context,
		) as Promise<SessionId>;
	const first = await sessionIn("First");
	const second = await sessionIn("Second");
	const ann = await person(server, { name: "Ann", in: [first], role: "participant" }, context);
	const raised = await raise(first, "project_key");
	const client = await server.client(ann, context);
	const answer = await client.get(SecretAnswer, {}, context);
	await answer.submit({ request: raised.request, value: "project-secret", scope: "project", lifetime: "1d" }, context);
	answer.release();

	const worker = await server.client({ kind: "worker", session: second }, context);
	const use = await worker.get(SecretUse, { session: second }, context);
	const taken = await use.use({ name: "project_key" }, context);
	assert.equal(taken.value, "project-secret");
	assert.equal(taken.scope, "project");
	use.release();
});

it("lists and removes saved secrets for the owner only", async () => {
	const session = await newSession();
	const ann = await person(server, { name: "Cy", in: [session], role: "participant" }, context);
	const raised = await raise(session, "board_key");
	const annClient = await server.client(ann, context);
	const answer = await annClient.get(SecretAnswer, {}, context);
	await answer.submit(
		{ request: raised.request, value: "board-secret", scope: "conversation", lifetime: "forever" },
		context,
	);
	answer.release();

	const boss = await owner(server, context);
	const bossClient = await server.client(boss, context);
	const board = await bossClient.get(SecretsBoard, {}, context);
	const rows = await board.list({}, context);
	const row = rows.find((item) => item.name === "board_key");
	assert.ok(row !== undefined, "the saved secret is listed");
	assert.equal(row.scope, "conversation");
	assert.equal(row.workspace, session);
	assert.equal(row.location, "Secrets test");
	assert.equal(row.lifetime, "forever");
	assert.equal(row.expiresAt, null);
	assert.ok(!JSON.stringify(row).includes("board-secret"), "the value is never listed");
	assert.equal(await board.remove({ scope: row.scope, workspace: row.workspace, name: row.name }, context), true);
	assert.deepEqual(
		(await board.list({}, context)).filter((item) => item.name === "board_key"),
		[],
	);
	board.release();

	const outsider = await server.client(ann, context);
	await assert.rejects(outsider.get(SecretsBoard, {}, context));
});

it("remembers in the chosen scope, lists names without values, and forgets", async () => {
	const session = await newSession();
	const ann = await person(server, { name: "Bea", in: [session], role: "participant" }, context);
	const first = await raise(session, "api_key");
	const second = await raise(session, "token");

	const client = await server.client(ann, context);
	const answer = await client.get(SecretAnswer, {}, context);
	await answer.submit({ request: first.request, value: "sk-one", scope: "global", lifetime: "10m" }, context);
	await answer.submit({ request: second.request, value: "tok-two", scope: "project", lifetime: "1d" }, context);
	answer.release();

	const worker = await server.client({ kind: "worker", session }, context);
	const use = await worker.get(SecretUse, { session }, context);
	const rows = await use.list({}, context);
	assert.deepEqual(
		rows.map((row) => [row.name, row.scope, row.lifetime]),
		[
			["token", "project", "1d"],
			["api_key", "global", "10m"],
		],
	);
	const api = await use.use({ name: "api_key" }, context);
	assert.equal(api.value, "sk-one");
	// A timed secret stays after a take.
	const again = await use.use({ name: "api_key" }, context);
	assert.equal(again.value, "sk-one");
	assert.equal(await use.forget({ name: "api_key" }, context), 1);
	assert.deepEqual(
		(await use.list({}, context)).map((row) => row.name),
		["token"],
	);
	await assert.rejects(use.use({ name: "api_key" }, context));
	// Project scope without a project ancestor falls back to the conversation's workspace.
	const project = await use.use({ name: "token" }, context);
	assert.equal(project.value, "tok-two");
	use.release();
});
