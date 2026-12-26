import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { groupOf } from "../../jalco-sidebar/grouping.ts";
import type { CommandSays } from "../from-command.ts";
import { type Request, type Session, standingOf } from "../standing.ts";
import { isStashed } from "../stash.ts";
import { doing, greeting, length, summary } from "../words.ts";

const NOW = 1_000_000;
const NOTHING: CommandSays = { tasks: [], answered: [], hidden: [] };
const session = (row: string, more: object = {}) =>
	({ row, name: row, parent: "pi", touchedAt: 1, attention: "none", summary: null, marks: {}, ...more }) as Session;
const asks = (id: string, from: string | undefined, raisedAt = 10) =>
	({
		request: id,
		description: `${id}?`,
		asker: "A plugin",
		raisedAt,
		...(from === undefined ? {} : { conversation: { session: from, conversation: "1" } }),
	}) as unknown as Request;
const stashed = (at: number, until = NOW + 1, failedBefore = false) => ({
	"dbachelder.threads.filed": "snoozed",
	"dbachelder.threads.filed-at": at,
	"dbachelder.threads.snoozed-until": until,
	"dbachelder.threads.failed-before": failedBefore,
});
const keys = (rows: readonly { readonly row: string }[]) => rows.map(({ row }) => row);

describe("standingOf", () => {
	it("says nothing waits, nothing works", () => {
		assert.deepEqual(standingOf([], [], NOTHING, NOW), { waiting: [], working: [], earlier: [] });
	});

	it("puts each session in one list, whatever pages it came in", () => {
		const work = session("work", { attention: "working" });
		const { waiting, working, earlier } = standingOf(
			[work, session("asked", { attention: "needs-you" }), session("old"), work, session("new", { touchedAt: 5 })],
			[asks("q", "asked")],
			NOTHING,
			NOW,
		);
		assert.deepEqual(waiting.map(({ title, why }) => [title, why]), [["asked", "q?"]]);
		assert.deepEqual(keys(working), ["work"]);
		assert.deepEqual(keys(earlier), ["new", "old"]);
	});

	it("orders what waits as the board's Inbox does", () => {
		const { waiting } = standingOf(
			[
				session("answer", { marks: { "pi.sessions.read-at": 1 }, summary: { answeredAt: 2 } }),
				session("ready"),
				session("stuck"),
				session("failed", { attention: "failed", summary: { reason: "model_error" } }),
				session("merge"),
				session("asked"),
			],
			[asks("q", "asked")],
			{
				...NOTHING,
				tasks: [
					{ session: "ready", says: "ready", note: "all checks pass" },
					{ session: "stuck", says: "stuck" },
					{ session: "merge", says: "merge" },
				],
			},
			NOW,
		);
		assert.deepEqual(
			waiting.map(({ kind, why }) => [kind, why]),
			[
				["asks", "q?"],
				["merge", "Ready to merge"],
				["failed", "Failed: model error"],
				["stuck", "Stuck"],
				["ready", "Ready for you: all checks pass"],
				["answer", "New answer"],
			],
		);
	});

	it("lets a task that works again work, whatever it reported before", () => {
		const says = { ...NOTHING, tasks: [{ session: "a", says: "ready" as const }] };
		assert.deepEqual(keys(standingOf([session("a", { attention: "working" })], [], says, NOW).working), ["a"]);
	});

	it("leaves out what is stashed, until it asks something", () => {
		const row = session("a", { marks: stashed(20), attention: "working" });
		assert.deepEqual(standingOf([row], [asks("q", "a", 10)], NOTHING, NOW), { waiting: [], working: [], earlier: [] });
		assert.equal(standingOf([row], [asks("q", "a", 30)], NOTHING, NOW).waiting.length, 1);
	});

	it("leaves out what is answered or hidden on the board, and the coordinator's answers", () => {
		const unread = { marks: { "pi.sessions.read-at": 1 }, summary: { answeredAt: 2 } };
		const { waiting, earlier } = standingOf(
			[session("c", unread), session("h", unread), session("a")],
			[asks("q", "a")],
			{ ...NOTHING, coordinator: "c", hidden: ["h"], answered: ["q"] },
			NOW,
		);
		assert.deepEqual(waiting, []);
		assert.equal(earlier.length, 3);
	});

	it("keeps a request no listed session raised", () => {
		const { waiting } = standingOf([], [asks("q", undefined), asks("r", "gone")], NOTHING, NOW);
		assert.deepEqual(waiting.map(({ title, session }) => [title, session]), [["A plugin", undefined], ["A plugin", undefined]]);
	});
});

it("reads a stash as the sidebar does", () => {
	for (const attention of ["none", "working", "failed", "needs-you"] as const)
		for (const until of [0, NOW, NOW + 1])
			for (const failedBefore of [true, false])
				for (const touchedAt of [10, 30])
					for (const askedAt of [undefined, 10, 30]) {
						const row = session("a", { attention, touchedAt, marks: stashed(20, until, failedBefore) });
						assert.equal(isStashed(row, askedAt ?? 0, NOW), groupOf(row, askedAt, NOW) === "snoozed");
					}
});

it("has the same files as the plugins it reads", async () => {
	const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");
	for (const [ours, theirs] of [["command", "command"], ["pool", "claude-pool"], ["sidebar", "jalco-sidebar"]])
		assert.equal(await read(`../from-${ours}.ts`), await read(`../../${theirs}/for-home.ts`));
});

it("says it in words", () => {
	assert.equal(greeting("Ada Lovelace", 8), "Good morning, Ada");
	assert.equal(greeting(undefined, 2), "Good evening");
	assert.equal(summary(0, 1), "Nothing waits for you. One session is working.");
	assert.equal(summary(3, 0), "3 things wait for you. No session is working.");
	assert.deepEqual([0, 59, 60, 200, 1440, 6600].map((minutes) => length(minutes * 60_000)), ["1m", "59m", "1h", "3h 20m", "1d", "4d 14h"]);
	assert.equal(doing({ kind: "busy", work: { startedAt: 1 as never, rounds: 1, step: { kind: "tools", names: ["bash"] } } }), "Running bash");
	assert.equal(doing(undefined), "Working");
});
