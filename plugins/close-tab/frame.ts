// What runs in a widget's frame. Pi Roam's own bridge there runs code its page posts (`run`, as its agents' tool does);
// its messages are not a published API, so `test/close.browser.test.ts` checks them on each version.

/** The channel of Pi Roam's bridge in a widget. */
export const WIDGETS = "pi.html-widgets";

/** The channel of our own message: Cmd+W was pressed in the widget. */
export const PRESSED = "jalco.close-tab";

/** The code: one listener per frame, which leaves a key the widget took. It never ends, so the bridge answers nothing. */
export const LISTENER = `
const name = ${JSON.stringify(PRESSED)};
if (!globalThis[name]) {
	Object.defineProperty(globalThis, name, { value: true });
	addEventListener("keydown", (event) => {
		if (event.defaultPrevented || event.key.toLowerCase() !== "w") return;
		if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
		event.preventDefault();
		if (!event.repeat) parent.postMessage({ channel: name }, "*");
	});
}
return new Promise(() => {});`;
