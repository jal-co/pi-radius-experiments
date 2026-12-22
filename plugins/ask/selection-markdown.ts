// A selection in the transcript as Markdown for a quote: its paragraphs and lists as text, its code as code. What isn't
// the message (buttons, times, icons) stays out. Plain functions over the DOM.

const SKIPPED = "button, time, svg, [aria-hidden=true], [data-transcript-answer-foot]";
/** A chip in the text (a file's name, pressed to open it): words of the message, though it is a button. */
const CHIP = "[data-mention-copy]";
const BLOCKS = new Set(["P", "DIV", "SECTION", "ARTICLE", "UL", "OL", "TABLE", "TR", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6"]);

/** `code` between fences longer than any in it. */
function fenced(code: string): string {
	const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map(([run]) => run.length));
	const fence = "`".repeat(longest + 1);
	return `${fence}\n${code.replace(/\n+$/, "")}\n${fence}`;
}

function textOf(node: Node): string {
	if (node instanceof Text) return node.data.replace(/\s+/g, " ");
	if (!(node instanceof Element) && !(node instanceof DocumentFragment)) return "";
	if (node instanceof Element) {
		if (node.matches(CHIP)) {
			const name = [...node.childNodes].map(textOf).join("").trim();
			return name && node.querySelector('[data-mention-type="pi.files.file"]') ? `\`${name}\`` : name;
		}
		if (node.matches(SKIPPED)) return "";
		if (node.tagName === "BR") return "\n";
		if (node.tagName === "PRE") return `\n\n${fenced(node.textContent ?? "")}\n\n`;
		if (node.tagName === "CODE") return node.textContent ? `\`${node.textContent}\`` : "";
	}
	const inner = [...node.childNodes].map(textOf).join("");
	if (!(node instanceof Element)) return inner;
	if (node.tagName === "LI") return `\n- ${inner.trim()}`;
	if (node.tagName === "TD" || node.tagName === "TH") return `${inner.trim()} `;
	return BLOCKS.has(node.tagName) ? `\n\n${inner}\n\n` : inner;
}

/** `range`'s Markdown; `""` for nothing worth quoting. */
export function markdownOf(range: Range): string {
	const at = range.commonAncestorContainer;
	const inside = at instanceof Element ? at : at.parentElement;
	const code = inside?.closest("pre, code");
	const words = range.toString();
	if (words.trim() === "") return "";
	// Part of a code block, or of a word of code: the clone has lost what it stood in.
	if (code?.closest("pre")) return fenced(words);
	if (code) return `\`${words.trim()}\``;
	return textOf(range.cloneContents())
		.split("\n")
		.map((line) => line.replace(/[ \t]+$/, "").replace(/^ (?=\S)/, ""))
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}
