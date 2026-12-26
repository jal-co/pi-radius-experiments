import assert from "node:assert/strict";
import { it } from "node:test";
import { type Board, EMPTY } from "../contract.ts";
import { saysOfBoard } from "../says.ts";

it("tells the home page what each task reported, before it what its pull request needs", () => {
	const board = {
		...EMPTY,
		coordinator: "c",
		hidden: ["h"],
		approvals: [
			{ id: "asked", session: "a", ask: "Push?", at: 1 },
			{ id: "said", session: "a", ask: "Push?", at: 1, answer: { yes: true, where: "task", at: 2 } },
		],
		tasks: [
			{ session: "a", folder: "~/code/shop/", done: true, prStage: "merge" },
			{ session: "b", blocked: true, done: true, note: "No access" },
			{ session: "c", done: true, prStage: "review" },
			{ session: "d", prStage: "merged" },
			{ session: "e", prStage: "merged", cleaned: true },
		],
	} as unknown as Board;
	const says = saysOfBoard(board);
	assert.deepEqual(says.tasks.map((task) => task.says), ["merge", "stuck", "ready", "merged", undefined]);
	assert.deepEqual([says.tasks[0]?.project, says.tasks[1]?.note], ["shop", "No access"]);
	assert.deepEqual([says.coordinator, says.hidden, says.answered], ["c", ["h"], ["said"]]);
});
