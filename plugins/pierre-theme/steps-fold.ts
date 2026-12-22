// Runs that fold open in place, as in T3 ("Used 5 tools" ▸): with the transcript at "Every step" (each call and each
// thought a row of its own), a page script groups each run of step and thought rows under one line of its own that
// folds them away; a press opens them where they are, another folds them again. A finished run starts folded, the run
// going on now stays open, and a run you opened or closed stays that way while the page is open.
//
// Pi Roam has no hook for this (its run line opens the Steps pane): the rows are told apart by their `data-row-key`
// (`s:` a step, `th:` a thought, `act:` the line of the run going on), and the fold line is the script's own element
// placed before a run's first row. Without "Every step" there are no such rows, and the script does nothing.

/** The page script. */
export const STEPS_FOLD_SCRIPT = `(() => {
	const FOLD = "data-jalco-fold";
	const HIDDEN = "data-jalco-folded";
	const INSIDE = "data-jalco-in";
	const chosen = new Map();
	const keyOf = (row) => row.getAttribute("data-row-key") || "";
	const isStep = (row) => /^(s|th):/.test(keyOf(row));
	const isUser = (row) => row.querySelector("[data-transcript-user]") !== null;
	const isLive = (row) => /^act:/.test(keyOf(row)) || row.querySelector("[data-active]") !== null;
	const CLOSE = "data-jalco-close";
	// What a step did, from its tool: the verb and the noun it counts.
	const NOUNS = { codemode: ["ran", "script", "scripts"], bash: ["ran", "command", "commands"], read: ["read", "file", "files"], write: ["wrote", "file", "files"], edit: ["edited", "file", "files"] };
	const callOf = (row) => row.querySelector("[data-transcript-step-row]");
	const statusOf = (row) => callOf(row)?.dataset.status;
	const failed = (row) => /^(error|interrupted)$/.test(statusOf(row));
	// The row's own words: what it did, to what (code: a command or a pattern), and how it failed.
	const wordsOf = (row) => {
		const said = { word: "", target: "", code: false, failure: "" };
		for (const part of callOf(row)?.querySelector("[data-semantic]")?.children ?? []) {
			if (part.matches("bdi, code")) {
				said.target = part.textContent.trim();
				said.code = part.matches("code");
			} else if (part.matches("[data-semantic=negative]")) said.failure = part.textContent.replace(/^, /, "");
			else if (part.matches("span:not(:has(span))")) said.word = (said.word + " " + part.textContent).trim();
		}
		return said;
	};
	const upper = (text) => text && text[0].toUpperCase() + text.slice(1);
	const line = (rows, live) => {
		const steps = rows.filter(callOf);
		const waits = steps.some((row) => statusOf(row) === "parked");
		if (steps.length === 0) return { word: live ? "Working…" : "Thought", target: "", end: "", tone: "" };
		const bad = steps.filter(failed);
		const one = live ? steps.findLast((row) => /^(running|pending|parked)$/.test(statusOf(row))) : steps.length === 1 ? steps[0] : undefined;
		const end = waits ? "Waiting" : bad.length === 0 ? (steps.length === 1 ? "" : steps.length + " steps") : steps.length === 1 ? wordsOf(bad[0]).failure || "Failed" : bad.length + " failed";
		const tone = waits ? "waiting" : bad.length > 0 ? "failed" : "";
		if (one) {
			const { word, target } = wordsOf(one);
			return { word: upper(word), target, end, tone };
		}
		if (live) return { word: "Working…", target: "", end, tone };
		const verbs = new Map();
		const targets = new Set();
		let other = 0;
		for (const row of steps) {
			const noun = NOUNS[callOf(row).dataset.transcriptStepRow];
			// Files only: a command may hold what its reader wouldn't want on a closed line.
			const { target, code } = wordsOf(row);
			if (target && !code) targets.add(target);
			if (!noun) {
				other++;
				continue;
			}
			const counts = verbs.get(noun[0]) ?? new Map();
			counts.set(noun, (counts.get(noun) ?? 0) + 1);
			verbs.set(noun[0], counts);
		}
		const parts = [...verbs].map(([verb, counts]) => verb + " " + [...counts].map(([noun, count]) => (count === 1 ? "a " + noun[1] : count + " " + noun[2])).join(" and "));
		if (other > 0) parts.push("used " + (other === 1 ? "a tool" : other + " tools"));
		return { word: upper(parts.join(", ")), target: [...targets].join(", "), end, tone };
	};
	const write = (el, text) => {
		if (el.textContent !== text) el.textContent = text;
	};
	// A line under a line stands closer than two turns do, whichever plugin drew it.
	const close = (list) => {
		let after = false;
		for (const row of list.children) {
			if (row.hasAttribute(HIDDEN) || row.querySelector("[data-folded]") || (row.hasAttribute(INSIDE) && !callOf(row))) continue;
			const is = row.hasAttribute(FOLD) || row.querySelector("[data-agent-line], [data-transcript-step-row], [data-transcript-activity]") !== null;
			row.toggleAttribute(CLOSE, is && after);
			after = is;
		}
	};
	const pass = () => {
		const keep = new Set();
		for (const list of new Set([...document.querySelectorAll("[data-row-key]")].map((r) => r.parentElement))) {
			const rows = [...list.children].filter((el) => el.hasAttribute("data-row-key"));
			// Turns: the rows between two of your messages.
			const turns = [[]];
			for (const row of rows) {
				if (isUser(row)) turns.push([]);
				else turns[turns.length - 1].push(row);
			}
			for (const turn of turns) {
				const steps = turn.filter(isStep);
				if (steps.length === 0) continue;
				const key = keyOf(steps[0]);
				keep.add(key);
				const live = turn.some(isLive);
				const open = chosen.get(key) === true;
				let fold = steps[0].previousElementSibling;
				if (!fold || fold.getAttribute(FOLD) !== key) {
					// A row of the list's own look (its class: the column's padding), holding the fold's button.
					fold = document.createElement("div");
					fold.className = steps[0].className;
					fold.setAttribute(FOLD, key);
					const button = document.createElement("button");
					button.type = "button";
					for (const part of ["word", "target", "end"]) {
						const span = document.createElement("span");
						span.dataset.part = part;
						// The space keeps the parts apart where the line is read aloud.
						button.append(span, " ");
					}
					button.addEventListener("click", () => {
						chosen.set(fold.getAttribute(FOLD), button.getAttribute("aria-expanded") !== "true");
						pass();
					});
					fold.append(button);
					list.insertBefore(fold, steps[0]);
				}
				const button = fold.firstElementChild;
				const said = line(steps, live && !open);
				for (const span of button.children) write(span, said[span.dataset.part]);
				button.dataset.tone = said.tone;
				button.setAttribute("aria-expanded", String(open));
				if (live) fold.setAttribute("data-live", "");
				else fold.removeAttribute("data-live");
				for (const row of steps) {
					if (open) {
						row.removeAttribute(HIDDEN);
						row.setAttribute(INSIDE, "");
					} else {
						row.setAttribute(HIDDEN, "");
						row.removeAttribute(INSIDE);
					}
				}
			}
			for (const row of rows) if (!isStep(row)) row.removeAttribute(HIDDEN), row.removeAttribute(INSIDE);
			close(list);
		}
		for (const fold of document.querySelectorAll("[" + FOLD + "]")) {
			const next = fold.nextElementSibling;
			if (!keep.has(fold.getAttribute(FOLD)) || !next || keyOf(next) !== fold.getAttribute(FOLD)) fold.remove();
		}
	};
	let queued = false;
	const later = () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			pass();
		});
	};
	const start = () => {
		pass();
		new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
	};
	if (document.body) start();
	else document.addEventListener("DOMContentLoaded", start, { once: true });
})();`;

const HAMMER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 12-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15 22 10.6"/><path d="m20.9 11.7-1.3-1.3c-.4-.4-.6-.9-.6-1.4V7.9L16.7 5.6A6 6 0 0 0 12.5 4H9l.9.8A6.2 6.2 0 0 1 12 9.4v1.4l2 2h1.2c.5 0 1 .2 1.4.6l1.3 1.3"/></svg>`;
const CHEVRON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** Pi Roam's own lines: a call's, a run's and a thought's, and the words in one (its icon, what it did, to what). */
const LINE = ":is([data-transcript-step-row], [data-transcript-activity], [data-transcript-thought-row])";
const WORDS = `${LINE} > span > span > [data-semantic]`;
const TARGET = "color-mix(in oklab, var(--semantic-color-text-primary) 80%, transparent)";

/**
 * The fold line, the folded rows, and Pi Roam's own lines in the shape of a message between agents (agent-messages'
 * `Line`): 32px high (44 for a finger), a 14px icon, 8px, what it did, to what, then the end and the chevron.
 */
export function stepsFoldSheet(): string {
	return `
[data-row-key][data-jalco-folded] {
	display: none !important;
}
[data-jalco-close] {
	padding-block-start: 0 !important;
}
[data-jalco-fold] > button {
	display: flex;
	align-items: center;
	gap: 8px;
	inline-size: 100%;
	min-block-size: 32px;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: none;
	color: var(--semantic-color-text-secondary);
	font: var(--semantic-typography-ui-secondary);
	text-align: start;
	cursor: pointer;
}
[data-jalco-fold] > button::before,
[data-jalco-fold] > button::after {
	content: "";
	flex: none;
	inline-size: 14px;
	block-size: 14px;
	background-color: currentColor;
	mask-position: center;
	mask-size: contain;
	mask-repeat: no-repeat;
}
[data-jalco-fold] > button::before {
	mask-image: ${url(HAMMER)};
}
[data-jalco-fold] > button::after {
	mask-image: ${url(CHEVRON)};
	opacity: 0.5;
	transition: rotate 150ms ease-out, opacity 150ms ease-out;
}
[data-jalco-fold] > button[aria-expanded="true"]::after {
	rotate: 90deg;
	opacity: 1;
}
[data-jalco-fold] > button > span {
	min-inline-size: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
[data-jalco-fold] [data-part="target"] {
	flex: 1 1 0;
	color: ${TARGET};
}
[data-jalco-fold] [data-part="end"] {
	flex: none;
	font: var(--semantic-typography-ui-tertiary);
}
[data-jalco-fold] [data-part="end"]:empty {
	display: none;
}
[data-jalco-fold] [data-tone="failed"] [data-part="end"] {
	color: var(--semantic-color-text-negative);
}
[data-jalco-fold] [data-tone="waiting"] [data-part="end"] {
	color: var(--semantic-color-text-warning);
}
/* The run going on: its newest step on the line, the hammer pulsing. */
[data-jalco-fold][data-live] > button {
	color: var(--semantic-color-text-primary);
}
[data-jalco-fold][data-live] > button::before {
	animation: jalco-fold-pulse 1.2s ease-in-out infinite;
}
@keyframes jalco-fold-pulse {
	50% {
		opacity: 0.35;
	}
}

/* Pi Roam's lines. Their sizes come from these tokens, so the line, its words and its icons all follow. */
${LINE} {
	--semantic-dimension-size-large: 32px;
	--semantic-dimension-size-x-small: 14px;
}
${WORDS}:has(> svg) {
	display: flex;
	align-items: center;
	gap: 8px;
}
${WORDS} > * {
	flex: none;
}
${WORDS} > svg {
	margin: 0;
}
${WORDS} > span {
	font-weight: inherit;
}
${WORDS} > :is(bdi, code) {
	flex: 0 1 auto;
	min-inline-size: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	color: ${TARGET};
}
${WORDS} > code {
	font-size: 0.92em;
}
/* What follows (how it failed, how many steps): apart by its room, not by a dot. */
${WORDS} > span:has(> span)::before {
	content: none;
}
${WORDS}:not(:has(> svg)) > span:has(> span) {
	margin-inline-start: 8px;
}
[data-transcript-step-row][data-status="parked"] [data-semantic] > svg {
	color: var(--semantic-color-text-warning);
}
[data-transcript-step-row][data-status="parked"] [data-semantic]:has(> svg)::after {
	content: "Waiting";
	flex: none;
	color: var(--semantic-color-text-warning);
}
${LINE} > [aria-hidden] > svg {
	opacity: 0.5;
}

/* Unfolded: under the line's words, on a guide line from its icon. */
[data-row-key][data-jalco-in] {
	padding-block: 0 !important;
}
[data-row-key][data-jalco-in] > :first-child {
	margin-inline-start: 7px;
	padding-inline-start: 14px;
	border-inline-start: 1px solid var(--semantic-color-border-secondary);
}
/* Thoughts stay out of the unfolded list (a list of what was done, as T3's); the Steps pane has them. */
[data-row-key^="th:"][data-jalco-in] {
	display: none !important;
}
/* The step the Steps pane shows is filled, inside the guide line. */
[data-row-key][data-jalco-in] ${LINE}::before {
	inset: 2px 0 2px -7px !important;
	border-radius: 6px;
}
@media (pointer: coarse) {
	[data-jalco-fold] > button {
		min-block-size: 44px;
	}
	${LINE} {
		--semantic-dimension-size-large: 44px;
	}
}
@media (hover: hover) {
	${LINE}:hover:not(:active, [aria-expanded="true"])::before {
		background-color: transparent;
	}
	[data-transcript-activity][data-value="done"]:hover::before {
		background-color: currentColor !important;
	}
	[data-jalco-fold] > button:hover {
		color: var(--semantic-color-text-primary);
	}
	[data-jalco-fold] > button:hover::after,
	${LINE}:hover > [aria-hidden] > svg {
		opacity: 1;
	}
}
[data-jalco-fold] > button:focus-visible {
	outline: 2px solid var(--semantic-color-focus-ring);
}
@media (prefers-reduced-motion: reduce) {
	[data-jalco-fold] > button::after {
		transition: none;
	}
	[data-jalco-fold][data-live] > button::before {
		animation: none;
	}
}
`;
}
