// What the board says of the tasks, for the home page (`for-home.ts`).
import type { Board, Task } from "./contract.ts";
import type { CommandSays, CommandTask } from "./for-home.ts";

function saysOf({ prStage, cleaned, blocked, done }: Task): CommandTask["says"] {
	if (prStage === "merge") return "merge";
	if (prStage === "merged" && cleaned !== true) return "merged";
	return blocked ? "stuck" : done ? "ready" : undefined;
}

export const saysOfBoard = (board: Board): CommandSays => ({
	tasks: board.tasks.map((task) => ({
		session: task.session,
		project: task.folder?.replace(/\/+$/, "").split("/").at(-1),
		says: saysOf(task),
		note: task.note,
	})),
	coordinator: board.coordinator ?? undefined,
	answered: (board.approvals ?? []).filter(({ answer }) => answer !== undefined).map(({ id }) => id),
	hidden: board.hidden ?? [],
});
