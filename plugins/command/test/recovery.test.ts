// What the board does about a failed run: one restart where the error passes, never after a person's stop.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Failed, passes, type Run, step, WAIT } from "../recovery.ts";

const overloaded: Run = { kind: "failed", reason: "model_error", detail: "529 overloaded_error: Overloaded", watched: true };
const waiting: Failed = { at: 1000, why: "model_error: Overloaded", stage: "waiting" };

it("tells errors that pass from those that don't", () => {
	for (const detail of ["529 Overloaded", "fetch failed: connection refused", "503 service unavailable", "Rate limit exceeded, retry shortly", "read ECONNRESET", "The operation timed out"]) assert.equal(passes({ reason: "model_error", detail }), true, detail);
	for (const detail of ["insufficient_quota", "401 invalid x-api-key", "429 You have hit your weekly usage limit", "503 billing account inactive", "No credentials: sign in again", "something new", undefined]) assert.equal(passes({ reason: "model_error", detail }), false, detail);
	assert.equal(passes({ reason: "no_model", detail: "Overloaded" }), false);
	assert.equal(passes({ reason: "restart_limit", detail: "Overloaded" }), false);
});

it("never restarts or tells of a run a person stopped", () => {
	assert.deepEqual(step(undefined, { kind: "stopped", reason: "aborted", watched: true }, 5), { failed: undefined });
	assert.deepEqual(step(waiting, { kind: "stopped", reason: "aborted", watched: true }, 1000 + WAIT), { failed: undefined }, "stopped while its restart waited");
	assert.deepEqual(step({ ...waiting, stage: "running" }, { kind: "stopped", watched: true }, 5), { failed: undefined }, "stopped after its restart");
});

it("restarts once, a while after a passing error, then tells", () => {
	const first = step(undefined, overloaded, 1000);
	assert.equal(first.act, undefined);
	assert.equal(first.failed?.stage, "waiting");
	assert.deepEqual(step(first.failed, overloaded, 1000 + WAIT - 1), { failed: first.failed });
	const second = step(first.failed, overloaded, 1000 + WAIT);
	assert.equal(second.act, "restart");
	assert.deepEqual(step(second.failed, overloaded, 1000 + WAIT + 10_000), { failed: second.failed }, "the restart hasn't shown yet");
	const running = step(second.failed, { kind: "busy", watched: true }, 1000 + WAIT + 20_000);
	assert.equal(running.failed?.stage, "running");
	const again = step(running.failed, overloaded, 1000 + WAIT + 30_000);
	assert.equal(again.act, "tell");
	assert.equal(again.failed?.again, true);
	assert.deepEqual(step(again.failed, overloaded, 9e9), { failed: again.failed }, "told once");
});

it("starts over once it answered, or was put to work by someone", () => {
	assert.deepEqual(step({ ...waiting, stage: "running" }, { kind: "idle", watched: true }, 5), { failed: undefined });
	assert.deepEqual(step(waiting, { kind: "busy", watched: true }, 5), { failed: undefined });
	assert.deepEqual(step({ ...waiting, stage: "told" }, { kind: "busy", watched: true }, 5), { failed: undefined });
});

it("only tells of other errors, and of one from while Pi was closed", () => {
	assert.equal(step(undefined, { ...overloaded, watched: false }, 5).act, "tell");
	assert.equal(step(undefined, { kind: "failed", reason: "no_model", watched: true }, 5).act, "tell");
});
