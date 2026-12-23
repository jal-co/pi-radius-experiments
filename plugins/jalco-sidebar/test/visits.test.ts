// Which folders a call worked in, and which repository a folder is.
import assert from "node:assert/strict";
import { it } from "node:test";
import { lookOf, repoOf, visitsOf } from "../visits.ts";

const folders = (command: string) => visitsOf("bash", { command }).map(({ folder }) => folder);

it("takes where a command goes, not what it mentions", () => {
	assert.deepEqual(folders("cd ~/dev/web && git push; cat /etc/hosts"), ["~/dev/web"]);
	assert.deepEqual(folders('cd "/a b/c" && ls\ncd /x\\ y'), ["/a b/c", "/x y"]);
	assert.deepEqual(folders("git -C /srv/api status && (cd /srv/web; ls)"), ["/srv/api", "/srv/web"]);
	assert.deepEqual(folders("echo cd /nope; cd ../up; cd"), []);
});

it("counts changing a file over reading one", () => {
	const [edit] = visitsOf("edit", { path: "/r/a.ts" });
	const [read] = visitsOf("read", { path: "/r/a.ts" });
	assert.equal(edit?.folder, "/r");
	assert.ok(edit!.weight > read!.weight);
	assert.deepEqual(visitsOf("read", { path: "a.ts" }), []);
	assert.deepEqual(visitsOf("codemode", { code: "cd /x" }), []);
});

it("tells clones and worktrees by their origin, else by their shared git folder", () => {
	const web = { key: "acme/web", name: "web" };
	assert.deepEqual(repoOf("/a/web/.git\n/a/wt/x\ngit@github.com:Acme/web.git\n", "m"), { ...web, top: "/a/wt/x" });
	assert.deepEqual(repoOf("/b/copy/.git\n/b/copy\nhttps://github.com/acme/web\n", "m"), { ...web, top: "/b/copy" });
	assert.deepEqual(repoOf("/a/notes/.git\n/a/notes\n", "m"), { key: "m:/a/notes", name: "notes", top: "/a/notes" });
	assert.equal(repoOf("", "m"), undefined);
});

it("reads a checkout's branch, changes and ports", () => {
	const out = "top\t/a/wt/x\nbranch\tfix/login\nchanges\t3\nworktree\t1\nport\t5173\tvite\nport\t3000\tnext\n";
	assert.deepEqual(lookOf(out), {
		folder: "/a/wt/x",
		branch: "fix/login",
		worktree: true,
		changes: 3,
		ports: [
			{ port: 3000, name: "next" },
			{ port: 5173, name: "vite" },
		],
	});
	assert.equal(lookOf(""), undefined);
});
