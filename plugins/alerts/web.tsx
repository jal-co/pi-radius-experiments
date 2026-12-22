// The page's part: it says which chat has the owner's eyes, and opens the chat of an alert they clicked.
import { defineFacet, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { navigate, pageHold, useAction, useHeld, useLinks } from "@earendil-works/pi-roam/v1/web";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useRef, useState } from "react";
import { AlertsDesk } from "./contract.ts";
import { BEAT } from "./looking.ts";

/** This page, told from the owner's others. */
const PAGE = crypto.randomUUID();
/** A click older than this was another page's. */
const FRESH = 30_000;
/** What a page behind another waits before it takes a click: the one in front goes first. */
const BEHIND = 700;

function Desk() {
	const hold = useHeld(AlertsDesk, {}, ["clicked"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(held);
	const links = useLinks();
	const route = useRoute();
	const chat = route.kind === "target" ? (route.path.at(-1) ?? null) : null;
	const focused = useFocused();
	const session = focused ? chat : null;

	useEffect(() => {
		if (held === undefined) return;
		const say = () => void overlap((ctx) => held.plain.looking({ page: PAGE, session }, ctx));
		say();
		if (session === null) return;
		const beat = setInterval(say, BEAT);
		return () => clearInterval(beat);
	}, [held, overlap, session]);

	const clicked = held?.data.clicked;
	const seen = useRef(0);
	useEffect(() => {
		if (held === undefined || !clicked || !inApp() || clicked.at === seen.current || Date.now() - clicked.at > FRESH) return;
		seen.current = clicked.at;
		const take = () =>
			void overlap((ctx) => held.plain.take({ at: clicked.at }, ctx)).then((result) => {
				if (result.kind !== "done" || !result.value) return;
				navigate(links.href({ kind: "workspace", workspace: clicked.session as WorkspaceId }, { kind: "app", app: CodingApp }));
			});
		if (document.hasFocus()) take();
		else setTimeout(take, BEHIND);
	}, [held, clicked, overlap, links]);
	return null;
}

/** Whether the page is in the Mac app, which a click brings to the front: a browser's tab stays where it is. */
function inApp(): boolean {
	const { webkit } = globalThis as { readonly webkit?: { readonly messageHandlers?: object } };
	return webkit?.messageHandlers !== undefined;
}

function useFocused(): boolean {
	const [focused, setFocused] = useState(() => document.hasFocus());
	useEffect(() => {
		const look = () => setFocused(document.hasFocus() && document.visibilityState === "visible");
		const events = ["focus", "blur", "pagehide", "pageshow"] as const;
		for (const event of events) addEventListener(event, look);
		document.addEventListener("visibilitychange", look);
		return () => {
			for (const event of events) removeEventListener(event, look);
			document.removeEventListener("visibilitychange", look);
		};
	}, []);
	return focused;
}

export default defineFacet((_host, self) => pageHold(self, Desk));
