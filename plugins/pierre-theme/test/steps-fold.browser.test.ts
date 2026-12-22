// The step rows' line in a browser: what a closed run says, and that its rows stand on its columns.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT, sessionOf, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, DESKTOP, ids, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";

const context = BACKGROUND_CONTEXT;

it("says what a run did on one line, and what failed, without its commands", { skip: process.env.PI_ROAM_BROWSER_TESTS !== "1" }, async () => {
	const page = await openPage({ plugins: [new URL("../", import.meta.url).pathname, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const { server, browser } = page;
	try {
		const by = { kind: "person", person: page.as.person } as const;
		const client = await server.client(page.as, context);
		// "Every step": each call a row of its own.
		await client.root(async (ctx) => (await ctx.get(MyPreferences, { key: "pi.transcript.detail" })).set({ version: 1, value: 4 }, ctx), context);
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const file = "/nonexistent/notes.md";
		const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: [callAnswer("bash", { command: "echo a-private-word" }), callAnswer("read", { path: file }), "All read."] }, context);
		const session = await server.host.root(async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name: "Notes", input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } }, by }, ctx)).workspace), context);
		await client.root(async (ctx) => {
			const conversation = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
			await withTicks(conversation, "send")!.submit({ parts: ["Read the notes."], whenBusy: "steer", requestId: uuidv7() }, ctx);
			await until(withTicks(conversation, "read")!.view, (view) => JSON.stringify(view).includes("All read."), within("the answer", ctx));
		}, context);

		await page.open(`/w/${pi}/${session}?app=pi.coding.app`);
		await browser.wait(`document.querySelector("[data-jalco-fold] [data-part=end]")?.textContent === "1 failed"`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-jalco-fold]").textContent.trim()`), "Ran a command, read a file notes.md 1 failed");
		assert.equal(await browser.evaluate(`[...document.querySelectorAll("[data-row-key^='s:']")].every((row) => row.offsetHeight === 0)`), true);

		await browser.evaluate(`document.querySelector("[data-jalco-fold] button").click()`);
		await browser.wait(`document.querySelector("[data-transcript-step-row]").offsetHeight === 32`);
		// A step's icon under the line's words.
		assert.equal(await browser.evaluate(`Math.abs(document.querySelector("[data-transcript-step-row] svg").getBoundingClientRect().left - document.querySelector("[data-jalco-fold] [data-part=word]").getBoundingClientRect().left) < 1`), true);
		assert.equal(await browser.evaluate(`document.querySelector("[data-transcript-step-row=bash]").textContent.includes("echo a-private-word")`), true);
	} finally {
		await page.close(context);
	}
});
