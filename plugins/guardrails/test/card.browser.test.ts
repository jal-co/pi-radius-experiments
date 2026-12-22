// The question in a real browser, about a command a script runs: it stands above the composer with the whole command, and
// a press runs it. Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, RequestInbox, sessionOf, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner as machineOwner, PHONE, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const SHOTS = process.env.GUARDRAILS_SHOTS;

it("asks about a script's command, and runs it at a press", { skip: BROWSER_SKIP }, async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "guardrails-card-")));
	process.env.PI_AUTO_PERMISSIONS_CONFIG = join(folder, "config.json");
	await writeFile(process.env.PI_AUTO_PERMISSIONS_CONFIG, JSON.stringify({ reviewer: { model: "faux-1" }, rules: [{ pattern: "\\btouch\\b", label: "Git push" }] }));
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
		const make = async (command: string) => {
			const script = [callAnswer("codemode", { code: `return JSON.stringify(await tools.bash(${JSON.stringify({ command })}))` }), "Bye."];
			const provider = await testModelProvider(t, { workspace: home, by: page.as, script }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			return t.host.root(
				async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: home, name: "Tidy the footer", input: { model }, by }, ctx)).workspace),
				context,
			);
		};
		const say = (session: Awaited<ReturnType<typeof make>>) =>
			client.root(async (ctx) => {
				const feed = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
				await withTicks(feed, "send")!.submit({ parts: ["Tidy the footer"], whenBusy: "steer", requestId: uuidv7() }, ctx);
			}, context);
		await testModelProvider(t, { workspace: home, by: page.as, name: "Reviewer", script: [JSON.stringify({ decision: "ask_user", reason: "You asked for a tidy footer, not for this branch to be pushed." })] }, context);

		const session = await make(`touch pushed.txt && git status --short ; echo "${"averylongunbrokenword".repeat(12)}"`);
		await page.open(`/w/${pi}/${home}/${session}?app=pi.coding.app`);
		await say(session);
		const card = `document.querySelector("[data-jalco-ask-slot] > section:not([data-leaving])")`;
		const button = (words: string) => `[...(${card}?.querySelectorAll("button") ?? [])].find((each) => each.textContent.trim() === ${JSON.stringify(words)})`;
		const ready = `${button("Run it")} !== undefined && !${button("Run it")}.disabled`;
		await browser.wait(ready);
		assert.match((await browser.evaluate(`${card}.textContent`)) as string, /Git push.*touch pushed/s);
		for (const [name, size] of [["desktop", DESKTOP], ["duo", { ...DESKTOP, width: 962, height: 676 }], ["phone", PHONE], ["narrow", { ...PHONE, width: 320 }]] as const) {
			await browser.size(size);
			await browser.settled("[data-jalco-ask-slot] > section");
			if (SHOTS) await browser.screenshot(join(SHOTS, `guardrails-${name}.png`));
			assert.equal(await browser.evaluate(`[...${card}.querySelectorAll("*")].some((each) => each.getBoundingClientRect().right > innerWidth + 1)`), false, `fits: ${name}`);
		}
		await browser.size(DESKTOP);
		assert.ok(!existsSync(join(folder, "pushed.txt")));
		await browser.wait(ready);
		await browser.evaluate(`${button("Run it")}.click()`);
		await browser.wait(`document.body.textContent.includes("Bye.")`);
		assert.ok(existsSync(join(folder, "pushed.txt")));
		if (SHOTS) await browser.screenshot(join(SHOTS, "guardrails-after.png"));

		// A Stop while it waits takes the question back.
		const stopped = await make("touch stopped.txt");
		await page.open(`/w/${pi}/${home}/${stopped}?app=pi.coding.app`);
		await say(stopped);
		await browser.wait(ready);
		await client.root(async (ctx) => {
			const feed = await ctx.get(AgentConversation, { session: stopped, conversation: ROOT_MAIN });
			await withTicks(feed, "send")!.abort!(ctx);
			const inbox = await ctx.get(RequestInbox, {});
			for (let n = 0; n < 40 && (await inbox.count({}, ctx)) > 0; n++) await new Promise((done) => setTimeout(done, 100));
			assert.equal(await inbox.count({}, ctx), 0, "the question went with it");
		}, context);
		assert.ok(!existsSync(join(folder, "stopped.txt")));
	} finally {
		delete process.env.PI_AUTO_PERMISSIONS_CONFIG;
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
