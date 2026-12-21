// The composer, redone: one floating card holding the field, and below it in the same card one row with Attach at the
// start, the model, thinking and figures in the middle and a round accent Send at the end. Pure CSS over the
// composer's stable data attributes (`data-composer`, `data-composer-field`, `data-composer-footer`,
// `data-composer-send`, ...), never its hashed class names: Elanor's field box is dissolved (`display: contents`) so its
// parts stand in the card's grid, and the footer shares the controls' row. Colours are the semantic tokens, so it
// follows the scheme; in dark they are Pierre's.

/** The composer's stylesheet, for every scheme. */
export function composerSheet(): string {
	const card = "[data-composer]";
	const field = `${card} [data-composer-field]`;
	return `
${card} {
	position: relative;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	grid-template-rows: auto auto auto;
	row-gap: 2px;
	padding: 6px 8px 8px;
	background: color-mix(in oklab, var(--semantic-color-background-surface) 70%, var(--semantic-color-background-fill-secondary));
	border: 1px solid var(--semantic-color-border-edge);
	border-radius: 18px;
	box-shadow:
		inset 0 1px 0 0 color-mix(in srgb, var(--semantic-color-text-primary) 4%, transparent),
		0 2px 6px -2px rgb(0 0 0 / 0.35),
		0 16px 36px -16px rgb(0 0 0 / 0.55);
	transition: border-color 160ms ease-out, box-shadow 160ms ease-out;
}
${card}:focus-within {
	border-color: color-mix(in srgb, var(--semantic-color-text-primary) 16%, transparent);
}
${card} > :first-child:not([data-composer-field]):not([data-composer-footer]) {
	grid-row: 1;
	padding-inline: 4px;
}

/* Elanor's field box goes: its prompt, controls and value stand in the card. */
${field} {
	display: contents;
}
${field} > [role="presentation"] {
	grid-row: 2;
	margin-inline: 0;
}
${field} [data-message] {
	padding-inline: 8px;
}
${field} [data-message][data-empty]:not([data-composing])::before {
	inset-inline: 8px;
}

/* The bottom row: the controls (Attach at the start, Send at the end) with the footer between them. */
${field} > :last-child {
	grid-row: 3;
	grid-column: 1;
	align-self: center;
	pointer-events: none;
}
${field} > :last-child > * {
	pointer-events: auto;
}
${card} [data-composer-attach] {
	margin-inline-end: auto;
}
${card} [data-composer-footer] {
	grid-row: 3;
	grid-column: 1;
	align-self: center;
	z-index: 1;
	min-inline-size: 0;
	margin: 0;
	padding-inline: 34px 46px;
	pointer-events: none;
}
${card} [data-composer-footer] > * {
	pointer-events: auto;
}
${card} [data-composer-figures] {
	opacity: 0.75;
	transition: opacity 160ms ease-out;
}
${card}:hover [data-composer-figures],
${card}:focus-within [data-composer-figures] {
	opacity: 1;
}

/* Attach and Stop: round, quiet. */
${card} [data-composer-attach],
${card} [data-composer-stop] {
	border-radius: 999px;
}

/* Send: a round accent button, dim until there is something to send. */
${card} [data-composer-send] {
	inline-size: 32px;
	block-size: 32px;
	border-radius: 999px;
	background: var(--semantic-color-background-fill-primary);
	color: var(--semantic-color-text-on-primary-fill);
	border: 0;
	transition: background-color 140ms ease-out, transform 120ms ease-out, opacity 140ms ease-out;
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

/* A narrow composer (a phone): the footer's row gets the room it can. */
@container composer (inline-size <= 30rem) {
	${card} [data-composer-footer] {
		padding-inline: 36px 40px;
	}
}

@media (prefers-reduced-motion: reduce) {
	${card},
	${card} [data-composer-send],
	${card} [data-composer-figures] {
		transition: none;
	}
}
`;
}
