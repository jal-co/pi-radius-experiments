// The Tasks tab with a goal: its fixes in landing order, a task's row where it has one, and what each waits on.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, sessionOf, ThingsList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, ids, openPage, owner as machineOwner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const THEME = fileURLToPath(new URL("../../pierre-theme/", import.meta.url));
const SHOTS = process.env.COMMAND_SHOTS;

it("shows a goal's plan among the tasks", { skip: BROWSER_SKIP }, async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "command-goals-")));
	const page = await openPage({ plugins: [ROOT, THEME], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" }, context);
	const { server: t, browser } = page;
	try {
		const by = { kind: "person", person: page.as.person } as const;
		const client = await t.client(page.as, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const [api, screen, footer] = await t.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const { workspace } = await makeWorkspace(things, Project, { workspace: pi, name: "shop", input: { folder: ids.folder(folder) }, by }, ctx);
			const made = [];
			for (const name of ["Add the checkout API", "Use the API on the checkout screen", "Tidy the footer"])
				made.push(sessionOf((await makeWorkspace(things, SessionWorkspace, { workspace, name, input: {}, by }, ctx)).workspace));
			return made;
		}, context);
		const thing = await client.root(async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
			const board = withTicks(await ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! }), "write")!;
			await board.launched({ session: api!, title: "Add the checkout API", folder: "/code/shop", branch: "jal/api", blocked: true }, ctx);
			await board.launched({ session: screen!, title: "Use the API on the checkout screen", folder: "/code/shop", branch: "jal/screen" }, ctx);
			await board.launched({ session: footer!, title: "Tidy the footer", folder: "/code/shop", branch: "jal/footer", done: true }, ctx);
			await board.queueFix({ id: "q", text: "Rename the settings page", at: Date.now() }, ctx);
			const { id: goal } = await board.saveGoal({ title: "Faster checkout", call: "1" }, ctx);
			await board.saveFix({ goal, title: "Measure the checkout", state: "done", call: "2" }, ctx);
			await board.saveFix({ goal, title: "Add the checkout API", session: api!, call: "3" }, ctx);
			await board.saveFix({ goal, title: "Use the API on the checkout screen", session: screen!, dependsOn: ["w3"], call: "4" }, ctx);
			await board.saveFix({ goal, title: "Remove the old endpoint", dependsOn: ["w4"], call: "5" }, ctx);
			const long = await board.saveGoal({ title: "Long".repeat(50), call: "6" }, ctx);
			await board.saveFix({ goal: long.id, title: "Only one", call: "7" }, ctx);
			return rows[0]!.thing;
		}, context);
		await page.open(`/w/${pi}/t/${thing}?app=pi.coding.app`);
		const tab = `[...document.querySelectorAll("[role=tab]")].find((each) => each.textContent.startsWith("Tasks"))`;
		await browser.wait(`${tab} !== undefined`);
		await browser.evaluate(`${tab}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
		await browser.wait(`document.querySelector('section[aria-label="Queued fixes"]') !== null`);
		if (SHOTS) {
			for (const [name, size] of [["desktop", DESKTOP], ["foldable", { ...DESKTOP, width: 962, height: 676 }], ["phone", PHONE]] as const) {
				await browser.size(size);
				await browser.settled('section[aria-label="Faster checkout"]');
				await browser.screenshot(join(SHOTS, `goals-${name}.png`));
			}
			await browser.size(DESKTOP);
		}
		const goal = `document.querySelector('section[aria-label="Faster checkout"]')`;
		await browser.wait(`${goal} !== null`);
		const rows = (await browser.evaluate(`[...${goal}.querySelectorAll("li")].map((row) => row.textContent)`)) as string[];
		assert.equal(rows.length, 4);
		assert.match(rows[0]!, /Measure the checkout.*Done/);
		assert.match(rows[1]!, /Add the checkout API/);
		assert.match(rows[2]!, /Waits on w3/);
		assert.match(rows[3]!, /Remove the old endpoint.*Not started, waits on w4/);
		assert.match((await browser.evaluate(`${goal}.querySelector("h2").textContent`)) as string, /1 of 4 done/);
		// A title of any length leaves its count in view.
		await browser.size(PHONE);
		const count = `document.querySelector('section[aria-label^="LongLong"] h2 > span:last-child')`;
		await browser.wait(`${count} !== null && ${count}.getBoundingClientRect().right <= innerWidth`);
		await browser.size(DESKTOP);
		// The sidebar hears which tasks are ready or stuck.
		const ready = `(document.documentElement.getAttribute("data-rail-ready") ?? "").split(" ").sort().join(" ")`;
		await browser.wait(`${ready} === ${JSON.stringify([api, footer].sort().join(" "))}`);
		// A goal's task isn't listed twice.
		const shop = (await browser.evaluate(`document.querySelector('section[aria-label="shop"]').textContent`)) as string;
		assert.match(shop, /Tidy the footer/);
		assert.doesNotMatch(shop, /checkout/);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
