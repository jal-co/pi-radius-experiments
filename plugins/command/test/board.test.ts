// Linear's and GitHub's answers as the board keeps them, and a worktree cleaned up only when nothing is lost.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { CLEAN_UP, cleanedOf } from "../clean-up.ts";
import { issueOf, referenceIn } from "../linear.ts";
import { type Answer, pullOf } from "../pulls.ts";

it("finds an issue's id alone or in its link, not in words", () => {
	assert.equal(referenceIn("pltfrm-4625"), "PLTFRM-4625");
	assert.equal(referenceIn("https://linear.app/x/issue/PLTFRM-4625/refuse-tokens"), "PLTFRM-4625");
	assert.equal(referenceIn("env vars don't save"), undefined);
});

it("keeps an issue within the board's limits, its GitHub pull requests with it", () => {
	const pr = "https://github.com/a/b/pull/7";
	const node = {
		identifier: "A-1", title: "T", url: "u", branchName: null, priority: null, description: "x".repeat(9000), completedAt: null,
		state: { name: "Todo", type: "unstarted" }, team: { key: "A" }, project: null, attachments: { nodes: [{ url: "https://slack.com/x" }, { url: pr }] },
	};
	const issue = issueOf(node);
	assert.deepEqual([issue.description?.length, issue.prs, issue.priority, "branch" in issue], [4000, [pr], 0, false]);
});

it("calls a pull request ready to merge only when approved, mergeable and green", () => {
	const good: Answer = {
		title: "T", state: "OPEN", isDraft: false, mergedAt: null, mergeable: "MERGEABLE", reviewDecision: "APPROVED",
		statusCheckRollup: [{ conclusion: "SUCCESS" }, { conclusion: "SKIPPED" }, { state: "SUCCESS" }],
	};
	const stage = (over: Partial<Answer>) => pullOf("u", { ...good, ...over }).stage;
	assert.equal(stage({}), "merge");
	assert.equal(stage({ statusCheckRollup: [{ conclusion: "", status: "IN_PROGRESS" }] }), "review");
	assert.equal(stage({ statusCheckRollup: [{ conclusion: "FAILURE" }] }), "review");
	assert.equal(stage({ reviewDecision: "REVIEW_REQUIRED" }), "review");
	assert.equal(stage({ isDraft: true }), "draft");
	assert.equal(stage({ state: "MERGED" }), "merged");
});

it("cleans up a worktree, never one with uncommitted work, never the main checkout", async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), "command clean-")));
	const repo = join(root, "repo");
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString();
	const clean = (branch: string, preserve = false) =>
		cleanedOf(execFileSync("sh", ["-c", CLEAN_UP, "sh", repo, branch, preserve ? "1" : "0"]).toString());
	const there = (path: string) => stat(path).then(() => true, () => false);
	try {
		sh("git init -q -b main repo && cd repo && git config user.name a && git config user.email a@b && git commit -q --allow-empty -m x");
		sh("cd repo && git worktree add -q ../one -b jal/one && git worktree add -q ../two -b jal/two");
		assert.equal(clean("main").kind, "main");
		assert.equal(clean("jal/none").kind, "none");
		assert.deepEqual(clean("jal/one"), { kind: "removed", detail: join(root, "one") });
		assert.equal(await there(join(root, "one")), false);
		await writeFile(join(root, "two", "new.txt"), "mine");
		assert.equal(clean("jal/two").kind, "dirty");
		assert.equal(await there(join(root, "two", "new.txt")), true);
		assert.equal(clean("jal/two", true).kind, "removed");
		// Its branch stays, with the work committed on it.
		assert.equal(sh("cd repo && git show jal/two:new.txt"), "mine");
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
