// What a look says, whose a process is, what is stale, and that a stop hits only the process it was asked for. The
// processes stopped here are this test's own.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { groupsOf, type Home, unitsOf } from "../owners.ts";
import { LOOK, type Look, labelOf, lookOf, type Process, STOP } from "../resources.ts";

const HOME = "/home/me";
const MB = 1024 * 1024;
const running = (pid: number, parent: number, args: string, cwd?: string, more: Partial<Process> = {}): Process => ({
	pid, parent, uid: 1000, start: String(pid * 10), age: 60, memory: 100 * MB, cores: 0, program: args.split(" ")[0]!, args, ports: [], ...(cwd === undefined ? {} : { cwd }), ...more,
});
const look = (processes: readonly Process[], more: Partial<Look> = {}): Look => ({
	host: "box", system: "Linux", home: HOME, self: 9999, uid: 1000, cores: 8, busy: 1, memory: { used: 1, total: 2 }, disk: { used: 1, total: 2 }, processes, gone: new Set(), runs: [], ...more,
});
const TREE = `${HOME}/.rex/worktrees/shop-1/fix-login`;
const chat = (over: boolean, folder = TREE): Home => ({ folder, session: "s1" as SessionId, name: "Fix login", over });
const PI = "node /opt/pi-roam-host/versions/1/node_modules/@earendil-works/pi-roam/dist/pi-roam.js server";

it("marks what a removed worktree left, and what a cleaned up chat left, but never a live chat's", () => {
	const server = running(10, 1, "node server.mjs", `${TREE}/apps/web`);
	const [removed] = groupsOf(look([server], { gone: new Set([TREE]) }), []);
	assert.equal(removed?.stale, "Its folder was removed");
	assert.equal(removed?.processes[0]?.stop, true);
	assert.equal(groupsOf(look([server]), [chat(true)])[0]?.stale, "Its chat was cleaned up");
	for (const gone of [new Set<string>(), new Set([TREE])]) {
		const [live] = groupsOf(look([server], { gone }), [chat(false)]);
		assert.equal(live?.stale, undefined);
		assert.equal(live?.name, "Fix login");
	}
	const part = groupsOf(look([running(10, 1, "zsh", "/tmp/shop/a/b")], { gone: new Set(["/tmp/shop/a/b"]) }), [])[0];
	assert.equal(part?.stale, "Its folder was removed", "its own folder, not its group's");
	// Two chats in one folder: the one still here keeps it.
	assert.equal(groupsOf(look([server]), [chat(true), chat(false)])[0]?.stale, undefined);
});

it("says so when nothing tells who started it, and never calls that stale", () => {
	const [group, ...others] = groupsOf(look([running(10, 1, "mystery", HOME, { memory: 900 * MB })], { gone: new Set([HOME]) }), [chat(true, HOME)]);
	assert.equal(others.length, 0);
	assert.equal(group?.kind, "unknown");
	assert.equal(group?.stale, undefined);
	assert.equal(group?.processes[0]?.stop, false);
	const [known] = groupsOf(look([running(10, 1, "node a.js", TREE)]), []);
	assert.equal(known?.kind, "worktree");
	assert.equal(known?.stale, undefined);
});

it("keeps Pi Roam's own, what it runs under and other accounts' from being stopped", () => {
	const all = [
		running(1, 0, "/sbin/init", "/", { uid: 0 }),
		running(5, 1, "tmux", TREE),
		running(10, 5, PI, HOME),
		running(11, 10, "claude --print", "/tmp/pool"),
		running(15, 10, "gh pr list", HOME),
		running(16, 10, "bash -c pnpm dev", TREE),
		running(17, 16, "node next.js", `${TREE}/apps/web`),
		running(12, 10, "/opt/pi-env serve --token hunter2", HOME),
		running(13, 12, "node vite.js", TREE),
		running(14, 13, "esbuild", TREE),
		running(20, 1, "node server.js", TREE, { uid: 0 }),
		running(30, 1, "node main.js", TREE),
		running(9999, 12, "sh -c look", TREE),
		running(31, 9999, "sleep 1", TREE),
	];
	const { units } = unitsOf(look(all), [chat(false)], 30);
	assert.deepEqual(units.filter(({ stoppable }) => stoppable).map(({ root, members }) => [root.pid, members.map(({ pid }) => pid)] as const).sort(([a], [b]) => a - b), [[13, [13, 14]], [16, [16, 17]]]);
	assert.equal(units.some(({ members }) => members.some(({ pid }) => pid === 9999 || pid === 31)), false, "the look itself isn't listed");
	assert.doesNotMatch(JSON.stringify(groupsOf(look(all), [chat(false)], 30)), /hunter2|token/);
	assert.equal(unitsOf(look([running(40, 1, "bash -c cat /x/node_modules/@earendil-works/pi-roam/dist/pi-roam.js", TREE)]), []).units[0]?.stoppable, true, "a shell that only names it");
	for (const args of ["/Users/me/Library/Application Support/Pi/env/bin/pi-env", "/Applications/Pi Roam.app/Contents/MacOS/Pi Roam"])
		assert.equal(unitsOf(look([running(40, 1, args, TREE, { program: args })]), []).units[0]?.stoppable, false, args);
	// A folder that is only named alike is an ordinary one.
	assert.equal(unitsOf(look([running(40, 1, "node /home/me/dev/pi-roam-stuff/server.js", TREE)]), []).units[0]?.stoppable, true);
});

it("leaves a person's own apps alone, and lists a browser a tool drives with its folder", () => {
	const app = (name: string, flags: string) => running(10, 1, `/Applications/${name}.app/Contents/MacOS/${name} ${flags}`, `${HOME}/dev/shop`, { program: `/Applications/${name}.app/Contents/MacOS/${name}`, memory: 900 * MB });
	assert.equal(groupsOf(look([app("OrbStack", "")]), [])[0]?.kind, "unknown");
	assert.equal(groupsOf(look([app("Chrome", "--headless=new")]), [])[0]?.kind, "folder");
});

it("names a process without telling its arguments", () => {
	const named = (args: string, program = args.split(" ")[0]!) => labelOf({ args, program });
	assert.equal(named("node /repo/node_modules/.bin/vite --port 3000"), "node vite");
	assert.equal(named("node /opt/bin/pnpm dev --token hunter2"), "pnpm dev");
	assert.equal(named("npm run dev:web"), "npm run dev:web");
	assert.equal(named("python3 -m http.server"), "python3");
	assert.equal(named("/x/chrome-headless-shell --user-data-dir=/hunter2", "chrome-headless"), "chrome-headless-shell");
	assert.equal(named("next-server (v16.0.1)", "next-server (v1"), "next-server");
	const address = `curl https://${["me", "hunter2"].join(":")}@example.com`;
	for (const secret of [address, "node --token hunter2/bin/hunter2 x", "sh -c TOKEN=hunter2 serve", "node -e hunter2", "npm run HUNTER2", "psql hunter2", "node --key hunter2.js", "bash -c hunter2", "node KEY=hunter2.js"])
		assert.doesNotMatch(named(secret), /hunter2/i, secret);
});

it("reads a Mac's answer", () => {
	const out = `@me
90 501 Darwin 10 100 laptop
/Users/me
@disk
/dev/disk3s5 1000 600 400 60% /System/Volumes/Data
@memory
1048576
Mach Virtual Memory Statistics: (page size of 1024 bytes)
Anonymous pages:                100.
Pages purgeable:                 10.
Pages wired down:                20.
Pages occupied by compressor:    30.
@ps
  50     1   501  2048  150.0 01-02:03:04 S    Wed Dec  3 14:28:57 2025     /Applications/My App.app/Contents/MacOS/My App --x
  51     1   501  1024   10.0    01:05 S+   Wed Dec  3 14:28:57 2025     node /x/dev/a.js
  52     1   501  1024   10.0    01:05 Z    Wed Dec  3 14:28:57 2025     (node)
@names
  50 /Applications/My App.app/Contents/MacOS/My App
  51 node
@listen
p51
f20
n*:3000
n[::1]:3000
@cwds
51 /Users/me/dev/my shop
@gone
@runs
`;
	const read = lookOf(out)!;
	assert.equal(read.system, "macOS");
	assert.equal(read.memory.used, 140 * 1024);
	assert.deepEqual(read.disk, { total: 1000 * 1024, used: 600 * 1024 });
	const [app, node, ...rest] = read.processes;
	assert.equal(rest.length, 0, "a dead one isn't listed");
	assert.equal(labelOf(app!), "My App");
	assert.equal(app?.age, 93_784);
	assert.equal(node?.start, "Wed Dec 3 14:28:57 2025");
	assert.equal(node?.cwd, "/Users/me/dev/my shop");
	assert.deepEqual(node?.ports, [3000]);
	assert.equal(lookOf(out.slice(0, 500)), undefined, "cut short");
	assert.equal(lookOf(""), undefined);
});

const folder = realpathSync(mkdtempSync(join(tmpdir(), "command-resources-")));
after(() => rmSync(folder, { recursive: true, force: true }));
const sh = (script: string, args: readonly string[] = []) => execFileSync("sh", ["-c", script, "sh", ...args], { encoding: "utf8", maxBuffer: 1e8 });
const lookNow = () => lookOf(sh(LOOK))!;
const seen = async (pid: number): Promise<Process> => {
	for (let tries = 0; tries < 20; tries++) {
		const found = lookNow().processes.find((each) => each.pid === pid);
		if (found !== undefined) return found;
	}
	throw new Error(`no process ${pid}`);
};
const ended = (child: ReturnType<typeof spawn>) => new Promise<string | null>((done) => ((child.signalCode ?? child.exitCode) === null ? child.once("exit", (_code, signal) => done(signal)) : done(child.signalCode)));

it("sees a removed worktree's process, stops it, and says when it is gone already", async (t) => {
	const tree = join(folder, "worktrees/shop/left over");
	mkdirSync(tree, { recursive: true });
	const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { cwd: tree, stdio: "ignore" });
	t.after(() => child.kill("SIGKILL"));
	const { start } = await seen(child.pid!);
	rmSync(tree, { recursive: true });
	const now = lookNow();
	assert.equal(now.gone.has(tree), true);
	assert.equal(groupsOf(now, []).find(({ key }) => key === tree)?.stale, "Its folder was removed");
	// As if its pid had gone to another process since the page was drawn.
	assert.equal(sh(STOP, [String(child.pid), `${start}1`]).trim(), "changed");
	assert.equal(child.exitCode ?? child.signalCode, null, "left running");
	assert.match(sh(STOP, [String(child.pid), start]).trim(), /^stopped$/);
	assert.equal(await ended(child), "SIGTERM");
	assert.equal(sh(STOP, [String(child.pid), start]).trim(), "gone");
});

it("ends one that doesn't listen, and of those it started only the ones that are still the same", { timeout: 30_000 }, async (t) => {
	const deaf = join(folder, "deaf.mjs");
	writeFileSync(deaf, "process.on('SIGTERM', () => {}); console.log('up'); setInterval(() => {}, 1000)");
	const first = spawn(process.execPath, [deaf], { stdio: ["ignore", "pipe", "ignore"] });
	await new Promise((up) => first.stdout.once("data", up));
	const other = spawn("sleep", ["300"], { stdio: "ignore" });
	t.after(() => [first, other].map((each) => each.kill("SIGKILL")));
	const [one, two] = [await seen(first.pid!), await seen(other.pid!)];
	assert.equal(sh(STOP, [String(one.pid), one.start, String(two.pid), `${two.start}1`]).trim(), "stopped");
	assert.equal(await ended(first), "SIGKILL");
	assert.equal(other.exitCode ?? other.signalCode, null, "another process now: left alone");
});
