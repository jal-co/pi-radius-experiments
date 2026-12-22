// The friction log: each thing noted once, and a review at most once a day of what has no fix yet.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Board, EMPTY } from "../contract.ts";
import { noted, openFriction, reviewOf } from "../friction.ts";

const DAY = 24 * 3_600_000;
const one = noted(EMPTY, { kind: "relay", text: "Carried a message", made: "a" }, 1);

it("notes a thing once, by the call that made it", () => {
	assert.equal(noted(one, { kind: "relay", text: "Carried a message", made: "a" }, 2), one);
	assert.deepEqual(noted(one, { kind: "stale", text: "Wrong", made: "b" }, 2).friction?.map(({ id }) => id), ["f1", "f2"]);
});

it("reviews once a day, and only what is open without a fix", () => {
	assert.match(reviewOf(one, DAY)!, /f1 relay: Carried a message/);
	assert.equal(reviewOf({ ...one, frictionAt: DAY }, 2 * DAY - 1), undefined);
	assert.match(reviewOf({ ...one, frictionAt: DAY }, 2 * DAY)!, /f1/);
	const with_ = (more: object): Board => ({ ...one, friction: one.friction!.map((each) => ({ ...each, ...more })) });
	assert.equal(reviewOf({ ...with_({ fix: "x" }), fixes: [{ id: "x", text: "Fix", at: 0 }] }, DAY), undefined);
	assert.match(reviewOf(with_({ fix: "x" }), DAY)!, /f1.*its fix left the queue/, "a dropped fix doesn't bury it");
	assert.equal(reviewOf(with_({ ended: "Once" }), DAY), undefined);
	assert.equal(reviewOf(EMPTY, DAY), undefined);
});

it("keeps open entries over ended ones when it is full", () => {
	let board: Board = noted(one, { kind: "other", text: "Over", made: "b" }, 1);
	board = { ...board, friction: board.friction!.map((each) => (each.id === "f2" ? { ...each, ended: "Fixed" } : each)) };
	for (let n = 0; n < 199; n++) board = noted(board, { kind: "other", text: "More", made: `m${n}` }, 1);
	assert.equal(board.friction?.length, 200);
	assert.ok(board.friction?.some((each) => each.id === "f1"));
	assert.ok(!board.friction?.some((each) => each.id === "f2"));
	assert.equal(openFriction(board).length, 200);
});
