// The parts of the worker a stored chat alone doesn't show: live output, a restart in the middle of a command, what the
// model is sent of a chat from before the plugin, and what happens when Pi Roam can't be wrapped.

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import {
	fauxAssistantMessage,
	fauxToolCall,
	LiveDoc,
	ROOT_CONVERSATION_ID,
	type Tx,
} from "@earendil-works/pi-roam/v1/worker";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Hider, marker } from "../detect.ts";
import { wrapInputs } from "../inputs.ts";
import { KnownSecrets } from "../known.ts";
import { hiddenResult } from "../worker.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BUILT_IN = join(dirname(dirname(TEST_MODEL_PROVIDER)), "..", "..", "..", "plugins");
const NAMED = "4f1c9a7be2d85036".repeat(2);
const CANARY = "canary-5f2e";
const eventually = async (done: () => Promise<boolean>) => {
	while (!(await done())) await new Promise((resolve) => setTimeout(resolve, 20));
};

let t: TestServer;
let h: TestHarness;
let temp: string;
const before = process.env.TMPDIR;

beforeEach(async () => {
	temp = await mkdtemp(join(tmpdir(), "hide-secrets-"));
	process.env.TMPDIR = temp;
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name });
		return (await until(thing, (id) => id !== "", within("This device", ctx))) as MachineId;
	}, context);
	const plugins = [ROOT, ...["environments", "tools"].map((name) => join(BUILT_IN, name))];
	h = await testHarness(t, { plugins, location: { machine, folder: ids.folder(t.home) } }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		if (before === undefined) delete process.env.TMPDIR;
		else process.env.TMPDIR = before;
		await rm(temp, { recursive: true, force: true });
	}
});

it("live output, and what a restart in the middle of a command keeps", async () => {
	const command = `echo ${CANARY}; printf 'X_TOKEN=${NAMED.slice(0, 9)}'; sleep 0.3; printf '${NAMED.slice(9)}\\nmore\\n'; sleep 60`;
	h.respond([fauxAssistantMessage([fauxToolCall("bash", { command })], { stopReason: "toolUse" })]);
	const { durable } = await h.harness(context);
	void h.ask("Go.", context).catch(() => {});
	let shown = "";
	await eventually(async () => {
		shown = JSON.stringify((await durable.snapshot(LiveDoc, ROOT_CONVERSATION_ID, context))?.tools ?? "");
		assert.ok(!shown.includes(`=${NAMED.slice(0, 9)}`), "a part of the value was shown");
		return shown.includes("more");
	});
	assert.ok(shown.includes(marker("X_TOKEN")), shown);
	h.respond([fauxAssistantMessage("Done.")]);
	await h.restart(context);
	await eventually(async () => h.results().length > 0);
	assert.match(h.results()[0]!.text, /X_TOKEN=\[hidden: X_TOKEN\]/);
	assert.ok(!h.results()[0]!.text.includes(NAMED));
});

it("a chat from before the plugin: the model is sent markers", async () => {
	const { durable } = await h.harness(context);
	await durable.commit(async (tx: Tx) => {
		const content = `X_TOKEN=${NAMED}`;
		await tx.appendEntry(ROOT_CONVERSATION_ID, {
			kind: "pi.user",
			data: null,
			model: [{ role: "user", content, timestamp: 1 }],
		} as never);
	}, context);
	let sent = "";
	h.respond([
		(request) => {
			sent = JSON.stringify(request);
			return fauxAssistantMessage(`It is ${NAMED}`);
		},
	]);
	await h.ask(`and bare: ${NAMED}`, context);
	assert.ok(sent.includes(`X_TOKEN=${marker("X_TOKEN")}`) && !sent.includes(NAMED), "sent");
	const page = await (await durable.conversation(ROOT_CONVERSATION_ID, context))!.entries({}, 1, undefined, context);
	assert.ok(JSON.stringify(page.items[0]).includes(`It is ${marker("X_TOKEN")}`), "the answer is stored hidden");
});

it("says so when this Pi Roam's conversations can't be wrapped, and withholds a result it can't check", () => {
	const ready = async () => {};
	assert.throws(() => wrapInputs({ durable: {} } as OpenHarness, new Hider(), ready), /no conversations/);
	const frozen = { durable: Object.freeze({ conversation: async () => undefined }) } as unknown as OpenHarness;
	assert.throws(() => wrapInputs(frozen, new Hider(), ready));
	const broken = { json: () => assert.fail(NAMED) } as unknown as Hider;
	const result = hiddenResult(broken, { output: [{ type: "text", text: NAMED }] });
	assert.ok(result.isError && !JSON.stringify(result).includes(NAMED));
});

it("goes on when the agents' machines can't be read", async () => {
	const known = new KnownSecrets(new Hider());
	const at = { a: { machine: "m", folder: "/" } };
	await known.refresh({} as OpenHarness, context);
	await known.refresh(
		{ locations: { value: at }, env: async () => assert.fail("off") } as unknown as OpenHarness,
		context,
	);
});

it("wraps once over a reload", async () => {
	let reached = 0;
	const conversation = async () => {
		reached++;
		return undefined;
	};
	const open = { durable: { conversation } } as unknown as OpenHarness;
	for (let n = 0; n < 3; n++) wrapInputs(open, new Hider(), async () => {});
	await open.durable.conversation(ROOT_CONVERSATION_ID, context);
	assert.equal(reached, 1);
});
