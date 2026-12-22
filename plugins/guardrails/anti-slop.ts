// Before a push or a pull request: my linter over the JavaScript and TypeScript this branch changed, after pi's
// anti-slop gate in my dotfiles. A machine without the linter skips it.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const LINTER = join(homedir(), "dotfiles", "tools", "anti-slop", "bin", "anti-slop");
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const PUBLISHES = /\bgh\s+pr\s+(?:create|edit)\b|\bgit\s+(?:-C\s+\S+\s+|-\S+\s+)*push\b/;
const SOURCE = /\.(?:[mc]?[jt]s|[jt]sx)$/;
const SKIP = "ANTI_SLOP_SKIP";

type Ran = { readonly out: string; readonly code: number };
export type Run = (file: string, args: readonly string[]) => Promise<Ran>;

const run: Run = (file, args) =>
	new Promise((done) => {
		execFile(file, args, { timeout: 120_000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) =>
			done({ out: `${stdout}${error === null ? "" : `\n${stderr}`}`, code: error === null ? 0 : typeof error.code === "number" ? error.code : 1 }),
		);
	});

/** The folder the command works in: its leading `cd`, then git's `-C`. */
export function folderOf(command: string, cwd: string): string {
	const word = String.raw`("[^"]*"|'[^']*'|[^\s;&|]+)`;
	const at = (from: string, found: RegExpMatchArray | null) =>
		found?.[1] === undefined ? from : resolve(from, found[1].replace(/^(["'])(.*)\1$/, "$2").replace(/^~(?=\/|$)/, homedir()));
	const inside = at(cwd, command.match(new RegExp(String.raw`^\s*cd\s+${word}\s*(?:&&|;|\n)`)));
	return at(inside, command.match(new RegExp(String.raw`\bgit\s+-C\s+${word}[^;&|\n]*\bpush\b`)));
}

/** Why `command` shouldn't publish yet; `undefined` when it may, or there is nothing to lint. */
export async function slopIn(command: string, cwd: string, linter = LINTER, exec: Run = run): Promise<string | undefined> {
	if (!PUBLISHES.test(command) || new RegExp(`\\b${SKIP}=`).test(command) || !existsSync(linter)) return undefined;
	const folder = folderOf(command, cwd);
	if (!existsSync(folder)) return undefined;
	const git = async (...args: string[]) => {
		const { out, code } = await exec("git", ["-C", folder, ...args]);
		return code === 0 ? out.trim() : undefined;
	};
	const root = await git("rev-parse", "--show-toplevel");
	if (root === undefined || (await git("config", "--type=bool", "--get", "guardrails.lint")) === "false") return undefined;
	const base = (await git("merge-base", "HEAD", "origin/HEAD")) ?? (await git("merge-base", "HEAD", "@{upstream}")) ?? EMPTY_TREE;
	const changed = await git("diff", "--name-only", "--diff-filter=ACMR", base, "HEAD");
	// git names them from the repository's root, whichever folder it ran in.
	const files = (changed ?? "").split("\n").filter((file) => SOURCE.test(file)).map((file) => join(root, file)).filter((file) => existsSync(file));
	if (files.length === 0) return undefined;
	const { out, code } = await exec(linter, files);
	if (code === 0) return undefined;
	const found = out.trim().split("\n").slice(-30).join("\n");
	return `anti-slop found issues in the changed files:\n\n${found}\n\nFix them before publishing. Only if the person says to keep one: run the same command with the environment variable ${SKIP} set to 1 in front, and name what was kept in the pull request.`;
}
