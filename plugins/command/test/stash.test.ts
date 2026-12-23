// A stash as Command reads it and as jalco-sidebar lists it: the same marks, so they must agree on every one.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { groupOf } from "../../jalco-sidebar/grouping.ts";
import { INDEFINITE } from "../../jalco-sidebar/presets.ts";
import { FOREVER, stashedUntil } from "../stash.ts";

// Before and after the stash, at 500.
const EARLIER = 400 as EpochMs;
const SINCE = 600 as EpochMs;

it("is stashed exactly when the sidebar says so", () => {
	assert.equal(FOREVER, INDEFINITE);
	const now = 1_000;
	let stashed = 0;
	for (const filed of ["snoozed", "returned", "settled", undefined])
		for (const until of [0, 900, 1_000, 2_000, FOREVER])
			for (const failedBefore of [true, false])
				for (const attention of ["none", "working", "needs-you", "failed"] as const)
					for (const touchedAt of [EARLIER, SINCE])
						for (const askedAt of [undefined, 400, 600]) {
							const marks = {
								...(filed === undefined ? {} : { "dbachelder.threads.filed": filed }),
								"dbachelder.threads.filed-at": 500,
								"dbachelder.threads.snoozed-until": until,
								"dbachelder.threads.failed-before": failedBefore,
							};
							const row = { marks, attention, touchedAt };
							const here = stashedUntil(row, now, askedAt ?? 0) !== undefined;
							assert.equal(here, groupOf(row, askedAt, now) === "snoozed", JSON.stringify({ ...row, askedAt }));
							stashed += Number(here);
						}
	assert.ok(stashed > 0);
	const asks = { marks: { "dbachelder.threads.filed": "snoozed", "dbachelder.threads.filed-at": 500, "dbachelder.threads.snoozed-until": 2_000 }, attention: "needs-you" } as const;
	assert.equal(stashedUntil({ ...asks, touchedAt: SINCE }, now), undefined, "it asked since, as far as the server knows");
	assert.equal(stashedUntil({ ...asks, touchedAt: EARLIER }, now), 2_000, "it was waiting already");
});
