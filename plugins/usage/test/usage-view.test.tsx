import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, type Context, constant, BACKGROUND_CONTEXT as context, PluginError } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor, within } from "@testing-library/dom";
import type { ReactNode } from "react";
import { assignRouteColors } from "../colors.ts";
import {
	emptyUsageReport,
	UsageAdmin,
	UsagePanePreference,
	type UsageReport,
	type UsageWindowDays,
} from "../contract.ts";
import { scaleFor } from "../numbers.ts";
import { UsageSidePane } from "../usage-pane.tsx";
import usageWeb from "../web.tsx";

const pi = ids.workspace("pi");
const now = Date.UTC(2026, 11, 24, 12, 0, 0);

function makeSampleReport(windowDays: UsageWindowDays): UsageReport {
	const base = emptyUsageReport({ now, windowDays });

	const days = base.days.map((d, idx) =>
		idx >= windowDays - 2
			? {
					...d,
					observed: true,
					batches: 4,
					cacheReportedBatches: 4,
					input: 20_000,
					output: 8_000,
					cacheRead: 160_000,
					cacheWrite: 12_000,
					reasoning: 2_000,
					total: 200_000,
					promptTokens: 192_000,
					cost: 0.42,
					hitRatePercent: 83.3,
					writeRatePercent: 6.25,
				}
			: d,
	);

	const mkDaily = (v: number) => days.map((_, i) => (i >= windowDays - 2 ? v : 0));

	return {
		...base,
		days,
		series: [
			{
				provider: "fauxpenai",
				model: "chat-geppetto",
				batches: 3,
				input: 12_000,
				output: 4_000,
				cacheRead: 80_000,
				cacheWrite: 4_000,
				reasoning: 1_000,
				total: 200_000,
				promptTokens: 96_000,
				cost: 0.24,
				hitRatePercent: 83.3,
				dailyTokens: mkDaily(100_000),
			},
			{
				provider: "fauxpenai",
				model: "chat-geppetto-mini",
				batches: 2,
				input: 4_000,
				output: 2_000,
				cacheRead: 40_000,
				cacheWrite: 4_000,
				reasoning: 500,
				total: 100_000,
				promptTokens: 48_000,
				cost: 0.08,
				hitRatePercent: 83.3,
				dailyTokens: mkDaily(50_000),
			},
			{
				provider: "anthropickle",
				model: "clawed-sonnet",
				batches: 2,
				input: 2_500,
				output: 1_200,
				cacheRead: 25_000,
				cacheWrite: 2_500,
				reasoning: 300,
				total: 60_000,
				promptTokens: 30_000,
				cost: 0.06,
				hitRatePercent: 83.3,
				dailyTokens: mkDaily(30_000),
			},
			{
				provider: "anthropickle",
				model: "clawed-haiku",
				batches: 1,
				input: 1_500,
				output: 800,
				cacheRead: 15_000,
				cacheWrite: 1_500,
				reasoning: 200,
				total: 40_000,
				promptTokens: 18_000,
				cost: 0.04,
				hitRatePercent: 83.3,
				dailyTokens: mkDaily(20_000),
			},
		],
		totals: {
			batches: 8,
			cacheReportedBatches: 8,
			input: 40_000,
			output: 16_000,
			cacheRead: 320_000,
			cacheWrite: 24_000,
			reasoning: 4_000,
			total: 400_000,
			promptTokens: 384_000,
			cost: 0.84,
			hitRatePercent: 83.3,
			writeRatePercent: 6.25,
		},
		cacheRebills: [
			{
				id: "s1:1:42",
				session: "s1",
				conversation: "1",
				entryId: 42,
				timestamp: now - 120_000,
				provider: "anthropickle",
				model: "clawed-sonnet",
				prevPromptTokens: 28_000,
				reBilledTokens: 26_400,
				cacheReadTokens: 0,
				estimatedExtraCost: 0.071,
			},
		],
	};
}

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	for (const portal of document.querySelectorAll('body > [data-ui="usage"]')) portal.remove();
});

async function mountUsage(
	queryUsage: (query: { readonly windowDays: UsageWindowDays }, call: Context) => Promise<UsageReport>,
	content: ReactNode = <UsageSidePane />,
	address = "/",
) {
	let setRevision: ((revision: number) => void) | undefined;
	page = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
			preferences: [[UsagePanePreference, true]],
			serve: [
				{
					serve: (host) => {
						host.serve(
							UsageAdmin,
							(_params, _principal, _admitted, self) => {
								const cell = self.writable({ revision: 1 });
								setRevision = (revision) => cell.set({ revision });
								return { status: self.derive([cell], ([status]) => status), queryUsage };
							},
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			builtIns: ["things", "chrome", "preferences", "sessions", "transcript", "mentions", "layout", "coding"],
			facets: [{ name: "jalco.usage", facet: usageWeb }],
			address,
		},
		context,
	);
	page.render(content);
	return { ...page, setRevision: (revision: number) => setRevision!(revision) };
}
const section = (name: string) => document.querySelector<HTMLElement>(`[data-usage-section="${name}"]`)!;

it("shows the tokens, the cache and the misses, and reads the other days on request", async () => {
	const { screen, user, errors } = await mountUsage(async ({ windowDays }) => makeSampleReport(windowDays));
	await screen.findByText("400K tokens");
	assert.equal(document.querySelectorAll("[data-usage-route]").length, 4);
	assert.match(section("cache").textContent ?? "", /83\.3% from cache/);
	assert.match(section("misses").textContent ?? "", /\$0\.07 extra/);
	assert.equal(section("tokens").querySelectorAll("[data-usage-day]").length, 7);
	await user.click(screen.getByRole("tab", { name: "30 days" }));
	await waitFor(() => assert.equal(section("tokens").querySelectorAll("[data-usage-day]").length, 30));
	assert.deepEqual(errors, []);
});

it("tells a day's figures by keyboard and by tap, and a model's parts when opened", async () => {
	const { screen, user, errors } = await mountUsage(async ({ windowDays }) => makeSampleReport(windowDays));
	await screen.findByText("400K tokens");
	const today = within(section("tokens")).getByRole("button", { name: "Dec 24: 200,000 tokens, $0.42" });
	today.focus();
	await within(section("tokens")).findByText("Tokens on Dec 24");
	today.blur();
	await waitFor(() => assert.ok(within(section("tokens")).queryByText("Tokens on Dec 24") === null));
	await user.click(today);
	await within(section("tokens")).findByText("200K tokens");
	const row = document.querySelector<HTMLElement>('[data-usage-route="anthropickle/clawed-haiku"]')!;
	await user.click(within(row).getByRole("button"));
	await within(row).findByText("15,000");
	const bar = section("tokens").querySelector('[data-usage-part="fauxpenai/chat-geppetto"]')!;
	assert.match(bar.className, /opacity-25/, "the model in hand stands out");
	assert.deepEqual(errors, []);
});

it("says when nothing is counted yet, and reads again when something is", async () => {
	let filled = false;
	const { screen, setRevision, errors } = await mountUsage(async ({ windowDays }) =>
		filled ? makeSampleReport(windowDays) : emptyUsageReport({ now, windowDays }),
	);
	await screen.findByText("No usage yet");
	filled = true;
	setRevision(2);
	await screen.findByText("400K tokens");
	assert.deepEqual(errors, []);
});

it("tells why a read failed and tries again", async () => {
	let closed = true;
	const { screen, user } = await mountUsage(async ({ windowDays }) => {
		if (closed) throw new PluginError("jalco.usage.closed", "The ledger is closed");
		return makeSampleReport(windowDays);
	});
	await screen.findByText(/The ledger is closed/);
	closed = false;
	await user.click(screen.getByRole("button", { name: "Refresh" }));
	await screen.findByText("400K tokens");
	assert.ok(screen.queryByText(/The ledger is closed/) === null);
});

it("drops an answer that comes after a newer question", async () => {
	const asked: { days: number; signal: AbortSignal | undefined; answer: PromiseWithResolvers<UsageReport> }[] = [];
	const { screen, user, errors } = await mountUsage(async ({ windowDays }, call) => {
		const answer = Promise.withResolvers<UsageReport>();
		asked.push({ days: windowDays, signal: call.abortSignal, answer });
		return answer.promise;
	});
	await waitFor(() => assert.ok(asked.some(({ signal }) => signal?.aborted === false)));
	await user.click(await screen.findByRole("tab", { name: "30 days" }));
	await waitFor(() => assert.equal(asked.at(-1)!.days, 30));
	const [latest, ...older] = asked.toReversed();
	assert.ok(older.every(({ signal }) => signal?.aborted));
	latest!.answer.resolve(makeSampleReport(30));
	await screen.findByText("400K tokens");
	for (const { answer } of older) answer.resolve(makeSampleReport(7));
	await new Promise((done) => setTimeout(done, 20));
	assert.equal(section("tokens").querySelectorAll("[data-usage-day]").length, 30);
	assert.deepEqual(errors, []);
});

it("leaves the + menu when a person turns the pane off", async () => {
	function WithProbe() {
		const Page = useRegistry(PageRoot);
		const part = useRegistry(SessionParts)?.find((each) => each.slot === "side" && each.part === "jalco.usage.pane");
		return (
			<>
				<span data-opens={part?.slot === "side" ? part.opens : "none"} hidden />
				{Page === undefined ? null : <Page />}
			</>
		);
	}
	const { screen, user, errors } = await mountUsage(
		async ({ windowDays }) => makeSampleReport(windowDays),
		<WithProbe />,
		"/?modal=pi.chrome.me/usage",
	);
	const opens = () => document.querySelector("[data-opens]")?.getAttribute("data-opens");
	const box = await screen.findByRole("checkbox", { name: "Show the usage pane" });
	await waitFor(() => assert.equal(opens(), "menu"));
	await user.click(box);
	await waitFor(() => assert.equal(opens(), "open"));
	assert.deepEqual(errors, []);
});

it("gives each model a colour of its own and rounds a chart's lines", () => {
	const { colors } = assignRouteColors(makeSampleReport(7).series);
	assert.equal(new Set(colors.values()).size, 4);
	assert.deepEqual(scaleFor(200_000), [0, 100_000, 200_000]);
	assert.deepEqual(scaleFor(0), [0, 0.5, 1]);
});
