// When a merged pull request ends its task, and when it doesn't.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { type Board, EMPTY, type Pull, type Task } from "../contract.ts";
import { broughtBack, workLeft } from "../work-left.ts";

const session = "task" as SessionId;
const MERGED = 1000;
const url = "https://github.com/o/r/pull/1";
const pull = { url, title: "T", stage: "merged", mergedAt: MERGED } as Pull;
const task: Task = { session, title: "Task", folder: "/r", pr: url, prStage: "merged" };

it("is over once merged and idle", () => {
	assert.equal(workLeft(EMPTY, task, "idle", pull), undefined);
	assert.equal(workLeft(EMPTY, { ...task, resumed: MERGED - 1 }, "idle", pull), undefined, "work from before the merge is in it");
});

it("isn't over with a follow-up in the outbox", () => {
	const board: Board = { ...EMPTY, outbox: [{ id: "f", session, text: "More", at: 0 }] };
	assert.match(workLeft(board, task, "idle", pull)!, /follow-up waits/);
	assert.equal(workLeft({ ...EMPTY, outbox: [{ id: "f", session: "other" as SessionId, text: "More", at: 0 }] }, task, "idle", pull), undefined);
});

it("isn't over while it works or waits on a person", () => {
	assert.match(workLeft(EMPTY, task, "working", pull)!, /working/);
	assert.match(workLeft(EMPTY, task, "needs-you", pull)!, /waits on you/);
});

it("isn't over with work since the merge, also when GitHub doesn't say when that was", () => {
	assert.match(workLeft(EMPTY, { ...task, resumed: MERGED + 1 }, "idle", pull)!, /more work after the merge/);
	const { mergedAt: _was, ...undated } = pull;
	assert.match(workLeft(EMPTY, { ...task, resumed: 1 }, "idle", undated)!, /more work after the merge/);
});

it("remembers the merged pull request a task came back after, not an open one", () => {
	assert.equal(broughtBack({ ...task, stashed: 5, closing: 5 }, 9).reopenedAfter, url);
	assert.equal(broughtBack({ ...task, stashed: 5 }, 9).stashed, undefined);
	assert.equal(broughtBack({ ...task, prStage: "review" }, 9).reopenedAfter, undefined);
});
