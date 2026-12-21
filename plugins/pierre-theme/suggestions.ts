// The composer's suggestions (the / commands, the @ mentions) as T3 shows them: a panel as wide as the composer, just
// above it, rather than a small popup at the caret. Base UI positions the popup in a portal at the caret; a small page
// script keeps the composer's box in custom properties on the root (`--jalco-composer-left`, `-width`, `-top`), and the
// stylesheet places the popup's positioner by them.

/** The page script: the box of the composer in use (the one holding the focus, else the last on the page). */
export const SUGGESTIONS_SCRIPT = `(() => {
	const root = document.documentElement;
	let last = "";
	const measure = () => {
		const active = document.activeElement && document.activeElement.closest ? document.activeElement.closest("[data-composer]") : null;
		const all = document.querySelectorAll("[data-composer]");
		const composer = active || all[all.length - 1];
		if (!composer) return;
		const r = composer.getBoundingClientRect();
		const key = [r.left, r.width, r.top].map(Math.round).join(",");
		if (key === last) return;
		last = key;
		root.style.setProperty("--jalco-composer-left", Math.round(r.left) + "px");
		root.style.setProperty("--jalco-composer-width", Math.round(r.width) + "px");
		root.style.setProperty("--jalco-composer-top", Math.round(r.top) + "px");
	};
	let queued = false;
	const later = () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			measure();
		});
	};
	const start = () => {
		measure();
		new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-open"] });
		addEventListener("resize", later);
		document.addEventListener("focusin", later);
		document.addEventListener("input", later, true);
	};
	if (document.body) start();
	else document.addEventListener("DOMContentLoaded", start, { once: true });
})();`;

/** The stylesheet: the suggestions' positioner over the composer's box, their popup a panel as wide as it. */
export function suggestionsSheet(): string {
	const positioner = "[data-base-ui-portal] > div:has(> [data-suggestions])";
	const popup = `${positioner} > [data-suggestions]`;
	return `
${positioner} {
	position: fixed !important;
	inset: auto auto calc(100vh - var(--jalco-composer-top, 100vh) + 8px) var(--jalco-composer-left, 0px) !important;
	transform: none !important;
	inline-size: var(--jalco-composer-width, auto) !important;
	max-inline-size: none !important;
}
${popup} {
	inline-size: 100%;
	max-inline-size: none;
	max-block-size: min(50vh, 420px);
	padding: 6px;
	border: 1px solid var(--semantic-color-border-edge);
	border-radius: 20px;
	background: color-mix(in oklab, var(--semantic-color-background-surface) 70%, var(--semantic-color-background-fill-secondary));
	box-shadow: 0 16px 40px -16px rgb(0 0 0 / 0.6);
}
${popup} [role="option"] {
	justify-content: flex-start;
	gap: 10px;
	border-radius: 12px;
	padding-block: 8px;
}
/* T3's rows: the name in bold, its description right after it in the secondary colour. */
${popup} [role="option"] > :first-child {
	flex: none;
	font-weight: var(--semantic-font-weight-ui-emphasis);
}
${popup} [role="option"] > :nth-child(2) {
	flex: 1 1 auto;
	min-inline-size: 0;
	margin: 0;
	overflow: hidden;
	text-align: start;
	text-overflow: ellipsis;
	white-space: nowrap;
	color: var(--semantic-color-text-secondary);
}
`;
}
