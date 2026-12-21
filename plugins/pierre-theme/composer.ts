// The composer, redone: a floating card holding the field and, in its bottom row, Attach at the start and at the end
// the model picker (logo, name, thinking bars) beside a round accent Send; below the card, outside it, a quiet line with
// where it works, the context, the cache and the cost.
//
// Pure CSS over the composer's stable data attributes (`data-composer`, `data-composer-field`, `data-composer-footer`,
// `data-composer-send`, `data-composer-figures`, ...), never its hashed class names. The panel is a grid; Elanor's field
// box, its controls' row stays whole, and the footer is dissolved (`display: contents`) so the footer's two halves (the
// pickers, the details) stand in rows of their own. The card itself is the panel's `::before`, a grid item over the first
// three rows only, so the fourth (the figures) stands below it. Colours are the semantic tokens, so it follows the
// scheme; in dark they are Pierre's.

/** Room at the card's sides, and Send's size: the pickers stand just before Send. */
const INSET = 8;
const SEND = 34;

/** The composer's stylesheet, for every scheme. */
export function composerSheet(): string {
	const card = "[data-composer]";
	const field = `${card} [data-composer-field]`;
	const footer = `${card} [data-composer-footer]`;
	return `
${card} {
	position: relative;
	isolation: isolate;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	grid-template-rows: auto auto auto auto;
	row-gap: 2px;
	padding: 0;
}

/* The card: behind the notices, the field and the bottom row. */
${card}::before {
	content: "";
	grid-row: 1 / 4;
	grid-column: 1;
	z-index: -1;
	background: color-mix(in oklab, var(--semantic-color-background-surface) 70%, var(--semantic-color-background-fill-secondary));
	border: 1px solid var(--semantic-color-border-edge);
	border-radius: 20px;
	box-shadow:
		inset 0 1px 0 0 color-mix(in srgb, var(--semantic-color-text-primary) 4%, transparent),
		0 2px 6px -2px rgb(0 0 0 / 0.35),
		0 16px 36px -16px rgb(0 0 0 / 0.55);
	transition: border-color 160ms ease-out;
}
${card}:focus-within::before {
	border-color: color-mix(in srgb, var(--semantic-color-text-primary) 16%, transparent);
}

/* The notices over the field. */
${card} > :not([data-composer-field]):not([data-composer-footer]):not([data-composer-below]) {
	grid-row: 1;
	grid-column: 1;
	margin: ${INSET}px ${INSET}px 0;
}

/* Elanor's field box goes: its prompt and its controls' row stand in the card. */
${field} {
	display: contents;
}
${field} > [role="presentation"] {
	grid-row: 2;
	grid-column: 1;
	margin: 10px ${INSET}px 4px;
}
/* A roomier field: two lines before it grows. */
${field} [data-message] {
	min-block-size: calc(2lh + 12px);
}
${field} [data-message] {
	padding-inline: 8px;
}
${field} [data-message][data-empty]:not([data-composing])::before {
	inset-inline: 8px;
}

/* The bottom row: the controls (Attach at the start, Send at the end), the pickers just before Send. */
${field} > :last-child {
	grid-row: 3;
	grid-column: 1;
	align-self: center;
	margin: 0 ${INSET}px ${INSET}px;
	pointer-events: none;
}
${field} > :last-child > * {
	pointer-events: auto;
}
/* Attach beside Send at the end (T3's order: pickers start, Attach and Send end). */
${card} [data-composer-attach] {
	margin-inline-end: 0;
}

/*
 * The footer's halves: the pickers into the card's bottom row, the details (where it works, the figures) below the
 * card. A footer with no details (the start screen's) holds the pickers alone: it moves whole.
 */
${footer}:has([data-composer-figures], [data-sessions-location]) {
	display: contents;
}
${footer}:not(:has([data-composer-figures], [data-sessions-location])),
${footer}:has([data-composer-figures], [data-sessions-location]) > :first-child {
	grid-row: 3;
	grid-column: 1;
	justify-self: start;
	align-self: center;
	z-index: 1;
	display: flex;
	align-items: center;
	gap: 2px;
	min-inline-size: 0;
	max-inline-size: calc(100% - ${INSET * 2 + SEND * 2 + 24}px);
	margin: 0 0 ${INSET}px ${INSET}px;
	padding: 0;
}
${footer}:has([data-composer-figures], [data-sessions-location]) > :last-child {
	grid-row: 4;
	grid-column: 1;
	justify-self: end;
	display: flex;
	align-items: center;
	gap: 4px;
	min-inline-size: 0;
	margin: 2px ${INSET}px 0;
	opacity: 0.7;
	transition: opacity 160ms ease-out;
}
${card}:hover [data-composer-footer] > :last-child,
${card}:focus-within [data-composer-footer] > :last-child {
	opacity: 1;
}

/* The pickers read as one control: model, then the thinking bars, one pill on hover. */
${footer} [data-providers-model-trigger],
${footer} [data-providers-thinking] {
	border-radius: 999px;
}
${footer} [data-providers-model-trigger],
${footer} [data-providers-thinking] {
	gap: 6px;
	padding-inline: 8px 6px;
	color: var(--semantic-color-text-primary);
}
${footer} [data-providers-model-trigger]::after,
${footer} [data-providers-thinking]::after {
	content: "";
	position: static;
	inset: auto;
	display: inline-block;
	flex: none;
	inline-size: 12px;
	block-size: 12px;
	background-color: var(--semantic-color-text-secondary);
	mask: url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>')}") center / contain no-repeat;
}

/* Attach and Stop: round, quiet. */
${card} [data-composer-attach],
${card} [data-composer-stop] {
	border-radius: 999px;
}

/* Send: a round accent button, dim until there is something to send. */
${card} [data-composer-send] {
	inline-size: ${SEND}px;
	block-size: ${SEND}px;
	border-radius: 999px;
	background: var(--semantic-color-background-fill-primary);
	color: var(--semantic-color-text-on-primary-fill);
	border: 0;
	transition: background-color 140ms ease-out, transform 120ms ease-out;
}
${card} [data-composer-send] svg {
	color: inherit;
}
@media (hover: hover) {
	${card} [data-composer-send]:not(:disabled):hover {
		background: var(--semantic-color-background-fill-primary-hover);
	}
}
${card} [data-composer-send]:not(:disabled):active {
	transform: scale(0.94);
	background: var(--semantic-color-background-fill-primary-active);
}
${card} [data-composer-send]:disabled {
	background: var(--semantic-color-background-fill-secondary-hover);
	color: var(--semantic-color-text-secondary);
	opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
	${card}::before,
	${card} [data-composer-send],
	${footer} > :last-child {
		transition: none;
	}
}
`;
}
