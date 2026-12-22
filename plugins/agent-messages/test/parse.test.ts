import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { needsYou, pieces, read, runs, sentOf } from "../parse.ts";

const SESSION = "01a00000-0000-7000-8000-000000000001";

describe("what a message is", () => {
	it("reads Command's reports by their fields", () => {
		const ready = read(`Task report: ready for review.\nTask: Fix: the login (session ${SESSION})\nNote: Done in 1a2b3c4. Not pushed.\nSecond line.\nPR: https://github.com/a/b/pull/7`);
		assert.deepEqual(ready, { kind: "ready", summary: "Done in 1a2b3c4.", body: "Done in 1a2b3c4. Not pushed.\nSecond line.", session: SESSION, pull: "https://github.com/a/b/pull/7" });
		const stuck = read(`Task report: stuck.\nTask: Fix (session ${SESSION})`);
		assert.deepEqual(stuck, { kind: "stuck", summary: "", body: "", session: SESSION });
		assert.equal(needsYou(stuck.kind), true);
		assert.equal(needsYou(ready.kind), false);
	});
	it("reads pull request news", () => {
		const news = read(`PR ready to merge: Fix the login (session ${SESSION}), https://github.com/a/b/pull/7. Approved, mergeable and green; merging is yours.`);
		assert.equal(news.kind, "merge");
		assert.equal(news.task, "Fix the login");
		assert.equal(news.pull, "https://github.com/a/b/pull/7");
		assert.equal(news.summary, "Approved, mergeable and green; merging is yours.");
	});
	it("reads the first line agents are asked to write", () => {
		assert.deepEqual(read("Request: Test the direct launch.\n\nOn a scratch repo."), { kind: "request", summary: "Test the direct launch.", body: "Test the direct launch.\n\nOn a scratch repo." });
		assert.equal(read("**Reply:** both passed").kind, "reply");
		assert.equal(read("update: rebased").kind, "update");
	});
	it("guesses nothing", () => {
		const said = read("Please test v1.2 of a.ts today. Then stop.");
		assert.equal(said.kind, "message");
		assert.equal(said.summary, "Please test v1.2 of a.ts today.");
		assert.equal(read("```js\nlet a\n```\nIt works.").summary, "let a");
		assert.equal(read("Request:").kind, "message");
		assert.equal(read("Goal: ship it\nsoon").kind, "message");
		assert.equal(read("Goal: Ship it. Now.\n\nReport: when done").summary, "Ship it.");
	});
});

describe("words and code", () => {
	it("takes a tool call out of its line, whole", () => {
		const call = 'jalco__command__board__launch({ title: "Throw (away", goal: "it\'s :)" })';
		const cut = pieces(`Please test:\n1. ${call}\n2. the same call again.`);
		assert.deepEqual(cut.map((each) => (each.kind === "code" ? each.code : each.text)), ["Please test:", call, "2. the same call again."]);
		assert.equal(cut[1]!.kind === "code" && `${cut[1]!.mark} ${cut[1]!.name}: ${cut[1]!.about}`, "1. launch: Throw (away");
	});
	it("takes fences and JSON", () => {
		const cut = pieces('Here:\n```sh\nnpm test\nnpm run x\n```\nand\n{"status":"ok","count":3,"items":["a","b","c"]}\nend');
		assert.deepEqual(cut.map((each) => each.kind), ["words", "code", "words", "code", "words"]);
		assert.equal(cut[1]!.kind === "code" && cut[1]!.language, "sh");
	});
	it("names a fenced call by its tool", () => {
		const [call] = pieces('```js\nawait tools.a__board__launch({\n  title: "One",\n})\n```');
		assert.equal(call!.kind === "code" && `${call!.name}: ${call!.about}`, "launch: One");
	});
	it("loses nothing where code never closes", () => {
		for (const text of ['a__b({ title: "x"', "```js\nlet a", "{ not json at all, but quite long enough to look }", "[x] done"])
			assert.deepEqual(pieces(text), [{ kind: "words", text }]);
	});
	it("marks commits, not pieces of ids", () => {
		assert.deepEqual(runs("In feb417a now").map((each) => each.as), [undefined, "code", undefined]);
		assert.equal(runs(SESSION).some((each) => each.as === "code"), false);
		assert.deepEqual(runs("See https://github.com/a/b/pull/7."), [{ text: "See " }, { text: "b#7", href: "https://github.com/a/b/pull/7" }, { text: "." }]);
	});
});

describe("a sent message", () => {
	it("reads whole and cut arguments", () => {
		assert.equal(sentOf({ kind: "object", value: { session: SESSION, message: "Reply: yes" } }, "message").text, "Reply: yes");
		const cut = sentOf({ kind: "cut", text: `{"session":"${SESSION}","message":"Request: say \\"hi\\"\\nthen st` }, "message");
		assert.deepEqual(cut, { session: SESSION, text: 'Request: say "hi"\nthen st', cut: true, done: false, blocked: false });
		assert.equal(sentOf({ kind: "cut", text: '{"note":"bad \\' }, "note").text, "bad ");
	});
});
