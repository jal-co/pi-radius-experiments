// The dispatch loop on a real server with real session workers and the test model, whose script calls the board's tools:
// Command dispatches and the owner launches; the task's report wakes Command; Command's follow-up reaches the task.
// And who may not: another session can't dispatch, follow up or write issues, and Command only reaches launched tasks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type JsonValue,
	Request,
	RequestInbox,
	SelectionList,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Board, BoardKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SIDEBAR = fileURLToPath(new URL("../../jalco-sidebar/", import.meta.url));

let t: TestServer;
let folder: string;
let owner: PagePerson;
let pi: WorkspaceId;
let home: WorkspaceId;

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "command-e2e-")));
	t = await testServer({ plugins: [ROOT, SIDEBAR, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		pi = await things.pi({}, ctx);
		const by = { kind: "person", person: owner.person } as const;
		const input = { folder: ids.folder(folder) };
		home = (await makeWorkspace(things, Project, { workspace: pi, name: "repo", input, by }, ctx)).workspace;
	}, context);
});

afterEach(async () => {
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** A script the model runs that calls one board tool and returns its answer, or its refusal. */
const calling = (tool: string, args: JsonValue) =>
	callAnswer("codemode", {
		code: `try { return JSON.stringify(await tools.jalco__command__board__${tool}(${JSON.stringify(args)})); } catch (e) { return "REFUSED " + e.message; }`,
	});

const DISPATCH = { title: "Fix the login", goal: "Login works again", context: "He said: login is broken", machine: "This device" };

it("dispatches, takes a launch, hears the report, follows up", async () => {
	const command = await session("Command", [calling("dispatch", { ...DISPATCH, folder }), "Dispatched.", "Told him."]);
	await onBoard((board, ctx) => board.setCoordinator({ session: command }, ctx));
	await say(command, "Fix the login");
	const request = await asked();
	const { input } = await as(async (ctx) => (await ctx.get(Request, { request })).read!({}, ctx));
	const { brief, branch } = input as { brief: string; branch: string };
	assert.equal(branch, "jal/fix-the-login");
	assert.match(brief, /^Goal: Login works again/);
	assert.match(brief, /He said: login is broken/);

	// What the card's Launch does: the session, its place on the board, its brief, the answer.
	const task = await session("Fix the login", [calling("report", { done: true, note: "Login fixed" }), "Reported.", "On it."]);
	await onBoard((board, ctx) => board.launched({ session: task, title: "Fix the login", folder, request }, ctx));
	await say(task, brief);
	await as(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: { session: task } }, ctx));

	await heard(command, "Task report: ready for review.");
	await heard(command, "Note: Login fixed");
	await heard(command, task);
	assert.deepEqual((await board()).tasks.map(({ done, note, request: from }) => ({ done, note, from })), [
		{ done: true, note: "Login fixed", from: request },
	]);
});

it("sends Command's follow-up to a launched task, and only there", async () => {
	const task = await session("Fix the login", ["On it."]);
	const other = await session("Something else", ["Hm."]);
	const command = await session("Command", [
		calling("follow_up", { session: task, message: "He said: also the logout" }),
		calling("follow_up", { session: other, message: "Do this" }),
		"Sent.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Fix the login", folder, done: true }, ctx);
	});
	await say(command, "Also the logout");
	await heard(task, "He said: also the logout");
	await heard(command, "REFUSED");
	await heard(command, "no task launched from Command");
	assert.equal((await board()).tasks[0]?.done, false, "worked on again");
	assert.doesNotMatch(await words(other), /Do this/);
});

it("keeps follow-ups for a busy or stopped task and delivers them together, once", async () => {
	const waits = callAnswer("codemode", { code: `return await tools.bash({ command: "touch ${folder}/busy; while [ ! -e ${folder}/go ]; do sleep 0.1; done" })` });
	const task = await session("Busy task", [waits, "Finished.", "Got both."]);
	const away = await session("Away task", ["Back."]);
	const command = await session("Command", [
		calling("follow_up", { session: task, message: "He said: first" }),
		calling("follow_up", { session: task, message: "He said: second" }),
		calling("settle", { session: away, archiveOnly: true }),
		calling("follow_up", { session: away, message: "He said: when you are back" }),
		"Sent.",
		calling("reopen", { session: away }),
		"Reopened.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		for (const [session, title] of [[task, "Busy task"], [away, "Away task"]] as const) await board.launched({ session, title, folder, done: true }, ctx);
	});
	await say(task, "Work");
	while (!(await stat(join(folder, "busy")).then(() => true, () => false))) await new Promise((resolve) => setTimeout(resolve, 50));
	await say(command, "Go");
	await heard(command, "Sent.");
	const said = await words(command);
	assert.equal(said.split('\\"status\\":\\"waiting').length - 1, 2);
	assert.equal(said.split('\\"status\\":\\"held').length - 1, 1);
	assert.equal((await board()).outbox?.length, 3);
	assert.doesNotMatch(await words(task), /He said: first/);

	// Justin's Stop, which drops a session's own queue: the follow-ups are the board's, so they still arrive.
	await as(async (ctx) => withTicks(await ctx.get(AgentConversation, { session: task, conversation: ROOT_MAIN }), "stop")!.abort(ctx));
	const deliver = () => onBoard((board, ctx) => board.deliver({}, ctx));
	for (let i = 0; i < 50 && (await board()).outbox!.length > 1; i++) await deliver();
	await Promise.all([deliver(), deliver()]);
	await heard(task, "He said: second");
	const got = await words(task);
	assert.match(got, /He said: first\\n\\nHe said: second/, "together, in order");
	assert.equal(got.split("He said: first").length - 1, 1, "once");

	// The cleaned up one's waits until it is back.
	assert.equal((await board()).outbox?.length, 1);
	await say(command, "Bring it back");
	await heard(command, "Reopened.");
	await heard(away, "He said: when you are back");
	assert.equal((await board()).outbox?.length, 0);
});

it("refuses a session that isn't Command", async () => {
	const command = await session("Command", []);
	const task = await session("Fix the login", []);
	const other = await session("Something else", [
		calling("dispatch", DISPATCH),
		calling("follow_up", { session: task, message: "Do this" }),
		calling("set_issues", { issues: [] }),
		calling("report", { blocked: true, note: "Not a task" }),
		"Done.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Fix the login", folder }, ctx);
	});
	await say(other, "Go");
	await heard(other, "Done.");
	const said = await words(other);
	assert.match(said, /only the Command session dispatches/);
	assert.match(said, /only the Command session sends follow-ups/);
	assert.match(said, /only the Command session writes the issues/);
	assert.equal(await as(async (ctx) => (await ctx.get(RequestInbox, {})).count({}, ctx)), 0);
	assert.doesNotMatch(await words(command), /Task report/, "a session nobody launched doesn't wake Command");
});

it("settles tasks as Clean up does, only as Command, never losing work", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
	sh("git init -q --bare origin.git && cd repo && git remote add origin ../origin.git && git push -q origin main");
	sh("cd repo && git worktree add -q ../ahead -b jal/ahead && git -C ../ahead -c user.name=a -c user.email=a@b commit -q --allow-empty -m ahead");
	sh("cd repo && git worktree add -q ../done -b jal/done && git worktree add -q ../dirty -b jal/dirty && echo mine > ../dirty/new.txt");
	const repo = join(folder, "repo");
	const machine = await as(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
		return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
	});
	const done = await session("Done task", []);
	const dirty = await session("Dirty task", []);
	const ahead = await session("Ahead task", []);
	const moved = await session("Moved task", []);
	const other = await session("Something else", [calling("settle", { session: done }), "Tried."]);
	const command = await session("Command", [
		calling("settle", { session: done }),
		calling("settle", { session: dirty }),
		calling("settle", { session: ahead }),
		calling("settle", { session: moved, archiveOnly: true }),
		"Settled.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: done, title: "Done task", folder: repo, branch: "jal/done", machine }, ctx);
		await board.launched({ session: dirty, title: "Dirty task", folder: repo, branch: "jal/dirty", machine }, ctx);
		await board.launched({ session: ahead, title: "Ahead task", folder: repo, branch: "jal/ahead", machine }, ctx);
		await board.launched({ session: moved, title: "Moved task", folder: repo, branch: "jal/moved", machine }, ctx);
	});
	const there = (path: string) => stat(path).then(() => true, () => false);
	// An archived session gives nothing here.
	const archived = (session: SessionId) =>
		as(async (ctx) => ctx.get(Workspace, { workspace: session as string as WorkspaceId }).then((held) => (held.release(), false), () => true));

	await say(other, "Settle it");
	await heard(other, "only people and the Command session settle tasks");
	assert.equal(await there(join(folder, "done")), true);

	await say(command, "Settle them");
	await heard(command, "Settled.");
	const said = await words(command);
	assert.match(said, /\\"worktree\\":\\"removed\\"/);
	assert.match(said, /\\"worktree\\":\\"dirty\\"/);
	assert.match(said, /\\"worktree\\":\\"kept\\"/);
	assert.match(said, /\\"worktree\\":\\"unpushed\\",\\"detail\\":\\"1 on no remote\\"/);
	assert.equal(await there(join(folder, "ahead")), true, "unpushed commits keep their worktree");
	assert.equal(await archived(ahead), false);
	assert.equal(await there(join(folder, "done")), false, "its worktree removed");
	assert.equal(await there(join(folder, "dirty", "new.txt")), true, "uncommitted work stays");
	assert.equal(await there(repo), true, "the main checkout stays");
	assert.deepEqual([await archived(done), await archived(dirty), await archived(moved)], [true, false, true]);
	const tasks = (await board()).tasks;
	assert.equal(tasks.find((each) => each.session === done)?.cleaned, true);
	assert.equal(tasks.find((each) => each.session === moved)?.cleaned, undefined);
	assert.equal(tasks.find((each) => each.session === moved)?.place, home);
});

it("probes and reopens a task, its worktree made again where it was", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
	sh("git init -q --bare origin.git && cd repo && git remote add origin ../origin.git && git push -q origin main");
	sh("cd repo && git worktree add -q ../back -b jal/back && git worktree add -q ../away -b jal/away && echo mine > ../away/new.txt");
	const repo = join(folder, "repo");
	const machine = await as(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
		return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
	});
	const back = await session("Back task", ["Back on it."]);
	const away = await session("Away task", []);
	const other = await session("Something else", [calling("reopen", { session: back }), "Tried."]);
	const command = await session("Command", [
		calling("settle", { session: back }),
		calling("probe", { session: away }),
		calling("reopen", { session: back, message: "He said: one more thing" }),
		calling("probe", { session: back }),
		"Done.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: back, title: "Back task", folder: repo, branch: "jal/back", machine, worktree: join(folder, "back") }, ctx);
		await board.launched({ session: away, title: "Away task", folder: repo, branch: "jal/away", machine, worktree: join(folder, "away") }, ctx);
	});
	const there = (path: string) => stat(path).then(() => true, () => false);
	const archived = (session: SessionId) =>
		as(async (ctx) => ctx.get(Workspace, { workspace: session as string as WorkspaceId }).then((held) => (held.release(), false), () => true));

	await say(other, "Reopen it");
	await heard(other, "only people and the Command session reopen tasks");

	await say(command, "Go");
	await heard(command, "Done.");
	const said = await words(command);
	// The away task's probe: its uncommitted file, nothing unpushed beyond its commit, idle.
	assert.match(said, /\\"dirty\\":1/);
	assert.match(said, /\\"state\\":\\"idle\\"/);
	// Settled, then reopened: its worktree made again where it was, its chat back, the message sent.
	assert.match(said, /\\"restored\\":true,\\"worktree\\":\\"made\\"/);
	assert.equal(await there(join(folder, "back")), true);
	assert.equal(sh("git -C back branch --show-current").trim(), "jal/back");
	assert.equal(await archived(back), false);
	await heard(back, "He said: one more thing");
	const tasks = (await board()).tasks;
	assert.equal(tasks.find((each) => each.session === back)?.cleaned, undefined);
});

it("lets Command stash, find, clean up and bring back any chat of the person's, and no other session", async () => {
	const task = await session("Fix the login", ["On it."]);
	const chat = await session("Plan the sale", ["Sold."]);
	// More chats than one page of Pi Roam's lists, those above among the oldest.
	const by = { kind: "person", person: owner.person } as const;
	await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		for (let n = 0; n < 55; n++) await makeWorkspace(things, SessionWorkspace, { workspace: home, name: `Chat ${n}`, input: {}, by }, ctx);
	}, context);
	const other = await session("Something else", [calling("stash", { session: chat }), calling("chats", {}), calling("settle", { session: chat }), "Tried."]);
	const command = await session("Command", [
		calling("stash", { session: task }),
		calling("stash", { session: chat, until: "2099-01-04T09:00:00-05:00" }),
		calling("stash", { session: chat, until: "2001-01-04T09:00:00Z" }),
		calling("stash", { session: chat, until: "2099-01-04" }),
		"Stashed.",
		calling("chats", { query: "sale" }),
		calling("follow_up", { session: task, message: "He said: the logout too" }),
		"Looked.",
		calling("unstash", { session: chat }),
		calling("settle", { session: chat }),
		calling("chats", { query: "sale", cleanedUp: true }),
		"Cleaned.",
		calling("reopen", { session: chat }),
		"Back.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Fix the login", folder }, ctx);
	});
	const open = (each: SessionId) => as(async (ctx) => ctx.get(Workspace, { workspace: each as string as WorkspaceId }).then((held) => (held.release(), true), () => false));
	// As the sidebar lists it for the person.
	const stashed = () =>
		as(async (ctx) => {
			const held = await ctx.get(SelectionList, { selection: "jalco.sidebar.snoozed", workspace: pi, screen: "test" });
			return (await until(held.list, () => true, ctx)).rows.map(({ row }) => row as string);
		});

	await say(other, "Stash it");
	await heard(other, "only people and the Command session stash chats");
	await heard(other, "only the Command session looks through the chats");
	await heard(other, "only people and the Command session settle tasks");
	assert.deepEqual(await stashed(), []);

	await say(command, "Stash both");
	await heard(command, "Stashed.");
	const refused = await words(command);
	assert.match(refused, /that time is over/);
	assert.match(refused, /a date and time with its offset/);
	assert.deepEqual(await stashed(), [chat, task], "the next to come back first");
	assert.deepEqual([await open(task), await open(chat)], [true, true], "nothing is archived");

	await say(command, "What about the sale?");
	await heard(command, "Looked.");
	assert.match(await words(command), /\\"stashed\\":\\"2099-01-04T14:00:00.000Z\\"/);
	await heard(task, "He said: the logout too");
	assert.ok((await stashed()).includes(task), "a follow-up leaves it stashed");

	await say(command, "Clean up the sale");
	await heard(command, "Cleaned.");
	assert.deepEqual([await stashed(), await open(chat)], [[task], false]);
	assert.match(await words(command), /\\"title\\":\\"Plan the sale\\",[^}]*\\"state\\":\\"cleaned-up\\"/);

	await say(command, "Bring it back");
	await heard(command, "Back.");
	assert.equal(await open(chat), true);
});

it("sweeps pull requests: tells ready and merged once, cleans up a merged task only when nothing is lost", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	const id = "-c user.name=a -c user.email=a@b";
	sh(`git init -q -b main repo && cd repo && git ${id} commit -q --allow-empty -m one && git init -q --bare ../origin.git && git remote add origin ../origin.git && git push -q origin main`);
	for (const b of ["a", "b", "c", "d", "e"]) sh(`cd repo && git worktree add -q ../${b} -b jal/${b} && cd ../${b} && git ${id} commit -q --allow-empty -m ${b} && git push -q -u origin jal/${b}`);
	const head = sh("git -C a rev-parse HEAD").trim();
	sh("cd repo && git push -q origin --delete jal/a && git fetch -q --prune");
	sh("cd repo && git remote set-url origin https://github.com/acme/repo.git && echo mine > ../b/new.txt");
	// GitHub as a script: each pull request's state, and the branch d's.
	const pr = (n: number) => `https://github.com/acme/repo/pull/${n}`;
	const view = (state: string, extra = "") =>
		`{"title":"T","state":"${state}","isDraft":false,"mergedAt":null,"mergeable":"MERGEABLE","reviewDecision":"${extra}","statusCheckRollup":[]}`;
	await writeFile(
		join(folder, "gh"),
		`#!/bin/sh
case "$1 $2" in
"pr view") case "$3" in
	*/1) echo '${view("MERGED").replace("{", `{"headRefOid":"${head}",`)}';; */[25]) echo '${view("MERGED")}';; */3) echo '${view("OPEN", "APPROVED")}';; *) echo '${view("OPEN")}';;
	esac;;
"pr list") [ "$6" = jal/d ] && echo '[{"url":"${pr(4)}"}]' || echo '[]';;
esac
`,
		{ mode: 0o755 },
	);
	process.env.COMMAND_GH = join(folder, "gh");
	process.env.COMMAND_PULLS_FRESH_MS = "1";
	try {
		const repo = join(folder, "repo");
		const machine = await as(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
			return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
		});
		const [a, b, c, d, e] = await Promise.all(["A", "B", "C", "D", "E"].map((name) => session(`Task ${name}`, [])));
		const command = await session("Command", ["Noted.", "Noted.", "Noted.", "Noted.", "Noted.", "Noted."]);
		await onBoard(async (board, ctx) => {
			await board.setCoordinator({ session: command }, ctx);
			for (const [session, n, x] of [[a, 1, "a"], [b, 2, "b"], [c, 3, "c"], [d, 0, "d"], [e, 5, "e"]] as const)
				await board.launched({ session, title: `Task ${x}`, folder: repo, branch: `jal/${x}`, machine, worktree: join(folder, x), ...(n ? { pr: pr(n) } : {}) }, ctx);
		});
		const sweep = () => onBoard((board, ctx) => board.sweep({}, ctx));
		await onBoard((board, ctx) => board.stash({ session: e }, ctx));
		await sweep();
		await sweep();
		await heard(command, "Cleaned up: its worktree is removed");
		await heard(command, "Kept for now: 1 uncommitted file");
		await heard(command, "PR ready to merge: Task c");
		const said = await words(command);
		assert.equal(said.split("Kept for now: 1 uncommitted").length - 1, 1, "kept is told once");
		assert.match(said, /Task e [^"]*Kept for now: it is stashed until/);
		assert.equal(said.split("PR ready to merge").length - 1, 1, "ready is told once");
		const there = (path: string) => stat(path).then(() => true, () => false);
		assert.equal(await there(join(folder, "a")), false);
		assert.equal(await there(join(folder, "b", "new.txt")), true);
		assert.equal(await there(join(folder, "e")), true, "merged and clean, but stashed");
		const tasks = (await board()).tasks;
		assert.equal(tasks.find((each) => each.session === a)?.cleaned, true);
		assert.equal(tasks.find((each) => each.session === b)?.cleaned, undefined);
		assert.equal(tasks.find((each) => each.session === d)?.pr, pr(4));
		assert.equal(tasks.find((each) => each.session === c)?.prStage, "merge");
	} finally {
		delete process.env.COMMAND_GH;
		delete process.env.COMMAND_PULLS_FRESH_MS;
	}
});

it("launches a task itself once, its worktree and session made, never a second writer for its branch", async () => {
	execFileSync("sh", ["-c", "git init -q -b main repo && git -C repo -c user.name=a -c user.email=a@b commit -q --allow-empty -m one"], { cwd: folder });
	process.env.COMMAND_WORKTREES = join(folder, "worktrees");
	try {
		const args = { title: "Fix the footer", goal: "The footer is fixed", context: "He said: fix the footer", folder: join(folder, "repo") };
		const queued = { ...args, fix: "queued" };
		const command = await session("Command", [calling("launch", queued), calling("launch", { ...args, title: "Again", branch: "jal/fix-the-footer" }), "Launched."]);
		await onBoard(async (board, ctx) => {
			await board.setCoordinator({ session: command }, ctx);
			for (const id of ["queued", "other"]) await board.queueFix({ id, text: id, at: 1 }, ctx);
		});
		await say(command, "Do it");
		await heard(command, "Launched.");
		const said = await words(command);
		assert.match(said, /\\"kind\\":\\"launched\\"/);
		assert.match(said, /\\"kind\\":\\"exists\\"/);
		const tasks = (await board()).tasks;
		assert.equal(tasks.length, 1, "one writer");
		assert.deepEqual((await board()).fixes?.map(({ id }) => id), ["other"], "it left the queue");
		const [task] = tasks;
		assert.equal(task!.branch, "jal/fix-the-footer");
		assert.match(task!.worktree!, new RegExp(`^${folder}/worktrees/repo-[0-9a-f]{12}/jal-fix-the-footer-[0-9a-f]{24}$`));
		assert.equal(execFileSync("git", ["-C", task!.worktree!, "branch", "--show-current"]).toString().trim(), "jal/fix-the-footer");
		await heard(task!.session, "Goal: The footer is fixed");
	} finally {
		delete process.env.COMMAND_WORKTREES;
	}
});

it("keeps a goal: launches its fixes with the plan, lets siblings ask and wait, unblocks, finishes", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
	const repo = join(folder, "repo");
	const first = "https://github.com/o/r/pull/1";
	const outside = "https://github.com/o/r/pull/9";
	// GitHub, as `gh` tells it: a pull request is merged once its number is in `landed`.
	await writeFile(join(folder, "landed"), "");
	await writeFile(
		join(folder, "gh"),
		`#!/bin/sh
state=OPEN
for n in $(cat '${join(folder, "landed")}'); do case "$3" in */pull/$n) state=MERGED;; esac; done
[ "$2" = list ] && echo '[]' && exit
echo '{"title":"A PR","state":"'$state'","isDraft":false,"mergedAt":null,"headRefOid":"x","mergeable":"MERGEABLE","reviewDecision":"","statusCheckRollup":[]}'
`,
		{ mode: 0o755 },
	);
	process.env.COMMAND_GH = join(folder, "gh");
	process.env.COMMAND_PULLS_FRESH_MS = "1";
	try {
		const api = await session("API task", ["Asked by a sibling."]);
		const screen = await session("Screen task", [
			calling("sibling", { kind: "status" }),
			calling("sibling", { kind: "ask", to: "w2", request: "Tell me when you pushed" }),
			calling("sibling", { kind: "wait", pr: outside }),
			"Waiting.",
			"Carrying on.",
		]);
		const stranger = await session("Stranger", [calling("sibling", { kind: "status" }), calling("goal", { title: "Mine" }), "Tried."]);
		const command = await session("Command", [
			calling("goal", { title: "Faster checkout" }),
			calling("goal_fix", { goal: "g1", title: "Add the API", branch: "jal/api" }),
			calling("goal_fix", { goal: "g1", title: "Use it on the screen", session: screen, dependsOn: ["w2"] }),
			calling("goal_fix", { goal: "g1", id: "w2", dependsOn: ["w3"] }),
			calling("goal_fix", { goal: "g1", id: "w3", title: "Use the API on the screen" }),
			calling("goal", { id: "g1", title: "Fast checkout" }),
			"Planned.",
			"Heard.",
			"Heard.",
			"Heard.",
		]);
		await onBoard(async (board, ctx) => {
			await board.setCoordinator({ session: command }, ctx);
			await board.launched({ session: api, title: "API task", folder: repo, branch: "jal/api" }, ctx);
			await board.launched({ session: screen, title: "Screen task", folder: repo, branch: "jal/screen" }, ctx);
		});
		await say(command, "Plan it");
		await heard(command, "Planned.");
		await heard(command, "that would go in a circle");
		// Changing a goal answers it, not an error over what it saved.
		assert.doesNotMatch(await words(command), /settled overlay/);

		// Linked by its branch, its pull request the task's.
		await onBoard((board, ctx) => board.launched({ session: api, pr: first }, ctx));
		await onBoard((board, ctx) => board.sweep({}, ctx));
		let [goal] = (await board()).goals!;
		assert.deepEqual(goal!.fixes.map(({ id, session, pr, stage, state }) => ({ id, session, pr, stage, state })), [
			{ id: "w2", session: api, pr: first, stage: "review", state: "open" },
			{ id: "w3", session: screen, pr: undefined, stage: undefined, state: "open" },
		]);

		await say(stranger, "Look");
		await heard(stranger, "isn't a task of an active goal");
		await heard(stranger, "only people and the Command session plan goals and fixes");

		await say(screen, "Go");
		await heard(screen, "waits on w2");
		await heard(api, "Tell me when you pushed");
		await heard(screen, "Noted. Finish what you can and stop");

		// The one it waited for lands, then the one it depends on.
		await writeFile(join(folder, "landed"), "9");
		await onBoard((board, ctx) => board.sweep({}, ctx));
		await onBoard((board, ctx) => board.deliver({}, ctx));
		await heard(screen, "which you waited for, has landed");
		await writeFile(join(folder, "landed"), "9 1");
		await onBoard((board, ctx) => board.sweep({}, ctx));
		await onBoard((board, ctx) => board.deliver({}, ctx));
		await heard(command, "g1 w3 (Use the API on the screen) is unblocked");
		[goal] = (await board()).goals!;
		assert.deepEqual(goal!.fixes.map((fix) => [fix.id, fix.state, fix.waits]), [["w2", "done", undefined], ["w3", "open", undefined]]);

		await onBoard((board, ctx) => board.saveFix({ goal: "g1", id: "w3", state: "done", call: "c" }, ctx));
		await onBoard((board, ctx) => board.deliver({}, ctx));
		await heard(command, "g1 (Fast checkout) is finished: 2 done.");
		assert.equal((await board()).goals![0]!.state, "done");
	} finally {
		delete process.env.COMMAND_GH;
		delete process.env.COMMAND_PULLS_FRESH_MS;
	}
});

it("tears a task down once a person confirms it there, keeps work that isn't safe, and remembers it", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
	sh("git init -q --bare origin.git && cd repo && git remote add origin ../origin.git && git push -q origin main");
	for (const name of ["clean", "dirty", "later"]) sh(`cd repo && git worktree add -q ../${name} -b jal/${name}`);
	sh("echo mine > dirty/new.txt");
	const machine = await as(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
		return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
	});
	const ask = (name: string) => calling("teardown", { report: `The ${name} work is done.` });
	const clean = await session("Clean task", [ask("clean"), "Staying.", ask("clean"), "Bye."]);
	const dirty = await session("Dirty task", [ask("dirty"), "Bye."]);
	const later = await session("Later task", [ask("later"), "Bye.", "More done."]);
	const stranger = await session("Stranger", [ask("other"), "Tried."]);
	const command = await session("Command", [
		"Heard.",
		calling("follow_up", { session: later, message: "He said: one more thing" }),
		"Sent.",
		calling("history", { query: "clean WORK" }),
		"Found.",
		"Heard.",
		"Heard.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		for (const [session, name] of [[clean, "clean"], [dirty, "dirty"], [later, "later"]] as const)
			await board.launched({ session, title: `${name} task`, folder: join(folder, "repo"), branch: `jal/${name}`, machine, worktree: join(folder, name) }, ctx);
	});
	const there = (path: string) => stat(path).then(() => true, () => false);
	const archived = (session: SessionId) =>
		as(async (ctx) => ctx.get(Workspace, { workspace: session as string as WorkspaceId }).then((held) => (held.release(), false), () => true));
	const deliver = () => onBoard((board, ctx) => board.deliver({}, ctx));
	const settle = async (how: "answer" | "decline") => {
		const request = await asked();
		await as(async (ctx) => {
			const held = await ctx.get(Request, { request });
			await (how === "answer" ? held.answer!({ answer: {} }, ctx) : held.decline!({}, ctx));
		});
	};

	await say(stranger, "Clean up");
	await heard(stranger, "isn't a task launched from Command");

	// Not confirmed: nothing happens.
	await say(clean, "Clean up?");
	await settle("decline");
	await heard(clean, "Not confirmed: nothing was stopped or removed");
	await heard(clean, "Staying.");
	await deliver();
	assert.equal(await there(join(folder, "clean")), true);

	await say(clean, "Clean up");
	await settle("answer");
	await heard(clean, "Bye.");
	await deliver();
	await heard(command, "Task cleaned up, as Justin confirmed in it: clean task");
	await heard(command, "The clean work is done.");
	assert.equal(await there(join(folder, "clean")), false);
	assert.equal(await archived(clean), true);
	assert.match(sh("cd repo && git branch --list jal/clean"), /jal\/clean/, "its branch stays");

	// A follow-up after the yes: it goes on with that instead.
	await say(later, "Clean up");
	await settle("answer");
	await heard(later, "Bye.");
	await say(command, "One more thing");
	await heard(command, "Sent.");
	await heard(later, "More done.");
	await deliver();
	assert.equal(await there(join(folder, "later")), true);
	assert.equal(await archived(later), false);

	await say(command, "What was done?");
	await heard(command, "Found.");
	const said = await words(command);
	assert.match(said, /\\"state\\":\\"settled\\",\\"title\\":\\"clean task\\"/);
	assert.doesNotMatch(said, /\\"title\\":\\"later task\\"/);

	await say(dirty, "Clean up");
	await settle("answer");
	await heard(dirty, "Bye.");
	await deliver();
	await heard(command, "Task only stopped");
	assert.equal(await there(join(folder, "dirty", "new.txt")), true);
	assert.equal(await archived(dirty), false);
	assert.equal((await board()).tasks.find((each) => each.session === dirty)?.closing, undefined);
});

it("asks for an approval once, and a yes on the card, in Command or in the task counts everywhere", async () => {
	const asks = (commit: string) => calling("ask_approval", { ask: `Push ${commit}?`, commits: [commit] });
	const checking = (commit: string) =>
		callAnswer("codemode", {
			code: `const read = await tools.jalco__command__board__read({}); const { id } = (read.structuredContent ?? read).approvals.find((each) => each.commits?.includes("${commit}")); return JSON.stringify(await tools.jalco__command__board__approval({ id }));`,
		});
	const card = await session("Card", [asks("aaaaaaa"), "Asked.", checking("aaaaaaa"), "Pushed A.", asks("aaaaaaa"), "Again."]);
	const inTask = await session("In task", [asks("bbbbbbb"), "Asked.", "Never."]);
	const early = await session("Early", [asks("ccccccc"), "Going on."]);
	const stranger = await session("Stranger", [asks("ddddddd"), calling("pass_answer", { session: early, ask: "Push?", yes: true, words: "yes" }), "Tried."]);
	const command = await session("Command", [
		calling("pass_answer", { session: early, ask: "Push ccccccc?", commits: ["ccccccc"], yes: true, words: "yes, push it" }),
		"Passed.",
		...Array.from({ length: 8 }, () => "Heard."),
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		for (const [session, title] of [[card, "Card"], [inTask, "In task"], [early, "Early"]] as const) await board.launched({ session, title, folder }, ctx);
	});
	const deliver = () => onBoard((board, ctx) => board.deliver({}, ctx));
	const answerOf = async (commit: string) => (await board()).approvals?.find((each) => each.commits?.includes(commit))?.answer;

	await say(stranger, "Go");
	await heard(stranger, "isn't a task launched from Command");
	await heard(stranger, "only the Command session passes answers on");

	// He says yes in Command before the task asks: it goes on without asking.
	await say(command, "Yes, push it");
	await heard(command, "Passed.");
	await heard(early, 'Justin answered in Command. Yes, to \\"Push ccccccc?\\" (ccccccc).');
	await heard(early, "Going on.");
	assert.match(await words(early), /status[\\"]+:[\\"]+approved/);

	// On the card.
	await say(card, "Ask");
	await heard(card, "Asked.");
	await heard(command, "Approval asked by Card");
	const request = await asked();
	await as(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: {} }, ctx));
	await heard(card, "Pushed A.");
	assert.match(await words(card), /status[\\"]+:[\\"]+approved/);
	await deliver();
	await heard(command, "Approval answered on its card: yes, for Card");
	assert.equal((await answerOf("aaaaaaa"))?.where, "card");
	await say(card, "And again");
	await heard(card, "Again.");
	assert.equal((await board()).approvals?.length, 2, "not asked twice");
	assert.doesNotMatch(JSON.stringify(await board()), /ddddddd/);

	// In Command, by its id, while its card is open: the task gets the yes, and closes the card.
	await say(inTask, "Ask");
	await heard(inTask, "Asked.");
	const { id } = (await board()).approvals!.find((each) => each.commits?.includes("bbbbbbb"))!;
	const passing = await session("Command two", [calling("pass_answer", { id, yes: true, words: "yes" }), "Passed."]);
	await onBoard((board, ctx) => board.setCoordinator({ session: passing }, ctx));
	await say(passing, "yes");
	await heard(passing, "The task has it now");
	await heard(inTask, `Approval id: ${id}`);
	assert.deepEqual({ ...(await answerOf("bbbbbbb")), at: 0 }, { yes: true, words: "yes", where: "command", at: 0 });
});

it("takes a yes for one action as none for another on the same commit", async () => {
	const commits = ["abcdef1"];
	const task = await session("Task", [
		calling("ask_approval", { ask: "Push it to main?", commits }),
		"Went on.",
		"Heard the install.",
		calling("ask_approval", { ask: "Merge PR #7?", commits }),
		"Asked to merge.",
		"Heard the release.",
	]);
	const pass = (ask: string) => calling("pass_answer", { session: task, ask, commits, yes: true, words: "yes" });
	const command = await session("Command", [
		pass("Push it to main?"),
		"Passed the push.",
		pass("Install it?"),
		"Passed the install.",
		pass("Install it?"),
		"Passed it again.",
		...Array.from({ length: 6 }, () => "Heard."),
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Task", folder }, ctx);
	});

	await say(command, "Push it");
	await heard(command, "Passed the push.");
	await heard(task, "Went on.");
	assert.match(await words(task), /status[\\"]+:[\\"]+approved/);

	await say(command, "Install it");
	await heard(command, "Passed the install.");
	await heard(task, 'Justin answered in Command. Yes, to \\"Install it?\\" (abcdef1).');
	await heard(task, "Heard the install.");
	assert.doesNotMatch(await words(command), /Answered before/);
	await say(command, "Install it, I said");
	await heard(command, "Passed it again.");
	assert.match(await words(command), /Answered before: Yes, to [\\"]+Install it/);

	await say(task, "Merge it");
	await heard(task, "Asked to merge.");
	assert.match(await words(task), /status[\\"]+:[\\"]+asked/);
	const { approvals } = await board();
	assert.deepEqual(approvals?.map(({ ask, answer }) => [ask, answer?.yes]), [["Push it to main?", true], ["Install it?", true], ["Merge PR #7?", undefined]]);

	// Other words than its card's: Command is told the card still waits.
	const passing = await session("Command two", [pass("Merge the pull request"), "Passed."]);
	await onBoard((board, ctx) => board.setCoordinator({ session: passing }, ctx));
	await say(passing, "Merge it");
	await heard(passing, "Passed.");
	assert.match(await words(passing), /still waits for his answer to [\\"]+Merge PR #7/);
});

it("closes an approval's card once it was answered in the task's words", async () => {
	const task = await session("Task", [
		calling("ask_approval", { ask: "Push it?" }),
		"Asked.",
		callAnswer("codemode", {
			code: `const read = await tools.jalco__command__board__read({}); const { id } = (read.structuredContent ?? read).approvals[0]; return JSON.stringify(await tools.jalco__command__board__approval({ id, yes: true, words: "yeah do it" }));`,
		}),
		"Pushed.",
	]);
	const command = await session("Command", ["Heard.", "Heard."]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Task", folder }, ctx);
	});
	await say(task, "Ask");
	await heard(task, "Asked.");
	const count = () => as(async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows.length);
	assert.equal(await count(), 1);
	await say(task, "yeah do it");
	await heard(task, "Pushed.");
	await heard(command, 'Approval answered in its task: Yes, to \\"Push it?\\".');
	assert.equal((await board()).approvals![0]!.answer?.where, "task");
	assert.equal(await count(), 0, "its card is closed");
});

it("notes friction, reviews it once, and queues a fix that starts nothing", async () => {
	const task = await session("Fix it", [calling("friction", { kind: "relay", text: "Justin carried a message to me" }), "Noted."]);
	const stranger = await session("Stranger", [calling("friction", { text: "Mine" }), calling("queue_fix", { text: "Mine" }), "Tried."]);
	const command = await session("Command", [
		calling("queue_fix", { text: "Tasks tell each other when they push", friction: ["f1"] }),
		"Queued one fix.",
		calling("end_friction", { ids: ["f1"], how: "Landed" }),
		"Closed.",
	]);
	await onBoard(async (board, ctx) => {
		await board.setCoordinator({ session: command }, ctx);
		await board.launched({ session: task, title: "Fix it", folder }, ctx);
	});
	await say(stranger, "Note it");
	await heard(stranger, "only tasks launched from Command and the Command session note friction");
	await heard(stranger, "only people and the Command session plan goals and fixes");

	await say(task, "Go");
	await heard(task, "Noted.");
	await onBoard((board, ctx) => board.sweep({}, ctx));
	await heard(command, "f1 relay (Fix it): Justin carried a message to me");
	await heard(command, "Queued one fix.");
	await onBoard((board, ctx) => board.sweep({}, ctx));
	assert.equal((await words(command)).split("Friction review:").length - 1, 1);
	let now = await board();
	assert.deepEqual(now.fixes?.map(({ text }) => text), ["Tasks tell each other when they push"]);
	assert.equal(now.friction?.[0]?.fix, now.fixes?.[0]?.id);
	assert.equal(now.tasks.length, 1, "nothing started");

	await say(command, "It landed");
	await heard(command, "Closed.");
	now = await board();
	assert.equal(now.friction?.[0]?.ended, "Landed");
});

it("asks a machine that doesn't answer again, then says so", async () => {
	process.env.COMMAND_AGAIN_MS = "50";
	try {
		const at = Date.now();
		const answer = await onBoard((board, ctx) => board.checkout({ machine: uuidv7(), folder: "/repo", branch: "jal/x", step: "fetch" }, ctx));
		assert.deepEqual(answer, { kind: "failed", detail: "that machine can't be reached" });
		assert.ok(Date.now() - at >= 200, "four more tries");
	} finally {
		delete process.env.COMMAND_AGAIN_MS;
	}
});

it("keeps a merged task that got more work, waits on a person, or was reopened", async () => {
	const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
	sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
	sh("git init -q --bare origin.git && cd repo && git remote add origin ../origin.git && git push -q origin main");
	const names = ["more", "asks", "back"] as const;
	for (const name of names) sh(`cd repo && git worktree add -q ../${name} -b jal/${name}`);
	await writeFile(
		join(folder, "gh"),
		`#!/bin/sh\n[ "$2" = list ] && echo '[]' && exit\necho '{"title":"T","state":"MERGED","isDraft":false,"mergedAt":"2020-01-01T00:00:00Z","headRefOid":"","mergeable":"MERGEABLE","reviewDecision":"","statusCheckRollup":[]}'\n`,
		{ mode: 0o755 },
	);
	process.env.COMMAND_GH = join(folder, "gh");
	process.env.COMMAND_PULLS_FRESH_MS = "1";
	try {
		const machine = await as(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
			return (await until(list.list, (rows) => rows.rows.length > 0, within("a machine", ctx))).rows[0]!.thing;
		});
		const more = await session("More", ["Looked at it.", calling("report", { done: true }), "Reported."]);
		const asks = await session("Asks", [calling("teardown", { report: "Done." }), "Staying."]);
		const back = await session("Back", ["Back on it.", calling("report", { done: true }), "Reported."]);
		const command = await session("Command", [
			calling("follow_up", { session: more, message: "He said: also b1" }),
			"Sent.",
			...Array.from({ length: 8 }, () => "Heard."),
		]);
		const launch = (session: SessionId, name: string, n: number) =>
			onBoard((board, ctx) =>
				board.launched({ session, title: `Task ${name}`, folder: join(folder, "repo"), branch: `jal/${name}`, machine, worktree: join(folder, name), pr: `https://github.com/acme/kept/pull/${n}` }, ctx),
			);
		const archived = (session: SessionId) =>
			as(async (ctx) => ctx.get(Workspace, { workspace: session as string as WorkspaceId }).then((held) => (held.release(), false), () => true));
		const sweep = () => onBoard((board, ctx) => board.sweep({}, ctx));
		await onBoard((board, ctx) => board.setCoordinator({ session: command }, ctx));

		// It had a follow-up after the merge and answered it: idle, but not done.
		await launch(more, "more", 1);
		await say(command, "Tell it");
		await heard(command, "Sent.");
		await heard(more, "Looked at it.");
		await sweep();
		assert.equal(await archived(more), false);
		await heard(command, "it got more work after the merge and hasn't reported done");
		// Done: now it goes.
		await say(more, "Finish");
		await heard(more, "Reported.");
		await sweep();
		assert.equal(await archived(more), true);

		// It asks a person something.
		await launch(asks, "asks", 2);
		await say(asks, "Clean up?");
		await asked();
		await sweep();
		assert.equal(await archived(asks), false);
		assert.match((await board()).tasks.find((each) => each.session === asks)!.kept!, /its agent is working|it waits on you/);

		// Cleaned up, then reopened: not again for the same pull request, done or not.
		await launch(back, "back", 3);
		await sweep();
		assert.equal(await archived(back), true);
		await onBoard((board, ctx) => board.reopen({ session: back, message: "He said: go on", call: "c" }, ctx));
		await heard(back, "Back on it.");
		await say(back, "Finish");
		await heard(back, "Reported.");
		await sweep();
		assert.equal(await archived(back), false);
		assert.equal((await board()).tasks.find((each) => each.session === back)?.reopenedAfter, "https://github.com/acme/kept/pull/3");
	} finally {
		delete process.env.COMMAND_GH;
		delete process.env.COMMAND_PULLS_FRESH_MS;
	}
});

it("restarts a task once after a passing model error, tells other failures, and leaves a stopped one", async () => {
	process.env.COMMAND_RECOVER_MS = "1";
	try {
		// A scripted call that isn't JSON fails the model's turn with these words.
		const failing = (words: string) => `${callAnswer("codemode", {}).replace(/ .*$/s, "")} ${words}`;
		const passing = await session("Passing", [failing("overloaded")]);
		const broken = await session("Broken", [failing("nonsense")]);
		const stopped = await session("Stopped", [calling("teardown", { report: "Done." }), "Hm."]);
		const command = await session("Command", ["Heard.", "Heard.", "Heard.", "Heard."]);
		await onBoard(async (board, ctx) => {
			await board.setCoordinator({ session: command }, ctx);
			for (const [session, title] of [[passing, "Passing"], [broken, "Broken"], [stopped, "Stopped"]] as const) await board.launched({ session, title, folder }, ctx);
		});
		const failed = async (of: SessionId) => (await board()).tasks.find((each) => each.session === of)?.failed;
		const tick = async (until: () => Promise<boolean>) => {
			for (let n = 0; n < 200; n++) {
				await onBoard((board, ctx) => board.deliver({}, ctx));
				if (await until()) return;
				await new Promise((resolve) => setTimeout(resolve, 200));
			}
			throw new Error("never");
		};
		await say(broken, "Go");
		await tick(async () => (await failed(broken))?.stage === "told");
		await heard(command, "Task failed: Broken");
		assert.doesNotMatch(await words(broken), /automatic restart/);

		await say(passing, "Go");
		await tick(async () => (await failed(passing))?.again === true);
		await heard(command, "Task failed again after its one restart: Passing");
		assert.equal((await words(passing)).split("This is the one automatic restart").length - 1, 1);

		// Stopped by a person, mid-turn.
		await say(stopped, "Go");
		await asked();
		await as(async (ctx) => {
			await withTicks(await ctx.get(AgentConversation, { session: stopped, conversation: ROOT_MAIN }), "stop")!.abort(ctx);
		});
		for (let n = 0; n < 5; n++) await onBoard((board, ctx) => board.deliver({}, ctx));
		assert.equal(await failed(stopped), undefined);
		assert.doesNotMatch(await words(stopped), /automatic restart/);
		assert.doesNotMatch(await words(command), /Task failed: Stopped/);
	} finally {
		delete process.env.COMMAND_RECOVER_MS;
	}
});

/** A session in the project whose model says `script`, an answer a turn. */
async function session(name: string, script: Parameters<typeof testModelProvider>[1]["script"]): Promise<SessionId> {
	const by = { kind: "person", person: owner.person } as const;
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		return sessionOf((await makeWorkspace(things, SessionWorkspace, { workspace: home, name, input: { model }, by }, ctx)).workspace);
	}, context);
}

type Scope = Parameters<Parameters<TestServer["host"]["root"]>[0]>[0];

async function as<T>(fn: (ctx: Scope) => Promise<T>): Promise<T> {
	return (await t.client(owner, context)).root(fn as never, context) as Promise<T>;
}

async function held(ctx: Scope) {
	const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
	const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the board", ctx));
	return ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! });
}

type Write = {
	launched(task: object, ctx: Scope): Promise<unknown>;
	setCoordinator(args: object, ctx: Scope): Promise<unknown>;
	stash(args: object, ctx: Scope): Promise<unknown>;
	sweep(args: object, ctx: Scope): Promise<unknown>;
	deliver(args: object, ctx: Scope): Promise<unknown>;
	saveFix(args: object, ctx: Scope): Promise<unknown>;
	checkout(args: object, ctx: Scope): Promise<unknown>;
	queueFix(args: object, ctx: Scope): Promise<unknown>;
	reopen(args: object, ctx: Scope): Promise<unknown>;
};
const onBoard = (fn: (board: Write, ctx: Scope) => Promise<unknown>) =>
	as(async (ctx) => fn(withTicks(await held(ctx), "write") as unknown as Write, ctx));
const board = (): Promise<Board> =>
	as(async (ctx) => until(withTicks(await held(ctx), "read")!.board, () => true, ctx) as Promise<Board>);

const say = (to: SessionId, text: string) =>
	as(async (ctx) => {
		const feed = await ctx.get(AgentConversation, { session: to, conversation: ROOT_MAIN });
		await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
/** Waits until `of`'s conversation holds `text`. */
const heard = (of: SessionId, text: string) =>
	as(async (ctx) => {
		const feed = withTicks(await ctx.get(AgentConversation, { session: of, conversation: ROOT_MAIN }), "read")!;
		await until(feed.view, (view) => JSON.stringify(view).includes(text), within(`"${text}"`, ctx));
	});
const words = (of: SessionId) =>
	as(async (ctx) => {
		const feed = withTicks(await ctx.get(AgentConversation, { session: of, conversation: ROOT_MAIN }), "read")!;
		return JSON.stringify(await until(feed.view, (view) => view !== null, within("the conversation", ctx)));
	});

function asked() {
	return as(async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			for (;;) {
				const revision = inbox.revision.value;
				const [row] = (await inbox.actionablePage({ limit: 10 }, ctx)).rows;
				if (row !== undefined) return row.request;
				await until(inbox.revision, (now) => now !== revision, within("the dispatch", ctx));
			}
		} finally {
			await watching.stop();
		}
	});
}
