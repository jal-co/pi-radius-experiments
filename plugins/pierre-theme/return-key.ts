// Return on an on-screen keyboard sends. Pi Roam adds a line there (its composer's `onPromptKey`), and has no setting for
// it: this listens in the composer's field and submits through Elanor's own action. Keys of a hardware keyboard and of a
// desktop stay Pi Roam's.

/** A screen whose shorter side is under this is a phone's: its keyboard is taken to be the one on the screen. */
const PHONE_SIDE = 600;
/** With an on-screen keyboard up, less than this share of the page's height is left; a hardware one's bar takes less. */
const KEYBOARD_LEAVES = 0.85;
/** How long after Return its line break may come, in ms: iOS puts an autocorrection between the two. */
const SAME_PRESS = 500;

/** Whether what is typed in `field` comes from an on-screen keyboard. */
export function onScreenKeyboard(field: Element): boolean {
	if (!matchMedia("(pointer: coarse)").matches) return false;
	if (Math.min(screen.width, screen.height) < PHONE_SIDE) return true;
	if (field.closest("[data-keyboard-up]")) return true;
	const shown = window.visualViewport;
	return shown != null && shown.height * shown.scale < document.documentElement.clientHeight * KEYBOARD_LEAVES;
}

/** Calls `changed` when `field` may have got or lost an on-screen keyboard, until the answer is called. */
export function watchKeyboard(field: Element, changed: () => void): () => void {
	const listening = new AbortController();
	const { signal } = listening;
	field.addEventListener("focus", changed, { signal });
	field.addEventListener("blur", changed, { signal });
	window.visualViewport?.addEventListener("resize", changed, { signal });
	const panel = field.closest("[data-composer]");
	const watch = new MutationObserver(changed);
	if (panel) watch.observe(panel, { attributes: true, attributeFilter: ["data-keyboard-up"] });
	return () => {
		listening.abort();
		watch.disconnect();
	};
}

/**
 * Labels Return as Send in `field` and calls `submit` for it, until the answer is called. It acts on the line break, not
 * on the key: by then an autocorrection is in the text and an open list has taken the key. Shift doesn't count, as iOS
 * holds it by itself where a sentence starts. A line break without its key (dictated, pasted) stays one.
 */
export function returnSends(field: HTMLElement, submit: () => void): () => void {
	const listening = new AbortController();
	const options = { capture: true, signal: listening.signal };
	let pressed: number | undefined;
	field.enterKeyHint = "send";
	field.addEventListener(
		"keydown",
		(event) => {
			// 229: an input method's own key, also the one that ended its composition, which Safari reports late.
			const own = event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey;
			pressed = event.key === "Enter" && !own ? event.timeStamp : undefined;
		},
		options,
	);
	field.addEventListener(
		"beforeinput",
		(event) => {
			if (event.inputType !== "insertParagraph" && event.inputType !== "insertLineBreak") return;
			const since = pressed === undefined ? Infinity : event.timeStamp - pressed;
			pressed = undefined;
			if (since > SAME_PRESS || event.isComposing || field.hasAttribute("data-popup-open") || !onScreenKeyboard(field)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			submit();
		},
		options,
	);
	return () => {
		listening.abort();
		field.removeAttribute("enterkeyhint");
	};
}
