// The composer, redone: a floating card holding the field and, in its bottom row, Attach at the start and at the end
// the model picker (logo, name, thinking bars) beside a round accent Send; below the card, outside it, a quiet line with
// where it works, the context, the cache and the cost.
//
// Pure CSS over the composer's stable data attributes (`data-composer`, `data-composer-field`, `data-composer-footer`,
// `data-composer-send`, `data-composer-figures`, ...), never its hashed class names. The panel is a grid; Elanor's field
// box, its controls' row stays whole, and the footer is the line below the card, its pickers lifted into the card's bottom
// row. The card itself is the panel's `::before`, a grid item over the first
// three rows only, so the fourth (the figures) stands below it. Colours are the semantic tokens, so it follows the
// scheme; in dark they are Pierre's.

/** Room at the card's sides, and Send's size: the pickers stand just before Send. */
const INSET = 8;
const SEND = 32;

/**
 * A press on the card's own ground (its margins, the row beside Attach) focuses the field, its caret at the end. Elanor's
 * field box does that for itself, but here it has no box of its own.
 */
export const COMPOSER_SCRIPT = `addEventListener("mousedown", (event) => {
	if (event.button !== 0 || !(event.target instanceof Element)) return;
	const card = event.target.closest("[data-composer]");
	const field = card?.querySelector("[data-message]");
	if (!field || event.target.closest("[data-message], [data-composer-footer], [data-composer-below], button, a, input, select, [role=button], [data-ui]")) return;
	if (event.target !== card && !event.target.closest("[data-composer-field]")) return;
	event.preventDefault();
	field.focus();
	const chosen = getSelection();
	chosen.selectAllChildren(field);
	chosen.collapseToEnd();
});`;

/** The composer's stylesheet, for every scheme. */
export function composerSheet(): string {
	const card = "[data-composer]";
	const field = `${card} [data-composer-field]`;
	const footer = `${card} [data-composer-footer]`;
	const pickers = ":has([data-providers-picker])";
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
	/* Concentric with Send: 8px inset + Send's 16px radius (emil-surfaces §1). */
	border-radius: ${INSET + SEND / 2}px;
	box-shadow: var(--jalco-elev-float);
	transition: box-shadow 150ms ease-out;
}
@media (hover: hover) {
	${card}:hover::before {
		box-shadow: var(--jalco-elev-float-hover);
	}
}
${card}:has([data-message]:focus)::before {
	box-shadow: var(--jalco-elev-focus);
}
/* The whole card is the field: a press anywhere that isn't a control writes in it. */
${card} {
	cursor: text;
}
${card} [data-composer-footer] {
	cursor: default;
}
${field} [data-message] {
	cursor: text;
	-webkit-user-select: text;
	user-select: text;
}
${field} [data-message]:not([data-chip-armed]) {
	caret-color: var(--semantic-color-background-fill-primary);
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
 * The footer is the quiet line below the card: what plugins add at its start (a pull request), where it works and the
 * figures at its end. The pickers stand up out of it, into the card's bottom row: placed from the footer's own top edge,
 * and found by what they hold, never by their place among the footer's parts, which any plugin may add to. A footer with
 * no details (the start screen's) holds the pickers alone: it moves whole.
 */
${footer} {
	grid-row: 4;
	grid-column: 1;
	position: relative;
	z-index: 1;
	display: flex;
	flex-wrap: nowrap;
	align-items: center;
	gap: 4px;
	min-inline-size: 0;
	min-block-size: 24px;
	margin: 2px ${INSET}px 0;
	padding: 0;
	overflow: visible;
}
${footer} > :not(${pickers}) {
	opacity: 0.7;
	transition: opacity 160ms ease-out;
}
${card}:is(:hover, :focus-within) [data-composer-footer] > :not(${pickers}) {
	opacity: 1;
}
${footer} > :has([data-composer-figures], [data-sessions-location]) {
	display: flex;
	align-items: center;
	gap: 4px;
	min-inline-size: 0;
	margin-inline-start: auto;
}
${footer} > ${pickers} {
	position: absolute;
	inset-inline-start: 0;
	inset-block-end: calc(100% + ${INSET + 4}px);
	display: flex;
	align-items: center;
	gap: 2px;
	block-size: ${SEND}px;
	min-inline-size: 0;
	max-inline-size: calc(100% - ${SEND * 2 + 16}px);
}
${footer}:not(:has([data-composer-figures], [data-sessions-location])) {
	grid-row: 3;
	justify-self: start;
	align-self: center;
	max-inline-size: calc(100% - ${INSET * 2 + SEND * 2 + 24}px);
	margin: 0 0 ${INSET}px ${INSET}px;
}
${footer}:not(:has([data-composer-figures], [data-sessions-location])) > ${pickers} {
	position: static;
	max-inline-size: 100%;
}

/* The pickers read as one control: model, then the thinking bars, one pill on hover. */
${footer} [data-providers-model-trigger],
${footer} [data-providers-thinking] {
	border-radius: 999px;
	min-block-size: 28px;
	transition: background-color 120ms ease-out, transform 120ms ease-out;
}
${footer} [data-providers-picker]:active {
	transform: scale(0.97);
}
${footer} [data-providers-picker][aria-expanded="true"] {
	background: var(--semantic-color-background-fill-ghost-neutral-hover);
}
@media (hover: hover) {
	${footer} [data-providers-picker]:hover {
		background: var(--semantic-color-background-fill-ghost-neutral-hover);
	}
}
@media (pointer: coarse) {
	${footer} [data-providers-picker] { min-block-size: ${SEND}px; }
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

/* Attach: round, quiet. Stop: Send's own shape in its place, neutral, so a working chat's one button is easy to hit. */
${card} [data-composer-attach],
${card} [data-composer-stop] {
	inline-size: ${SEND}px;
	block-size: ${SEND}px;
	border-radius: 999px;
	transition: background-color 120ms ease-out, transform 120ms ease-out;
}
${card} [data-composer-stop] {
	background: var(--semantic-color-text-primary);
	color: var(--semantic-color-background-surface);
}
${card} [data-composer-stop] svg {
	color: inherit;
	fill: currentColor;
}
${card} :is([data-composer-attach], [data-composer-stop]):active {
	transform: scale(0.95);
}
@media (hover: hover) {
	${card} [data-composer-attach]:hover {
		background: var(--semantic-color-background-fill-ghost-neutral-hover);
	}
	${card} [data-composer-stop]:hover {
		background: color-mix(in srgb, var(--semantic-color-text-primary) 85%, transparent);
	}
}

/* Send: a round accent button, dim until there is something to send. */
${card} [data-composer-send] {
	inline-size: ${SEND}px;
	block-size: ${SEND}px;
	border-radius: 999px;
	background: var(--semantic-color-background-fill-primary);
	color: var(--semantic-color-text-on-primary-fill);
	border: 0;
	transition: background-color 150ms ease-out, transform 150ms ease-out;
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
	transform: scale(0.97);
	background: var(--semantic-color-background-fill-primary-active);
}
${card} [data-composer-send]:disabled {
	background: var(--semantic-color-background-fill-secondary-hover);
	color: var(--semantic-color-text-secondary);
	opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
	${card}::before,
	${card} :is([data-composer-send], [data-composer-attach], [data-composer-stop]),
	${footer} [data-providers-picker],
	${footer} > * {
		transition: none;
	}
}
`;
}
