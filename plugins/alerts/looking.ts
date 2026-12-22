// Which chats the owner's pages have in front of them. A page says so again every `BEAT`: one that vanished is
// forgotten after `STALE`.
export const BEAT = 30_000;
const STALE = 75_000;

export class Looking {
	readonly #pages = new Map<string, { readonly session: string; readonly at: number }>();
	readonly #now: () => number;

	constructor(now: () => number = Date.now) {
		this.#now = now;
	}

	set(page: string, session: string | null): void {
		if (session === null) this.#pages.delete(page);
		else this.#pages.set(page, { session, at: this.#now() });
	}

	at(session: string): boolean {
		const since = this.#now() - STALE;
		return [...this.#pages.values()].some((page) => page.session === session && page.at > since);
	}
}
