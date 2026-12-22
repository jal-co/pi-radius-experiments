// Whether a task is over once its pull request merged: a merge isn't the end of one that got more to do since.
import type { Board, Probed, Pull, Task } from "./contract.ts";

/** `task` brought back: at work again, and not cleaned up a second time for the pull request that merged before. */
export function broughtBack(task: Task, now: number): Task {
	const { stashed: _s, settledAt: _a, closing: _c, ...kept } = task;
	return { ...kept, done: false, blocked: false, resumed: now, ...(task.pr !== undefined && task.prStage === "merged" ? { reopenedAfter: task.pr } : {}) };
}

/** Why `task` isn't over though `pull` merged; none when it is, as far as the board and its session (`state`) tell. */
export function workLeft(board: Board, task: Task, state: Probed["state"], pull: Pull): string | undefined {
	if (state === "working") return "its agent is working";
	if (state === "needs-you") return "it waits on you";
	if (board.outbox?.some((each) => each.session === task.session)) return "a follow-up waits for it";
	if (task.resumed !== undefined && task.resumed >= (pull.mergedAt ?? 0)) return "it got more work after the merge and hasn't reported done";
	return undefined;
}
