// The Machines tab in a real browser on a throwaway Pi: a live chat's process, a removed worktree's, one that looks like
// Pi Roam's, and a machine that can't be reached. Every process stopped here is this test's own.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, sessionOf, ThingsList, until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind, type Resources } from "../contract.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const SHOTS = process.env.COMMAND_SHOTS;
const alive = (pid: number) => {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
};

/** `script` run in `cwd` by nobody still here, as a leftover is: its pid. */
const leave = (script: string, cwd: string) =>
	new Promise<number>((found, failed) => {
		const shell = spawn("sh", ["-c", '"$0" "$1" >/dev/null 2>&1 & echo $!', process.execPath, script], { cwd, stdio: ["ignore", "pipe", "ignore"], detached: true });
		shell.stdout.once("data", (said) => found(Number(String(said))));
		shell.once("error", failed);
	});

it("shows what runs by who started it, and stops only what it may", { skip: BROWSER_SKIP, timeout: 150_000 }, async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), "command-machines-")));
	const folder = (name: string) => join(root, name);
	const [live, removed, fake] = [folder("worktrees/shop/fix-login"), folder("worktrees/shop/old-banner"), folder("node_modules/@earendil-works/pi-roam/dist")];
	const [sale, long] = [folder("worktrees/shop/spring-sale"), folder(`worktrees/shop/${"averylongunbrokenname".repeat(5)}`)];
	const pids: number[] = [];
	const page = await openPage(
		{ plugins: [at("../"), at("../../jalco-sidebar/"), at("../../pierre-theme/"), at("../../ask/"), TEST_MODEL_PROVIDER], as: machineOwner, viewport: { ...DESKTOP, width: 1280, height: 800 }, colorScheme: "dark" },
		context,
	);
	const { server: t, browser } = page;
	const client = await t.client(await machineOwner(t, context), context);
	const shot = async (name: string) => {
		if (!SHOTS) return;
		await new Promise((done) => setTimeout(done, 500));
		await browser.screenshot(join(SHOTS, `machines-${name}.png`));
	};
	try {
		for (const each of [live, removed, fake, sale, long]) await mkdir(each, { recursive: true });
		await writeFile(folder("dev-server.mjs"), 'import { createServer } from "node:http"; createServer((_, to) => to.end("ok")).listen(0, "127.0.0.1");');
		await writeFile(join(fake, "worker.js"), "setInterval(() => {}, 1000)");
		const [chats, left, roam] = [await leave(folder("dev-server.mjs"), live), await leave(folder("dev-server.mjs"), removed), await leave(join(fake, "worker.js"), live)];
		const [over, unknown] = [await leave(folder("dev-server.mjs"), sale), await leave(folder("dev-server.mjs"), long)];
		pids.push(chats, left, roam, over, unknown);
		await new Promise((done) => setTimeout(done, 500));
		await rm(removed, { recursive: true });

		const by = { kind: "person", person: page.as.person } as const;
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const home = await t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "shop", input: { folder: ids.folder(live) }, by }, ctx)).workspace, context);
		const provider = await testModelProvider(t, { workspace: home, by: page.as, script: ["ok"] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const make = (name: string) => t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: home, name, input: { model }, by }, ctx)).workspace, context);
		await make("Fix the login");
		const ended = sessionOf(await make("Plan the sale"));
		const here = await client.root(async (ctx) => {
			const machines = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
			const machine = (await until(machines.list, (list) => list.rows.length > 0, ctx)).rows[0]!.thing;
			const top = await ctx.get(Workspace, { workspace: pi });
			await (withTicks(top, "make")!.makeThing as (args: object, ctx: never) => Promise<unknown>)({ kind: "pi.ssh.host", name: "Laptop", input: { address: { host: "127.0.0.1", port: 1 }, hostKeys: [], signIn: { kind: "system" } } }, ctx as never);
			return machine as string;
		}, context);
		const onBoard = <T>(work: (board: { launched: (args: object, ctx: never) => Promise<unknown>; settle: (args: object, ctx: never) => Promise<{ archived: boolean }>; resources: (args: { machine: string }, ctx: never) => Promise<Resources>; stopProcess: (args: { machine: string; pid: number; start: string }, ctx: never) => Promise<{ kind: string }> }, ctx: never) => Promise<T>) =>
			client.root(async (ctx) => {
				const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
				const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
				return work(withTicks(await ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! }), "write")! as never, ctx as never);
			}, context);

		await onBoard((board, ctx) => board.launched({ session: ended, title: "Plan the sale", machine: here, folder: root, worktree: sale, branch: "sale" }, ctx));
		assert.equal((await onBoard((board, ctx) => board.settle({ session: ended, archiveOnly: true }, ctx))).archived, true);

		// What the server says and refuses, whatever the page shows.
		const now = await onBoard((board, ctx) => board.resources({ machine: here }, ctx));
		assert.equal(now.kind, "live");
		const groups = now.kind === "live" ? now.groups : [];
		const groupOf = (pid: number) => groups.find(({ processes }) => processes.some((each) => each.pid === pid));
		const started = (pid: number) => groupOf(pid)!.processes.find((each) => each.pid === pid)!;
		assert.equal(groupOf(chats)?.name, "Fix the login");
		assert.equal(groupOf(chats)?.stale, undefined);
		assert.equal(groupOf(left)?.stale, "Its folder was removed");
		assert.equal(groupOf(over)?.stale, "Its chat was cleaned up");
		assert.equal(groupOf(unknown)?.kind, "worktree");
		assert.equal(groupOf(unknown)?.stale, undefined, "nobody known isn't stale");
		assert.equal(started(left).stop, true);
		assert.equal(groups.find(({ kind }) => kind === "pi")?.processes.some(({ stop }) => stop), false);
		const start = readFileSync(`/proc/${roam}/stat`, "utf8").replace(/.*\) /, "").split(" ")[19]!;
		await assert.rejects(onBoard((board, ctx) => board.stopProcess({ machine: here, pid: roam, start }, ctx)), /isn't one to stop/);
		const own = readFileSync(`/proc/${process.pid}/stat`, "utf8").replace(/.*\) /, "").split(" ")[19]!;
		await assert.rejects(onBoard((board, ctx) => board.stopProcess({ machine: here, pid: process.pid, start: own }, ctx)), /isn't one to stop/, "the Pi itself");
		assert.deepEqual(await onBoard((board, ctx) => board.stopProcess({ machine: here, pid: left, start: `${started(left).start}1` }, ctx)), { kind: "changed" });
		assert.deepEqual([chats, left, roam].map(alive), [true, true, true]);

		await page.open(`/w/${pi}?app=pi.coding.app`);
		const link = `[...document.querySelectorAll("[data-coding-rail] a")].find((each) => each.textContent.startsWith("Board"))`;
		await browser.wait(`${link} !== undefined`);
		await browser.evaluate(`${link}.click()`);
		const tab = `[...document.querySelectorAll("[data-ui=command] [role=tab]")].find((each) => each.textContent === "Machines")`;
		await browser.wait(`${tab} !== undefined`);
		await browser.evaluate(`${tab}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
		const section = (title: string) => `document.querySelector('[data-ui=command] section[aria-label="${title}"]')`;
		const card = (name: string) => `document.querySelector('[data-machine="${name}"]')`;
		await browser.wait(`${section("old-banner")} !== null && ${section("Fix the login")} !== null`);
		await browser.wait(`${card("Laptop")}?.textContent.includes("Offline")`);
		assert.match((await browser.evaluate(`${card("This device")}.textContent`)) as string, /CPU\d+%.*Memory\d+%.*Disk\d+%/);
		assert.match((await browser.evaluate(`${section("old-banner")}.textContent`)) as string, /Stale: its folder was removed/);
		assert.doesNotMatch((await browser.evaluate(`${section("Fix the login")}.textContent`)) as string, /Stale/);
		assert.equal(await browser.evaluate(`${section("Pi Roam")}.querySelectorAll("button").length`), 0, "no Stop for Pi Roam");
		const fits = async (name: string) =>
			assert.equal(await browser.evaluate(`[...document.querySelectorAll('[data-ui=command] main *, [data-machine] *, [data-ui=command] section *, [role=dialog] *')].some((each) => each.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(each).position !== "absolute")`), false, `fits: ${name}`);
		for (const [name, size] of [["1280", { ...DESKTOP, width: 1280, height: 800 }], ["962", { ...DESKTOP, width: 962, height: 676 }], ["320", { ...PHONE, width: 320 }], ["390", { ...PHONE, width: 390 }]] as const) {
			await browser.size(size);
			await browser.evaluate(`document.activeElement?.blur()`);
			await shot(`dark-${name}`);
			await fits(name);
		}

		const pick = (name: string) => `[...document.querySelectorAll("[data-ui=command] [role=tab]")].find((each) => each.textContent.startsWith("${name}"))`;
		// Every tab can be scrolled to on a phone.
		for (const name of ["Inbox", "Machines"]) {
			await browser.evaluate(`${pick(name)}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
			await browser.wait(`(({ left, right }, row) => left >= row.left - 1 && right <= row.right + 1)(${pick(name)}.getBoundingClientRect(), ${pick(name)}.parentElement.getBoundingClientRect())`);
		}
		await browser.wait(`${section("old-banner")} !== null`);
		// Stop asks; Cancel leaves it, and only the yes stops it.
		const stop = `${section("old-banner")}.querySelector('button[aria-label^="Stop"]')`;
		// The sidebar's drawer is a dialog too, on a phone.
		const asked = `[...document.querySelectorAll("[role=dialog]")].find((each) => each.textContent.includes("Process ${left} on This device"))`;
		const press = (words: string) => browser.evaluate(`[...${asked}.querySelectorAll("button")].find((each) => each.textContent.trim() === "${words}").click()`);
		await browser.evaluate(`${stop}.click()`);
		await browser.wait(`${asked} !== undefined`);
		await shot("stop-390");
		await fits("the question at 390");
		await press("Cancel");
		await browser.wait(`${asked} === undefined`);
		assert.equal(alive(left), true);
		await browser.size({ ...DESKTOP, width: 1280, height: 800 });
		await browser.evaluate(`${stop}.click()`);
		await browser.wait(`${asked} !== undefined`);
		await browser.settled("[role=dialog]");
		await shot("stop-1280");
		await press("Stop");
		await browser.wait(`[...document.querySelectorAll("[data-ui=command] [role=status]")].some((each) => each.textContent.includes("is stopped."))`);
		assert.deepEqual([chats, left, roam].map(alive), [true, false, true]);
		await browser.wait(`${section("old-banner")} === null && ${section("Fix the login")} !== null`);
		await shot("stopped-1280");
		// Checked again because a person said so; still offline, and it says that and nothing else.
		await browser.evaluate(`${card("Laptop")}.querySelector("button").click()`);
		await browser.wait(`${card("Laptop")}.querySelector("button").disabled`);
		await browser.wait(`!${card("Laptop")}.querySelector("button").disabled && ${card("Laptop")}.textContent.includes("Offline")`);
	} finally {
		for (const pid of pids) if (alive(pid)) process.kill(pid, "SIGKILL");
		await page.close(context);
		await rm(root, { recursive: true, force: true });
	}
});
