// The lines in a real browser: what each message becomes, the whole of it by keyboard, the ones that fold, the sent
// ones, and Pi's own look for everyone else. Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OTHER = "01a00000-0000-7000-8000-000000000001";

it("draws messages between agents", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: machineOwner, viewport: DESKTOP, colorScheme: "dark" }, context);
	const { server: t, browser } = page;
	try {
		const owner = page.as;
		const by = { kind: "person", person: owner.person } as const;
		const client = await t.client(owner, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const session = async (name: string, script: readonly string[]) => {
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } } as const;
			return t.host.root(async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name, input, by }, ctx)).workspace), context);
		};
		const task = await session("Fix the login", ["Fine.", "Fine."]);
		const long = `Reply: It is fixed.\n\n${"More about it. ".repeat(30)}`;
		const code = `await tools.pi__agent_to_agent__messages__send({ session: ${JSON.stringify(task)}, message: ${JSON.stringify(long)} }); return "sent"`;
		const here = await session("Hub", ["One.", "Two.", "Three.", "Four.", callAnswer("codemode", { code }), "Told.", callAnswer("codemode", { code: 'await tools.bash({ command: "sleep 3" }); return "waited"' }), "All in."]);
		const saw = (text: string) =>
			client.root(async (ctx) => {
				const feed = withTicks(await ctx.get(AgentConversation, { session: here, conversation: ROOT_MAIN }), "read")!;
				await until(feed.view, (view) => JSON.stringify(view).includes(text), within(text, ctx));
			}, context);
		const agent: InputAuthor = { kind: "agent", session: task, name: "Fix the login" };
		const send = (text: string, author: InputAuthor = agent, whenBusy: "steer" | "followUp" = "followUp") =>
			t.host.root(async (root) => (await root.get(SessionControl, { session: here })).send({ text, author, requestId: uuidv7(), whenBusy }, root), context);
		await send(`Task report: ready for review.\nTask: Fix the login (session ${OTHER})\nNote: Done in 1a2b3c4. Not pushed.`);
		await saw("One.");
		await send('Request: Try it once.\n\n> as we said\n\na__board__launch({ title: "Throwaway" })\n\nThen stop.');
		await saw("Two.");
		await send(`Task report: stuck.\nTask: Fix the login (session ${OTHER})\nNote: Which one goes first?`);
		await saw("Three.");
		await send("The disk is almost full.", { kind: "plugin", plugin: "acme.disk" as never, name: "Disk" });
		await saw("Four.");
		const say = (text: string) =>
			client.root(async (ctx) => {
				const feed = await ctx.get(AgentConversation, { session: here, conversation: ROOT_MAIN });
				await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
			}, context);
		await say("Tell them.");
		await saw("Told.");
		await say("Wait for the rest.");
		await saw("sleep 3");
		await Promise.all(["Update: Rebased.", "Update: Tested.", "Reply: Yes."].map((text) => send(text, agent, "steer")));
		await saw("All in.");

		await page.open(`/w/${pi}/${here}?app=pi.coding.app`);
		const line = (words: string) => `[...document.querySelectorAll("[data-agent-line]")].find((each) => each.textContent.includes(${JSON.stringify(words)}))`;
		const shows = (words: string) => browser.evaluate(`${line(words)}?.textContent ?? ""`) as Promise<string>;
		await browser.wait(`${line("Ready for review")} && ${line("3 messages")}`);

		// A report: its state, its sender and its first sentence; no ids.
		assert.match(await shows("Ready for review"), /^Ready for reviewFix the loginDone in 1a2b3c4\./);
		assert.equal(await browser.evaluate(`${line("Ready for review")}.closest("article").textContent.includes("Task report")`), true);
		assert.equal(await browser.evaluate(`getComputedStyle(${line("Ready for review")}.nextElementSibling).display`), "none");
		// The message is still named by its sender.
		assert.equal(await browser.evaluate(`(() => { const a = ${line("Ready for review")}.closest("article"); return document.getElementById(a.getAttribute("aria-labelledby"))?.textContent; })()`), "Fix the login");

		// What needs a person is open by itself.
		assert.match(await shows("Needs you"), /Which one goes first\?Open chat/);

		// The whole of a request, by keyboard, from its own record: its quote's mark and its sender's session too.
		const request = line("Try it once.");
		await browser.evaluate(`${request}.querySelector("button").focus()`);
		await browser.enter();
		await browser.wait(`${request}.querySelector("button").getAttribute("aria-expanded") === "true" && ${request}.textContent.includes("> as we said")`);
		assert.match(await shows("Try it once."), /launchThrowaway/);
		assert.equal(await browser.evaluate(`${request}.querySelector("a[href]").getAttribute("href").includes(${JSON.stringify(task)})`), true);
		await browser.evaluate(`[...${request}.querySelectorAll("button")].find((each) => each.textContent === "As sent").click()`);
		await browser.wait(`${request}.textContent.includes('a__board__launch({ title: "Throwaway" })')`);

		// Three in a row are one line, until pressed.
		const drawn = `[...document.querySelectorAll("[data-row-key]:has([data-agent-line=quiet])")].filter((each) => each.offsetHeight > 0).length`;
		assert.equal(await browser.evaluate(drawn), 3);
		await browser.evaluate(`${line("3 messages")}.querySelector("button").click()`);
		await browser.wait(`${drawn} === 5`);

		// The sent one, cut as Pi Roam keeps it, with a way to the rest.
		assert.match(await shows("Sent reply"), /^Sent replyFix the loginIt is fixed\./);
		await browser.evaluate(`${line("Sent reply")}.querySelector("button").click()`);
		await browser.wait(`${line("Sent reply")}.textContent.includes("Full message")`);

		// A plugin's own news stays a message of Pi's.
		assert.equal(await browser.evaluate(`document.querySelector("[data-transcript-user=plugin] [data-transcript-sender=plugin]")?.textContent`), "Disk");
		assert.equal(await browser.evaluate(`document.querySelector("[data-transcript-user=plugin] [data-agent-line]")`), null);

		// Nothing wider than a phone.
		await browser.size(PHONE);
		await browser.wait(`innerWidth < 500`);
		assert.equal(await browser.evaluate(`[...document.querySelectorAll("[data-agent-line]")].every((each) => each.getBoundingClientRect().right <= innerWidth)`), true);
	} finally {
		await page.close(context);
	}
});
