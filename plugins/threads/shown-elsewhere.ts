// What Command's own rail section already shows, for the sidebar to leave out: its sessions (the coordinator), and the
// Inbox, which is the board's. Two plugins share no objects, so the page says it: in attributes of its root element. The
// same file is in jalco.command, which writes them, and in the Threads copy, which reads them.
import { useEffect, useMemo, useSyncExternalStore } from "react";

const SESSIONS = "data-rail-shown-elsewhere";
const INBOX = "data-rail-inbox-elsewhere";
const READY = "data-rail-ready";
const read = () => document.documentElement.getAttribute(SESSIONS) ?? "";
const readReady = () => document.documentElement.getAttribute(READY) ?? "";
const readInbox = () => document.documentElement.hasAttribute(INBOX);
const idsOf = (said: string) => said.split(" ").filter(Boolean);

/** Says `session` has a row of its own while the caller is mounted. */
export function useShowsElsewhere(session: string | undefined): void {
	useEffect(() => {
		if (session === undefined) return;
		const write = (ids: readonly string[]) => document.documentElement.setAttribute(SESSIONS, ids.join(" "));
		write([...idsOf(read()), session]);
		return () => write(idsOf(read()).filter((id) => id !== session));
	}, [session]);
}

/** Says the rail has the Inbox while the caller is mounted and `shows`. */
export function useShowsInbox(shows: boolean): void {
	useEffect(() => {
		if (!shows) return;
		document.documentElement.setAttribute(INBOX, "");
		return () => document.documentElement.removeAttribute(INBOX);
	}, [shows]);
}

function subscribe(changed: () => void): () => void {
	const watch = new MutationObserver(changed);
	watch.observe(document.documentElement, { attributeFilter: [SESSIONS, INBOX, READY] });
	return () => watch.disconnect();
}

export function useShownElsewhere(): readonly string[] {
	const said = useSyncExternalStore(subscribe, read);
	return useMemo(() => idsOf(said), [said]);
}

/** Says `sessions` reported themselves ready or stuck, while the caller is mounted. */
export function useSaysReady(sessions: readonly string[]): void {
	const said = sessions.join(" ");
	useEffect(() => {
		document.documentElement.setAttribute(READY, said);
		return () => document.documentElement.removeAttribute(READY);
	}, [said]);
}

export function useSaidReady(): readonly string[] {
	const said = useSyncExternalStore(subscribe, readReady);
	return useMemo(() => idsOf(said), [said]);
}

export const useInboxElsewhere = (): boolean => useSyncExternalStore(subscribe, readInbox);
