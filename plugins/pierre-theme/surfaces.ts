// The rest of the page in the composer's direction (T3's): rounder corners everywhere, soft message bubbles, cards that
// match the composer, run lines as quiet pills, a calmer sidebar and title bar. CSS over stable data attributes
// (`data-transcript-user`, `data-things-shown`, `data-transcript-activity`, `data-coding-*`, `data-pane-tab`,
// `data-account`), never hashed class names; colours are the semantic tokens, so both schemes follow.

/** A hammer, for the settled run lines ("Ran 3 scripts · 7 steps"): T3's "Used 2 tools". */
const HAMMER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 12-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15 22 10.6"/><path d="m20.9 11.7-1.3-1.3c-.4-.4-.6-.9-.6-1.4V7.9L16.7 5.6A6 6 0 0 0 12.5 4H9l.9.8A6.2 6.2 0 0 1 12 9.4v1.4l2 2h1.2c.5 0 1 .2 1.4.6l1.3 1.3"/></svg>`;

/** The Pi mark in its tile, as Rex's session rows lead with it. */
const PI_TILE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" rx="4" fill="#e6e6e6"/><g fill="#0a0a0a"><rect x="4" y="4" width="6" height="2"/><rect x="8" y="6" width="2" height="2"/><rect x="4" y="6" width="2" height="6"/><rect x="6" y="8" width="2" height="2"/><rect x="10" y="8" width="2" height="4"/></g></svg>`;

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

/* ---- The sidebar, as Rex's: every row one shape (icon, then label on one keyline), New and Search plain rows,
   sessions led by the Pi mark in its tile, the shown one a soft pill; no divider, the main area a raised panel. ---- */
[data-coding-sidebar] {
	border-inline-end: 0;
}
[data-coding-splitter] {
	background: transparent !important;
}
[data-coding-rail] [data-coding-rail-actions] {
	gap: 2px;
	padding-block: 8px 10px;
}
[data-coding-rail] [data-coding-new],
[data-coding-rail] [data-command-menu-button] {
	border-radius: 10px;
	background: transparent;
	box-shadow: none;
	color: var(--semantic-color-text-primary);
}
[data-coding-rail] [data-command-menu-button] {
	color: var(--semantic-color-text-secondary);
}
/* New and its More (⋯) are one row: the row takes the one highlight, its two buttons none of their own. */
[data-coding-rail] [data-coding-rail-actions] > :has(> [data-coding-new]) {
	border-radius: 10px;
	transition: background-color 120ms ease-out;
}
[data-coding-rail] [data-coding-new],
[data-coding-rail] [data-coding-new-more] {
	background: transparent !important;
	box-shadow: none !important;
}
[data-coding-rail] [data-coding-new-more] {
	color: var(--semantic-color-text-secondary);
}
@media (hover: hover) {
	[data-coding-rail] [data-coding-rail-actions] > :has(> [data-coding-new]):hover,
	[data-coding-rail] [data-command-menu-button]:hover {
		background: var(--semantic-color-background-fill-ghost-neutral-hover);
	}
	[data-coding-rail] [data-coding-new-more]:hover {
		color: var(--semantic-color-text-primary);
	}
}
[data-coding-rail] [data-coding-item] > :first-child,
[data-coding-rail] [data-coding-archive] > :first-child {
	border-radius: 10px;
	transition: background-color 120ms ease-out;
}
/* The shown session: a soft pill with a hairline, as Rex's selection. */
[data-coding-rail] [data-coding-item] > :first-child:has([aria-current="page"]) {
	background: var(--semantic-color-background-fill-secondary-hover);
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--semantic-color-text-primary) 6%, transparent);
}
/* Sessions lead with the Pi mark in its tile, so their names stand where New's, Search's and Archive's do. */
[data-coding-rail] [data-coding-item-of="session"] [data-coding-row] {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-inline-size: 0;
}
[data-coding-rail] [data-coding-item-of="session"] [data-coding-row]::before {
	content: "";
	flex: none;
	inline-size: 20px;
	block-size: 16px;
	background: center / 16px 16px no-repeat url("data:image/svg+xml,${encodeURIComponent(PI_TILE)}");
}
[data-coding-rail] [data-coding-item-of="session"] [data-coding-row]:not([aria-current="page"])::before {
	opacity: 0.75;
}
[data-coding-rail] [data-coding-session-time] {
	color: var(--semantic-color-text-secondary);
	opacity: 0.7;
	font-variant-numeric: tabular-nums;
}
[data-coding-rail-foot] {
	border-block-start: 0 !important;
}
/* The main area: a raised panel inset from the window, as Rex's pane. */
/* From a tablet up; a phone's screen (one Duo screen too) has no room to inset: there it runs to the edges. */
@media (width >= 48rem) {
	[data-coding-area],
	:has(> [data-coding-hosted]) {
		margin: 6px 6px 6px 0;
		border-radius: 12px;
		overflow: hidden;
		/* Inside the panel the page's ground is the panel's: what paints the canvas (the transcript's edge, the dock) matches. */
		--semantic-color-background-canvas: var(--semantic-color-background-surface);
		background: var(--semantic-color-background-canvas);
		box-shadow: var(--jalco-elev);
	}
	/* Share stands on its tab row (share.tsx), whose tabs end before it. */
	[data-coding-area]:has(> [data-pierre-share]) {
		position: relative;
	}
	[data-coding-area]:has(> [data-pierre-share]) [data-pane-tabs] {
		padding-inline-end: 64px;
	}
	/* A page that isn't a session (Command's board, Settings) starts below the window's title row, a session in it: the
	   panel goes up over the row as a session's does, its content staying put, so its edge is one place on every page. */
	:has(> [data-coding-hosted]) {
		margin-block-start: calc(6px - var(--title-row-block-size, 0px));
		padding-block-start: calc(16px + var(--title-row-block-size, 0px));
	}
}
[data-coding-area] [data-pane-tabs] {
	background: transparent !important;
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
/* On a phone the account is its initial, already in a circle: no chip around it. */
@media (width < 48rem) {
	[data-account] {
		padding-inline: 0;
		background: transparent;
		box-shadow: none;
	}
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
