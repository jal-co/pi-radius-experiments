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
	// What a step did, from its verb: the noun it counts, or none (a thought).
	const NOUNS = { "ran a script": ["ran", "script", "scripts"], ran: ["ran", "command", "commands"], read: ["read", "file", "files"], wrote: ["wrote", "file", "files"], edited: ["edited", "file", "files"] };
	const verbOf = (row) => {
		const el = row.querySelector("[class*=rows_verb]");
		return ((el && el.textContent) || "").trim().toLowerCase();
	};
	const summary = (steps) => {
		const counts = new Map();
		let other = 0;
		let n = 0;
		for (const row of steps) {
			if (keyOf(row).startsWith("th:")) continue;
			n++;
			const verb = verbOf(row);
			const noun = NOUNS[verb];
			if (!noun) {
				other++;
				continue;
			}
			const id = noun.join(" ");
			counts.set(id, { noun, count: ((counts.get(id) || {}).count || 0) + 1 });
		}
		const parts = [];
		const byVerb = new Map();
		for (const { noun, count } of counts.values()) {
			const words = count === 1 ? "a " + noun[1] : count + " " + noun[2];
			if (byVerb.has(noun[0])) byVerb.get(noun[0]).push(words);
			else byVerb.set(noun[0], [words]);
		}
		for (const [verb, words] of byVerb) parts.push(verb + " " + words.join(" and "));
		if (other > 0) parts.push("used " + (other === 1 ? "a tool" : other + " tools"));
		if (parts.length === 0) return "Thought";
		const text = parts.join(", ");
		return text[0].toUpperCase() + text.slice(1) + " · " + n + (n === 1 ? " step" : " steps");
	};
	const liveText = (steps) => {
		const running = [...steps].reverse().find((r) => r.querySelector("[data-active]"));
		const t = running ? (running.textContent || "").trim() : "";
		return t ? t.replace(/\\s+/g, " ").slice(0, 140) : "Working…";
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
					const words = document.createElement("span");
					button.append(words);
					button.addEventListener("click", () => {
						chosen.set(fold.getAttribute(FOLD), button.getAttribute("aria-expanded") !== "true");
						pass();
					});
					fold.append(button);
					list.insertBefore(fold, steps[0]);
				}
				const button = fold.firstElementChild;
				const text = live && !open ? liveText(steps) : summary(steps);
				if (button.firstElementChild.textContent !== text) button.firstElementChild.textContent = text;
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

/** The fold line and the folded rows. */
export function stepsFoldSheet(): string {
	return `
[data-row-key][data-jalco-folded] {
	display: none !important;
}
[data-jalco-fold] > button {
	display: flex;
	align-items: center;
	gap: 8px;
	inline-size: 100%;
	margin: 4px 0;
	padding: 6px 0;
	border: 0;
	border-radius: 8px;
	background: none;
	color: var(--semantic-color-text-secondary);
	font: var(--semantic-typography-ui-secondary);
	text-align: start;
	cursor: pointer;
	transition: color 120ms ease-out, background-color 120ms ease-out, box-shadow 120ms ease-out;
}
[data-jalco-fold] > button::before,
[data-jalco-fold] > button::after {
	content: "";
	flex: none;
	background-color: currentColor;
	mask-position: center;
	mask-size: contain;
	mask-repeat: no-repeat;
}
[data-jalco-fold] > button::before {
	inline-size: 14px;
	block-size: 14px;
	mask-image: ${url(HAMMER)};
}
[data-jalco-fold] > button::after {
	inline-size: 12px;
	block-size: 12px;
	mask-image: ${url(CHEVRON)};
	transition: rotate 160ms ease-out;
}
[data-jalco-fold] > button[aria-expanded="true"]::after {
	rotate: 90deg;
}
[data-jalco-fold] > button > span {
	min-inline-size: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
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

/* Unfolded: a tight list on a guide line, as T3's. */
[data-row-key][data-jalco-in] {
	padding-block: 0 !important;
}
[data-row-key][data-jalco-in] > :first-child {
	margin-inline-start: 6px;
	padding-inline-start: 8px;
	border-inline-start: 1px solid var(--semantic-color-border-secondary);
	font: var(--semantic-typography-ui-secondary);
	color: var(--semantic-color-text-secondary);
}
[data-row-key][data-jalco-in] > :first-child button {
	min-block-size: 30px;
}
/* Thoughts stay out of the unfolded list (a list of what was done, as T3's); the Steps pane has them. */
[data-row-key^="th:"][data-jalco-in] {
	display: none !important;
}
/* One highlight per row: the line's own (its ::before, Pi Roam's), kept inside the guide line and the row. */
[data-row-key][data-jalco-in] > :first-child > button {
	padding-inline: 6px;
}
[data-row-key][data-jalco-in] > :first-child > button::before {
	inset: 4px 0 !important;
	border-radius: 8px;
}
[data-row-key][data-jalco-in] > :first-child > button:focus-visible {
	outline: 2px solid var(--semantic-color-focus-ring);
	outline-offset: -2px;
}
[data-row-key][data-jalco-in] code {
	color: var(--semantic-color-text-secondary);
	font-size: 0.92em;
}
@media (hover: hover) {
	[data-jalco-fold] > button:hover {
		color: var(--semantic-color-text-primary);
		background: var(--semantic-color-background-fill-ghost-neutral-hover);
		box-shadow: 0 0 0 6px var(--semantic-color-background-fill-ghost-neutral-hover);
	}
}
[data-jalco-fold] > button:focus-visible {
	outline: 2px solid var(--semantic-color-focus-ring);
	outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
	[data-jalco-fold] > button,
	[data-jalco-fold] > button::after {
		transition: none;
	}
	[data-jalco-fold][data-live] > button::before {
		animation: none;
	}
}
`;
}
