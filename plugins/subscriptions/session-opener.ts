// The open session's way to its Subscriptions pane, for the sidebar, which stands outside of it.
import { useSyncExternalStore } from "react";

type Open = () => void;

let current: Open | undefined;
const listeners = new Set<() => void>();

function set(next: Open | undefined): void {
	current = next;
	for (const listener of listeners) listener();
}

/** Offers `open` until the returned function is called. */
export function offerPane(open: Open): () => void {
	set(open);
	return () => {
		if (current === open) set(undefined);
	};
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export const usePaneOpener = (): Open | undefined => useSyncExternalStore(subscribe, () => current);
