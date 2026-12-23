// Cmd+W in a real page that takes itself for a Mac's: which tab closes, what stays, and what keeps running.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner as machineOwner, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CONTROL = 2;
const COMMAND = 4;
const SHIFT = 8;
const FRAME = "iframe[data-html-widgets-frame]";
const FIELDS = "[data-pane-body] [contenteditable=true], [data-pane-body] textarea";
const HTML = `<!doctype html><body style="margin:0"><input style="width:100%;height:100vh"></body>`;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A page with Cmd+W set as the README says, and a session whose model answers with `script`. */
async function opened(script: readonly string[]) {
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" }, context);
	const { server: t, browser } = page;
	await writeFile(join(t.dataDir, "keybindings.json"), JSON.stringify({ "pi.layout.close": { add: ["mod+w"] } }));
	await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: `Object.defineProperty(navigator, "platform", { get: () => "MacIntel" })` });
	const by = { kind: "person", person: page.as.person } as const;
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(t, { workspace: pi, by: page.as, script }, context);
	const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } } as const;
	const { workspace: session } = await t.host.root(async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name: "Work", input, by }, ctx), context);
	const panes = () => browser.evaluate<number>(`document.querySelectorAll("[data-pane-group]").length`);
	const press = async (key: string, modifiers: number) => {
		const code = key === ";" ? "Semicolon" : `Key${key.toUpperCase()}`;
		const windowsVirtualKeyCode = key === ";" ? 186 : key.toUpperCase().charCodeAt(0);
		for (const type of ["rawKeyDown", "keyUp"]) await browser.call("Input.dispatchKeyEvent", { type, key, code, modifiers, windowsVirtualKeyCode });
		await wait(400);
	};
	/** Opens the view at `piece` beside the chat. */
	const beside = async (piece: string) => {
		await page.open(`/w/${pi}/${session}/-/${piece}?app=pi.coding.app`);
		await browser.wait(`document.querySelectorAll("[data-pane-group]").length === 2`);
	};
	return { page, t, browser, by, session, panes, press, beside };
}

it("closes the focused tab and never the chat", { skip: BROWSER_SKIP }, async () => {
	const { page, t, browser, by, session, panes, press, beside } = await opened([]);
	try {
		const { thing: widget } = await t.host.root(async (ctx) => makeThing(await ctx.get(Things, {}), WidgetKind, { workspace: session, name: "Chart", input: { html: HTML }, by }, ctx), context);
		const openWidget = async () => {
			await beside(`~thing/${widget}`);
			await browser.wait(`document.querySelector("${FRAME}")`);
			await wait(400);
		};
		const focusBeside = () => browser.evaluate(`document.querySelector("${FRAME}").closest("[data-pane-body]").focus()`);
		const closed = async (how: string) => {
			assert.equal(await browser.evaluate(`document.querySelector("${FRAME}") === null`), true, `${how}: the widget closed`);
			assert.equal(await panes(), 1, `${how}: the chat is left`);
			assert.equal(await browser.evaluate(`document.activeElement.closest("[data-pane-body]") !== null`), true, `${how}: the focus is in the chat`);
		};

		await openWidget();
		await focusBeside();
		await press("w", COMMAND);
		await closed("around the widget");

		const address = await browser.evaluate("location.href");
		await press("w", COMMAND);
		assert.equal(await browser.evaluate("location.href"), address, "the chat alone stays");
		assert.equal(await panes(), 1);

		await openWidget();
		await browser.click(FIELDS);
		await press("w", COMMAND);
		assert.equal(await panes(), 2, "from the chat, the widget stays");

		await openWidget();
		await focusBeside();
		await press(";", COMMAND);
		await press("w", 0);
		await closed("the keys it had");

		// The address names the chat: a click in a widget must be enough to say which tab is meant.
		await openWidget();
		await browser.click(FIELDS);
		await browser.click(FRAME);
		assert.equal(await browser.evaluate("document.activeElement.tagName"), "IFRAME");
		await press("w", CONTROL);
		assert.equal(await panes(), 2, "Ctrl+W closes nothing");
		await press("w", COMMAND);
		await closed("inside the widget");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("stops nothing that runs in the tab it closes", { skip: BROWSER_SKIP }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "close-tab-"));
	const [ticks, conversation, typed] = ["ticks", "conversation", "typed"].map((name) => join(folder, name)) as [string, string, string];
	const run = callAnswer("codemode", { code: `return await tools.bash({ command: ${JSON.stringify(`for i in $(seq 80); do echo $$ >> ${ticks}; sleep 0.25; done`)} })` });
	const spawn = callAnswer("codemode", {
		code: `const { conversation } = await tools.pi__subagents__tools__spawn({ name: "helper", task: "Work" }); return await tools.bash({ command: "echo " + conversation + " > ${conversation}" })`,
	});
	const { page, t, browser, session, panes, press, beside } = await opened([spawn, run, run, "Done."]);
	/** How often each running program has written to `file`. */
	const written = async (file: string) => {
		const counts = new Map<string, number>();
		for (const line of (await readFile(file, "utf8").catch(() => "")).split("\n").filter(Boolean)) counts.set(line, (counts.get(line) ?? 0) + 1);
		return counts;
	};
	const running = async (file: string, programs: number) => {
		while ((await written(file)).size < programs) await wait(200);
	};
	const stillRuns = async (file: string) => {
		const before = await written(file);
		await wait(1500);
		for (const [program, count] of await written(file)) assert.ok(count > before.get(program)!, "it still runs");
	};
	try {
		const client = await t.client(page.as, context);
		await client.root(async (ctx) => {
			const talk = await ctx.get(AgentConversation, { session: sessionOf(session), conversation: ROOT_MAIN });
			await withTicks(talk, "send")!.submit({ parts: ["go"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		}, context);
		// The chat's own program and the subagent's.
		await running(ticks, 2);
		await beside(`~side/pi.subagents.pane/${(await readFile(conversation, "utf8")).trim()}`);
		const field = `[...document.querySelectorAll("${FIELDS}")].find((each) => each.closest("[data-focused]"))`;
		await browser.wait(field);
		await browser.evaluate(`${field}.focus()`);
		await press("w", COMMAND);
		assert.equal(await panes(), 1, "the subagent's tab closed, from its text field");
		await stillRuns(ticks);

		await press("t", COMMAND | SHIFT);
		await browser.wait(`document.querySelectorAll("[data-pane-group]").length === 2 && document.activeElement.closest("[data-focused]") && document.activeElement.matches("textarea, input, [contenteditable=true]")`);
		await wait(1500);
		await browser.call("Input.insertText", { text: `while sleep 0.2; do echo x >> ${typed}; done` });
		await browser.enter();
		await running(typed, 1);
		await press("w", CONTROL);
		assert.equal(await panes(), 2, "Ctrl+W is the terminal's");
		await press("w", COMMAND);
		assert.equal(await panes(), 1, "the terminal's tab closed");
		await stillRuns(typed);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
