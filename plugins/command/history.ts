// What was done: the board's launched tasks as records to search, long after their chats went to the archive.
import { isLaunched, type Board, type Record, type Task } from "./contract.ts";

const stateOf = (task: Task): Record["state"] => (task.closing ? "closing" : task.stashed !== undefined ? "stashed" : task.settledAt !== undefined || task.cleaned ? "settled" : "here");

/** The launched tasks with every word of `query` somewhere in what is known of them, newest first. */
export function historyOf(board: Board, query: string, limit: number): Record[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const goalOf = (task: Task) => board.goals?.find((goal) => goal.fixes.some((fix) => fix.session === task.session));
	return board.tasks
		.filter((task) => isLaunched(task) && task.session !== board.coordinator)
		.map((task) => ({ task, goal: goalOf(task) }))
		.filter(({ task, goal }) => {
			const text = [task.session, task.title, task.issue, task.branch, task.pr, task.folder, task.note, task.report, goal?.id, goal?.title].join("\n").toLowerCase();
			return words.every((word) => text.includes(word));
		})
		.reverse()
		.slice(0, limit)
		.map(({ task, goal }) => {
			const { session, title, issue, branch, machine, folder, pr, prStage, note, report, settledAt } = task;
			const known = { title, issue, branch, machine, folder, pr, prStage, note, report, settledAt, goal: goal && `${goal.id} ${goal.title}` };
			return { session, state: stateOf(task), ...(Object.fromEntries(Object.entries(known).filter(([, value]) => value !== undefined)) as Omit<Record, "session" | "state">) };
		});
}
