// A model's maker, by the model's name first and its provider's after, and the maker's logo. A provider with a mark of its
// own (`OWN_MARKS`) shows that instead: it tells its models from the same ones of another provider.
import type { KindName } from "@earendil-works/pi-roam/v1";
import { useComponent } from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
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

/** The kinds whose icon stands for their models, by the provider's own name (`providerName`, which a rename leaves). */
const OWN_MARKS: Readonly<Record<string, KindName>> = {
	"Claude (pool)": "jalco.claude-pool.models" as KindName,
	"Claude relay": "jalco.claude-relay.models" as KindName,
};

const logoOf = (text: string) => MAKERS.find(([pattern, id]) => pattern.test(text) && LOGOS[id] !== undefined)?.[1];

export function MakerLogo({ model, provider, providerType, className, spaced = false }: { readonly model: string; readonly provider: string; /** The provider's own name, whatever people call it here. */ readonly providerType: string; readonly className?: string; /** Its place stays without a logo, so names in a list line up. */ readonly spaced?: boolean }) {
	const Mark = useComponent(ProviderMark);
	const own = OWN_MARKS[providerType];
	if (own !== undefined && Mark !== undefined)
		return (
			<span aria-hidden className={`inline-flex items-center justify-center ${className ?? ""}`} data-maker={own}>
				<Mark kind={own} size="1rem" />
			</span>
		);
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
