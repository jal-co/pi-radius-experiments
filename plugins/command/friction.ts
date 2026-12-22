// What got in the way of the coordinating (after the Rex coordinator's friction log): noted as it happens, open until
// someone says how it ended, and shown to Command at most once a day so the patterns get fixed.
import type { Board, Friction } from "./contract.ts";

const DAY = 24 * 3_600_000;
const KEPT = 200;

export const openFriction = (board: Board): readonly Friction[] => (board.friction ?? []).filter((each) => each.ended === undefined);

/** `board` with one more entry; the same `made` again adds nothing. The oldest that ended make room first. */
export function noted(board: Board, entry: Pick<Friction, "kind" | "text" | "made"> & { readonly session?: Friction["session"] | undefined }, now: number): Board {
	const all = board.friction ?? [];
	if (all.some((each) => each.made === entry.made)) return board;
	const number = board.nextFriction ?? 1;
	const { session, ...said } = entry;
	const next = [...all, { id: `f${number}`, at: now, ...said, ...(session === undefined ? {} : { session }) }];
	const room = next.length > KEPT ? (next.find((each) => each.ended !== undefined) ?? next[0]) : undefined;
	return { ...board, friction: next.filter((each) => each !== room), nextFriction: number + 1 };
}

/** The day's review, when one is due: what is open, but for what a queued fix is to end. */
export function reviewOf(board: Board, now: number): string | undefined {
	const open = openFriction(board).filter((each) => !board.fixes?.some((fix) => fix.id === each.fix));
	if (open.length === 0 || now - (board.frictionAt ?? 0) < DAY) return undefined;
	const titleOf = (session: Friction["session"]) => board.tasks.find((each) => each.session === session)?.title;
	return [
		"Friction review: what got in the way since the last one.",
		...open.slice(-30).map((each) => `- ${each.id} ${each.kind}${titleOf(each.session) ? ` (${titleOf(each.session)})` : ""}: ${each.text}${each.fix === undefined ? "" : " (its fix left the queue: launched, or dropped)"}`),
		"Group these by cause. Queue one fix per cause with jalco__command__board__queue_fix, naming its entries, but none for a fix still under way; close a one-off, or one whose fix landed, with jalco__command__board__end_friction. Start nothing. Then tell Justin in one line what you queued.",
	].join("\n");
}
