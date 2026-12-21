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
	const chosen = new Map();
	const isStep = (row) => /^(s|th):/.test(row.getAttribute("data-row-key") || "");
	const isLive = (row) => /^act:/.test(row.getAttribute("data-row-key") || "") || row.querySelector("[data-active]") !== null;
	const label = (steps, thoughts) => {
		if (steps === 0) return thoughts === 1 ? "Thought" : "Thought " + thoughts + " times";
		return "Used " + steps + (steps === 1 ? " tool" : " tools");
	};
	const pass = () => {
		const seen = new Set();
		for (const list of new Set([...document.querySelectorAll("[data-row-key]")].map((r) => r.parentElement))) {
			const rows = [...list.children].filter((el) => el.hasAttribute("data-row-key"));
			let i = 0;
			while (i < rows.length) {
				if (!isStep(rows[i])) {
					rows[i].removeAttribute(HIDDEN);
					i++;
					continue;
				}
				const group = [];
				while (i < rows.length && isStep(rows[i])) group.push(rows[i++]);
				const next = rows[i];
				const live = group.some(isLive) || (next !== undefined && isLive(next));
				const key = group[0].getAttribute("data-row-key");
				seen.add(key);
				const steps = group.filter((r) => r.getAttribute("data-row-key").startsWith("s:")).length;
				const thoughts = group.length - steps;
				const open = chosen.has(key) ? chosen.get(key) : live;
				let fold = group[0].previousElementSibling;
				if (!fold || fold.getAttribute(FOLD) !== key) {
					// A row of the list's own look (its class: the column's padding), holding the fold's button.
					fold = document.createElement("div");
					fold.className = group[0].className;
					fold.setAttribute(FOLD, key);
					const button = document.createElement("button");
					button.type = "button";
					button.addEventListener("click", () => {
						chosen.set(fold.getAttribute(FOLD), button.getAttribute("aria-expanded") !== "true");
						pass();
					});
					fold.append(button);
					list.insertBefore(fold, group[0]);
				}
				const button = fold.firstElementChild;
				const text = label(steps, thoughts);
				if (button.textContent !== text) button.textContent = text;
				button.setAttribute("aria-expanded", String(open));
				if (live) fold.setAttribute("data-live", "");
				else fold.removeAttribute("data-live");
				for (const row of group) {
					if (open) row.removeAttribute(HIDDEN);
					else row.setAttribute(HIDDEN, "");
				}
			}
		}
		for (const fold of document.querySelectorAll("[" + FOLD + "]")) {
			const next = fold.nextElementSibling;
			if (!seen.has(fold.getAttribute(FOLD)) || !next || next.getAttribute("data-row-key") !== fold.getAttribute(FOLD)) fold.remove();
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
		new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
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
}
`;
}
