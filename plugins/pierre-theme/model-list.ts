// The picker's list: the models by provider, the one in use first and then the last used; searched by every word typed.
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";

export type Listed = {
	readonly key: string;
	readonly provider: ProviderRows["provider"];
	readonly providerName: string;
	/** The provider's own name, whatever people call it here. */
	readonly providerType: string;
	readonly model: ProviderRows["models"][number];
};
export type Group = { readonly provider: string; readonly name: string; readonly models: readonly Listed[] };

/** Lower case, no accents, separators as spaces: "GPT-5.2" is "gpt 5 2". */
const folded = (text: string) =>
	text
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();

/**
 * `rows` without the Anthropic sign-ins where a Claude relay offers their models. The one in use stays, so the picker shows
 * what a chat has.
 */
export function withRelay(rows: readonly ProviderRows[], current: string | undefined): readonly ProviderRows[] {
	if (!rows.some((row) => row.providerName === "Claude relay" && row.models.length > 0)) return rows;
	return rows.filter((row) => row.providerName !== "Anthropic" || row.provider === current);
}

/** `rows` come nearest last. */
export function groupsOf(rows: readonly ProviderRows[], current: string | undefined, used: Readonly<Record<string, number>>): readonly Group[] {
	const rank = (id: string) => (id === current ? Number.POSITIVE_INFINITY : (used[id] ?? 0));
	return rows
		.filter((row) => row.models.length > 0)
		.toReversed()
		.map((row) => ({
			provider: row.provider,
			name: row.name,
			models: [...row.models]
				.sort((a, b) => a.name.localeCompare(b.name) || a.model.localeCompare(b.model))
				.map((model) => ({ key: `${row.provider}\n${model.model}`, provider: row.provider, providerName: row.name, providerType: row.providerName, model })),
		}))
		.sort((a, b) => (rank(a.provider) === rank(b.provider) ? 0 : rank(b.provider) - rank(a.provider)));
}

/** Each word must be somewhere in the model's name, id or provider ("opus46" too); a name that starts so goes first. */
export function searched(groups: readonly Group[], query: string): readonly Listed[] {
	const words = folded(query).split(" ").filter(Boolean);
	const phrase = words.join(" ");
	return groups
		.flatMap((group) => group.models)
		.flatMap((each) => {
			const name = folded(each.model.name);
			const all = `${name} ${folded(each.model.model)} ${folded(each.providerName)}`;
			const run = all.replaceAll(" ", "");
			if (!words.every((word) => all.includes(word) || run.includes(word))) return [];
			const score = name.startsWith(phrase) ? 0 : ` ${name}`.includes(` ${phrase}`) ? 1 : words.every((word) => ` ${name}`.includes(` ${word}`)) ? 2 : 3;
			return [{ each, score }];
		})
		.sort((a, b) => a.score - b.score)
		.map(({ each }) => each);
}
