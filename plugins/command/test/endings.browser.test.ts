// Stash, Clean up and Find past chats in the sidebar, in a real browser with jalco-sidebar's list, wide and at 320.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const SHOTS = process.env.COMMAND_SHOTS;

it("stashes, brings back, cleans up and finds from the sidebar", { skip: BROWSER_SKIP }, async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "command-endings-")));
	const page = await openPage(
		{ plugins: [at("../"), at("../../jalco-sidebar/"), at("../../pierre-theme/"), at("../../ask/"), TEST_MODEL_PROVIDER], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { server: t, browser } = page;
	const shot = async (name: string) => SHOTS && (await browser.screenshot(join(SHOTS, `${name}.png`)));
	try {
		const by = { kind: "person", person: page.as.person } as const;
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const home = await t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "shop", input: { folder: ids.folder(folder) }, by }, ctx)).workspace, context);
		const provider = await testModelProvider(t, { workspace: home, by: page.as, script: ["ok"] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const make = (name: string) =>
			t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: home, name, input: { model }, by }, ctx)).workspace, context);
		const open = await make("Tidy the footer");
		const sale = await make("Plan the spring sale");
		const long = `Fix ${"averylongunbrokenname".repeat(5)} <b>&amp;</b> 🧾`;
		const fix = await make(long);
		await page.open(`/w/${pi}/${home}/${open}?app=pi.coding.app`);
		const row = (id: string) => `document.querySelector('[data-threads-row="${id}"]')`;
		const button = (label: string) => `[...document.querySelectorAll("button")].find((each) => (each.getAttribute("aria-label") ?? each.textContent.trim()) === ${JSON.stringify(label)})`;
		const press = async (label: string) => {
			await browser.wait(`${button(label)} !== undefined && !${button(label)}.disabled`);
			await browser.evaluate(`${button(label)}.click()`);
		};
		const fits = async (name: string) =>
			assert.equal(await browser.evaluate(`[...document.querySelectorAll('[data-command-endings] *, [role="dialog"] *')].some((each) => each.getBoundingClientRect().right > innerWidth + 1)`), false, `fits: ${name}`);

		await browser.wait(`${row(sale)} !== null && ${button("Find past chats")} !== undefined`);
		assert.doesNotMatch((await browser.evaluate("document.querySelector('[data-coding-rail]').textContent")) as string, /settle|archiv/i);
		await shot("after-desktop");

		// Stash, until he brings it back: the chat leaves its place for Stashed, and stays open.
		await browser.evaluate(`${button("Stash Plan the spring sale")}.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }))`);
		await browser.wait(`document.querySelector("[data-threads-presets]") !== null`);
		await shot("stash-menu");
		await browser.evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find((each) => each.textContent.startsWith("Until I bring it back")).click()`);
		await browser.wait(`${row(sale)} === null`);
		const fold = `document.querySelector('[data-threads-group="snoozed"] button[aria-expanded]')`;
		await browser.wait(`${fold}?.textContent.startsWith("Stashed")`);
		await browser.evaluate(`${fold}.click()`);
		await browser.wait(`${row(sale)} !== null`);
		assert.equal(await browser.evaluate(`[...document.querySelectorAll("[data-coding-rail] button")].filter((each) => each.textContent.startsWith("Stashed")).length`), 1, "one Stashed");
		await shot("stashed");
		await browser.evaluate(`[...${row(sale)}.querySelectorAll("button")].find((each) => each.textContent.trim() === "Bring back").click()`);
		await browser.wait(`${row(sale)}?.closest('[data-threads-group="repo"]') !== null && ${fold} === null`);
		assert.doesNotMatch((await browser.evaluate("document.querySelector('[data-coding-rail]').textContent")) as string, /snooz|wake/i);

		// Clean up asks first; Cancel leaves it. The open one leaves for the board.
		await press("Clean up Plan the spring sale");
		await browser.wait(`document.querySelector('[role="dialog"]')?.textContent.includes("No files are touched")`);
		await browser.settled('[role="dialog"]');
		await shot("after-clean-up");
		await press("Cancel");
		await browser.wait(`document.querySelector('[role="dialog"]') === null`);
		assert.equal(await browser.evaluate(`${row(sale)} !== null`), true);
		for (const name of ["Plan the spring sale", long]) {
			await press(`Clean up ${name}`);
			await browser.wait(`document.querySelector('[role="dialog"]') !== null`);
			await press("Clean up");
			await browser.wait(`${row(name === long ? fix : sale)} === null`);
		}
		await browser.wait(`!location.pathname.includes("${sale}")`);

		await press("Find past chats");
		await browser.wait(`document.querySelectorAll("[data-past]").length === 2`);
		await browser.settled('[role="dialog"]');
		await shot("after-find-desktop");
		await browser.evaluate(`(() => { const field = document.querySelector('[role="dialog"] input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "spring"); field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
		await browser.wait(`document.querySelectorAll("[data-past]").length === 1`);
		await press("Bring back Plan the spring sale");
		await browser.wait(`${row(sale)} !== null && location.pathname.includes("${sale}") && document.querySelector('[role="dialog"]') === null`);

		// The board has the same stash: z puts the chat with the sidebar's Stashed, and z again brings it back.
		await browser.evaluate(`[...document.querySelectorAll("[data-coding-rail] a")].find((each) => each.textContent.startsWith("Board")).click()`);
		const tab = `[...document.querySelectorAll("[role=tab]")].find((each) => each.textContent.startsWith("Tasks"))`;
		await browser.wait(`${tab} !== undefined`);
		await browser.evaluate(`${tab}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
		const task = `document.querySelector('[data-row="${sale}"]')`;
		const z = async () => {
			await browser.evaluate(`${task}.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))`);
			await browser.evaluate(`(document.activeElement?.blur(), window.dispatchEvent(new KeyboardEvent("keydown", { key: "z" })))`);
		};
		await browser.wait(`${task} !== null`);
		await z();
		await browser.wait(`${fold} !== null && ${task}?.textContent.includes("Stashed")`);
		await shot("board-stashed");
		await z();
		await browser.wait(`${fold} === null && ${task} !== null && !${task}.textContent.includes("Stashed")`);

		// A foldable, open: the list stays beside the chat.
		await browser.size({ ...DESKTOP, width: 962, height: 676 });
		await browser.wait(`${button("Find past chats")}?.getBoundingClientRect().bottom <= innerHeight`);
		await fits("962 by 676");
		await shot("after-962");
		await browser.size({ ...PHONE, width: 320 });
		await browser.evaluate(`document.querySelector('[data-coding-rail-open], button[aria-label*="idebar"], button[aria-label*="ession"]')?.click()`);
		await browser.wait(`${button("Find past chats")}?.getBoundingClientRect().left >= 0`);
		await new Promise((done) => setTimeout(done, 600));
		await fits("the drawer at 320");
		await shot("after-320");
		// By a finger: Stash from the row's ⋯, and back, at 320 and at 390.
		const choose = async (words: string) => {
			const item = `[...document.querySelectorAll('[role="menuitem"], [role="dialog"] button')].find((each) => each.textContent.trim().startsWith(${JSON.stringify(words)}))`;
			await browser.wait(`${item} !== undefined`);
			await browser.evaluate(`${item}.click()`);
		};
		for (const width of [320, 390]) {
			await browser.size({ ...PHONE, width });
			await browser.evaluate(`${row(open)}.querySelector("[data-coding-more]").click()`);
			await choose("Stash…");
			await browser.wait(`document.querySelector('[role="dialog"]')?.textContent.includes("Until I bring it back")`);
			await new Promise((done) => setTimeout(done, 500));
			await fits(`stash at ${width}`);
			await shot(`stash-${width}`);
			await choose("Until I bring it back");
			await browser.wait(`${fold} !== null`);
			if ((await browser.evaluate(`${fold}.getAttribute("aria-expanded")`)) === "false") await browser.evaluate(`${fold}.click()`);
			await browser.wait(`${row(open)} !== null`);
			await new Promise((done) => setTimeout(done, 500));
			await shot(`stashed-${width}`);
			await browser.evaluate(`${row(open)}.querySelector("[data-coding-more]").click()`);
			await choose("Bring back");
			await browser.wait(`${fold} === null`);
			await new Promise((done) => setTimeout(done, 500));
		}
		await browser.size({ ...PHONE, width: 320 });
		// Clean up from the row's ⋯, then Find from the drawer.
		await browser.evaluate(`${row(open)}.querySelector("[data-coding-more]").click()`);
		await browser.wait(`[...document.querySelectorAll('[role="menuitem"], [role="dialog"] button')].some((each) => each.textContent.trim() === "Clean up")`);
		const sheet = (await browser.evaluate(`[...document.querySelectorAll('[role="menuitem"], [role="dialog"] button')].map((each) => each.textContent.trim()).join("|")`)) as string;
		assert.match(sheet, /Stash…\|Clean up/);
		assert.doesNotMatch(sheet, /Archive|Settle|Snooze/);
		await browser.evaluate(`[...document.querySelectorAll('[role="menuitem"], [role="dialog"] button')].find((each) => each.textContent.trim() === "Clean up").click()`);
		await browser.wait(`document.body.textContent.includes("No files are touched")`);
		await new Promise((done) => setTimeout(done, 500));
		await fits("clean up at 320");
		await shot("after-clean-up-320");
		await press("Cancel");
		await browser.wait(`!document.body.textContent.includes("No files are touched")`);
		await press("Find past chats");
		await browser.wait(`document.querySelectorAll("[data-past]").length === 1`);
		await new Promise((done) => setTimeout(done, 500));
		await fits("find at 320");
		const type = (words: string) => browser.evaluate(`(() => { const field = document.querySelector('[role="dialog"] input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(words)}); field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
		for (const hostile of [`%_'"; DROP TABLE x;-- \\`, "مرحبا (.*) [", "x".repeat(300)]) {
			await type(hostile);
			await browser.wait(`document.querySelector('[role="dialog"]').textContent.includes("No past chat matches.")`);
			assert.equal(await browser.evaluate(`document.querySelector('[role="dialog"] [role="alert"]') === null`), true, hostile);
			await type("🧾 <b>");
			await browser.wait(`document.querySelectorAll("[data-past]").length === 1`);
		}
		await shot("after-find-320");
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
