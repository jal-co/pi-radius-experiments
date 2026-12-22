// A request's form in the conversation's dock: a sheet that comes up out of the composer and stands stacked on it, its
// foot tucked under the composer's top edge, and goes back down behind it once it is settled. Elsewhere (the Inbox, the
// request's sheet, once settled) the form stays in place.

import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LIMITS } from "./contract.ts";
import { COMPOSERS, useDockSlot } from "./dock.tsx";
import styles from "./docked.module.css";
import { messages } from "./messages.ts";

/** The corner of the composer the slot stands on: its own card's, or the one a theme draws behind it (`::before`). */
function composerRadius(slot: HTMLElement): string | undefined {
	const composer = slot.parentElement?.querySelector<HTMLElement>("[data-composer]");
	if (!composer) return undefined;
	const card = getComputedStyle(composer, "::before");
	if (card.content !== "none" && card.content !== "normal") return card.borderTopLeftRadius;
	const field = composer.querySelector("[data-composer-field]");
	return field ? getComputedStyle(field).borderTopLeftRadius : undefined;
}

/** The field of the composer `slot` stands on. */
function fieldOf(slot: HTMLElement | undefined): HTMLElement | null {
	return slot?.parentElement?.querySelector<HTMLElement>("[data-composer] [data-message]") ?? null;
}

/**
 * The words in the composer under `slot`, as a note. None where it holds more than words (a file, a quote, a mention) or
 * more than a note takes: those stay there to be sent as a message.
 */
function noteIn(slot: HTMLElement | undefined): string {
	const field = fieldOf(slot);
	if (!field || field.querySelector('[contenteditable="false"], [data-chip-kind]')) return "";
	const text = field.innerText.trim();
	return text.length > LIMITS.text ? "" : text;
}

/** Whether the composer under `slot` has a note to send along, as it is written. */
function useHasNote(slot: HTMLElement | undefined): boolean {
	const [has, setHas] = useState(false);
	useEffect(() => {
		const composer = slot?.parentElement?.querySelector("[data-composer]");
		if (!composer) return;
		const look = () => setHas(noteIn(slot) !== "");
		look();
		const seen = new MutationObserver(look);
		seen.observe(composer, { characterData: true, childList: true, subtree: true });
		return () => seen.disconnect();
	}, [slot]);
	return has;
}

/** Beside a docked form's buttons: that the composer is where its note goes. */
function NoteHint({ has }: { readonly has: boolean }) {
	const { t } = useMessages(messages);
	return (
		<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" aria-live="polite">
			{t(has ? "noteGoes" : "noteBelow")}
		</span>
	);
}

/**
 * Sends `sheet` back down behind the composer: a copy of it, inert, in `slot`, gone once it is down. A copy, as the page
 * takes the form away the moment its answer is sent, and the slot stays.
 */
export function goDown(sheet: HTMLElement, slot: HTMLElement): void {
	if (!slot.isConnected) return;
	const copy = sheet.cloneNode(true) as HTMLElement;
	for (const el of [copy, ...copy.querySelectorAll("[id]")]) el.removeAttribute("id");
	copy.inert = true;
	copy.setAttribute("aria-hidden", "true");
	copy.setAttribute("data-leaving", "");
	slot.append(copy);
	void Promise.allSettled(copy.getAnimations().map((a) => a.finished)).then(() => copy.remove());
}

/**
 * `sheet` in the dock while this person's answer is waited for in the transcript, its card saying where it is; else
 * `children` in place. What is written in the composer goes along with an answer as its note (`withNote`), and leaves
 * the composer once it was sent; a skip leaves it there, to be sent as the reply. The sheet goes back down when answered, skipped or settled elsewhere, not when the person leaves.
 */
export function Docked<Input, Answer>({
	form,
	label,
	withNote,
	sheet,
	children,
}: {
	readonly form: RequestFormProps<Input, Answer>;
	readonly label: string;
	readonly withNote: (answer: Answer, note: string) => Answer;
	/** The form in the sheet; `hint` stands beside its buttons. */
	readonly sheet: (form: RequestFormProps<Input, Answer>, hint: ReactNode) => ReactNode;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const anchor = useRef<HTMLSpanElement>(null);
	const section = useRef<HTMLElement>(null);
	const up = useRef<{ readonly sheet: HTMLElement; readonly slot: HTMLElement } | undefined>(undefined);
	const sent = useRef(false);
	/** The note sent, until it left the composer. */
	const noted = useRef("");
	const [was, setWas] = useState(false);
	// A reread on its way (`refreshing`) keeps a sheet that is up; it brings up none.
	const live = form.compact && form.status === "open" && (form.canAnswer || (form.refreshing && was));
	if (was !== live) setWas(live);
	const slot = useDockSlot(anchor, live);
	const hasNote = useHasNote(slot);

	useLayoutEffect(() => {
		if (!live || !slot || !section.current) return;
		up.current = { sheet: section.current, slot };
		const radius = composerRadius(slot);
		if (radius) section.current.style.setProperty("--ask-composer-radius", radius);
	}, [live, slot]);
	useLayoutEffect(() => {
		if (!form.failed) return;
		sent.current = false;
		noted.current = "";
	}, [form.failed]);
	// Settled while the form stays (answered on another screen, expired).
	useLayoutEffect(() => {
		if (form.status === "open" || !up.current) return;
		goDown(up.current.sheet, up.current.slot);
		up.current = undefined;
	}, [form.status]);
	// Answered or skipped here: the form goes at once.
	useLayoutEffect(
		() => () => {
			if (!sent.current || !up.current) return;
			const { sheet, slot } = up.current;
			goDown(sheet, slot);
			// Unless more was written since.
			if (noted.current !== "" && noteIn(slot) === noted.current) queueMicrotask(() => COMPOSERS.get(slot)?.current?.fill(""));
		},
		[],
	);

	if (!live || !slot)
		return (
			<>
				<span ref={anchor} hidden />
				{children}
			</>
		);
	const answering: RequestFormProps<Input, Answer> = {
		...form,
		answer: (answer, ...rest) => {
			sent.current = true;
			noted.current = noteIn(slot);
			return form.answer(noted.current === "" ? answer : withNote(answer, noted.current), ...rest);
		},
		decline: (...args) => {
			sent.current = true;
			return form.decline(...args);
		},
	};
	return (
		<>
			<span ref={anchor} className={styles.away}>
				{t("answerBelow")}
			</span>
			{createPortal(
				<section ref={section} className={styles.sheet} aria-label={label} data-ui="ask">
					<div className={styles.scroll}>{sheet(answering, <NoteHint has={hasNote} />)}</div>
				</section>,
				slot,
			)}
		</>
	);
}
