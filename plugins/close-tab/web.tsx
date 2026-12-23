// A key pressed in a widget stays in its frame, and a click there doesn't tell Pi which tab is in use. So each widget's
// frame gets a listener for Cmd+W; on one, its tab takes the focus and the key is pressed again on the page, where Pi's
// own "Close the pane" takes it.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { LISTENER, PRESSED, WIDGETS } from "./frame.ts";

const FRAMES = "iframe[data-html-widgets-frame]";

function CloseKey() {
	useEffect(() => {
		const heard = ({ data, source }: MessageEvent) => {
			const frame = [...document.querySelectorAll<HTMLIFrameElement>(FRAMES)].find((each) => each.contentWindow === source);
			if (frame === undefined || typeof data !== "object" || data === null) return;
			if (data.channel === WIDGETS && data.kind === "ready") listen(frame);
			// The widget's own code can send this too: it counts only while the person is in that widget.
			else if (data.channel === PRESSED && document.activeElement === frame) close(frame);
		};
		addEventListener("message", heard);
		for (const frame of document.querySelectorAll<HTMLIFrameElement>(FRAMES)) listen(frame);
		return () => removeEventListener("message", heard);
	}, []);
	return null;
}

/** Has the widget in `frame` say when Cmd+W is pressed in it. */
function listen(frame: HTMLIFrameElement): void {
	frame.contentWindow?.postMessage({ channel: WIDGETS, kind: "run", id: PRESSED, code: LISTENER }, "*");
}

/** Presses Cmd+W on the page, in the tab `frame` is in. */
function close(frame: HTMLIFrameElement): void {
	const group = frame.closest("[data-pane-group]");
	if (group === null) return;
	const press = () => {
		observer.disconnect();
		document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW", metaKey: true, bubbles: true, cancelable: true }));
	};
	const observer = new MutationObserver(press);
	observer.observe(group, { attributeFilter: ["data-focused"] });
	const focused = group.hasAttribute("data-focused");
	frame.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
	if (focused) press();
	// A focus Pi refused: a later one must not close the tab.
	else setTimeout(() => observer.disconnect(), 1_000);
}

export default defineFacet((_host, self) => pageHold(self, CloseKey));
