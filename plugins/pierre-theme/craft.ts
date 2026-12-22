// The craft pass, by Emil Kowalski's rules (emil-ui-review and the skills it defers to): one elevation system,
// numbers that don't jiggle, prose at a readable measure, hit areas you can't miss, a neutral focus. The fixes the
// other sheets share live here as tokens; the rest are page-wide rules.

/** The elevation tokens: stacked translucent shadows in light, flattened to a white ring in dark (emil-surfaces §2–3). */
function elevation(): string {
	// The ring is drawn inside the box (inset): a scroller or a neighbour never clips it, at the top of a rail or the
	// top edge of the composer. Depth around it stays outside.
	const light = `
	--jalco-elev: inset 0 0 0 1px rgb(0 0 0 / 0.07), 0 1px 3px rgb(0 0 0 / 0.05), 0 4px 10px -4px rgb(0 0 0 / 0.05);
	--jalco-elev-hover: inset 0 0 0 1px rgb(0 0 0 / 0.1), 0 1px 3px rgb(0 0 0 / 0.07), 0 4px 10px -4px rgb(0 0 0 / 0.08);
	--jalco-elev-float: inset 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 6px -2px rgb(0 0 0 / 0.08), 0 12px 32px -12px rgb(0 0 0 / 0.16);
	--jalco-elev-float-hover: inset 0 0 0 1px rgb(0 0 0 / 0.13), 0 2px 6px -2px rgb(0 0 0 / 0.08), 0 12px 32px -12px rgb(0 0 0 / 0.16);
	--jalco-elev-focus: inset 0 0 0 1px rgb(0 0 0 / 0.26), 0 2px 6px -2px rgb(0 0 0 / 0.08), 0 12px 32px -12px rgb(0 0 0 / 0.16);`;
	// Dark: a ring carries the edge; a floating panel keeps one soft ambient shadow so it separates from what scrolls
	// beneath it.
	const dark = `
	--jalco-elev: inset 0 0 0 1px rgb(255 255 255 / 0.08);
	--jalco-elev-hover: inset 0 0 0 1px rgb(255 255 255 / 0.13);
	--jalco-elev-float: inset 0 0 0 1px rgb(255 255 255 / 0.1), 0 16px 40px -16px rgb(0 0 0 / 0.7);
	--jalco-elev-float-hover: inset 0 0 0 1px rgb(255 255 255 / 0.15), 0 16px 40px -16px rgb(0 0 0 / 0.7);
	--jalco-elev-focus: inset 0 0 0 1px rgb(255 255 255 / 0.26), 0 16px 40px -16px rgb(0 0 0 / 0.7);`;
	return `
:root {${light}
}
:root[data-color-scheme="dark"] {${dark}
}
@media (prefers-color-scheme: dark) {
	:root:not([data-color-scheme]) {${dark}
	}
}`;
}

export function craftSheet(): string {
	return `${elevation()}

/* No faked weights or italics: a missing face fails visibly (emil-typography). */
:root {
	font-synthesis: none;
}

/* Numbers that change don't jiggle (emil-ui-polish §3): figures, times, counts, durations. */
[data-composer-figures],
[data-figure-value],
[data-coding-session-time],
[data-transcript-activity],
[data-jalco-fold],
[data-transcript] time,
[data-transcript-answer-foot] time {
	font-variant-numeric: tabular-nums;
}

/* Prose at a readable measure (60–75 characters) and wrapped with care; code, tables and cards keep the column. */
[data-transcript-markdown] :is(p, li, blockquote) {
	max-inline-size: 72ch;
	text-wrap: pretty;
}
[data-transcript-markdown] :is(h1, h2, h3, h4) {
	max-inline-size: 72ch;
	text-wrap: balance;
}

/* Small icon buttons reach 36px under the pointer without moving (emil-ui-polish §8): the answer's Copy and Quote, the
   line above the composer. Elanor's own hit-area pseudo-element, bled out. */
[data-transcript-answer-foot] [data-icon-button]::before,
[data-coding-here]::before {
	inset: -6px;
}

/* The focused pane's mark in the tab strip: neutral, as focus is. */
[data-pane-tab]::before {
	border-top-color: color-mix(in srgb, var(--semantic-color-text-primary) 55%, transparent) !important;
}
`;
}
