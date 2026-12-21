// The rest of the page in the composer's direction (T3's): rounder corners everywhere, soft message bubbles, cards that
// match the composer, run lines as quiet pills, a calmer sidebar and title bar. CSS over stable data attributes
// (`data-transcript-user`, `data-things-shown`, `data-transcript-activity`, `data-coding-*`, `data-pane-tab`,
// `data-account`), never hashed class names; colours are the semantic tokens, so both schemes follow.

/** A hammer, for the settled run lines ("Ran 3 scripts · 7 steps"): T3's "Used 2 tools". */
const HAMMER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 12-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15 22 10.6"/><path d="m20.9 11.7-1.3-1.3c-.4-.4-.6-.9-.6-1.4V7.9L16.7 5.6A6 6 0 0 0 12.5 4H9l.9.8A6.2 6.2 0 0 1 12 9.4v1.4l2 2h1.2c.5 0 1 .2 1.4.6l1.3 1.3"/></svg>`;

const mask = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** The surface of raised things (the composer's, the cards'). */
const RAISED = "color-mix(in oklab, var(--semantic-color-background-surface) 70%, var(--semantic-color-background-fill-secondary))";

export function surfacesSheet(): string {
	return `
/* Rounder corners for everything drawn with Elanor's radii (buttons, chips, fields, menus, cards). */
:root {
	--semantic-dimension-radius-small: 6px;
	--semantic-dimension-radius-medium: 10px;
	--semantic-dimension-radius-large: 16px;
}

/* ---- Your messages: a soft bubble, the time tucked into its corner. ---- */
[data-transcript-user] > :first-child {
	padding: 10px 14px;
	box-shadow: var(--jalco-elev);
	border-radius: 18px;
	background: ${RAISED};
}
[data-transcript-user] time {
	color: var(--semantic-color-text-secondary);
	opacity: 0.8;
}

/* ---- Things shown in the transcript (a widget, a document, plugin changes): cards like the composer. ---- */
[data-transcript] article[data-status] {
	padding-block: 10px;
	padding-inline: 14px 10px;
}
[data-transcript] article[data-status],
[data-transcript] [data-reveal-border] {
	border: 0;
	border-radius: 14px;
	background: ${RAISED};
	box-shadow: var(--jalco-elev);
	transition: box-shadow 150ms ease-out;
}
@media (hover: hover) {
	[data-transcript] article[data-status]:hover,
	[data-transcript] [data-reveal-border]:hover {
		box-shadow: var(--jalco-elev-hover);
	}
}

/* ---- Run lines: a quiet pill on hover; a settled one leads with a hammer ("Used 2 tools"). ---- */
[data-transcript-activity] {
	position: relative;
}
/* Its hover is the line's own (Pi Roam's ::before): rounder, no second fill of ours. */
[data-transcript-activity]::before {
	border-radius: 8px;
}
/* A settled line's ::before is its hammer, so its hover is a fill of its own. */
@media (hover: hover) {
	[data-transcript-activity][data-value="done"]:hover {
		background: var(--semantic-color-background-fill-ghost-neutral-hover);
		border-radius: 8px;
	}
}
[data-transcript-activity][data-value="done"] {
	padding-inline-start: 22px;
}
[data-transcript-activity][data-value="done"]::before {
	content: "";
	position: absolute;
	inset-inline-start: 0;
	inset-block-start: 50%;
	inline-size: 14px;
	block-size: 14px;
	translate: 0 -50%;
	background-color: var(--semantic-color-text-secondary);
	mask: ${mask(HAMMER)} center / contain no-repeat;
}

/* ---- The sidebar: rounder rows, a filled New, quieter times. ---- */
/* Room above New, so it never sits against the window's top edge or the desktop app's bar. */
[data-coding-rail] [data-coding-rail-actions] {
	padding-block-start: 6px;
}
[data-coding-rail] [data-coding-new] {
	box-shadow: var(--jalco-elev);
	border-radius: 10px;
	background: ${RAISED};
}
@media (hover: hover) {
	[data-coding-rail] [data-coding-new]:hover {
		background: var(--semantic-color-background-fill-secondary-hover);
	}
}
[data-coding-rail] [data-coding-item] > :first-child,
[data-coding-rail] [data-coding-row] {
	border-radius: 10px;
}
[data-coding-rail] [data-coding-session-time] {
	color: var(--semantic-color-text-secondary);
	opacity: 0.7;
	font-variant-numeric: tabular-nums;
}

/* ---- The title bar and tabs: one ground, a pill for the shown tab, your name as a quiet chip. ---- */
[data-pane-tabs] {
	background: var(--semantic-color-background-canvas);
}
[data-pane-tab] {
	border-radius: 8px;
}
[data-pane-tab][data-active] {
	background: var(--semantic-color-background-fill-secondary);
}
/* One pane alone: nothing to tell apart, so no focused-pane mark and no filled tab. */
[data-pane-tabs][data-pane-solo] [data-pane-tab]::before {
	opacity: 0;
}
[data-pane-tabs][data-pane-solo] [data-pane-tab][data-active] {
	background: transparent;
}

/* Jump to the newest: a round raised button, as the composer's. */
[data-transcript-to-end] [data-icon-button] {
	border-radius: 999px !important;
	background: ${RAISED} !important;
	box-shadow: var(--jalco-elev-float);
}
[data-account] {
	padding-inline: 10px;
	box-shadow: var(--jalco-elev);
	border-radius: 999px;
	color: var(--semantic-color-text-primary);
	background: ${RAISED};
}
[data-account]:hover {
	background: var(--semantic-color-background-fill-secondary-hover);
}

@media (prefers-reduced-motion: reduce) {
	[data-transcript] article[data-status] {
		transition: none;
	}
}
`;
}
