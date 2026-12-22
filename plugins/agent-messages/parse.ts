// What an agent's message is, read from its text: Command's reports, briefs and pull request news by their fixed shape,
// any other by the first line agents are asked to write (`worker.ts`). Nothing is guessed: a message that doesn't say
// what it is stays "message".

export type Kind = "ready" | "stuck" | "merge" | "merged" | "closed" | "task" | "request" | "reply" | "update" | "message";

export type Read = {
	readonly kind: Kind;
	/** One line of it. */
	readonly summary: string;
	/** The whole of it, less what the line and the buttons already say (a report's title and session). */
	readonly body: string;
	/** The session it is about, where its text names one. */
	readonly session?: string;
	/** The task it is about, where that isn't its sender. */
	readonly task?: string;
	readonly pull?: string;
};

const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const REPORT = new RegExp(`^Task report: (stuck|ready for review)\\.\\nTask: .*? \\(session (${ID})\\)(?:\\nNote: ([\\s\\S]*?))?(?:\\nPR: (https://\\S+))?$`);
const PULL = new RegExp(`^PR (ready to merge|merged|closed without merging): (.*?) \\(session (${ID})\\), (https://\\S+?)\\.(?: ([\\s\\S]*))?$`);
const LABELLED = /^(?:\*\*)?(request|reply|update)(?::\*\*|\*\*:|:)[ \t]+(\S.*)(?:\n([\s\S]*))?$/i;
const PULLS = { "ready to merge": "merge", merged: "merged", "closed without merging": "closed" } as const;
const PULL_WORDS = { merge: "Ready to merge", merged: "Merged", closed: "Closed without merging" } as const;

/** The first sentence of `text`, without Markdown's marks. */
export function firstSentence(text: string): string {
	const line = text.split("\n").find((each) => /[\p{L}\p{N}]/u.test(each) && !/^\s*(?:```|~~~)/.test(each)) ?? "";
	const plain = line.replace(/^\s*(?:#{1,6}|>|[-*]|\d+\.)\s+/, "").replace(/\*\*|`/g, "").trim();
	// A full stop inside a name or a number (v1.2, a.ts) ends nothing.
	return /^.+?[.?!](?=\s+[\p{Lu}\d"'(]|$)/u.exec(plain)?.[0] ?? plain;
}

export function read(said: string): Read {
	const text = said.replace(/\r\n/g, "\n").trim();
	const report = REPORT.exec(text);
	if (report) {
		const [, state, session, note = "", pull] = report;
		const kind = state === "stuck" ? "stuck" : "ready";
		return { kind, summary: firstSentence(note), body: note.trim(), session: session!, ...(pull ? { pull } : {}) };
	}
	const news = PULL.exec(text);
	if (news) {
		const [, what, task, session, pull, rest = ""] = news;
		const kind = PULLS[what as keyof typeof PULLS];
		return { kind, summary: firstSentence(rest) || PULL_WORDS[kind], body: rest.trim(), session: session!, task: task!, pull: pull! };
	}
	const labelled = LABELLED.exec(text);
	if (labelled) {
		const [, label, line, rest = ""] = labelled;
		return { kind: label!.toLowerCase() as Kind, summary: line!.replace(/\*\*|`/g, "").trim(), body: `${line!.trim()}\n${rest}`.trim() };
	}
	// A brief of Command's (`taskBrief`): its goal, then rules that end with how to report.
	const goal = /^Goal: (.+)\n/.exec(text);
	if (goal && /\nReport: /.test(text)) return { kind: "task", summary: firstSentence(goal[1]!), body: text };
	return { kind: "message", summary: firstSentence(text), body: text };
}

/** What waits for a person: it opens by itself and never folds. */
export const needsYou = (kind: Kind): boolean => kind === "stuck" || kind === "merge";

/** A piece of a message: words, or code (a fenced block, a tool call, JSON) with its one line. */
export type Piece =
	| { readonly kind: "words"; readonly text: string }
	| { readonly kind: "code"; readonly code: string; readonly language?: string; readonly name: string; readonly about?: string; /** The list number it stood at. */ readonly mark?: string };

/** Where the bracket at `from` closes, strings skipped; `undefined` when it never does. */
function closes(text: string, from: number): number | undefined {
	const open: string[] = [];
	let quote = "";
	for (let at = from; at < text.length; at++) {
		const char = text[at]!;
		if (quote) {
			if (char === "\\") at++;
			else if (char === quote) quote = "";
		} else if (char === '"' || char === "`" || (char === "'" && !/\w/.test(text[at - 1] ?? ""))) quote = char;
		else if (char === "(" || char === "{" || char === "[") open.push(char);
		else if (char === ")" || char === "}" || char === "]") {
			if (open.pop() !== { ")": "(", "}": "{", "]": "[" }[char]) return undefined;
			if (open.length === 0) return at + 1;
		}
	}
	return undefined;
}

/** A fence, a tool's call (`a__b__c(`), or a line that starts JSON. */
const CODE = /^[ \t]*(`{3,}|~{3,})([^\n`]*)\n|\b(?:await )?(?:tools\.)?([a-z]\w*?__\w+)\(|^[ \t]*(?=[{[])/gm;

/** What a call is about: its title, its name, or its first short words. */
const aboutOf = (code: string) => (/\b(?:title|name|goal|message|note)"?: ?"((?:[^"\\]|\\.){1,80})/.exec(code) ?? /"([^"\\]{2,80})"/.exec(code))?.[1];

/** `text` cut into words and code; joined again, its fences aside, it is the text. */
export function pieces(text: string): readonly Piece[] {
	const found: Piece[] = [];
	let from = 0;
	/** The words up to `to`; a list number right before code goes to the code's line, answered here. */
	const words = (to: number, code = true): { readonly mark?: string } => {
		const all = text.slice(from, to).replace(/^\n+|\s+$/g, "");
		const mark = code ? /(?:^|\n)[ \t]*(\d+\.|[-*])$/.exec(all) : null;
		const said = mark ? all.slice(0, mark.index).trimEnd() : all;
		if (said !== "") found.push({ kind: "words", text: said });
		return mark ? { mark: mark[1]! } : {};
	};
	CODE.lastIndex = 0;
	for (let match = CODE.exec(text); match !== null; match = CODE.exec(text)) {
		const [all, fence, info, tool] = match;
		if (fence !== undefined) {
			const start = match.index + all.length;
			const rest = text.slice(start);
			const end = new RegExp(`^[ \\t]*${fence}[ \\t]*$`, "m").exec(rest);
			if (end === null) continue;
			const mark = words(match.index);
			const code = rest.slice(0, end.index).replace(/\n$/, "");
			const language = info!.trim().split(/\s/)[0];
			const called = /^\s*(?:return |const \w+ = )?(?:await )?(?:tools\.)?[a-z]\w*?__(\w+)\(/.exec(code)?.[1]?.split("__").at(-1);
			const about = called ? aboutOf(code) : code.split("\n", 1)[0]!.trim();
			found.push({ kind: "code", code, name: called ?? (language || "code"), ...mark, ...(language ? { language } : {}), ...(about ? { about } : {}) });
			from = CODE.lastIndex = start + end.index + end[0].length;
			continue;
		}
		const start = match.index + (tool === undefined ? all.length : 0);
		const end = closes(text, tool === undefined ? start : match.index + all.length - 1);
		if (end !== undefined) {
			const code = text.slice(start, end);
			const about = aboutOf(code);
			if (tool !== undefined) {
				const mark = words(start);
				found.push({ kind: "code", code, language: "javascript", name: tool.split("__").at(-1)!, ...mark, ...(about ? { about } : {}) });
				from = CODE.lastIndex = end;
				continue;
			}
			if (code.length > 40 && isJson(code)) {
				const mark = words(start);
				found.push({ kind: "code", code, language: "json", name: "json", ...mark, ...(about ? { about } : {}) });
				from = CODE.lastIndex = end;
				continue;
			}
		}
		if (CODE.lastIndex === match.index) CODE.lastIndex++;
	}
	words(text.length, false);
	return found;
}

function isJson(code: string): boolean {
	try {
		JSON.parse(code);
		return true;
	} catch {
		return false;
	}
}

/** A run of words: plain, bold, code (also a commit or a branch), or a link. */
export type Run = { readonly text: string; readonly as?: "strong" | "code"; readonly href?: string };

const RUN = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(https:\/\/[^\s<>()"'`]*[^\s<>()"'`.,;:!?])|\b((?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40})\b(?!-)/g;

export function runs(text: string): readonly Run[] {
	const found: Run[] = [];
	let from = 0;
	for (const match of text.matchAll(RUN)) {
		if (match.index > from) found.push({ text: text.slice(from, match.index) });
		const [all, code, strong, href, commit] = match;
		if (href !== undefined) found.push({ text: linkText(href), href });
		else if (strong !== undefined) found.push({ text: strong, as: "strong" });
		// A piece of a longer id (a session's) is no commit.
		else if (commit !== undefined && text[match.index - 1] === "-") found.push({ text: all });
		else found.push({ text: code ?? commit!, as: "code" });
		from = match.index + all.length;
	}
	if (from < text.length) found.push({ text: text.slice(from) });
	return found;
}

/** A link's words: a pull request by its repository and number, any other as it is. */
export function linkText(href: string): string {
	const pull = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/.exec(href);
	return pull ? `${pull[2]}#${pull[3]}` : href;
}

/** What a sent message's stored arguments hold: whole, or cut after 200 characters, as code mode keeps a script's calls. */
export function sentOf(args: { readonly kind: "object"; readonly value: Readonly<Record<string, unknown>> } | { readonly kind: "cut"; readonly text: string }, field: "message" | "note") {
	const of = (name: string) => {
		if (args.kind === "object") return typeof args.value[name] === "string" ? args.value[name] : undefined;
		const cut = new RegExp(`"${name}":"((?:[^"\\\\]|\\\\.)*)`).exec(args.text)?.[1];
		if (cut === undefined) return undefined;
		try {
			return JSON.parse(`"${cut}"`) as string;
		} catch {
			return cut;
		}
	};
	const flag = (name: string) => (args.kind === "object" ? args.value[name] === true : new RegExp(`"${name}":true`).test(args.text));
	return { session: of("session"), text: of(field) ?? "", cut: args.kind === "cut", done: flag("done"), blocked: flag("blocked") };
}
