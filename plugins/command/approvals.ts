// What a task asks the person's yes for, once: the card, Command and the task's own chat are three places to answer, and
// the first answer counts in all of them.
import type { Approval, Board } from "./contract.ts";

const KEPT = 100;
const same = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

type Asked = Pick<Approval, "session" | "ask"> & { readonly commits?: readonly string[] | undefined };

/** The approval that covers `asked` already: the same words, for every commit of it, or for none where it named none.
 * Other words may mean another action, so they are asked again. A no covers nothing. */
export function coveredBy(board: Board, { session, ask, commits = [] }: Asked): Approval | undefined {
	return board.approvals?.findLast(
		(each) =>
			each.session === session &&
			each.answer?.yes !== false &&
			plain(each.ask) === plain(ask) &&
			(commits.length > 0 ? commits.every((commit) => each.commits?.some((known) => same(known, commit))) : !each.commits?.length),
	);
}

/** `board` with `approval`; the oldest answered makes room. */
export function withApproval(board: Board, approval: Approval): Board {
	if (board.approvals?.some((each) => each.id === approval.id)) return board;
	const next = [...(board.approvals ?? []), approval];
	const room = next.length > KEPT ? (next.find((each) => each.answer !== undefined) ?? next[0]) : undefined;
	return { ...board, approvals: next.filter((each) => each !== room) };
}

/** `board` with `id` answered; an answer it has already stays. */
export const answeredWith = (board: Board, id: string, answer: NonNullable<Approval["answer"]>): Board => ({
	...board,
	approvals: (board.approvals ?? []).map((each) => (each.id === id && each.answer === undefined ? { ...each, answer } : each)),
});

/** What an answer says to an agent. */
export const wordsOf = ({ ask, commits, answer }: Approval): string =>
	`${answer!.yes ? "Yes" : "No"}, to "${ask}"${commits?.length ? ` (${commits.join(", ")})` : ""}.${answer!.words ? ` His words: "${answer!.words}".` : ""}${answer!.yes ? " It covers exactly that, nothing later." : ""}`;
