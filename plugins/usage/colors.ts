// One hue per provider and one lightness per model, all from the theme's chart colours.
import type { UsageModelSeries } from "./contract.ts";

const THEME_SEEDS = [
	"var(--semantic-color-background-fill-data-viz-100, var(--semantic-color-background-fill-primary, AccentColor))",
	"var(--semantic-color-background-fill-data-viz-200, var(--semantic-color-text-positive, AccentColor))",
	"var(--semantic-color-background-fill-data-viz-300, var(--semantic-color-text-warning, AccentColor))",
	"var(--semantic-color-background-fill-data-viz-500, var(--semantic-color-text-code-keyword, AccentColor))",
	"var(--semantic-color-background-fill-data-viz-600, var(--semantic-color-text-code-type, AccentColor))",
	"var(--semantic-color-background-fill-data-viz-400, var(--semantic-color-text-negative, AccentColor))",
	"var(--semantic-color-text-code-function, var(--semantic-color-text-information, AccentColor))",
	"var(--semantic-color-text-code-number, var(--semantic-color-background-fill-data-viz-300, AccentColor))",
] as const;

const THEME_SEED_COUNT = THEME_SEEDS.length;
const THEME_SURFACE = "var(--semantic-color-background-surface, Canvas)";

/** Canonical provider family -> preferred theme hue slot (`0..7`). */
const PREFERRED_PROVIDER_SLOT: Readonly<Record<string, number>> = {
	openai: 0,
	openai_codex: 0,
	"openai-codex": 0,
	azure_openai: 0,
	"azure-openai": 0,
	fauxpenai: 0,
	google: 1,
	gemini: 1,
	vertex: 1,
	noogle: 1,
	xai: 2,
	grok: 2,
	mistral: 3,
	deepseek: 3,
	openrouter: 4,
	radius: 4,
	compatible: 4,
	anthropic: 5,
	anthropickle: 5,
	cohere: 6,
	kimi: 7,
	qwen: 7,
};

export const CACHE_COLORS = {
	cacheRead: `color-mix(in oklch, ${THEME_SEEDS[1]} 84%, ${THEME_SURFACE})`,
	cacheWrite: `color-mix(in oklch, ${THEME_SEEDS[0]} 60%, ${THEME_SURFACE})`,
	input: `color-mix(in oklch, ${THEME_SEEDS[2]} 84%, ${THEME_SURFACE})`,
} as const;

function hashString(input: string): number {
	let hash = 0;
	for (let i = 0; i < input.length; i++) {
		hash = (Math.imul(hash, 31) + input.charCodeAt(i)) >>> 0;
	}
	return hash;
}

export function normalizeProviderFamily(provider: string): string {
	const clean = provider
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "_");
	if (clean.startsWith("openai") || clean.includes("codex") || clean.includes("fauxpenai")) return "openai";
	if (clean.startsWith("anthropic") || clean.includes("anthropickle")) return "anthropic";
	if (clean.startsWith("google") || clean.includes("gemini") || clean.includes("vertex") || clean.includes("noogle")) {
		return "google";
	}
	return clean || "unknown";
}

/**
 * Computes a theme-native OKLCH colour for `providerSlot` and `modelRank` (`0 .. modelCount - 1`).
 * Same-provider models share the provider's base hue while stepping monotonically across a wide
 * perceptual OKLCH lightness ladder (`l` from `0.38` to `0.82`) so sibling models never blend together.
 */
export function providerModelColor(providerSlot: number, modelRank: number, modelCount: number): string {
	const base = ((providerSlot % THEME_SEED_COUNT) + THEME_SEED_COUNT) % THEME_SEED_COUNT;
	const providerRing = Math.floor(Math.max(0, providerSlot) / THEME_SEED_COUNT);
	const rawSeed = THEME_SEEDS[base]!;
	const hueSeed =
		providerRing === 0
			? rawSeed
			: `oklch(from ${rawSeed} l c calc(h + ${Math.round((providerRing * 137.5 + base * 19) % 360)}))`;

	if (modelCount <= 1) {
		return `color-mix(in oklch, ${hueSeed} 84%, ${THEME_SURFACE})`;
	}

	let targetL: number;
	if (modelCount === 2) {
		targetL = modelRank === 0 ? 0.44 : 0.76;
	} else if (modelCount === 3) {
		targetL = [0.39, 0.59, 0.79][modelRank] ?? 0.59;
	} else {
		const minL = 0.35;
		const maxL = 0.83;
		targetL = Number((minL + (modelRank / (modelCount - 1)) * (maxL - minL)).toFixed(3));
	}

	// Gently taper chroma at very bright luminance steps to stay inside sRGB without hue drift.
	const chromaFactor = targetL > 0.72 ? 0.84 : targetL < 0.42 ? 0.94 : 1;
	const chromaExpr = chromaFactor === 1 ? "c" : `calc(c * ${chromaFactor})`;
	return `oklch(from ${hueSeed} ${targetL} ${chromaExpr} h)`;
}

/**
 * Assigns deterministic provider-hue + model-luminance OKLCH colours to all `(provider, model)` routes,
 * and returns a provider-grouped ordering so sibling models stack contiguously by luminance.
 */
export function assignRouteColors(series: readonly UsageModelSeries[]): {
	readonly colors: ReadonlyMap<string, string>;
	readonly orderedSeries: readonly UsageModelSeries[];
} {
	const groups = new Map<string, UsageModelSeries[]>();
	const groupTotals = new Map<string, number>();

	for (const item of series) {
		const family = normalizeProviderFamily(item.provider);
		const list = groups.get(family) ?? [];
		list.push(item);
		groups.set(family, list);
		groupTotals.set(family, (groupTotals.get(family) ?? 0) + item.total);
	}

	// Sort providers by total volume descending; claim distinct hue slots.
	const sortedFamilies = [...groups.keys()].sort(
		(a, b) => (groupTotals.get(b) ?? 0) - (groupTotals.get(a) ?? 0) || a.localeCompare(b),
	);

	const claimedSlots = new Set<number>();
	const familySlot = new Map<string, number>();

	for (const family of sortedFamilies) {
		const preferred = PREFERRED_PROVIDER_SLOT[family];
		const start = preferred ?? hashString(family) % THEME_SEED_COUNT;
		let chosen = start;
		if (claimedSlots.has(chosen)) {
			let foundPrimary = -1;
			for (let offset = 1; offset < THEME_SEED_COUNT; offset++) {
				const candidate = (start + offset) % THEME_SEED_COUNT;
				if (!claimedSlots.has(candidate)) {
					foundPrimary = candidate;
					break;
				}
			}
			if (foundPrimary !== -1) {
				chosen = foundPrimary;
			} else {
				let ring = 1;
				while (claimedSlots.has(start + ring * THEME_SEED_COUNT)) ring += 1;
				chosen = start + ring * THEME_SEED_COUNT;
			}
		}
		claimedSlots.add(chosen);
		familySlot.set(family, chosen);
	}

	const colors = new Map<string, string>();
	const orderedSeries: UsageModelSeries[] = [];

	for (const family of sortedFamilies) {
		const slot = familySlot.get(family) ?? 0;
		const models = [...(groups.get(family) ?? [])].sort(
			(a, b) => b.total - a.total || a.model.localeCompare(b.model),
		);
		models.forEach((item, rank) => {
			const routeKey = `${item.provider}/${item.model}`;
			colors.set(routeKey, providerModelColor(slot, rank, models.length));
			orderedSeries.push(item);
		});
	}

	return { colors, orderedSeries };
}
