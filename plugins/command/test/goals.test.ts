// The organizer: what it links, tells and flags, and that it says each thing once.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Board, GoalFix, Pull } from "../contract.ts";
import { dependencyProblem, organize, type Seen } from "../goals.ts";

const COMMAND = "command" as SessionId;
const TASK = "task" as SessionId;
const NOW = 1_000_000_000;
const HOUR = 3_600_000;
const fix = (id: string, more: Partial<GoalFix> = {}): GoalFix => ({ id, title: `Fix ${id}`, state: "open", dependsOn: [], ...more });
const boardOf = (fixes: GoalFix[], more: Partial<Board> = {}): Board =>
	({ coordinator: COMMAND, issues: [], tasks: [{ session: TASK, title: "Task", folder: "/r", branch: "jal/a" }], refreshedAt: 0, goals: [{ id: "g1", title: "Goal", state: "active", at: 0, fixes }], ...more }) as unknown as Board;
const seen = (more: Partial<Seen> = {}): Seen => ({ pulls: new Map(), sessions: new Map(), now: NOW, ...more });
const pull = (url: string, stage: Pull["stage"]) => [url, { url, stage } as Pull] as const;
const PR = "https://github.com/o/r/pull/7";
const said = (board: Board) => (board.outbox ?? []).map((each) => each.text).join("\n");

it("finds circles and unknown ids", () => {
	assert.equal(dependencyProblem([fix("w1"), fix("w2", { dependsOn: ["w1"] })]), undefined);
	assert.match(dependencyProblem([fix("w1", { dependsOn: ["w2"] }), fix("w2", { dependsOn: ["w1"] })])!, /circle: w1 → w2 → w1/);
	assert.match(dependencyProblem([fix("w1", { dependsOn: ["w1"] })])!, /circle/);
	assert.match(dependencyProblem([fix("w1", { dependsOn: ["w9"] })])!, /no fix w9/);
});

it("says an unblocked fix once, and again only after it was blocked again", () => {
	const once = organize(boardOf([fix("w1", { state: "done" }), fix("w2", { dependsOn: ["w1"] })]), seen());
	assert.match(said(once), /w2 .* is unblocked.*launch it if/);
	assert.equal(organize({ ...once, outbox: [] }, seen()).outbox?.length, 0);
	const [goal] = once.goals!;
	const reopened = organize({ ...once, outbox: [], goals: [{ ...goal!, fixes: goal!.fixes.map((each) => (each.id === "w1" ? { ...each, state: "open" as const } : each)) }] }, seen());
	assert.equal(reopened.goals![0]!.fixes[1]!.unblocked, undefined);
});

it("flags a task idle for hours without a PR once, but not one that waits", () => {
	const sessions = new Map([[TASK as string, { state: "idle" as const, touchedAt: NOW - 3 * HOUR }]]);
	const flagged = organize(boardOf([fix("w1", { session: TASK })]), seen({ sessions }));
	assert.match(said(flagged), /idle for over two hours with no PR/);
	assert.equal(organize({ ...flagged, outbox: [] }, seen({ sessions })).outbox?.length, 0);
	const waiting = organize(boardOf([fix("w1", { session: TASK, waits: [PR] })]), seen({ sessions, pulls: new Map([pull(PR, "review")]) }));
	assert.equal(said(waiting), "");
});

it("says a PR closed without merging, and doesn't call its fix done", () => {
	const closed = organize(boardOf([fix("w1", { session: TASK, pr: PR })]), seen({ pulls: new Map([pull(PR, "closed")]) }));
	assert.match(said(closed), /closed without merging/);
	assert.equal(closed.goals![0]!.fixes[0]!.state, "open");
});

it("keeps what is known when GitHub can't be read", () => {
	const board = organize(boardOf([fix("w1", { session: TASK, pr: PR, stage: "review" })]), seen());
	assert.equal(board.goals![0]!.fixes[0]!.stage, "review");
	assert.equal(said(board), "");
});

it("gives a task's one PR to the last of its fixes", () => {
	const board = boardOf([fix("w1", { session: TASK }), fix("w2", { session: TASK })]);
	const [goal] = organize({ ...board, tasks: [{ ...board.tasks[0]!, pr: PR }] }, seen({ pulls: new Map([pull(PR, "review")]) })).goals!;
	assert.deepEqual(goal!.fixes.map((each) => each.pr), [undefined, PR]);
});
