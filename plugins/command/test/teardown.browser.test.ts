// A task's teardown in a real browser: the card says what happens and shows the report; a press confirms it.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, sessionOf, ThingsList, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../contract.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const SHOTS = process.env.COMMAND_SHOTS;

it("asks before a task is cleaned up", { skip: BROWSER_SKIP }, async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "command-teardown-")));
	const page = await openPage(
		{ plugins: [at("../"), at("../../pierre-theme/"), at("../../ask/"), TEST_MODEL_PROVIDER], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { server: t, browser } = page;
	try {
		const by = { kind: "person", person: page.as.person } as const;
		const client = await t.client(page.as, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const home = await t.host.root(
			async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "shop", input: { folder: ids.folder(folder) }, by }, ctx)).workspace,
			context,
		);
		const report = `The footer is tidy: commit abc1234 on jal/footer, PR #12 merged.\n\nLeft: ${"averylongunbrokenword".repeat(20)}\n${"A line of the report.\n".repeat(20)}`;
		const code = `return JSON.stringify(await tools.jalco__command__board__teardown(${JSON.stringify({ report })}))`;
		const provider = await testModelProvider(t, { workspace: home, by: page.as, script: [callAnswer("codemode", { code }), "Bye."] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const task = await t.host.root(
			async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: home, name: "Tidy the footer", input: { model }, by }, ctx)).workspace),
			context,
		);
		await client.root(async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
			const board = withTicks(await ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! }), "write")!;
			await board.launched({ session: task, title: "Tidy the footer", folder, branch: "jal/footer" }, ctx);
			const feed = await ctx.get(AgentConversation, { session: task, conversation: ROOT_MAIN });
			await withTicks(feed, "send")!.submit({ parts: ["We're done, clean up"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		}, context);
		await page.open(`/w/${pi}/${home}/${task}?app=pi.coding.app`);
		const card = `document.querySelector("[data-jalco-ask-slot] > section:not([data-leaving])")`;
		const button = (words: string) => `[...(${card}?.querySelectorAll("button") ?? [])].find((each) => each.textContent.trim() === ${JSON.stringify(words)})`;
		await browser.wait(`${button("Clean up")} !== undefined && !${button("Clean up")}.disabled`);
		assert.match((await browser.evaluate(`${card}.textContent`)) as string, /Tidy the footer.*removes its worktree.*The footer is tidy/s);
		for (const [name, size] of [["desktop", DESKTOP], ["phone", PHONE], ["narrow", { ...PHONE, width: 320 }]] as const) {
			await browser.size(size);
			await browser.settled("[data-jalco-ask-slot] > section");
			assert.equal(await browser.evaluate(`[...${card}.querySelectorAll("*")].some((each) => each.getBoundingClientRect().right > innerWidth + 1)`), false, `fits: ${name}`);
			if (SHOTS) await browser.screenshot(join(SHOTS, `teardown-${name}.png`));
		}
		await browser.size(DESKTOP);
		await browser.wait(`${button("Clean up")} !== undefined && !${button("Clean up")}.disabled`);
		await browser.evaluate(`${button("Clean up")}.click()`);
		await browser.wait(`document.body.textContent.includes("Bye.")`);
		await browser.wait(`${button("Clean up")} === undefined`);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
