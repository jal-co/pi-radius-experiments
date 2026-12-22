// "Add to chat": beside words selected in a conversation, and on its key, puts them into that conversation's composer
// as a chip where the caret is. It comes when the selecting is over, never takes the focus (that would drop the
// selection), and goes with the selection, a scroll or Escape.

import { mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { type Command, useCommand, useCommandKeys, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerHandle } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Kbd, portalRoot, TextQuoteIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";
import { labelOf, SELECTION_MAX, SelectionMention } from "./selection.ts";
import { markdownOf } from "./selection-markdown.ts";

export const AddSelection: Command = {
	id: askPlugin.id("add-selection"),
	title: messages.message("addToChat"),
	icon: TextQuoteIcon,
	keys: ["mod+l"],
};

/** A selection made with the keyboard or a finger has no release to wait for: it is over once it stands this long. */
const SETTLED = 250;
const GAP = 8;

/** The selection, if it is of words in the conversation around `anchor`. */
function chosenIn(anchor: Element | null): Range | undefined {
	const selection = getSelection();
	const view = anchor?.closest("[data-attach-drop]");
	if (!view || selection === null || selection.isCollapsed || selection.rangeCount === 0) return undefined;
	const range = selection.getRangeAt(0);
	const at = range.commonAncestorContainer;
	const inside = (at instanceof Element ? at : at.parentElement)?.closest("[data-transcript]");
	return inside && view.contains(inside) && range.toString().trim() !== "" ? range : undefined;
}

export function AddToChat({ to }: { readonly to: RefObject<ComposerHandle | null> }) {
	const { t } = useMessages(messages);
	const keys = useCommandKeys(AddSelection);
	const anchor = useRef<HTMLSpanElement>(null);
	const pill = useRef<HTMLDivElement>(null);
	const [range, setRange] = useState<Range>();
	useEffect(() => {
		let held = false;
		let timer = 0;
		const look = () => setRange(chosenIn(anchor.current));
		const hide = () => {
			clearTimeout(timer);
			setRange(undefined);
		};
		const down = (event: PointerEvent) => {
			if (event.target instanceof Node && pill.current?.contains(event.target)) return;
			held = event.pointerType === "mouse";
			hide();
		};
		const up = () => {
			held = false;
			// The browser drops a selection pressed on after this event.
			clearTimeout(timer);
			timer = window.setTimeout(look, 0);
		};
		const change = () => {
			if (held) return;
			clearTimeout(timer);
			if (getSelection()?.isCollapsed !== false) return hide();
			timer = window.setTimeout(look, SETTLED);
		};
		const key = (event: KeyboardEvent) => {
			if (event.key === "Escape") hide();
		};
		const options = { capture: true, passive: true };
		document.addEventListener("pointerdown", down, options);
		document.addEventListener("pointerup", up, options);
		document.addEventListener("selectionchange", change);
		document.addEventListener("keydown", key, options);
		document.addEventListener("scroll", hide, options);
		window.addEventListener("resize", hide);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("pointerdown", down, options);
			document.removeEventListener("pointerup", up, options);
			document.removeEventListener("selectionchange", change);
			document.removeEventListener("keydown", key, options);
			document.removeEventListener("scroll", hide, options);
			window.removeEventListener("resize", hide);
		};
	}, []);
	const add = useCallback(() => {
		const chosen = chosenIn(anchor.current);
		const markdown = chosen && markdownOf(chosen);
		if (!markdown) return;
		getSelection()?.removeAllRanges();
		setRange(undefined);
		// In the press's own handler: a phone raises its keyboard only for a focus made there.
		const text = markdown.slice(0, SELECTION_MAX);
		// The editor's id of the chip: two of the same words are two chips.
		const chip = { ...mentionPart(SelectionMention, { text }, labelOf(text)), id: crypto.randomUUID() };
		to.current?.insert([chip, " "]);
	}, [to]);
	useCommand(AddSelection, range === undefined ? undefined : add);
	useLayoutEffect(() => {
		const element = pill.current;
		if (range === undefined || element === null) return;
		const lines = range.getClientRects();
		const [first, last] = [lines[0], lines[lines.length - 1]];
		if (first === undefined || last === undefined) return;
		const { offsetWidth: width, offsetHeight: height } = element;
		// Above its first line; below its last where there is no room, and for a finger, whose own menu is above.
		const below = first.top - height - GAP < 48 || matchMedia("(pointer: coarse)").matches;
		const line = below ? last : first;
		const top = below ? last.bottom + GAP : first.top - height - GAP;
		const left = line.left + line.width / 2 - width / 2;
		element.style.top = `${Math.min(Math.max(top, 8), innerHeight - height - 8)}px`;
		element.style.left = `${Math.min(Math.max(left, 8), innerWidth - width - 8)}px`;
		element.style.transformOrigin = below ? "top" : "bottom";
	}, [range]);
	return (
		<>
			<span hidden ref={anchor} />
			{range === undefined
				? null
				: createPortal(
						<div
							className="fixed z-50 animate-in rounded-lg bg-popover p-1 font-sans shadow-float duration-125 ease-out fade-in-0 zoom-in-97"
							data-ask-add=""
							// The press must leave the selection, and the focus, where they are.
							onPointerDown={(event) => event.preventDefault()}
							onMouseDown={(event) => event.preventDefault()}
							ref={pill}
						>
							<Button className="rounded-sm" onClick={add} size="sm" tabIndex={-1} variant="ghost">
								<TextQuoteIcon data-icon="inline-start" />
								{t("addToChat")}
								{keys === null ? null : <Kbd className="pointer-coarse:hidden">{keys}</Kbd>}
							</Button>
						</div>,
						portalRoot(),
					)}
		</>
	);
}
