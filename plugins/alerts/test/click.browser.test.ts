// A click opens the alert's chat in the Mac app's page and moves no browser's; the chat with the focus says so.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, ids, openPage, owner as machineOwner, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { fakeHelper } from "./fake-helper.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

it("opens the clicked chat, in the app alone", { skip: BROWSER_SKIP }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "alerts-"));
	await fakeHelper(folder);
	// No machine of this Mac's owner.
	process.env.JALCO_ALERTS_SSH = "/usr/bin/false";
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: machineOwner, viewport: { width: 1280, height: 860, phone: false }, colorScheme: "dark" }, context);
	try {
		const { server: t, browser } = page;
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const by = { kind: "person", person: page.as.person } as const;
		const made = async (name: string, script: string[]) => {
			const provider = await testModelProvider(t, { workspace: pi, by: page.as, script }, context);
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" as const } };
			return t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name, input, by }, ctx)).workspace, context);
		};
		const here = await made("Open", []);
		const other = await made("Other", ["CLICK one", "CLICK two"]);
		const client = await t.client(page.as, context);
		const say = () =>
			client.root(async (ctx) => {
				const talk = await ctx.get(AgentConversation, { session: sessionOf(other), conversation: ROOT_MAIN });
				await withTicks(talk, "send")!.submit({ parts: ["go"], whenBusy: "steer", requestId: uuidv7() }, ctx);
			}, context);
		const at = () => browser.evaluate("location.pathname") as Promise<string>;

		await page.open(`/w/${pi}/${here}`);
		await wait(1500);
		assert.match(await readFile(join(folder, "lines"), "utf8"), new RegExp(`"clear":\\{"session":"${here}"`));
		await say();
		await wait(2500);
		assert.match(await at(), new RegExp(here), "a browser's tab stays");
		await browser.evaluate("window.webkit = { messageHandlers: {} }");
		await say();
		await wait(2500);
		assert.match(await at(), new RegExp(other), "the app goes there");
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
