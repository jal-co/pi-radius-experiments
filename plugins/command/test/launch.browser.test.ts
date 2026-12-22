// The Launch card in a real browser: the owner opens Command's chat, picks the machine and presses Launch; the
// session is made, the brief arrives, and Command is told. Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, sessionOf, ThingsList, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";
import { type Board, BoardKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const THEME = fileURLToPath(new URL("../../pierre-theme/", import.meta.url));
const ASK = fileURLToPath(new URL("../../ask/", import.meta.url));
const SHOTS = process.env.COMMAND_SHOTS;

it("launches from the card", { skip: BROWSER_SKIP }, async () => {
	// The repository, and where Launch puts its worktrees.
	const root = await realpath(await mkdtemp(join(tmpdir(), "command-launch-")));
	const folder = join(root, "repo");
	execFileSync("sh", ["-c", `git init -q -b main '${folder}' && git -C '${folder}' -c user.name=a -c user.email=a@b commit -q --allow-empty -m one`]);
	process.env.COMMAND_WORKTREES = join(root, "worktrees");
	const page = await openPage(
		{ plugins: [ROOT, THEME, ASK, TEST_MODEL_PROVIDER], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { server: t, browser } = page;
	try {
		const owner = page.as;
		const by = { kind: "person", person: owner.person } as const;
		const client = await t.client(owner, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const hq = await t.host.root(
			async (ctx) =>
				(await makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "hq", input: { folder: ids.folder(folder) }, by }, ctx)).workspace,
			context,
		);
		const later = { title: "Tidy the footer", goal: "The footer is tidy", context: "Later", folder: "/nonexistent" };
		const args = { title: "Fix the login", goal: "Login works again", context: "He said: login is broken", folder };
		const issue = { id: "ENG-7", title: "Show the empty state", url: "https://linear.app/x/issue/ENG-7", state: "Todo", team: "ENG" };
		const other = { ...issue, id: "ENG-8", title: "Fix the footer", url: "https://linear.app/x/issue/ENG-8" };
		const code = `await tools.jalco__command__board__set_issues(${JSON.stringify({ issues: [issue, other] })}); await tools.jalco__command__board__dispatch(${JSON.stringify(args)}); return JSON.stringify(await tools.jalco__command__board__dispatch(${JSON.stringify(later)}))`;
		// What launched sessions use, and Command's own.
		await testModelProvider(t, { workspace: pi, by: owner, script: ["On it.", "On it too."] }, context);
		const provider = await testModelProvider(
			t,
			{ workspace: hq, by: owner, script: [callAnswer("codemode", { code }), "Dispatched. Press Launch.", "It's launched.", "Not now, then."] },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const command = await t.host.root(
			async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: hq, name: "Command", input: { model }, by }, ctx)).workspace),
			context,
		);
		type Scope = Parameters<Parameters<typeof client.root>[0]>[0];
		const board = async (ctx: Scope) => {
			const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the board", ctx));
			return ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! });
		};
		await client.root(async (ctx) => withTicks(await board(ctx), "write")!.setCoordinator({ session: command }, ctx), context);
		await client.root(async (ctx) => {
			const feed = await ctx.get(AgentConversation, { session: command, conversation: ROOT_MAIN });
			await withTicks(feed, "send")!.submit({ parts: ["Fix the login"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		}, context);

		await page.open(`/w/${pi}/${hq}/${command}?app=pi.coding.app`);
		// Both dispatches stand stacked on the composer, in Ask's slot, where the coordinator's words can't push them away.
		const docked = `[...document.querySelectorAll("[data-jalco-ask-slot] > section:not([data-leaving])")]`;
		// One whole form at a time; the next is named above it.
		await browser.wait(`${docked}.length === 1 && ${docked}[0].textContent.includes("Next: Launch: Tidy the footer")`);
		const shown = `${docked}[0]`;
		assert.match(await browser.evaluate(`${shown}.querySelector("h3").textContent`), /Launch: Fix the login/);
		// Show brings the next one down; the first waits above it now.
		const pressIn = (words: string) => `[...${shown}.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(words)}).click()`;
		await browser.evaluate(pressIn("Show"));
		await browser.wait(`${shown}.querySelector("h3")?.textContent.includes("Tidy the footer") && ${shown}.textContent.includes("Next: Launch: Fix the login")`);
		await browser.evaluate(pressIn("Show"));
		await browser.wait(`${shown}.querySelector("h3")?.textContent.includes("Fix the login")`);
		const inSlot = `[...document.querySelectorAll("[data-jalco-ask-slot] button")].find((b) => b.textContent.trim() === "Launch")`;
		await browser.wait(`${inSlot} !== undefined`);
		const launch = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Launch")`;
		await browser.wait(`${launch} !== undefined`);
		// The machine with the repository is picked by itself, and says so.
		await browser.wait(`document.querySelector('[role=radiogroup] [role=radio]')?.getAttribute("aria-checked") === "true"`);
		await browser.wait(`document.querySelector('[role=radiogroup]').textContent.includes("Repository there")`);
		await browser.wait(`${launch} && !${launch}.disabled`);
		if (SHOTS) {
			await browser.settled("[data-jalco-ask-slot] > section");
			await browser.screenshot(join(SHOTS, "dispatch-card.png"));
			await browser.size(PHONE);
			await browser.wait(`${launch} !== undefined`);
			await browser.settled("[data-jalco-ask-slot] > section");
			await browser.screenshot(join(SHOTS, "dispatch-card-phone.png"));
		}
		await browser.evaluate(`document.querySelector('[role=radiogroup] [role=radio]').click()`);
		await browser.wait(`${launch} && !${launch}.disabled`);
		await browser.evaluate(`${launch}.click()`);
		await browser.wait(`[...document.querySelectorAll("a")].some((a) => a.textContent.includes("Open the session"))`);
		// Launched: back in its card; the other comes down to the composer, until Not now.
		if (SHOTS) await browser.screenshot(join(SHOTS, "dispatch-done.png"));
		await browser.wait(`${shown}?.querySelector("h3")?.textContent.includes("Launch: Tidy the footer")`);
		await browser.settled("[data-jalco-ask-slot] > section:not([data-leaving])");
		await browser.wait(`[...${docked}[0].querySelectorAll("button")].some((b) => b.textContent.trim() === "Launch" && !b.disabled)`);
		await browser.evaluate(`[...${docked}[0].querySelectorAll("button")].find((b) => b.textContent.trim() === "Not now").click()`);
		await browser.wait(`${docked}.length === 0`);

		const now = (await client.root(async (ctx) => until(withTicks(await board(ctx), "read")!.board, (b) => b.tasks.length > 0, ctx), context)) as Board;
		assert.equal(now.tasks.length, 1);
		const [task] = now.tasks;
		assert.equal(task!.folder, folder);
		assert.equal(task!.title, "Fix the login");
		// Its own worktree, on its branch, and the session in it.
		assert.match(task!.worktree!, new RegExp(`^${root}/worktrees/repo-[0-9a-f]{12}/jal-fix-the-login-[0-9a-f]{24}$`));
		assert.equal(execFileSync("git", ["-C", task!.worktree!, "branch", "--show-current"]).toString().trim(), task!.branch);
		assert.equal(task!.base, "HEAD");
		const says = (session: typeof command, text: string) =>
			client.root(async (ctx) => {
				const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
				await until(feed.view, (view) => JSON.stringify(view).includes(text), within(text, ctx));
			}, context);
		await says(task!.session, "Goal: Login works again");
		await says(task!.session, "On it.");
		await says(command, "It's launched.");

		// The Issues tab's Launch: the same machine and folder, a session of its own.
		const thing = await client.root(async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			return (await until(things.list, (list) => list.rows.length > 0, ctx)).rows[0]!.thing;
		}, context);
		await page.open(`/w/${pi}/t/${thing}?app=pi.coding.app`);
		const tab = `[...document.querySelectorAll("[role=tab]")].find((each) => each.textContent.startsWith("Issues"))`;
		await browser.wait(`${tab} !== undefined`);
		await browser.evaluate(`${tab}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
		await browser.wait(`${launch} !== undefined`);
		await browser.evaluate(`${launch}.click()`);
		const dialog = `document.querySelector("[role=radiogroup]")?.closest("[role=dialog]")`;
		await browser.wait(`${dialog}?.querySelector("[role=radiogroup] [role=radio]") != null`);
		await browser.evaluate(`${dialog}.querySelector("[role=radiogroup] [role=radio]").click()`);
		await browser.type("[role=dialog] input[id$=folder]", folder);
		const press = `[...${dialog}.querySelectorAll("button")].find((b) => b.textContent.trim() === "Launch")`;
		await browser.wait(`!${press}.disabled`);
		await browser.evaluate(`${press}.click()`);
		const both = (await client.root(async (ctx) => until(withTicks(await board(ctx), "read")!.board, (b) => b.tasks.length > 1, within("the second task", ctx)), context)) as Board;
		const second = both.tasks.find((each) => each.issue === "ENG-7")!;
		await says(second.session, "Goal: Resolve ENG-7: Show the empty state");
		await browser.wait(`location.pathname.includes(${JSON.stringify(second.session)})`);
		assert.notEqual(task!.session, second.session);
		assert.notEqual(second.worktree, task!.worktree);
		assert.equal((await stat(second.worktree!)).isDirectory(), true);

		// A folder with no repository: said, with a way back, and nothing made.
		await page.open(`/w/${pi}/t/${thing}?app=pi.coding.app`);
		await browser.wait(`${tab} !== undefined`);
		await browser.evaluate(`${tab}.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))`);
		await browser.wait(`${launch} !== undefined`);
		await browser.evaluate(`${launch}.click()`);
		await browser.wait(`${dialog}?.querySelector("[role=radiogroup] [role=radio]") != null`);
		await browser.evaluate(`${dialog}.querySelector("[role=radiogroup] [role=radio]").click()`);
		// The folder it remembers for ENG on this machine, changed to one with nothing in it.
		assert.equal(await browser.evaluate(`document.querySelector("[role=dialog] input[id$=folder]").value`), folder);
		await browser.evaluate(`(() => { const input = document.querySelector("[role=dialog] input[id$=folder]"); input.focus(); input.select(); })()`);
		await browser.evaluate(`document.execCommand("insertText", false, ${JSON.stringify(join(root, "none"))})`);
		// Looked at before Launch: said under the folder.
		await browser.wait(`${dialog}?.textContent.includes("No git repository there")`);
		if (SHOTS) await browser.screenshot(join(SHOTS, "launch-missing-before.png"));
		await browser.wait(`!${press}.disabled`);
		await browser.evaluate(`${press}.click()`);
		await browser.wait(`${dialog}?.textContent.includes("There is no git repository at")`);
		await browser.wait(`[...${dialog}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Change it")`);
		if (SHOTS) await browser.screenshot(join(SHOTS, "launch-missing.png"));
	} finally {
		await page.close(context);
		delete process.env.COMMAND_WORKTREES;
		await rm(root, { recursive: true, force: true });
	}
});
