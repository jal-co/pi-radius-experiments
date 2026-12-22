// An alert's words.
const LONGEST = 180;

/** Markdown as one plain line: no code blocks, marks, or addresses. */
export function plainLine(markdown: string): string {
	const line = markdown
		.replace(/```[\s\S]*?(```|$)/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
		.replace(/(\*\*|__|`)/g, "")
		.replace(/\s+/g, " ")
		.trim();
	const letters = [...line];
	return letters.length <= LONGEST ? line : `${letters.slice(0, LONGEST - 1).join("").trimEnd()}…`;
}
