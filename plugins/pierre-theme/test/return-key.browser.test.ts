// Return on an on-screen keyboard, in touch emulation: it sends once, where Pi Roam alone adds a line, and the row has a
// button for a new line. What an iPhone's own keyboard reports stands here as the events iOS is known to send.
// Needs CHROMIUM_BIN and PI_ROAM_BROWSER_TESTS=1; PIERRE_SHOTS=<folder> keeps screenshots.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner, PHONE, person, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const SHOTS = process.env.PIERRE_SHOTS;
const FIELD = "[data-composer] [data-message]";
const NEW_LINE = `[data-composer] [aria-label="New line"]`;
const field = `document.querySelector(${JSON.stringify(FIELD)})`;
const TABLET = { width: 820, height: 1180, phone: true } as const;
/** The field's words, a line break as `\n`, without the marks the editor keeps beside chips. */
const words = `[...${field}.childNodes].map((node) => node.nodeType === 3 ? node.data : node.dataset?.chipId ? "[chip]" : "").join("").replaceAll("\\u200b", "")`;

/** What the person said in the chat, in order. */
const said = `[...document.querySelectorAll("[data-transcript-user]")].map((each) => each.querySelector("p, [class*=said]")?.innerText.trim() ?? "")`;
const KEY = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" };

describe("Return on an on-screen keyboard", { skip: BROWSER_SKIP }, () => {
	let page: Awaited<ReturnType<typeof openPage>>;
	/** Opens a new session whose agent answers with `script`; `shared`: another person can write in it too. */
	let chat: (script: readonly string[], shared?: boolean) => Promise<void>;
	const look = <T,>(expression: string) => page.browser.evaluate<T>(expression);
	const write = (text: string) => page.browser.type(FIELD, text);
	const shot = async (name: string) => void (SHOTS && (await page.browser.screenshot(join(SHOTS, `${name}.png`))));
	const press = async (modifiers = 0) => {
		await page.browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...KEY, modifiers });
		await page.browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...KEY, modifiers });
	};
	/** The field gets `steps` as an iPhone sends them: a key (its code), or an edit by its type and words. */
	const events = (...steps: readonly (number | readonly [type: string, data?: string])[]) =>
		look(`(() => {
			for (const step of ${JSON.stringify(steps)}) {
				if (typeof step === "number") { ${field}.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: step, bubbles: true, cancelable: true })); continue; }
				const range = getSelection().getRangeAt(0).cloneRange();
				if (step[1] !== undefined) range.setStart(range.startContainer, 0);
				${field}.dispatchEvent(new InputEvent("beforeinput", { inputType: step[0], data: step[1] ?? null, targetRanges: [new StaticRange(range)], bubbles: true, cancelable: true }));
			}
		})()`);
	/** Two frames: what a press changes is drawn, so what is still the same stays so. */
	const drawn = () => look(`new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))`);
	const stays = async (text: string, before: readonly string[] = []) => {
		await drawn();
		assert.equal(await look(words), text);
		assert.deepEqual(await look(said), before);
	};
	const sends = async (...texts: readonly string[]) => {
		await page.browser.wait(`${said}.length >= ${texts.length}`);
		await drawn();
		assert.deepEqual(await look(said), texts);
		assert.equal(await look(words), "");
	};

	before(async () => {
		page = await openPage({ plugins: [fileURLToPath(new URL("../", import.meta.url)), TEST_MODEL_PROVIDER], as: owner, viewport: PHONE, colorScheme: "dark" }, context);
		const { server } = page;
		const by = { kind: "person", person: page.as.person } as const;
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		let made = 0;
		chat = async (script, shared = false) => {
			const name = `Notes ${++made}`;
			const provider = await testModelProvider(server, { workspace: pi, by: page.as, name: `Faux ${made}`, script: [...script] }, context);
			const { workspace } = await server.host.root(
				async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name, input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } }, by }, ctx),
				context,
			);
			if (shared) await person(server, { name: "Ann", in: [workspace] }, context);
			await page.open(`/w/${pi}/${sessionOf(workspace)}?app=pi.coding.app`);
			await page.browser.wait(`${field} && document.querySelector("[data-jalco-send]")`);
		};
	});
	after(() => page?.close(context));
	beforeEach(() => page.browser.size(PHONE));

	it("sends once, and leaves the keyboard up", async () => {
		await chat(["Hello back."]);
		assert.equal(await look(`${field}.enterKeyHint`), "send");
		await write("Hello there");
		await shot("phone-written");
		await press();
		await sends("Hello there");
		await page.browser.wait(`document.body.textContent.includes("Hello back.")`);
		assert.equal(await look(`document.activeElement === ${field}`), true);
		// The label outlives the field's redraws: text, a send, a line.
		assert.equal(await look(`${field}.getAttribute("enterkeyhint")`), "send");
		await write("Again");
		await press();
		await sends("Hello there", "Again");
	});

	it("sends with shift on, as iOS holds it where a sentence starts", async () => {
		await chat(["Ok."]);
		await write("Done. ");
		await press(8);
		await sends("Done.");
	});

	it("sends the corrected word, once, when an autocorrection comes with Return", async () => {
		await chat(["Ok."]);
		await write("teh");
		await events(13, ["insertReplacementText", "the"], ["insertParagraph"]);
		await sends("the");
	});

	it("sends nothing for an empty message, and doesn't add a line", async () => {
		await chat(["Ok."]);
		await page.browser.click(FIELD);
		await press();
		await stays("");
		await write("  ");
		await press();
		await stays("  ");
	});

	it("leaves an input method's Return, and a dictated line, in the text", async () => {
		await chat(["Ok."]);
		await page.browser.click(FIELD);
		await page.browser.call("Input.imeSetComposition", { text: "にほん", selectionStart: 3, selectionEnd: 3 });
		await events(229);
		await stays("にほん");
		await page.browser.call("Input.insertText", { text: "日本" });
		// The key that ended the composition, as Safari reports it: late.
		await events(229, ["insertParagraph"]);
		await stays("日本\n");
		await events(["insertParagraph"]);
		await stays("日本\n\n");
	});

	it("picks from an open list, then sends", async () => {
		await chat(["Ok."], true);
		await write("Hi @An");
		await page.browser.wait(`document.querySelector('[data-suggestion="Ann"]')`);
		await shot("phone-list");
		await press();
		await page.browser.wait(`${words}.includes("[chip]")`);
		await stays("Hi [chip] ");
		await press();
		await page.browser.wait(`${said}.length === 1`);
		assert.equal(await look(words), "");
	});

	it("adds a line with the button, at the caret, and keeps the keyboard", async () => {
		await chat(["Ok."]);
		assert.equal(await look(`document.querySelector(${JSON.stringify(NEW_LINE)})`), null);
		await write("One");
		await page.browser.click(NEW_LINE);
		await page.browser.call("Input.insertText", { text: "two" });
		await stays("One\ntwo");
		assert.equal(await look(`document.activeElement === ${field}`), true);
		await shot("phone-lines");
		await press();
		await sends("One\ntwo");
		// Also in the middle of a word an input method still composes.
		await page.browser.call("Input.imeSetComposition", { text: "Three", selectionStart: 5, selectionEnd: 5 });
		await page.browser.click(NEW_LINE);
		await stays("Three\n", ["One\ntwo"]);
	});

	it("keeps pasted lines", async () => {
		await chat(["Ok."]);
		await page.browser.click(FIELD);
		await look(`(() => { const data = new DataTransfer(); data.setData("text/plain", "a\\nb\\nc"); ${field}.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
		await stays("a\nb\nc");
		await press();
		await sends("a\nb\nc");
	});

	it("steers a working agent, and never presses Stop", async () => {
		const folder = await mkdtemp(join(tmpdir(), "return-key-"));
		try {
			const go = join(folder, "go");
			await chat([callAnswer("bash", { command: `until [ -e ${go} ]; do sleep 0.1; done` }), "All done."]);
			await write("Start");
			await press();
			await page.browser.wait(`document.querySelector("[data-jalco-send=stop]")`);
			await press();
			await drawn();
			assert.equal(await look(`document.querySelector("[data-jalco-send]").dataset.jalcoSend`), "stop");
			await write("And this");
			await press();
			await page.browser.wait(`document.body.textContent.includes("And this") && ${words} === ""`);
			await writeFile(go, "");
			await page.browser.wait(`document.body.textContent.includes("All done.")`);
			await sends("Start", "And this");
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	});

	it("sends a file with its words, and nothing while its upload failed", async () => {
		await chat(["Ok."]);
		await write("See ");
		const attach = `(() => { const data = new DataTransfer(); data.items.add(new File(["x"], "notes.txt", { type: "text/plain" })); ${field}.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`;
		await page.browser.wait(`document.querySelector("[data-composer-attach]")`);
		await look(`(() => { window.realSend = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function () { this.dispatchEvent(new ProgressEvent("error")); }; })()`);
		await look(attach);
		await page.browser.wait(`document.querySelector("[data-upload-failed]")`);
		await press();
		await stays("See [chip] ");
		await look(`XMLHttpRequest.prototype.send = window.realSend`);
		await page.browser.click("[data-upload-retry]");
		await page.browser.wait(`!document.querySelector("[data-upload-failed]") && document.querySelector("[data-composer] [data-chip-kind=mention]")`);
		await page.browser.click(FIELD);
		await press();
		await page.browser.wait(`${said}.length === 1 && ${words} === ""`);
		assert.equal(await look(`document.querySelector("[data-transcript-user]").textContent.includes("notes.txt")`), true);
	});

	it("sends to people in chat mode", async () => {
		await chat(["Pi answered."], true);
		await page.browser.wait(`document.querySelector("[data-composer-chat-mode]")`);
		if (await look(`document.querySelector("[data-composer-chat-mode]").dataset.composerChatMode !== "on"`)) await page.browser.click(`[aria-label="Talk to people"]`);
		await page.browser.wait(`document.querySelector("[data-composer-chat-mode=on]")`);
		await write("Morning");
		await shot("phone-chat-mode");
		await page.browser.size({ ...PHONE, width: 320 });
		await shot("narrow-chat-mode");
		await press();
		await sends("Morning");
		assert.equal(await look(`document.querySelector("[data-jalco-send]").dataset.jalcoSend`), "send");
		assert.equal(await look(`document.body.textContent.includes("Pi answered.")`), false);
	});

	it("leaves a tablet's hardware keyboard as it was, and sends from its on-screen one", async () => {
		await page.browser.size(TABLET);
		await chat(["Ok."]);
		await write("One");
		await press();
		await stays("One\n");
		assert.equal(await look(`document.querySelector(${JSON.stringify(NEW_LINE)})`), null);
		await page.browser.size({ ...TABLET, height: 760 });
		await page.browser.wait(`document.querySelector(${JSON.stringify(NEW_LINE)})`);
		await shot("tablet-keyboard");
		await page.browser.call("Input.insertText", { text: "two" });
		await press();
		await sends("One\ntwo");
	});

	it("leaves other text boxes alone", async () => {
		await chat(["Ok."]);
		await look(`(() => { const box = document.createElement("textarea"); box.id = "other"; document.querySelector("[data-composer]").before(box); box.focus(); })()`);
		await page.browser.call("Input.insertText", { text: "a" });
		await press();
		assert.equal(await look(`document.querySelector("#other").value`), "a\n");
		assert.equal(await look(`document.querySelector("#other").enterKeyHint`), "");
	});
});

it("leaves a desktop's keys as they were", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [fileURLToPath(new URL("../", import.meta.url)), TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" }, context);
	try {
		const by = { kind: "person", person: page.as.person } as const;
		const { server, browser } = page;
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: ["Ok."] }, context);
		const { workspace } = await server.host.root(
			async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name: "Notes", input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } }, by }, ctx),
			context,
		);
		await page.open(`/w/${pi}/${sessionOf(workspace)}?app=pi.coding.app`);
		await browser.type(FIELD, "One");
		for (const type of ["keyDown", "keyUp"]) await browser.call("Input.dispatchKeyEvent", { type, ...KEY, modifiers: 8 });
		await browser.call("Input.insertText", { text: "two" });
		assert.equal(await browser.evaluate(words), "One\ntwo");
		assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(NEW_LINE)})`), null);
		if (SHOTS) await browser.screenshot(join(SHOTS, "desktop.png"));
		await browser.enter();
		await browser.wait(`${said}.length === 1`);
		assert.deepEqual(await browser.evaluate(said), ["One\ntwo"]);
	} finally {
		await page.close(context);
	}
});
