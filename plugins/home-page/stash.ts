// Until when the person put a session away. The marks and the rule are jalco-sidebar's (`groupOf`), which Command reads
// the same way; two plugins share no code, so they are named here, and a test holds the two rules together.
import type { SelectionRow } from "@earendil-works/pi-roam/v1";

const FILED = "dbachelder.threads.filed";
const FILED_AT = "dbachelder.threads.filed-at";
const UNTIL = "dbachelder.threads.snoozed-until";
const FAILED_BEFORE = "dbachelder.threads.failed-before";

/** `askedAt`: when it last asked something the person can answer; 0: it didn't. */
export function isStashed(
	{ marks, attention, touchedAt }: Pick<SelectionRow, "marks" | "attention" | "touchedAt">,
	askedAt: number,
	now: number,
): boolean {
	const until = marks[UNTIL];
	if (marks[FILED] !== "snoozed" || typeof until !== "number" || until <= now) return false;
	const at = Number(marks[FILED_AT] ?? 0);
	if (askedAt > at) return false;
	return !(attention === "failed" && (marks[FAILED_BEFORE] !== true || touchedAt > at));
}
