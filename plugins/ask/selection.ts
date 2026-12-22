// Words selected in a conversation as a mention: a chip in the composer and in the sent message, where the agents read
// the words whole. Data only: the page draws it (`selection-web.tsx`), the worker expands it (`worker.ts`).
import { obj, str } from "@earendil-works/pi-roam/v1";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { askPlugin } from "./plugin.ts";

/** The longest selection a chip keeps; a longer one is cut there. */
export const SELECTION_MAX = 20_000;

export const SelectionMention = defineMentionType(
	askPlugin.id("selection"),
	obj({ text: str({ min: 1, max: SELECTION_MAX }) }),
);

const LABEL = 48;

/** `markdown` as its chip says it: one line of plain words, cut at a word. */
export function labelOf(markdown: string): string {
	const plain = markdown
		.split("\n")
		.filter((line) => !/^\s*(```|~~~)/.test(line))
		.map((line) => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""))
		.join(" ")
		.replace(/`/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (plain.length <= LABEL) return plain || "…";
	return `${plain.slice(0, LABEL).replace(/\s+\S*$/, "").replace(/[\s,.;:]+$/, "")}…`;
}
