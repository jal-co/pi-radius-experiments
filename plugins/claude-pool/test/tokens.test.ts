// Reading the accounts' tokens: once each, again after a failure or a refusal, and never what `op` printed.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readWithOp, TokenUnreadable, tokenReader } from "../tokens.ts";

describe("the tokens", () => {
	it("are read once each and kept; a failed or empty read isn't kept, and a forgotten one is read again", async () => {
		const reads: string[] = [];
		let answer = "";
		const tokens = tokenReader(async (reference) => {
			reads.push(reference);
			return answer;
		});
		await assert.rejects(
			tokens.read("op://v/a/f"),
			(error: unknown) => (error as TokenUnreadable).problem === "empty",
		);
		answer = " tok-a\n";
		assert.equal(await tokens.read("op://v/a/f"), "tok-a");
		assert.equal(await tokens.read("op://v/a/f"), "tok-a");
		assert.equal(reads.length, 2);
		answer = "tok-a2";
		tokens.forget("op://v/a/f");
		assert.equal(await tokens.read("op://v/a/f"), "tok-a2");
		tokens.keepOnly([]);
		await tokens.read("op://v/a/f");
		assert.equal(reads.length, 4);
	});

	it("say why op couldn't read one, never what it printed", async () => {
		const missing = await readWithOp("op://v/a/f", { PATH: "/nonexistent" }).catch((error: unknown) => error);
		assert.ok(missing instanceof TokenUnreadable);
		assert.equal(missing.problem, "noOp");
		const failing = await tokenReader(() => Promise.reject(new Error("vault Private of someone")))
			.read("op://v/a/f")
			.catch((error: unknown) => error);
		assert.ok(failing instanceof TokenUnreadable);
		assert.equal(failing.problem, "failed");
		assert.ok(!failing.message.includes("Private"));
	});
});
