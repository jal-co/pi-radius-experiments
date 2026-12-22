// What the board does about a task whose run failed (after the Rex coordinator's recovery, which has processes to look
// after; Pi Roam keeps a session's run itself): one restart for a model error that passes, else the person is told.
// A run a person stopped is no failure (its state is `stopped`), so nothing here ever starts it again.
import type { Task } from "./contract.ts";

/** A session's run as the World shows it, with the failure's own words where they could be read. */
export type Run = {
	readonly kind: "idle" | "busy" | "failed" | "stopped";
	readonly reason?: string | undefined;
	readonly detail?: string | undefined;
	/** Whether the failure happened while this server watched, not while Pi was closed. */
	readonly watched: boolean;
};

export type Failed = NonNullable<Task["failed"]>;
/** The task's failure as the board keeps it now (none: it is over), and what to do. */
export type Step = { readonly failed: Failed | undefined; readonly act?: "restart" | "tell" };

/** How long a passing error gets to pass, and how long a restart gets to show. */
export const WAIT = 60_000;
const SHOWS = 120_000;

/** Errors that pass by themselves: a busy model, a server's hiccup, a lost connection. */
const PASSING = /overloaded|at capacity|high demand|rate.?limit|too many requests|\b(?:429|500|502|503|504|529)\b|(?:service|temporarily).{0,20}unavailable|internal server error|timed? ?out|network.?error|fetch failed|socket hang up|connection.{0,20}(?:refused|reset|lost|closed|error)|econn|enotfound|stream.{0,20}(?:interrupted|closed|ended)/i;
/** Errors only a person can end, also when they come with one of those codes: limits, money, sign-in. */
const LASTING = /quota|billing|balance|credit|budget|(?:usage|monthly|weekly|daily|spend\w*|subscription).{0,20}limit|limit reached|allowance|\b40[0134]\b|api.?key|unauthori[sz]ed|forbidden|sign.?in|log.?in/i;

/** Whether the model's error is one that passes; one that isn't known to is left to the person. */
export const passes = ({ reason, detail = "" }: Pick<Run, "reason" | "detail">): boolean => reason === "model_error" && PASSING.test(detail) && !LASTING.test(detail);

export function step(failed: Failed | undefined, run: Run, now: number, wait = WAIT): Step {
	if (run.kind === "idle" || run.kind === "stopped") return { failed: undefined };
	if (run.kind === "busy") {
		// At work through the restart; anything else that set it to work is a new start.
		return { failed: failed?.stage === "restarted" || failed?.stage === "running" ? { ...failed, stage: "running" } : undefined };
	}
	if (failed === undefined) {
		const why = [run.reason, run.detail].filter(Boolean).join(": ").replace(/\s+/g, " ").slice(0, 300) || "no reason given";
		return run.watched && passes(run) ? { failed: { at: now, why, stage: "waiting" } } : { failed: { at: now, why, stage: "told" }, act: "tell" };
	}
	if (failed.stage === "waiting" && now - failed.at >= wait) return { failed: { ...failed, at: now, stage: "restarted" }, act: "restart" };
	if (failed.stage === "running" || (failed.stage === "restarted" && now - failed.at >= SHOWS)) {
		const why = [run.reason, run.detail].filter(Boolean).join(": ").replace(/\s+/g, " ").slice(0, 300) || failed.why;
		return { failed: { at: now, why, stage: "told", again: true }, act: "tell" };
	}
	return { failed };
}
