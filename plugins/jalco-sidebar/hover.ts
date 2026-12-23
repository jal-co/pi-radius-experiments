// Which session's card stands open, decided over the whole list, not row by row: the first opens once the pointer rests
// on a row, the next ones at once while one is open or just was, and a pointer on its way to the card keeps it.
import { type FocusEvent, type PointerEvent, useCallback, useSyncExternalStore } from "react";

/** Rest before the first card: it covers the page, so passing over a row must not open it. */
const REST = 600;
/** Rest before its machine is asked, so the answer is there when the card opens. */
const AHEAD = 150;
/** The way from the row to the card. */
const LEAVE = 300;
/** After one closed, the next still opens at once. */
const WARM = 300;
/** How long a pointer that stopped on its way to the card keeps it. */
const PAUSE = 400;

type Open = { readonly session: string | undefined; /** It took another's place, or another took its. */ readonly instant: boolean };

let state: Open = { session: undefined, instant: false };
let closedAt = Number.NEGATIVE_INFINITY;
/** The row pressed: its card stays away until the pointer has left it. */
let pressed: string | undefined;
let card: HTMLElement | undefined;
let from = { x: 0, y: 0 };
const readers = new Set<() => void>();
const timers = { open: 0, ahead: 0, close: 0, pause: 0 };

function stop(...names: readonly (keyof typeof timers)[]): void {
	for (const name of names) clearTimeout(timers[name]);
}

function set(session: string | undefined): void {
	stop("open", "ahead", "close", "pause");
	if (session === state.session) return;
	const warm = state.session !== undefined || performance.now() - closedAt < WARM;
	if (session === undefined) closedAt = performance.now();
	state = { session, instant: session !== undefined && warm };
	for (const read of readers) read();
}

export const closeCard = () => set(undefined);

function closeSoon(): void {
	stop("close");
	timers.close = window.setTimeout(() => {
		// Someone selecting text in it, or holding a press begun there, is still using it.
		const chosen = getSelection();
		if (card && ((chosen && !chosen.isCollapsed && card.contains(chosen.anchorNode)) || card.matches(":active"))) closeSoon();
		else closeCard();
	}, LEAVE);
}

/** Whether a move from `from` to (`x`, `y`) heads for the open card's near edge, 15 degrees to spare. */
function headsForCard(x: number, y: number): boolean {
	const box = card?.getBoundingClientRect();
	if (box === undefined || x <= from.x || x >= box.left) return false;
	const angle = (toX: number, toY: number) => Math.atan2(toY - from.y, toX - from.x);
	const spare = Math.PI / 12;
	const way = angle(x, y);
	return way > angle(box.left, box.top) - spare && way < angle(box.left, box.bottom) + spare;
}

/** A row's part: its handlers, and whether its card is open. `ahead` asks for what the card will show. */
export function useCardRow(session: string, ahead: () => void) {
	const now = useSyncExternalStore(
		useCallback((changed) => {
			readers.add(changed);
			return () => readers.delete(changed);
		}, []),
		() => state,
	);
	const wait = () => {
		stop("open", "ahead");
		timers.ahead = window.setTimeout(ahead, AHEAD);
		timers.open = window.setTimeout(() => set(session), REST);
	};
	const show = () => {
		ahead();
		set(session);
	};
	return {
		open: now.session === session,
		instant: now.instant,
		row: {
			onPointerMove: (event: PointerEvent) => {
				if (event.pointerType !== "mouse" || pressed === session) return;
				// Its buttons are for pressing, not for reading about the session.
				const onButton = event.target instanceof Element && event.target.closest("button, [role=menu]") !== null;
				const [x, y] = [event.clientX, event.clientY];
				const heads = headsForCard(x, y);
				const { movementX, movementY } = event;
				// A hand's tremor doesn't start the wait over.
				const moved = movementX ** 2 + movementY ** 2 >= 2;
				if (moved) from = { x, y };
				if (state.session === session) return stop("close", "pause");
				if (onButton) return stop("open", "ahead");
				if (state.session !== undefined || performance.now() - closedAt < WARM) {
					if (!heads) return show();
					stop("close", "pause");
					timers.pause = window.setTimeout(show, PAUSE);
					return;
				}
				if (moved) wait();
			},
			onPointerLeave: () => {
				pressed = undefined;
				stop("open", "ahead", "pause");
				if (state.session !== undefined) closeSoon();
			},
			onPointerDown: () => {
				pressed = session;
				closeCard();
			},
			onFocus: (event: FocusEvent) => {
				if (event.target.matches("[data-coding-row]:focus-visible")) wait();
			},
			onBlur: () => {
				stop("open", "ahead");
				if (state.session === session && !card?.matches(":hover")) closeCard();
			},
		},
		card: {
			ref: (element: HTMLElement | null) => {
				if (element) card = element;
			},
			onPointerEnter: () => stop("close", "pause", "open"),
			onPointerLeave: closeSoon,
		},
	};
}

// The rows move away under a still pointer: what is open belongs to none of them any more.
addEventListener("scroll", (event) => {
	if (!(card && event.target instanceof Node && card.contains(event.target))) closeCard();
}, { capture: true, passive: true });
