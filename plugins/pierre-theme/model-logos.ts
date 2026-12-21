// The model picker's label as "<maker's logo> Opus 5.5": the maker's logo before the model's name, the name without a
// maker prefix the logo already says ("Claude "), and no "(Provider)" after it.
//
// The picker is the providers plugin's and names its model in a span marked `data-providers-name` inside its trigger
// (`data-providers-model-trigger`), with nothing that says the maker. So a small page script (`MODEL_LOGO_SCRIPT`)
// watches the page and marks each such span with the maker it reads from the name (and the provider's label beside it):
// `data-jalco-logo`, and `data-jalco-short` where the name shortens. It sets attributes only (never the text React owns),
// so a re-render keeps working and the next pass marks it again. The stylesheet (`modelLogoSheet`) draws the logo as a
// mask in the text colour (models.dev's logos, vendored by Pi Roam: `provider-logos.ts`) and the short name.

import { LOGOS, type Logo } from "./provider-logos.ts";

/** The makers drawn, each by its logo in `LOGOS`. */
const MAKERS: Readonly<Record<string, string>> = {
	anthropic: "anthropic",
	openai: "openai",
	google: "google",
	deepseek: "deepseek",
	xai: "xai",
	mistral: "mistral",
	moonshot: "moonshotai",
	zai: "zai",
	meta: "meta",
	qwen: "qwen-token-plan",
	minimax: "minimax",
	xiaomi: "xiaomi",
};

/**
 * Which maker a model is, by its name first, then its provider's label: each rule a pattern and the maker. In the
 * script as source, so they are plain regex literals.
 */
const RULES = `[
	[/claude|opus|sonnet|haiku|fable|anthropic/i, "anthropic"],
	[/\\bgpt|\\bo[1-9]\\b|codex|openai|chatgpt/i, "openai"],
	[/gemini|gemma|google|vertex/i, "google"],
	[/deepseek/i, "deepseek"],
	[/grok|\\bxai\\b|x\\.ai/i, "xai"],
	[/mistral|codestral|devstral|magistral|ministral/i, "mistral"],
	[/kimi|moonshot/i, "moonshot"],
	[/\\bglm|z\\.ai|zhipu|\\bzai\\b/i, "zai"],
	[/llama|\\bmeta\\b/i, "meta"],
	[/qwen|alibaba/i, "qwen"],
	[/minimax/i, "minimax"],
	[/mimo|xiaomi/i, "xiaomi"]
]`;

/** The page script: marks every model name in a picker's trigger with its maker and short name, now and on changes. */
export const MODEL_LOGO_SCRIPT = `(() => {
	const rules = ${RULES};
	const prefix = /^claude\\s+/i;
	const makerOf = (text) => {
		for (const [pattern, maker] of rules) if (pattern.test(text)) return maker;
		return undefined;
	};
	const mark = (name) => {
		const text = (name.textContent || "").trim();
		const provider = name.nextElementSibling ? name.nextElementSibling.textContent || "" : "";
		const maker = makerOf(text) || makerOf(provider);
		if (maker === undefined) {
			delete name.dataset.jalcoLogo;
			delete name.dataset.jalcoShort;
			return;
		}
		if (name.dataset.jalcoLogo !== maker) name.dataset.jalcoLogo = maker;
		const short = text.replace(prefix, "");
		if (short !== text && short !== "") {
			if (!name.style.getPropertyValue("--jalco-name-size")) {
				const size = getComputedStyle(name).fontSize;
				name.style.setProperty("--jalco-name-size", size);
				name.style.setProperty("--jalco-logo-size", "calc(" + size + " * 1.15)");
			}
			if (name.dataset.jalcoShort !== short) name.dataset.jalcoShort = short;
		} else delete name.dataset.jalcoShort;
	};
	const markOption = (option) => {
		const maker = makerOf(option.textContent || "");
		if (maker === undefined) delete option.dataset.jalcoLogo;
		else if (option.dataset.jalcoLogo !== maker) option.dataset.jalcoLogo = maker;
	};
	const levels = { off: 0, minimal: 1, low: 2, medium: 3, high: 4, xhigh: 5 };
	const markLevel = (trigger) => {
		const first = trigger.querySelector("span > span");
		const text = ((first ? first.textContent : trigger.textContent) || "").trim().toLowerCase();
		const level = levels[text];
		if (level === undefined) {
			delete trigger.dataset.jalcoLevel;
			return;
		}
		if (trigger.dataset.jalcoLevel !== String(level)) trigger.dataset.jalcoLevel = String(level);
		if (trigger.title !== "Thinking: " + text) trigger.title = "Thinking: " + text;
	};
	const pass = () => {
		for (const trigger of document.querySelectorAll("[data-composer-footer] [data-providers-thinking]")) markLevel(trigger);
		for (const name of document.querySelectorAll("[data-providers-model-trigger] [data-providers-name]")) mark(name);
		for (const option of document.querySelectorAll("[role=option][data-providers-model]")) markOption(option);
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

/** A logo as an SVG data URL, its paths filled black (it is used as a mask), a faded path at its opacity. */
function svgUrl(logo: Logo): string {
	const paths = logo.paths
		.map((p) =>
			typeof p === "string" ? `<path d="${p}"/>` : `<path d="${p.d}" fill-opacity="${p.opacity}"/>`,
		)
		.join("");
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${logo.viewBox}" fill="black">${paths}</svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The thinking level's bars: five of rising height, as many lit as the level (off: none, xhigh: all). */
const BARS = 5;
const BAR_W = 3;
const BAR_GAP = 2;
const BAR_H = [5, 7, 9, 11, 13] as const;

function barsSheet(): string {
	const trigger = "[data-composer-footer] [data-providers-thinking][data-jalco-level]";
	const width = BARS * BAR_W + (BARS - 1) * BAR_GAP;
	const height = BAR_H[BARS - 1];
	const lit = "currentColor";
	const dim = "color-mix(in srgb, currentColor 22%, transparent)";
	const layer = (color: string) => `linear-gradient(${color}, ${color})`;
	const positions = BAR_H.map((_, i) => `${i * (BAR_W + BAR_GAP)}px 100%`).join(", ");
	const sizes = BAR_H.map((h) => `${BAR_W}px ${h}px`).join(", ");
	const levels = Array.from({ length: BARS + 1 }, (_, level) => {
		const images = BAR_H.map((_, i) => layer(i < level ? lit : dim)).join(", ");
		return `${trigger}[data-jalco-level="${level}"]::before { background-image: ${images}; }`;
	}).join("\n");
	return `
/* The level's words take no room (they stay for screen readers); the bars stand in their place. */
${trigger} > span {
	position: absolute;
	inline-size: 1px;
	block-size: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
${trigger}::before {
	content: "";
	display: inline-block;
	inline-size: ${width}px;
	block-size: ${height}px;
	background-repeat: no-repeat;
	background-position: ${positions};
	background-size: ${sizes};
	border-radius: 1px;
}
${levels}
`;
}

/** The stylesheet: the logo before a marked name, the short name in place of the long one, the provider's label gone. */
export function modelLogoSheet(): string {
	const name = "[data-providers-model-trigger] [data-providers-name]";
	const option = "[role=option][data-providers-model]";
	const masks = Object.entries(MAKERS)
		.map(([maker, id]) => {
			const logo = LOGOS[id];
			if (logo === undefined) return "";
			const at = `[data-jalco-logo="${maker}"]::before`;
			return `${name}${at}, ${option}${at} { mask-image: ${svgUrl(logo)}; }`;
		})
		.join("\n");
	return `${barsSheet()}
${name}[data-jalco-logo]::before {
	content: "";
	display: inline-block;
	margin-inline-end: 6px;
	vertical-align: calc(var(--jalco-name-size, 13px) * -0.2);
	inline-size: 1.15em;
	block-size: 1.15em;
	background-color: currentColor;
	mask-position: center;
	mask-size: contain;
	mask-repeat: no-repeat;
}
/* A row of the picker's list: the logo before the model's full name (the provider stays: it tells two apart). */
${option}[data-jalco-logo]::before {
	content: "";
	flex: none;
	display: inline-block;
	inline-size: 1.1em;
	block-size: 1.1em;
	margin-inline-end: 8px;
	background-color: currentColor;
	mask-position: center;
	mask-size: contain;
	mask-repeat: no-repeat;
	opacity: 0.85;
}
${masks}
/* The short name: the long one's text takes no room, the short one is drawn after the logo. */
${name}[data-jalco-short] {
	font-size: 0;
}
${name}[data-jalco-short]::before {
	inline-size: var(--jalco-logo-size, 15px);
	block-size: var(--jalco-logo-size, 15px);
}
${name}[data-jalco-short]::after {
	content: attr(data-jalco-short);
	font-size: var(--jalco-name-size, 13px);
}
/* The provider's label after the name: the logo says the maker. */
[data-providers-model-trigger] [data-providers-name][data-jalco-logo] + span {
	display: none;
}
`;
}
