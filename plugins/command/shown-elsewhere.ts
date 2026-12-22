// Sessions a rail section of its own already shows (the coordinator, under Command), for the session list to leave out.
// Two plugins share no objects, so the page says it: their ids in one attribute of its root element. The same file is
// in jalco.command, which writes it, and in the Threads copy, which reads it.
import { useEffect, useMemo, useSyncExternalStore } from "react";

const ATTRIBUTE = "data-rail-shown-elsewhere";
const read = () => document.documentElement.getAttribute(ATTRIBUTE) ?? "";
const idsOf = (said: string) => said.split(" ").filter(Boolean);

/** Says `session` has a row of its own while the caller is mounted. */
export function useShowsElsewhere(session: string | undefined): void {
	useEffect(() => {
		if (session === undefined) return;
		const write = (ids: readonly string[]) => document.documentElement.setAttribute(ATTRIBUTE, ids.join(" "));
		write([...idsOf(read()), session]);
		return () => write(idsOf(read()).filter((id) => id !== session));
	}, [session]);
}

function subscribe(changed: () => void): () => void {
	const watch = new MutationObserver(changed);
	watch.observe(document.documentElement, { attributeFilter: [ATTRIBUTE] });
	return () => watch.disconnect();
}

export function useShownElsewhere(): readonly string[] {
	const said = useSyncExternalStore(subscribe, read);
	return useMemo(() => idsOf(said), [said]);
}
