// The list's order. It stays put while sessions work: the repositories by name, their sessions by when they were made,
// the newest first. Only those that wait for the person go to the top of their repository.
const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export type Placed = { readonly id: string; readonly waits: boolean };

/** Sessions of one list. A session's id starts with the time it was made. */
export function bySession(a: Placed, b: Placed): number {
	if (a.waits !== b.waits) return a.waits ? -1 : 1;
	return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function byRepoName(a: { readonly key: string; readonly name: string }, b: { readonly key: string; readonly name: string }) {
	return byName.compare(a.name, b.name) || byName.compare(a.key, b.key);
}

/**
 * Which sessions wait: those in `now`, and the `open` one if it waited in `before`. Reading its answer is what ends its
 * waiting, and it would leave from under the pointer.
 */
export function waits(now: ReadonlySet<string>, before: ReadonlySet<string>, open: string | undefined): ReadonlySet<string> {
	return open !== undefined && before.has(open) && !now.has(open) ? new Set([...now, open]) : now;
}
