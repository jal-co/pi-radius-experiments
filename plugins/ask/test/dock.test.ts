// The forms in a conversation's dock, in a real page: stacked on the composer, and back down behind it once settled.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, RequestInbox, sessionOf, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, ids, openPage, owner as machineOwner, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const SLOT = "[data-jalco-ask-slot]";
const SHEET = `document.querySelector("${SLOT} > section:not([data-leaving])")`;

it("a form comes out of the composer, takes its words as a note and goes back down", { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "ask-dock-"));
	const page = await openPage(
		{ plugins: [new URL("..", import.meta.url).pathname.replace(/\/$/, ""), TEST_MODEL_PROVIDER], as: machineOwner, viewport: { width: 1280, height: 860, phone: false }, colorScheme: "dark" },
		context,
	);
	const { server, browser } = page;
	try {
		const by = { kind: "person", person: page.as.person } as const;
		// What the agent got of each answer is in the next question.
		const code = `
			const ask = (title) => tools.jalco__ask__tools__confirm({ title });
			const first = await ask("Drop the old table?");
			const second = await ask("Noted: " + first.confirmed + ", " + first.note);
			const third = await tools.jalco__ask__tools__questions({ questions: [{ question: "Noted: " + second.note, options: [{ label: "Four" }, { label: "Six" }] }] });
			const fourth = await ask("Noted: " + third.answers[0].selected + ", " + third.note);
			return JSON.stringify(fourth);`;
		const { pi, project } = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const project = (await makeWorkspace(things, Project, { workspace: pi, name: "gallery", input: { folder: ids.folder(folder) }, by }, ctx)).workspace;
			return { pi, project };
		}, context);
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: page.as, script: [callAnswer("codemode", { code }), "Done."] },
			context,
		);
		const made = await server.host.root(
			async (ctx) =>
				sessionOf(
					(await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: project, name: "grid", input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } }, by }, ctx)).workspace,
				),
			context,
		);
		const client = await server.client(page.as, context);
		await client.root(async (ctx) => {
			const conversation = await ctx.get(AgentConversation, { session: made, conversation: ROOT_MAIN });
			await withTicks(conversation, "send")!.submit({ parts: ["go"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		}, context);
		await page.open(`/w/${pi}/${project}/${made}?app=pi.coding.app`);

		await browser.wait(`${SHEET}?.getAnimations().length === 0`);
		const at = await browser.evaluate<{ foot: number; top: number; width: number; composer: number }>(
			`(() => { const s = ${SHEET}.getBoundingClientRect(), c = document.querySelector("[data-composer]").getBoundingClientRect(); return { foot: s.bottom, top: c.top, width: s.width, composer: c.width }; })()`,
		);
		assert.ok(at.foot > at.top, "its foot is behind the composer's top edge");
		assert.ok(at.width < at.composer, "narrower than the composer it comes out of");

		// What goes down is counted as it arrives: it is gone 180 ms later.
		await browser.evaluate(
			`(() => { window.down = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.hasAttribute("data-leaving")) window.down++; }).observe(document.querySelector("${SLOT}"), { childList: true }); })()`,
		);
		const press = (label: string) => browser.evaluate(`[...${SHEET}.querySelectorAll("button")].findLast((b) => b.innerText.trim() === "${label}").click()`);
		const asks = (words: string) => browser.wait(`${SHEET}?.innerText.includes(${JSON.stringify(words)}) && !document.querySelector("${SLOT} > [data-leaving]")`);
		const draft = () => browser.evaluate<string>(`document.querySelector("[data-composer] [data-message]").innerText.trim()`);
		const FIELD = "[data-composer] [data-message]";

		// Answered here, with what the composer holds as its note, which leaves it.
		await browser.type(FIELD, "keep a backup");
		await asks("Sent with your note");
		await press("Yes");
		await browser.wait("window.down === 1");
		await asks("Noted: true, keep a backup");
		await browser.wait(`document.querySelector("${FIELD}").innerText.trim() === ""`);

		// Answered on another screen: what is being written here stays.
		await browser.type(FIELD, "for the next one");
		await client.root(async (ctx) => {
			const { rows } = await (await ctx.get(RequestInbox, {})).page({ limit: 10, closed: false }, ctx);
			await withTicks(await ctx.get(Request, { request: rows[0]!.request }), "respond")!.answer({ answer: { allow: false } }, ctx);
		}, context);
		await browser.wait("window.down === 2");
		await asks("Noted: undefined");
		assert.equal(await draft(), "for the next one");

		// A questions form's note is about all of it.
		await browser.evaluate(`${SHEET}.querySelector("[role=radio]").click()`);
		await browser.wait(`[...${SHEET}.querySelectorAll("button")].at(-1).disabled === false`);
		await press("Submit");
		await asks("Noted: Four, for the next one");

		// Skipped, to reply in the chat: the reply stays in the composer.
		await browser.wait(`document.querySelector("${FIELD}").innerText.trim() === ""`);
		await browser.type(FIELD, "let me explain");
		await press("Skip");
		await browser.wait("window.down === 4");
		assert.equal(await draft(), "let me explain");
		await browser.wait(`document.querySelector("${SLOT}").childElementCount === 0`);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
