// A board stored by the first version reads as this one's, nothing lost.
import assert from "node:assert/strict";
import { it } from "node:test";
import { checkValue, type JsonValue } from "@earendil-works/pi-roam/v1";
import { Board } from "../contract.ts";
import { migrate } from "../server.ts";

it("keeps a version 1 board", () => {
	const old: JsonValue = {
		issues: [{ id: "ENG-1", title: "T", url: "https://linear.app/x", state: "Todo" }],
		refreshedAt: 5,
		tasks: [{ session: "s1", folder: "/dev/repo", note: "Going", done: true }, { session: "s2", note: "Hi" }],
		coordinator: "c1",
	};
	const now = migrate(old);
	assert.equal(checkValue(Board, now), undefined);
	assert.deepEqual(now, old);
});

it("keeps the approvals it has, with and without commits", () => {
	const answer = { yes: true, words: "yes", where: "command", at: 2 };
	const old: JsonValue = {
		issues: [],
		refreshedAt: 0,
		tasks: [],
		coordinator: null,
		approvals: [{ id: "a", session: "s1", ask: "Push it?", commits: ["abc1234"], at: 1, answer }, { id: "b", session: "s1", ask: "Send it?", at: 1 }],
	};
	const now = migrate(old);
	assert.equal(checkValue(Board, now), undefined);
	assert.deepEqual(now, old);
});
