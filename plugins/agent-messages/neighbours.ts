// Messages that arrived one after another fold into one line. A transcript draws each message in a row of its own and
// gives a plugin no list of them, so a message finds its neighbours in the page: rows next to its own that hold a line
// marked `data-agent-line="quiet"`. The first of three or more speaks for all.
import { type RefObject, useLayoutEffect, useState } from "react";

const ROW = "[data-row-key]";
const FEWEST = 3;

export type Neighbours = { readonly first: boolean; readonly key: string; readonly names: readonly string[]; readonly good: number };

const followers = new Set<() => void>();
const opened = new Set<string>();

function tell(): void {
	for (const follow of [...followers]) follow();
}

/** Opens or folds the messages the one at `key` speaks for. */
export function openAll(key: string, open: boolean): void {
	if (open) opened.add(key);
	else opened.delete(key);
	tell();
}

const quietIn = (row: Element | null) => (row?.matches(ROW) ? row.querySelector<HTMLElement>('[data-agent-line="quiet"]') : null);

function around(line: HTMLElement): (Neighbours & { readonly open: boolean }) | undefined {
	const own = line.closest(ROW);
	if (own === null || quietIn(own) === null) return undefined;
	let row = own;
	while (quietIn(row.previousElementSibling)) row = row.previousElementSibling!;
	const first = row;
	const lines: HTMLElement[] = [];
	for (let each: Element | null = first, found = quietIn(each); found; each = each!.nextElementSibling, found = quietIn(each)) lines.push(found);
	if (lines.length < FEWEST) return undefined;
	const key = `${first.closest("[data-transcript]")?.getAttribute("data-transcript")}:${lines[0]!.dataset.at}:${first.getAttribute("data-row-key")}`;
	return {
		first: first === own,
		key,
		names: lines.map((each) => each.dataset.from ?? ""),
		good: lines.filter((each) => each.dataset.tone === "good").length,
		open: opened.has(key),
	};
}

const same = (a: ReturnType<typeof around>, b: ReturnType<typeof around>) => JSON.stringify(a) === JSON.stringify(b);

/** The messages next to the one in `line`; `mark` changes when what they read of it does. */
export function useNeighbours(line: RefObject<HTMLElement | null>, mark: string) {
	const [now, setNow] = useState<ReturnType<typeof around>>();
	useLayoutEffect(() => {
		const follow = () => {
			const next = line.current === null ? undefined : around(line.current);
			setNow((before) => (same(before, next) ? before : next));
		};
		followers.add(follow);
		return () => {
			followers.delete(follow);
			// The row is still in the page here; the others look once it left.
			queueMicrotask(tell);
		};
	}, [line]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: every change of what the others read of it.
	useLayoutEffect(tell, [mark]);
	return now;
}
