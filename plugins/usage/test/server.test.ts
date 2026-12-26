import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	collectedByKey,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type Host,
	type PiRoamPrincipal,
	sessionOf,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	person,
	TEST_MODEL_PROVIDER,
	TEST_PLACES,
	testHarness,
	testPlugin,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { CODEMODE_TOOL_NAME, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import {
	type CacheRebillEvent,
	DAY_MS,
	detectPromptCacheRebills,
	RETENTION_DAYS,
	UsageAdmin,
	UsagePanePreference,
	type UsageReport,
} from "../contract.ts";
import { SessionUsageFeed } from "../own.ts";
import { LocalUsageStore, MAX_RETENTION_MS } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
	for (const fn of cleanups.splice(0).reverse()) await fn();
});

const preferencesStub = defineFacet((host) => {
	host.serve(Preferences, {
		compose: (entries, { report }) => collectedByKey(entries, ({ name }) => name, report),
	});
});

it("keeps 30 days, counts only what is new in a counter, and finds prompts paid for twice", async () => {
	assert.equal(RETENTION_DAYS, 30);
	assert.equal(MAX_RETENTION_MS, 30 * DAY_MS);

	const dir = await mkdtemp(join(tmpdir(), "usage-store-test-"));
	cleanups.push(() => rm(dir, { recursive: true, force: true }));

	const now = Date.UTC(2026, 11, 24, 12, 0, 0);
	const store = new LocalUsageStore(join(dir, "usage", "ledger.sqlite"));
	cleanups.push(async () => store.close());
	const counter = (input: number, output: number) => ({
		id: "conv:1:gen:p1/gpt-5.4",
		provider: "openai",
		model: "gpt-5.4",
		usage: { input, output, total: input + output },
	});
	store.ingestCounters("sess-before", [counter(100, 50)], { baseline: true, now });
	const deltas = store.ingestCounters(
		"sess-before",
		[
			{
				id: "conv:1:gen:p1/gpt-5.4",
				provider: "openai",
				model: "gpt-5.4",
				usage: { input: 140, output: 70, cache_read: 400, cache_write: 0, total: 610, cost: 0.02 },
			},
		],
		{ now },
	);
	assert.equal(deltas.length, 1);
	assert.equal(deltas[0]?.delta.input, 40);
	assert.equal(deltas[0]?.delta.output, 20);

	// Verify 25-day-old data is retained in 30-day window while 35-day-old data is pruned!
	store.ingestCounters(
		"sess-25d",
		[
			{
				id: "c25",
				provider: "anthropic",
				model: "claude-sonnet-4-6",
				usage: { input: 500, output: 200, cache_read: 2000, cache_write: 100, total: 2800, cost: 0.05 },
			},
		],
		{ now: now - 25 * DAY_MS },
	);
	store.ingestCounters(
		"sess-35d",
		[
			{
				id: "c35",
				provider: "anthropic",
				model: "claude-sonnet-4-6",
				usage: { input: 9999, output: 1, total: 10000 },
			},
		],
		{ now: now - 35 * DAY_MS },
	);
	store.trim(now);

	const report30 = store.queryReport({ windowDays: 30, now });
	assert.equal(report30.days.length, 30);
	assert.equal(report30.totals.total, 460 + 2800, "retains 25-day-old usage and prunes >30-day usage");

	// Verify material prompt-cache re-bill detection across consecutive assistant requests within 5-minute TTL.
	const rebills = detectPromptCacheRebills("s1", "1", [
		{
			entryId: 10,
			timestamp: now - 60_000,
			provider: "anthropic",
			model: "claude-sonnet-4-6",
			input: 400,
			cacheRead: 24_000,
			cacheWrite: 1_200,
			inputCostUsd: 0.01,
		},
		{
			entryId: 12,
			timestamp: now - 20_000,
			provider: "anthropic",
			model: "claude-sonnet-4-6",
			input: 25_100,
			cacheRead: 0,
			cacheWrite: 600,
			inputCostUsd: 0.077,
		},
	]);
	assert.equal(rebills.length, 1);
	assert.equal(rebills[0]?.reBilledTokens, 25_600);
	assert.ok((rebills[0]?.estimatedExtraCost ?? 0) > 0.05);
});

it("records live worker turns and exposes jalco__usage__ledger__read in Code Mode", async () => {
	const isolated = await mkdtemp(join(tmpdir(), "usage-isolated-"));
	cleanups.push(() => rm(isolated, { recursive: true, force: true }));
	const pluginDir = join(isolated, "usage");
	await cp(ROOT, pluginDir, { recursive: true });

	const checkServer = await testPlugin(
		pluginDir,
		{ kind: "server", stubs: [{ name: "pi.preferences", facet: preferencesStub }] },
		context,
	);
	const declared = (await checkServer.host.registry(Preferences, context)).value;
	assert.equal(declared.get(UsagePanePreference.name)?.value.default, true);
	await checkServer.close(context);

	const server = await testServer({ plugins: [pluginDir, TEST_MODEL_PROVIDER, TEST_PLACES] }, context);
	cleanups.push(() => server.close(context));
	const harness = await testHarness(server, { plugins: [pluginDir, TEST_PLACES] }, context);
	cleanups.push(() => harness.close(context));

	harness.respond([() => fauxAssistantMessage("First tracked usage turn with output tokens.")]);
	await harness.ask("Run first turn", context);

	// Wait for worker collector flush to reach `UsageAdmin`.
	const deadline = Date.now() + 6_000;
	let adminReport: UsageReport | undefined;
	while (Date.now() < deadline) {
		adminReport = await server.host.root(async (rootCtx) => {
			const admin = await rootCtx.get(UsageAdmin, {});
			return admin.queryUsage!({ windowDays: 7 }, rootCtx);
		}, context);
		if (adminReport.totals.total > 0) break;
		await new Promise((r) => setTimeout(r, 50));
	}
	assert.ok((adminReport?.totals.total ?? 0) > 0, "records usage");

	// Verify `jalco__usage__ledger__read`, `jalco__usage__pane__open`, and `jalco__usage__pane__close` Code Mode tools work inside a turn.

	harness.respond([
		() =>
			fauxAssistantMessage(
				fauxToolCall(CODEMODE_TOOL_NAME, {
					code: `const r = await tools.jalco__usage__ledger__read({ windowDays: 30, sessionOnly: true });
					await tools.jalco__usage__pane__open({});
					await tools.jalco__usage__pane__close({});
					return r.windowDays + ":" + (r.totals.total > 0);`,
				}),
				{ stopReason: "toolUse" },
			),
		() => fauxAssistantMessage("Verified ledger tool."),
	]);
	const sub = await harness.ask("Read usage ledger", context);
	assert.equal(sub.status, "done");
	assert.match(harness.results()[0]?.text ?? "", /30:true/);
	assert.deepEqual(harness.errors, []);
	assert.deepEqual(server.errors, []);
});

it("shows cache misses to owners and to the session they belong to, and to no one else", async () => {
	const isolated = await mkdtemp(join(tmpdir(), "usage-access-"));
	cleanups.push(() => rm(isolated, { recursive: true, force: true }));
	const pluginDir = join(isolated, "usage");
	await cp(ROOT, pluginDir, { recursive: true });
	const server = await testServer({ plugins: [pluginDir] }, context);
	cleanups.push(() => server.close(context));
	const ownerPrincipal = await owner(server, context);
	const ownerClient = await server.client(ownerPrincipal, context);
	const makeSession = (name: string) =>
		server.host.root(async (call) => {
			const things = await call.get(Things, {});
			return (
				await makeWorkspace(
					things,
					SessionWorkspace,
					{
						workspace: await things.pi({}, call),
						name,
						by: { kind: "person", person: ownerPrincipal.person },
						input: { model: null, location: null, shared: true },
					},
					call,
				)
			).workspace;
		}, context);
	const workspace = await makeSession("First fixture");
	const otherWorkspace = await makeSession("Second fixture");
	const session = sessionOf(workspace);
	const otherSession = sessionOf(otherWorkspace);
	const readerPrincipal = await person(server, { name: "Reader", in: [workspace], role: "viewer" }, context);
	const reader = await server.client(readerPrincipal, context);
	const unrelatedReader = await server.client(
		await person(server, { name: "Unrelated reader", in: [otherWorkspace], role: "viewer" }, context),
		context,
	);
	const worker = await server.client({ kind: "worker", session }, context);
	const otherWorker = await server.client({ kind: "worker", session: otherSession }, context);
	const seed = (as: Host<PiRoamPrincipal>, target: string, total: number) =>
		as.root(async (call) => {
			const feed = await call.get(SessionUsageFeed, {});
			const rebill: CacheRebillEvent = {
				id: `${target}:fixture-conversation:1`,
				session: target,
				conversation: "fixture-conversation",
				entryId: 1,
				timestamp: Date.now(),
				provider: "unattributed",
				model: "fixture-model",
				prevPromptTokens: 4096,
				reBilledTokens: 2300,
				cacheReadTokens: 0,
				estimatedExtraCost: 0,
			};
			await feed.report(
				{
					counters: [
						{
							id: "fixture-counter",
							providerRef: "unattributed",
							model: "fixture-model",
							usage: { input: total, output: 0, total },
						},
					],
					rebills: [rebill],
				},
				call,
			);
			return rebill;
		}, context);
	const first = await seed(worker, session, 40);
	const second = await seed(otherWorker, otherSession, 60);
	await otherWorker.root(async (call) => {
		const feed = await call.get(SessionUsageFeed, {});
		await assert.rejects(feed.report({ counters: [], rebills: [first] }, call), /must belong to the calling session/);
	}, context);
	const query = (as: Host<PiRoamPrincipal>) =>
		as.root(async (call) => (await call.get(UsageAdmin, {})).queryUsage!({ windowDays: 7 }, call), context);
	const ledger = (as: Host<PiRoamPrincipal>, sessionOnly = false) =>
		as.root(async (call) => (await call.get(SessionUsageFeed, {})).readLedger({ sessionOnly }, call), context);

	await assert.rejects(query(worker), /signed-in readers only/);
	await assert.rejects(ledger(reader, true), /session workers only/);
	assert.deepEqual(
		new Set((await query(ownerClient)).cacheRebills.map(({ id }) => id)),
		new Set([first.id, second.id]),
	);

	for (const report of [await query(reader), await query(unrelatedReader), await ledger(worker)]) {
		assert.equal(report.totals.total, 100);
		assert.deepEqual(report.cacheRebills, []);
		assert.equal(report.observedLast, `${report.endDate}T00:00:00.000Z`);
	}
	const ownWorkerReport = await ledger(worker, true);
	assert.equal(ownWorkerReport.totals.total, 40);
	assert.deepEqual(ownWorkerReport.cacheRebills, [first]);
	assert.deepEqual((await ledger(otherWorker, true)).cacheRebills, [second]);
	assert.equal((await ledger(server.host)).cacheRebills.length, 2);
	assert.deepEqual(server.errors, []);
});
