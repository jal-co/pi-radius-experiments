// Where a session stands, for the sidebar's dots and Command's list alike.
import type { SelectionRow } from "@earendil-works/pi-roam/v1";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Task } from "./contract.ts";

export type State = "failed" | "working" | "stuck" | "done" | "unread" | "idle";

/** What runs now first, then what its own report said, then whether you have read its answer. */
export function stateOf(row: SelectionRow, task: Task | undefined): State {
	const mark = markOf(row);
	if (mark === "failed" || mark === "working") return mark;
	return task?.blocked ? "stuck" : task?.done ? "done" : mark;
}
