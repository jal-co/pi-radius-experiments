import assert from "node:assert/strict";
import { it } from "node:test";
import { NO_TIME } from "@earendil-works/pi-roam/v1";
import { planOf } from "../plan.ts";

const usage = (...windows: object[]) => ({ at: 1, windows }) as never;

it("tells the limits that stand now, and never one that started over", () => {
	const plan = planOf(
		{
			id: "work",
			state: "ready",
			usage: usage(
				{ name: "five_hour", used: 0.4, reached: false, resetsAt: 50 },
				{ name: "seven_day", used: 0.9, reached: false, resetsAt: 200 },
				{ name: "other", used: 0.1, reached: true, resetsAt: NO_TIME },
			),
		},
		100,
		(name) => name,
	);
	assert.deepEqual(plan, {
		id: "work",
		problem: undefined,
		windows: [
			{ label: "seven_day", share: 0.9, standing: "warning", resetsAt: 200 },
			{ label: "other", share: 1, standing: "reached", resetsAt: undefined },
		],
	});
});

it("tells an account whose token can't be used, and one with no answer yet", () => {
	assert.equal(planOf({ id: "a", state: "refused", usage: usage() }, 1, String).problem, "refused");
	assert.deepEqual(planOf({ id: "a", state: "unknown", usage: usage() }, 1, String), { id: "a", problem: undefined, windows: [] });
});
