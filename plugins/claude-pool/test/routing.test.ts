// Which account a session gets: taking turns, staying, and setting accounts aside.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { block, fingerprintOf, keepOnly, NO_ROUTING, type RoutingNow, select } from "../routing.ts";

const A = { id: "a", token: "token-a" };
const B = { id: "b", token: "token-b" };
const fresh = (): RoutingNow => structuredClone(NO_ROUTING);
const NONE = new Set<string>();
const NOW = 1_000_000_000;

describe("routing", () => {
	it("gives new sessions the accounts in turn, and each session its own again", () => {
		const state = fresh();
		assert.equal(select(state, [A, B], "one", NONE, NOW)?.id, "a");
		assert.equal(select(state, [A, B], "two", NONE, NOW)?.id, "b");
		assert.equal(select(state, [A, B], "three", NONE, NOW)?.id, "a");
		assert.equal(select(state, [A, B], "two", NONE, NOW)?.id, "b");
		assert.equal(select(state, [A, B], "one", NONE, NOW)?.id, "a");
	});

	it("moves a session off an account set aside, and back to taking turns once its time is over", () => {
		const state = fresh();
		select(state, [A, B], "one", NONE, NOW);
		block(state, "a", fingerprintOf(A.token), "quota", NOW + 60_000);
		assert.equal(select(state, [A, B], "one", NONE, NOW)?.id, "b");
		assert.equal(select(state, [A, B], "two", NONE, NOW)?.id, "b");
		assert.equal(select(state, [A, B], "three", NONE, NOW + 60_001)?.id, "a");
	});

	it("tries each account once per request, and answers none when all are set aside or tried", () => {
		const state = fresh();
		assert.equal(select(state, [A, B], "one", new Set(["a"]), NOW)?.id, "b");
		assert.equal(select(state, [A, B], "one", new Set(["a", "b"]), NOW), undefined);
		block(state, "a", fingerprintOf(A.token), "auth", Number.MAX_SAFE_INTEGER);
		block(state, "b", fingerprintOf(B.token), "quota", NOW + 1);
		assert.equal(select(state, [A, B], "two", NONE, NOW), undefined);
	});

	it("starts an account with a changed token clean, and ignores a block for its old token", () => {
		const state = fresh();
		select(state, [A, B], "one", NONE, NOW);
		block(state, "a", fingerprintOf(A.token), "auth", Number.MAX_SAFE_INTEGER);
		const rotated = { id: "a", token: "token-a2" };
		block(state, "a", fingerprintOf(A.token), "auth", Number.MAX_SAFE_INTEGER);
		assert.equal(select(state, [rotated, B], "one", NONE, NOW)?.id, "a");
		assert.deepEqual(
			state.accounts.find(({ id }) => id === "a"),
			{ id: "a", fingerprint: fingerprintOf("token-a2"), assigned: 1, blockedUntil: 0, reason: "none" },
		);
	});

	it("keeps the later of two blocks, and leaves out an account whose token couldn't be read", () => {
		const state = fresh();
		select(state, [A, B], "one", NONE, NOW);
		block(state, "a", fingerprintOf(A.token), "quota", NOW + 10_000);
		block(state, "a", fingerprintOf(A.token), "quota", NOW + 5_000);
		assert.equal(state.accounts[0]!.blockedUntil, NOW + 10_000);
		assert.equal(select(state, [B], "two", NONE, NOW)?.id, "b");
		assert.equal(select(fresh(), [B], "one", NONE, NOW)?.id, "b");
	});

	it("forgets sessions after 30 days, and accounts that were removed with their sessions", () => {
		const state = fresh();
		select(state, [A, B], "old", NONE, NOW);
		select(state, [A, B], "new", NONE, NOW + 31 * 24 * 3600_000);
		assert.deepEqual(Object.keys(state.sessions), ["new"]);
		keepOnly(state, ["a"]);
		assert.deepEqual([state.accounts.map(({ id }) => id), Object.keys(state.sessions)], [["a"], []]);
	});
});
