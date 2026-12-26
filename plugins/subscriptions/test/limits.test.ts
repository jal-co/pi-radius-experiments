import assert from "node:assert/strict";
import { it } from "node:test";
import type { UsageWindow } from "../contract.ts";
import { fullest, limitView } from "../limits.ts";

const NOW = Date.parse("2026-01-01T12:00:00Z");
const HOUR = 3600;

function limit(usedPercent: number, hoursLeft: number, more: Partial<UsageWindow> = {}): UsageWindow {
	return {
		limitName: "Claude",
		meteredFeature: null,
		kind: "primary",
		usedPercent,
		durationSeconds: 5 * HOUR,
		resetsAt: new Date(NOW + hoursLeft * HOUR * 1000).toISOString(),
		...more,
	};
}

it("says when a limit runs out before it starts over", () => {
	const view = limitView(limit(75, 2.5), NOW);
	assert.deepEqual(
		{ label: view.label, short: view.short, resets: view.resets, forecast: view.forecast, tone: view.tone },
		{ label: "Claude 5h", short: "5h", resets: "Resets in 2h 30m", forecast: "Runs out in 50m", tone: "warning" },
	);
});

it("keeps its colour for a limit that is at least half used", () => {
	assert.equal(limitView(limit(4, 4.9), NOW).tone, "neutral");
	assert.equal(limitView(limit(60, 1), NOW).tone, "neutral");
	assert.equal(limitView(limit(60, 1), NOW).forecast, "Lasts until then");
});

it("tells a reached limit, and one that says nothing of its time", () => {
	assert.equal(limitView(limit(100, 1), NOW).tone, "reached");
	const quiet = limitView(limit(20, 1, { resetsAt: null, durationSeconds: null }), NOW);
	assert.deepEqual(
		[quiet.short, quiet.resets, quiet.forecast, quiet.elapsed],
		["Claude", "Reset time not reported", undefined, undefined],
	);
});

it("shows the fullest limits in the provider's order", () => {
	const [a, b, c] = [limit(30, 1), limit(5, 1), limit(80, 1)];
	assert.deepEqual(fullest([a, b, c], 2), [a, c]);
});
