// A model's maker, by the model's name first and its provider's after, and the maker's logo.
import { LOGOS } from "./provider-logos.ts";

/** Each maker's pattern and its logo (`provider-logos.ts`). */
const MAKERS: readonly (readonly [RegExp, string])[] = [
	[/claude|opus|sonnet|haiku|fable|anthropic/i, "anthropic"],
	[/\bgpt|\bo[1-9]\b|codex|openai|chatgpt/i, "openai"],
	[/gemini|gemma|google|vertex/i, "google"],
	[/deepseek/i, "deepseek"],
	[/grok|\bxai\b|x\.ai/i, "xai"],
	[/mistral|codestral|devstral|magistral|ministral/i, "mistral"],
	[/kimi|moonshot/i, "moonshotai"],
	[/\bglm|z\.ai|zhipu|\bzai\b/i, "zai"],
	[/llama|\bmeta\b/i, "meta"],
	[/qwen|alibaba/i, "qwen-token-plan"],
	[/minimax/i, "minimax"],
	[/mimo|xiaomi/i, "xiaomi"],
];

const logoOf = (text: string) => MAKERS.find(([pattern, id]) => pattern.test(text) && LOGOS[id] !== undefined)?.[1];

export function MakerLogo({ model, provider, className, spaced = false }: { readonly model: string; readonly provider: string; readonly className?: string; /** Its place stays without a logo, so names in a list line up. */ readonly spaced?: boolean }) {
	const id = logoOf(model) ?? logoOf(provider);
	const logo = id === undefined ? undefined : LOGOS[id];
	if (logo === undefined) return spaced ? <span aria-hidden className={className} /> : null;
	return (
		<svg aria-hidden className={className} data-maker={id} fill="currentColor" viewBox={logo.viewBox}>
			{logo.paths.map((path) => (typeof path === "string" ? <path d={path} key={path} /> : <path d={path.d} fillOpacity={path.opacity} key={path.d} />))}
		</svg>
	);
}

/** A model's name beside its maker's logo: without the maker's own word where the logo says it. */
export const shortName = (name: string): string => name.replace(/^claude\s+(?=\S)/i, "");
