// What was done: the board's launched tasks as records to search, long after they were cleaned up.
import { isLaunched, type Board, type Record, type Task } from "./contract.ts";

const stateOf = (task: Task): Record["state"] => (task.closing ? "closing" : task.stashed !== undefined ? "stashed" : task.settledAt !== undefined || task.cleaned ? "settled" : "here");

/** What was typed, word by word; `#12` as a pull request's address ends. */
export const wordsOf = (query: string): string[] =>
	query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.map((word) => word.replace(/^#(\d+)$/, "/pull/$1"));

const goalOf = (board: Board, task: Task) => board.goals?.find((goal) => goal.fixes.some((fix) => fix.session === task.session));

/** Whether `text`, in lower case, has `word`; pull request 1 isn't in 12. */
export const hasWord = (text: string, word: string): boolean => (/^\/pull\/\d+$/.test(word) ? new RegExp(`${word}(?!\\d)`).test(text) : text.includes(word));

/** Whether what is known of `task`, and `name`, has every one of `words` but those `heard` in its chat. */
export function matches(words: readonly string[], board: Board, task: Task, name = "", heard: readonly string[] = []): boolean {
	const goal = goalOf(board, task);
	const text = [name, task.session, task.title, task.issue, task.branch, task.pr, task.folder, task.note, task.report, goal?.id, goal?.title].join("\n").toLowerCase();
	return words.every((word) => heard.includes(word) || hasWord(text, word));
}

/** The launched tasks with every word of `query` somewhere in what is known of them, newest first. */
export function historyOf(board: Board, query: string, limit: number): Record[] {
	const words = wordsOf(query);
	return board.tasks
		.filter((task) => isLaunched(task) && task.session !== board.coordinator && matches(words, board, task))
		.reverse()
		.slice(0, limit)
		.map((task) => {
			const goal = goalOf(board, task);
			const { session, title, issue, branch, machine, folder, pr, prStage, note, report, settledAt } = task;
			const known = { title, issue, branch, machine, folder, pr, prStage, note, report, settledAt, goal: goal && `${goal.id} ${goal.title}` };
			return { session, state: stateOf(task), ...(Object.fromEntries(Object.entries(known).filter(([, value]) => value !== undefined)) as Omit<Record, "session" | "state">) };
		});
}
