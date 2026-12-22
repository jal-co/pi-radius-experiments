// A task's worktree as Launch makes it: from the default remote branch, the branch's own reused, never the main
// checkout, the repository found or cloned when it isn't at the folder given; Clean up then removes it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { CHECKOUT, checkoutOf, WORKTREES } from "../checkout.ts";
import { CLEAN_UP, cleanedOf } from "../clean-up.ts";
import type { CheckoutStep } from "../contract.ts";

it("makes a task's worktree from the default remote branch, reuses it, and cleans it up", async () => {
	const home = await realpath(await mkdtemp(join(tmpdir(), "command checkout-")));
	const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: "/dev/null" };
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: home, env, stdio: ["ignore", "pipe", "pipe"] }).toString();
	const step = (step: CheckoutStep, folder: string, branch: string, url = "") =>
		checkoutOf(execFileSync("sh", ["-c", CHECKOUT, "sh", step, folder, branch, WORKTREES, url], { env }).toString());
	const there = (path: string) => stat(path).then(() => true, () => false);
	try {
		const ident = "git config user.name a && git config user.email a@b";
		sh(`git init -q -b main seed && cd seed && ${ident} && git commit -q --allow-empty -m one`);
		sh("git clone -q --bare seed origin.git && mkdir dev && git clone -q origin.git dev/repo");
		sh(`cd seed && git commit -q --allow-empty -m two && git push -q ../origin.git main`);
		const repo = join(home, "dev", "repo");

		assert.deepEqual(step("find", "~/dev/repo", "jal/one"), { kind: "next", repo });
		assert.deepEqual(step("fetch", "~/dev/repo", "jal/one"), { kind: "next", repo });
		const made = step("add", repo, "jal/one");
		assert.equal(made.kind, "ready");
		assert.equal(made.base, "origin/main");
		assert.equal(made.sha, sh("git -C origin.git rev-parse main").trim());
		assert.match(made.path!, new RegExp(`^${home}/\\.rex/worktrees/repo-[0-9a-f]{12}/jal-one-[0-9a-f]{24}$`));
		assert.equal(sh(`git -C '${made.path}' rev-parse --abbrev-ref HEAD`).trim(), "jal/one");
		assert.equal(sh(`git -C '${made.path}' log -1 --format=%s`).trim(), "two", "from the fetched default branch");

		// The branch's worktree is reused, never made twice; the main checkout is never one.
		assert.deepEqual(step("find", repo, "jal/one"), { kind: "ready", repo, path: made.path, reused: true });
		assert.deepEqual(step("find", repo, "main"), { kind: "main", repo });
		assert.equal(step("find", repo, "--force").kind, "failed");

		// A folder from another machine: the same repository in this home, by its name.
		assert.deepEqual(step("find", "/elsewhere/dev/repo", "jal/one"), { kind: "ready", repo, path: made.path, reused: true });
		assert.equal(step("find", "/elsewhere/dev/other", "jal/two").kind, "missing");

		// Missing, and cloned from its address.
		const url = join(home, "origin.git");
		assert.deepEqual(step("clone", "~/dev/copy", "jal/two", url), { kind: "next", repo: join(home, "dev", "copy") });
		assert.equal(step("add", "~/dev/copy", "jal/two").kind, "ready");

		const cleaned = cleanedOf(execFileSync("sh", ["-c", CLEAN_UP, "sh", repo, "jal/one", "0"], { env }).toString());
		assert.deepEqual(cleaned, { kind: "removed", detail: made.path });
		assert.equal(await there(made.path!), false);
		assert.equal(await there(repo), true, "the main checkout stays");
		// Its branch stays, and a new launch makes the worktree again.
		assert.equal(step("add", repo, "jal/one").kind, "ready");
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

it("finishes a worktree a dropped connection left half made, and replaces nothing in it", async () => {
	const home = await realpath(await mkdtemp(join(tmpdir(), "command half-")));
	const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: "/dev/null" };
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: home, env, stdio: ["ignore", "pipe", "pipe"] }).toString();
	const step = (step: CheckoutStep, branch: string) =>
		checkoutOf(execFileSync("sh", ["-c", CHECKOUT, "sh", step, join(home, "repo"), branch, WORKTREES, ""], { env }).toString());
	try {
		sh("git init -q -b main repo && cd repo && git config user.name a && git config user.email a@b && echo 1 > one && echo 2 > two && git add . && git commit -q -m one");
		// What git leaves when it is cut off: its lock, no index, some of the files.
		const cutOff = (branch: string) => {
			const { path } = step("add", branch);
			const at = sh(`git -C '${path}' rev-parse --absolute-git-dir`).trim();
			sh(`git -C repo worktree lock --reason initializing '${path}' && rm '${at}/index' '${path}/two'`);
			return { path: path!, at };
		};
		const half = cutOff("jal/half");
		assert.equal(step("find", "jal/half").kind, "next", "not taken as ready");
		assert.match(step("add", "jal/half").detail!, /being made right now/);
		sh(`touch -t 202001010000 '${half.at}/locked'`);
		assert.deepEqual(step("add", "jal/half"), { kind: "ready", repo: join(home, "repo"), path: half.path, reused: true });
		assert.equal(sh(`cat '${half.path}/two'`).trim(), "2");
		assert.equal(sh(`git -C '${half.path}' status --porcelain`), "");
		assert.equal(step("find", "jal/half").kind, "ready");

		// Someone worked in it since: left as it is.
		const worked = cutOff("jal/worked");
		sh(`touch -t 202001010000 '${worked.at}/locked' && echo mine > '${worked.path}/one'`);
		assert.match(step("add", "jal/worked").detail!, /differs from its branch/);
		assert.equal(sh(`cat '${worked.path}/one'`).trim(), "mine");
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});
