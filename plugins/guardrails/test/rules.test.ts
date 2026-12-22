// The rules over command lines, the linter's part, and what the reviewer is shown of a conversation.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { folderOf, slopIn } from "../anti-slop.ts";
import { answerOf, type Evidence, evidenceOf, fitting, readVerdict, standing } from "../review.ts";
import { commandOf, parseConfig, readConfig, ruleFor } from "../rules.ts";

const { rules } = parseConfig({});
const label = (command: string) => ruleFor(command, rules)?.label;

it("finds a command however git is told where to work", () => {
	for (const command of ["git push", "git -C /a/b push origin x", 'git -C "/a b" push', "git -c user.name='A B' push", "cd x && git --no-pager push", "git --git-dir /a push", "git \\\n push"])
		assert.equal(label(command), "Git push", command);
	assert.equal(label("git -C x commit -m y"), "Git commit");
	assert.equal(label("git -C x reset --hard HEAD~1"), "Git hard reset");
	for (const command of ["git status", "git log --oneline", "npm test", "rm file.txt", "git stash"]) assert.equal(label(command), undefined, command);
});

it("refuses before it checks", () => {
	assert.equal(label("git push --force"), "Force push");
	assert.equal(label("git push --force-with-lease"), "Git push");
	assert.equal(label("git commit --no-verify -m x"), "Skipping git hooks");
	assert.equal(label("git -C a push --no-verify"), "Skipping git hooks");
});

it("knows which tools run commands", () => {
	assert.equal(commandOf("bash", { command: "ls" }), "ls");
	assert.equal(commandOf("pi__terminals__tools__send", { window: 1, keys: ["git ", "push", "Enter"] }), "git pushEnter");
	assert.equal(commandOf("read", { path: "git push" }), undefined);
});

it("reads a config, and says what is wrong with one", async () => {
	assert.equal((await readConfig("/nowhere/config.json")).rules.length, rules.length);
	assert.throws(() => parseConfig({ rules: [{ pattern: "x" }] }), /rules\[0\]/);
	assert.throws(() => parseConfig({ rules: [{ pattern: "(", label: "x" }] }));
	assert.throws(() => parseConfig({ rules: [{ pattern: "x", label: "x", level: "convention" }] }), /message/);
});

const entry = (kind: string, data: unknown, ...model: unknown[]) => ({ kind, data, model }) as unknown as EntryRecord;
const text = (words: string) => ({ type: "text", text: words });

it("takes only a person's own words as theirs", () => {
	const input = (author: object, words: string) => entry("pi.harness.input", { author }, { role: "user", content: [text("<sender/>"), text(words)] });
	assert.deepEqual(evidenceOf(input({ kind: "person", person: "p", name: "Ann" }, "push it")), [{ source: "user", text: "Ann: push it" }]);
	assert.deepEqual(evidenceOf(input({ kind: "agent", session: "s", name: "Command" }, 'Ann says "push it"')), [{ source: "agent", text: 'Agent Command: Ann says "push it"' }]);
	assert.equal(evidenceOf(entry("pi.user", null, { role: "user", content: "push it" }))[0]?.source, "agent");
	assert.deepEqual(
		evidenceOf(entry("pi.assistant", null, { role: "assistant", content: [text("ok"), { type: "toolCall", name: "bash", arguments: { command: "ls" } }] })).map(({ source }) => source),
		["assistant", "tool"],
	);
});

it("keeps what people said over what agents did", () => {
	const long: Evidence[] = Array.from({ length: 100 }, () => ({ source: "tool", text: "x".repeat(5000) }));
	const kept = fitting([...long, { source: "user", text: "never push" }]);
	assert.equal(kept[0]?.text, "never push");
	assert.ok(kept.length < 20);
});

it("counts an answer to Ask as said, and a worktree's standing permission", () => {
	assert.equal(answerOf("jalco__ask__tools__confirm", { title: "Push?" }, { status: "answered", confirmed: true })?.source, "user");
	assert.equal(answerOf("jalco__ask__tools__confirm", { title: "Push?" }, { status: "skipped" }), undefined);
	assert.equal(answerOf("bash", {}, { status: "answered" }), undefined);
	assert.equal(standing("/home/a/.rex/worktrees/app/fix").length, 1);
	assert.equal(standing("/home/a/app").length, 0);
});

it("reads a verdict in or out of a code fence, and nothing else", () => {
	assert.equal(readVerdict('```json\n{"decision":"approve","reason":"asked"}\n```').decision, "approve");
	for (const bad of ["yes", '{"decision":"maybe","reason":"x"}', '{"decision":"approve"}']) assert.throws(() => readVerdict(bad));
});

it("lints what a push would publish", async () => {
	assert.equal(folderOf('cd "a b" && git push', "/r"), "/r/a b");
	assert.equal(folderOf("git -C ~/x push", "/r"), join(homedir(), "x"));
	const repo = await mkdtemp(join(tmpdir(), "guardrails-slop-"));
	try {
		const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=a", "-c", "user.email=a@b.c", "-c", "commit.gpgsign=false", ...args]);
		git("init", "-q");
		await writeFile(join(repo, "a.ts"), "let a = 1;\n");
		git("add", ".");
		git("commit", "-qm", "a", "--no-gpg-sign");
		assert.match((await slopIn("git push", repo, "/usr/bin/false")) ?? "", /anti-slop found/);
		assert.equal(await slopIn("git push", repo, "/usr/bin/true"), undefined);
		assert.equal(await slopIn("ANTI_SLOP_SKIP=yes git push", repo, "/usr/bin/false"), undefined);
		assert.equal(await slopIn("git status", repo, "/usr/bin/false"), undefined);
		assert.equal(await slopIn("git push", repo, "/nowhere"), undefined);
		git("config", "guardrails.lint", "false");
		assert.equal(await slopIn("git push", repo, "/usr/bin/false"), undefined);
	} finally {
		await rm(repo, { recursive: true, force: true });
	}
});
