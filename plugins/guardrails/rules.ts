// The rules: which commands are looked at. They are read from the file pi's own extension reads, so one list serves
// both (`~/.pi/agent/pi-auto-permissions/config.json`); without that file, the list below.
//
// A rule matches the command's text. That is a seat belt, not a sandbox: a script that pushes is not seen.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** `guarded`: checked against what the person asked for. `convention`: refused, with what to do instead. */
export type Rule = { readonly pattern: RegExp; readonly level: "guarded" | "convention"; readonly label: string; readonly message?: string };

export type Config = {
	readonly enabled: boolean;
	readonly rules: readonly Rule[];
	/** The model that checks, by its id at whichever provider the session has it from. */
	readonly model: string;
	readonly effort: "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
	readonly timeoutMs: number;
	/** The reviewer's own instructions, where the file replaces them. */
	readonly prompt?: string;
};

const DEFAULT_RULES = [
	{ pattern: "\\bgit\\s+commit\\b", label: "Git commit" },
	{ pattern: "\\bgit\\s+push\\b", label: "Git push" },
	{
		pattern: "\\bgit\\s+push\\b.*(--force(?!-with-lease)|\\s-f\\b)",
		level: "convention",
		label: "Force push",
		message: "Force pushing rewrites shared history. Use --force-with-lease.",
	},
	{ pattern: "\\bgit\\s+rebase\\b", label: "Git rebase" },
	{ pattern: "\\bgit\\s+reset\\b[^;&|\\n]*--hard\\b", label: "Git hard reset" },
	{ pattern: "\\bgh\\s+pr\\s+merge\\b", label: "Merge PR" },
	{ pattern: "\\bnpm\\s+publish\\b", label: "npm publish" },
	{ pattern: "\\brm\\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive)", label: "Recursive delete" },
	{ pattern: "\\bsudo\\b", label: "sudo" },
];
const EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"];

const NO_VERIFY: Rule = {
	pattern: /\bgit\s[^;&|\n]*\s--no-verify(?![\w-])/,
	level: "convention",
	label: "Skipping git hooks",
	message: "Fix what the hook reports instead of passing --no-verify.",
};

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
	return env.PI_AUTO_PERMISSIONS_CONFIG ?? join(homedir(), ".pi", "agent", "pi-auto-permissions", "config.json");
}

/** The config as the file has it now, so a change counts from the next command on. Throws for a file it can't read. */
export async function readConfig(path = configPath()): Promise<Config> {
	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return parseConfig({});
		throw error;
	}
	const raw = objectOf(JSON.parse(text), "the file");
	const file = textOf(raw.systemPromptFile, "systemPromptFile");
	if (file === undefined) return parseConfig(raw);
	const prompt = await readFile(resolve(dirname(path), file.replace(/^~(?=\/)/, homedir())), "utf8");
	return parseConfig({ ...raw, systemPrompt: prompt });
}

export function parseConfig(raw: Record<string, unknown>): Config {
	if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") throw new Error("enabled must be true or false");
	if (raw.rules !== undefined && !Array.isArray(raw.rules)) throw new Error("rules must be a list");
	const reviewer = objectOf(raw.reviewer ?? {}, "reviewer");
	const effort = textOf(reviewer.reasoningEffort, "reviewer.reasoningEffort") ?? "low";
	if (!EFFORTS.includes(effort)) throw new Error("reviewer.reasoningEffort isn't one of its levels");
	const timeoutMs = reviewer.timeoutMs ?? 30_000;
	if (typeof timeoutMs !== "number" || !(timeoutMs >= 1000 && timeoutMs <= 300_000)) throw new Error("reviewer.timeoutMs must be 1000 to 300000");
	const prompt = textOf(raw.systemPrompt, "systemPrompt");
	return {
		enabled: raw.enabled !== false,
		rules: [NO_VERIFY, ...((raw.rules as unknown[] | undefined) ?? DEFAULT_RULES).map(parseRule)],
		model: textOf(reviewer.model, "reviewer.model") ?? "claude-haiku-5-5",
		effort: effort as Config["effort"],
		timeoutMs,
		...(prompt === undefined ? {} : { prompt }),
	};
}

function parseRule(value: unknown, index: number): Rule {
	const at = `rules[${index}]`;
	const rule = objectOf(value, at);
	const pattern = textOf(rule.pattern, `${at}.pattern`);
	const label = textOf(rule.label, `${at}.label`);
	const message = textOf(rule.message, `${at}.message`);
	const level = rule.level ?? "guarded";
	if (pattern === undefined || label === undefined) throw new Error(`${at} needs a pattern and a label`);
	if (level !== "guarded" && level !== "convention") throw new Error(`${at}.level must be guarded or convention`);
	if (level === "convention" && message === undefined) throw new Error(`${at} needs a message`);
	// `g` and `y` would keep a place between two commands.
	const flags = (textOf(rule.flags, `${at}.flags`) ?? "i").replace(/[gy]/g, "");
	return { pattern: new RegExp(pattern, flags), level, label, ...(message === undefined ? {} : { message }) };
}

function objectOf(value: unknown, name: string): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${name} must be an object`);
	return value as Record<string, unknown>;
}

function textOf(value: unknown, name: string): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== "string" || value.trim() === "") throw new Error(`${name} must be text`);
	return value;
}

/** git's own options before its command (`git -C <folder> push`), which a rule written as `git push` would miss. */
const GIT_OPTIONS = /\bgit\s+(?:(?:-[Cc]\s*(?:"[^"]*"|'[^']*'|[^\s"']+)+|--(?:git-dir|work-tree|namespace)\s+\S+|-{1,2}[\w-]+(?:=(?:"[^"]*"|'[^']*'|\S+))?)\s+)+/g;

/** The rule `command` comes under: one that refuses before one that is checked. */
export function ruleFor(command: string, rules: readonly Rule[]): Rule | undefined {
	const joined = command.replace(/\\\n/g, " ");
	const texts = [joined, joined.replace(GIT_OPTIONS, "git ")];
	const matching = rules.filter(({ pattern }) => texts.some((text) => pattern.test(text)));
	return matching.find(({ level }) => level === "convention") ?? matching[0];
}

/** The command line a tool call would run, for the tools that run one. */
export function commandOf(tool: string, args: Readonly<Record<string, unknown>>): string | undefined {
	if (tool === "pi__terminals__tools__send") return Array.isArray(args.keys) ? args.keys.join("") : undefined;
	if (!["bash", "powershell", "pi__terminals__tools__open", "roam__secrets__secret__run"].includes(tool)) return undefined;
	return typeof args.command === "string" ? args.command : undefined;
}
