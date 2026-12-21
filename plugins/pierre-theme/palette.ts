// Pierre Dark, as Justin's Rex terminal has it (Rex's custom theme "Pierre Dark"): its background, foreground,
// selection and ANSI colours, and the greys and tints between them that Pi Roam's pages need.

/** The palette's named colours. */
export const pierre = {
	// Rex: background, foreground, selection background, ANSI black and white.
	bg: "#0a0a0a",
	fg: "#fafafa",
	selection: "#19283c",
	black: "#171717",
	white: "#bcbcbc",
	// Rex's ANSI accents.
	blue: "#009fff",
	red: "#ff2e3f",
	green: "#0dbe4e",
	yellow: "#ffca00",
	magenta: "#e130ac",
	cyan: "#08c0ef",
	lime: "#86c427",
	// Greys stepped up from the background, for surfaces, fills and borders.
	gray50: "#0f0f0f",
	gray100: "#141414",
	gray150: "#1a1a1a",
	gray200: "#202020",
	gray250: "#262626",
	gray300: "#2e2e2e",
	gray400: "#3d3d3d",
	gray500: "#5c5c5c",
	gray600: "#7a7a7a",
	gray700: "#9c9c9c",
	gray800: "#c8c8c8",
} as const;

const p = pierre;

/** A colour at `percent` over the background: the tinted secondary fills. */
const tint = (color: string, percent: number) => `color-mix(in oklab, ${color} ${percent}%, ${p.bg})`;

/** A colour at `alpha` (0 to 1): hovers, halos and backdrops. */
const alpha = (color: string, a: number) => `color-mix(in srgb, ${color} ${Math.round(a * 100)}%, transparent)`;

/** The fills of one tone, the way Elanor names them: primary (and its hover, active) and secondary ones. */
function tone(name: string, color: string, hover: string, active: string): Record<string, string> {
	return {
		[`background-fill-primary-${name}`]: color,
		[`background-fill-primary-${name}-hover`]: hover,
		[`background-fill-primary-${name}-active`]: active,
		[`background-fill-secondary-${name}`]: tint(color, 14),
		[`background-fill-secondary-${name}-hover`]: tint(color, 20),
		[`background-fill-secondary-${name}-active`]: tint(color, 26),
		[`background-fill-ghost-${name}-hover`]: alpha(color, 0.1),
		[`background-fill-ghost-${name}-active`]: alpha(color, 0.16),
		[`border-${name}`]: alpha(color, 0.55),
		[`text-${name}`]: color,
		[`text-on-secondary-fill-${name}`]: color,
		...(name === "information" ? {} : { [`focus-ring-${name}`]: color }),
	};
}

/** Elanor's semantic colour tokens (each `--semantic-color-<key>`) in Pierre Dark. */
export const colors: Record<string, string> = {
	// Grounds.
	"background-canvas": p.bg,
	"background-surface": p.gray50,
	"background-skeleton": p.gray150,
	"background-backdrop": alpha("#000000", 0.6),
	"background-scrim": alpha("#000000", 0.55),
	"background-scrim-hover": alpha("#000000", 0.2),
	"background-activity": alpha(p.fg, 0.04),
	"background-media": "#000000",

	// The accent: Rex's cursor blue.
	// Buttons a step deeper than the cursor blue, so their white label reads.
	"background-fill-primary": "#0a84ff",
	"background-fill-primary-hover": "#2b95ff",
	"background-fill-primary-active": "#0071e0",
	"background-fill-selected": p.blue,
	"background-fill-selected-hover": "#26adff",
	"background-fill-selected-active": "#008ae0",
	"background-fill-ghost-hover": alpha(p.fg, 0.06),
	"background-fill-ghost-active": alpha(p.fg, 0.1),

	// Neutral fills: buttons, chips, the composer.
	"background-fill-secondary": "#161616",
	"background-fill-secondary-hover": p.gray200,
	"background-fill-secondary-active": p.gray250,
	"background-fill-primary-neutral": p.gray300,
	"background-fill-primary-neutral-hover": p.gray400,
	"background-fill-primary-neutral-active": p.gray250,
	"background-fill-ghost-neutral-hover": alpha(p.fg, 0.06),
	"background-fill-ghost-neutral-active": alpha(p.fg, 0.1),
	"background-fill-inverse": p.fg,
	"background-fill-inverse-hover": "#e6e6e6",
	"background-fill-inverse-active": "#d4d4d4",
	"background-switch": p.gray400,
	"background-switch-knob": p.fg,

	// Status tones from Rex's ANSI colours.
	...tone("information", p.blue, "#26adff", "#008ae0"),
	...tone("negative", p.red, "#ff4f5d", "#e0202f"),
	...tone("positive", p.green, "#1fd35f", "#0aa543"),
	...tone("warning", p.yellow, "#ffd633", "#e0b200"),

	// Lines: hairlines, not grey slabs.
	"border-primary": p.gray300,
	"border-secondary": p.gray150,
	"border-edge": alpha(p.fg, 0.08),

	// Focus.
	// Focus stays neutral (emil-ui-polish §6): a coloured ring clashes with the interface.
	"focus-ring": p.gray800,
	"focus-halo": alpha(p.fg, 0.18),
	"focus-halo-negative": alpha(p.red, 0.35),

	// Text.
	"text-primary": p.fg,
	"text-secondary": p.gray700,
	"text-link": p.blue,
	"text-on-primary-fill": "#ffffff",
	"text-on-secondary-fill": p.gray800,
	"text-on-inverse-fill": p.bg,
	"text-on-media": "#ffffff",
	"icon-on-selected-fill": "#ffffff",

	// Code, in the ANSI accents.
	"text-code": "#e4e4e4",
	"text-code-comment": p.gray600,
	"text-code-punctuation": p.gray700,
	"text-code-keyword": "#ff6fc8",
	"text-code-string": "#5ed38a",
	"text-code-number": p.cyan,
	"text-code-function": "#4db8ff",
	"text-code-type": p.yellow,
	"text-code-variable": "#f0f0f0",

	// Conversations' senders and charts.
	"text-message-sender-1": p.blue,
	"text-message-sender-2": "#ff5c69",
	"text-message-sender-3": p.green,
	"text-message-sender-4": "#ff6fc8",
	"text-message-sender-5": p.cyan,
	"text-message-sender-6": p.yellow,
	"background-fill-data-viz-100": p.blue,
	"background-fill-data-viz-200": p.green,
	"background-fill-data-viz-300": p.yellow,
	"background-fill-data-viz-400": p.magenta,
	"background-fill-data-viz-500": p.cyan,
	"background-fill-data-viz-600": p.red,
	"background-fill-data-viz-700": p.lime,
	"background-fill-data-viz-800": "#7aa7ff",
	"background-fill-data-viz-900": "#ff9b3d",
	"background-fill-data-viz-1000": p.gray700,

	// Logos: keep the product symbol, in the palette's own accents.
	"logo-symbol-1": p.blue,
	"logo-symbol-2": p.red,
	"logo-symbol-3": p.yellow,
	"logo-symbol-4": p.cyan,
};

/** The other semantic tokens Pierre Dark sets: type and shadows. */
export const others: Record<string, string> = {
	"--semantic-font-family-ui": `"Geist", -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif`,
	"--semantic-font-family-prose": `"Geist", -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif`,
	"--semantic-font-family-code": `"Geist Mono", "GeistMono Nerd Font Mono", ui-monospace, "SF Mono", Menlo, monospace`,
	"--semantic-shadow-popup": `0 0 0 1px ${alpha(p.fg, 0.06)}, 0 12px 32px -4px rgb(0 0 0 / 0.7)`,
	"--semantic-shadow-sticky": "0 1px 0 0 rgb(255 255 255 / 0.04), 0 6px 12px -6px rgb(0 0 0 / 0.6)",
};

/** The declarations, one per line. */
function declarations(): string {
	const lines = [
		"color-scheme: dark;",
		...Object.entries(colors).map(([key, value]) => `--semantic-color-${key}: ${value};`),
		...Object.entries(others).map(([key, value]) => `${key}: ${value};`),
	];
	return lines.join("\n");
}

/** Things the tokens don't reach: the selection's colour (Rex's), scrollbars, text rendering. */
function extras(root: string): string {
	return `
${root} ::selection { background: ${p.selection}; color: ${p.fg}; }
${root} { scrollbar-color: ${p.gray300} transparent; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
${root} body { background: ${p.bg}; }
`;
}

/**
 * The stylesheet: Pierre Dark wherever the page is dark, chosen (Dark in Your settings) or by the device (System). Its
 * selectors are those of the `pi` brand's dark tokens; an adopted sheet comes after the document's, so these win.
 */
export function pierreSheet(): string {
	const chosen = `:root[data-color-scheme="dark"]`;
	const system = `:root:not([data-color-scheme])`;
	return `${chosen} {
${declarations()}
}
@media (prefers-color-scheme: dark) {
${system} {
${declarations()}
}
${extras(system)}
}
${extras(chosen)}`;
}
