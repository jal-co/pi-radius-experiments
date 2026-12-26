// The board on the server: one stored value, its writes merged in the store's commit.
import {
	BACKGROUND_CONTEXT,
	callerKeyOf,
	type Context,
	contribute,
	defineFacet,
	idOf,
	ThingsList,
	forbidden,
	SelectionList,
	type SelectionRow,
	type PiRoamPrincipal,
	invalid,
	type JsonValue,
	type RequestId,
	type SessionId,
	until,
	withAbortSignal,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, RequestOutcomeOf, ServerRuntime, serveRequestTypes, serveSelections, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Machine, type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { checkMachine, MachineConnections, machineAnswer, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { PlaceFoldersOf } from "@earendil-works/pi-roam/v1/server/files";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { CHECKOUT, checkoutOf, WORKTREES } from "./checkout.ts";
import { CLEAN_UP, cleanedOf } from "./clean-up.ts";
import { checkoutProbeOf, PROBE } from "./probe.ts";
import {
	AllSessions,
	type Approval,
	ApprovalAsk,
	Board,
	BoardKind,
	type Chat,
	type Checkout,
	type Cleaned,
	SCREEN,
	Dispatch,
	Teardown,
	EMPTY,
	type Followed,
	type Fix,
	type FollowUp,
	type Goal,
	type GoalFix,
	type Pull,
	isLaunched,
	type LaunchArgs,
	type Launched,
	type Probed,
	type Reopened,
	type Settled,
	type Task,
} from "./contract.ts";
import { dependencyProblem, goalBrief, isClosed, organize, planOf } from "./goals.ts";
import { answeredWith, coveredBy, withApproval, wordsOf } from "./approvals.ts";
import { noted, reviewOf } from "./friction.ts";
import { findIssues, myIssues, readConfig, TOOLS } from "./linear.ts";
import { commandPlugin } from "./plugin.ts";
import { PULL } from "./linear.ts";
import { groupsOf, type Home, unitsOf } from "./owners.ts";
import { type Look, LOOK, lookOf, STOP } from "./resources.ts";
import { pullOfBranch, readPulls, slugOf } from "./pulls.ts";
import { archivedOf, pastOf } from "./past.ts";
import { matches, wordsOf as wordsIn } from "./history.ts";
import { allRows } from "./lists.ts";
import { FOREVER, stash, stashedUntil, unstash } from "./stash.ts";
import { ChatWords, serveChatWords, wordsSaid } from "./words.ts";
import { type Run, step as recoveryStep, WAIT } from "./recovery.ts";
import { broughtBack, workLeft } from "./work-left.ts";

/** Versions 2 to 13 added only optional fields: a board of an earlier version is one already. */
export const migrate = (old: JsonValue): Board => old as Board;

const Stored = commandPlugin.thingValue(BoardKind, "state", { version: 13, schema: Board, empty: EMPTY, migrate });

/** How long a machine gets to answer: one asleep never does. */
const LOOK_TIMEOUT = 15_000;
/** How often the server sweeps the tasks' pull requests. */
const SWEEP_EVERY = 5 * 60_000;
/** How often it looks whether a task with waiting follow-ups is free. */
const DELIVER_EVERY = 10_000;

/** The origin of the repository at `$1` on its machine. */
const ORIGIN = `case "$1" in "~/"*) r="$HOME/\${1#??}";; *) r=$1;; esac
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
git -C "$r" remote get-url origin 2>/dev/null; exit 0`;

const run = promisify(execFile);

/** `folder` within this device's home as `~/…`, which names the same folder on every machine. */
export function homeless(folder: string, home = homedir()): string {
	return folder === home ? "~" : folder.startsWith(`${home}/`) ? `~/${folder.slice(home.length + 1)}` : folder;
}

/** The address team `team`'s repository is fetched from, as its checkout on this device has it. */
async function addressOf(team: string | undefined): Promise<string | undefined> {
	if (team === undefined) return undefined;
	const folder = await readConfig().then(({ repositories }) => repositories?.[team], () => undefined);
	if (folder === undefined) return undefined;
	try {
		const { stdout } = await run("git", ["-C", folder.replace(/^~(?=\/|$)/, homedir()), "remote", "get-url", "origin"], {
			timeout: 10_000,
			env: { HOME: homedir(), PATH: TOOLS },
		});
		const url = stdout.trim();
		return /^(https:\/\/|ssh:\/\/|git@)[^\s]+$/.test(url) ? url : undefined;
	} catch {
		return undefined;
	}
}

/** `board` with the folder `task` was launched from as its team's on its machine, one a team and machine. */
function withFolder(board: Board, task: Task): Board {
	const { team, machine, folder } = task;
	if (team === undefined || machine === undefined || folder === undefined) return board;
	const others = (board.folders ?? []).filter((each) => each.team !== team || each.machine !== machine);
	return { ...board, folders: [...others, { team, machine, folder }].slice(-200) };
}

/** Links agents write open from the page: web addresses only. */
function webLink(url: string): string {
	if (!/^https:\/\/[^\s]+$/.test(url)) throw invalid("args", `not an https link: ${url.slice(0, 80)}`);
	return url;
}

/** `tasks` with `next` merged into its session's row, the newest last, at most 500. */
function merged(tasks: readonly Task[], next: Task): Task[] {
	const before = tasks.find((task) => task.session === next.session);
	return [...tasks.filter((task) => task !== before), { ...before, ...next }].slice(-500);
}

const MINUTE = 60_000;

type Read =
	| { readonly kind: "read"; readonly open: Board["issues"]; readonly finished: Board["issues"]; readonly folders: NonNullable<Board["folders"]> }
	| { readonly kind: "failed"; readonly why: string };
let latest: Read | undefined;
/** Launches one after another, whoever asks, so two at once can't both find a branch free. */
let launching: Promise<unknown> = Promise.resolve();
/** One sweep at a time, whoever asks. */
let sweeping: Promise<void> | undefined;
/** Deliveries one after another, whoever asks, so none is sent twice. */
/** When this server began, and when it last saw each task at work: a failure from before isn't restarted. */
const STARTED = Date.now();
const workedAt = new Map<SessionId, number>();
let recovering = false;
/** The pauses before a machine that didn't answer is asked again: a dropped connection is often back soon. */
const AGAIN = [2_000, 5_000, 10_000, 15_000];
/** The tasks being torn down now: a tick may find one still under way. */
const closingNow = new Set<SessionId>();
let delivering: Promise<unknown> = Promise.resolve();

async function readLinear(): Promise<void> {
	try {
		const { repositories = {} } = await readConfig();
		const { open, finished } = await myIssues();
		const folders = Object.entries(repositories).map(([team, folder]) => ({ team, folder: homeless(folder) }));
		latest = { kind: "read", open, finished, folders };
	} catch (error) {
		latest = { kind: "failed", why: (error instanceof Error ? error.message : "Linear couldn't be read.").slice(0, 500) };
	}
}

export default defineFacet((host, facet) => {
	serveRequestTypes(facet, [ApprovalAsk, Dispatch, Teardown]);
	serveSelections(host, [AllSessions]);
	serveChatWords(host);
	// The pull requests' sweep and the follow-ups' delivery, while the server runs, as the server.
	contribute(host, commandPlugin.id("sweeper"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const run = (what: "sweep" | "deliver") =>
			void runtime.value.host
				.root(async (root) => {
					const pi = await (await root.get(Things, {})).pi({}, root);
					const list = await root.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
					let thing;
					try {
						const row = (await until(list.list, () => true, root)).rows[0];
						thing = row && idOf(BoardKind, row);
					} finally {
						list.release();
					}
					if (thing === undefined) return;
					const board = await root.get(BoardKind.contract, { workspace: pi, thing });
					try {
						await withTicks(board, "write")?.[what]({}, root);
					} finally {
						board.release();
					}
				}, BACKGROUND_CONTEXT)
				.catch(() => {});
		self.open(
			async () => setInterval(() => run("sweep"), Number(process.env.COMMAND_SWEEP_MS) || SWEEP_EVERY),
			(timer) => clearInterval(timer),
		);
		self.open(
			async () => setInterval(() => run("deliver"), DELIVER_EVERY),
			(timer) => clearInterval(timer),
		);
	});
	thingServer(host, BoardKind, {
		values: [Stored],
		implement: ({ thing, workspace, self, caller }) => {
			const stored = Stored.at(self, thing);
			const runtime = self.registry(ServerRuntime);
			const things = self.get(Things, {});
			const machines = self.registry(MachineConnections);
			/** One read of Linear at a time, whoever asks. */
			let reading: Promise<void> | undefined;
			const boardNow = () => stored.value.value;
			/** Places `text` in `to`'s main conversation as `from`'s agents, after the run it is in; `id` once. */
			const tell = (to: SessionId, from: SessionId, name: string, text: string, id: string, ctx: Context) =>
				runtime.value.host.root(
					async (root) =>
						(await root.get(SessionControl, { session: to })).send(
							{ text, author: { kind: "agent", session: from, name }, requestId: id, whenBusy: "followUp" },
							root,
						),
					ctx,
				);
			type Ctx = Parameters<typeof stored.update>[1];
			/** Runs `work` as the person who calls; as the machine's owner for the Command session's agents and the server. */
			const asPerson = async <T>(work: (at: Ctx) => Promise<T>, ctx: Ctx): Promise<T> => {
				if (caller.kind === "person") return work(ctx);
				const owner: PiRoamPrincipal = { kind: "person", person: await things.owner({}, ctx), name: "" };
				return runtime.value.host.root(work, ctx, { principal: owner });
			};
			/** The whole Pi: an agent's `workspace` is its own session, which has nothing below it. */
			const everywhere = (ctx: Ctx): Promise<WorkspaceId> => things.pi({}, ctx);
			/** The Pi's sessions as that person has them, the last touched first. */
			const chatsNow = (ctx: Ctx): Promise<readonly SelectionRow<WorkspaceId>[]> =>
				asPerson(async (at) => {
					const held = await at.get(SelectionList, { selection: AllSessions.name, workspace: await everywhere(at), ...SCREEN });
					try {
						return (await allRows(held.list, (each) => held.more(each), at)) as readonly SelectionRow<WorkspaceId>[];
					} finally {
						held.release();
					}
				}, ctx);
			const isStashed = async (session: SessionId, ctx: Ctx): Promise<boolean> =>
				(await chatsNow(ctx)).some((row) => row.row === (session as string) && stashedUntil(row, Date.now()) !== undefined);
			/** Refuses all but people and the Command session's agents, and the Command session itself as `session`. */
			const asCommand = (session: SessionId, what: string, { title, anyChat = false }: { readonly title?: string | undefined; readonly anyChat?: boolean } = {}): Task => {
				const board = boardNow();
				if (caller.kind === "agent" ? caller.session !== board.coordinator : caller.kind !== "person")
					throw forbidden(`command: only people and the Command session ${what}`);
				if (session === board.coordinator) throw invalid("args", `the Command session doesn't ${what} itself`);
				const task = board.tasks.find((each) => each.session === session);
				if (task === undefined && caller.kind !== "person" && !anyChat) throw invalid("args", `no task on the board works in session ${session}`);
				return { ...(title === undefined ? {} : { title }), session, ...task };
			};
			/** Runs `work` as the server for a task on the board; for any other chat as the person, with their rights to it. */
			const inPlaceOf = <T>(session: SessionId, work: (at: Ctx) => Promise<T>, ctx: Ctx): Promise<T> =>
				boardNow().tasks.some((each) => each.session === session) ? runtime.value.host.root(work, ctx) : asPerson(work, ctx);
			/** Runs `script` with `args` on `task`'s machine; its standard output, or why not. */
			const onMachine = async (
				task: Task,
				script: string,
				args: readonly string[],
				timeout: number,
				ctx: Ctx,
			): Promise<{ readonly ok: true; readonly out: string } | { readonly ok: false; readonly detail: string }> => {
				if (task.machine === undefined) return { ok: false, detail: "it has no machine" };
				const machine = task.machine as MachineId;
				// An archived session's place may give nothing any more: then as the Pi reaches the machine.
				const on =
					(await reachMachine(things, machines.value, task.session as string as WorkspaceId, machine, ctx).catch(() => undefined)) ??
					(await reachMachine(things, machines.value, workspace, machine, ctx));
				if (on === undefined) return { ok: false, detail: "its machine can't be reached" };
				let out = "";
				const ran = await on.env.exec(
					["sh", "-c", script, "sh", ...args],
					{
						timeout,
						onOutput: (text, _context, info) => {
							if (info.stream !== "stderr") out += text;
						},
					},
					ctx,
				);
				return ran.ok && ran.value.exitCode === 0 ? { ok: true, out } : { ok: false, detail: "the command failed" };
			};
			/** Stops `session`'s main conversation's run, if one runs; whether it could be told. */
			const stopSession = (session: SessionId, ctx: Ctx) =>
				inPlaceOf(session, async (root) => {
					const conversation = withTicks(await root.get(AgentConversation, { session, conversation: ROOT_MAIN }), "stop");
					if (conversation === undefined) return false;
					await conversation.abort(root);
					return true;
				}, ctx);
			/** Archives `session` in its place (`archived: false`: restores it in `place`); the place, when known. */
			const archiveSession = (session: SessionId, archived: boolean, place: string | undefined, ctx: Ctx) =>
				inPlaceOf(session, async (root) => {
					const at = session as string as WorkspaceId;
					// An archived session gives nothing: its place is the board's.
					const own = await root.get(Workspace, { workspace: at }).catch((error: unknown) => {
						if ((error as { code?: string }).code === "forbidden") return undefined;
						throw error;
					});
					let parent = place as WorkspaceId | undefined;
					if (own !== undefined) {
						try {
							parent = own.info.value.parent ?? undefined;
						} finally {
							own.release();
						}
						// Open already: nothing to restore.
						if (!archived) return { place: parent, changed: false };
					} else if (archived) return { place: parent, changed: false };
					if (parent === undefined) throw invalid("args", `session ${session} has no place on the board to ${archived ? "archive" : "restore"} it in`);
					const above = await root.get(Workspace, { workspace: parent });
					try {
						const move = withTicks(above, "move");
						if (move === undefined) throw forbidden("You need Editor where the chat is.");
						if (archived) {
							// A chat that can't be read now still goes: it stays whole, and is found by its name.
							const text = await wordsSaid(session, root).catch(() => undefined);
							if (text !== undefined) await (await root.get(ChatWords, {})).keep({ session, text }, root);
						}
						await move.archiveWorkspace({ workspace: at, archived }, root);
					} finally {
						above.release();
					}
					return { place: parent, changed: true };
				}, ctx);
			/** `session`'s mark as the World holds it: archived, what runs, waits on a person or failed. */
			const markOfSession = async (session: SessionId, ctx: Ctx): Promise<Probed["state"]> => {
				const at = session as string as WorkspaceId;
				const [archived] = await things.archivedOf({ workspaces: [at] }, ctx);
				if (archived?.archived) return "archived";
				const [facts] = await things.factsOf({ rows: [at] }, ctx);
				return facts === undefined ? "unknown" : facts.attention === "none" ? "idle" : facts.attention;
			};
			/** Leave a worktree with commits on no remote, but for those in `safe`. */
			type Pushed = { readonly safe?: string | undefined };
			/** Settles `task` as Clean up does: stop it, then its worktree, then its chat (not while work would be lost). */
			const settleTask = async (task: Task, preserve: boolean, archiveOnly: boolean, ctx: Ctx, pushed?: Pushed): Promise<Settled> => {
				const session = task.session;
				// As Clean up on the board: stop it, then its worktree, then its chat (not while work would be lost).
				const stopped = await stopSession(session, ctx);
				const cleaned: Cleaned | { readonly kind: "kept" } = archiveOnly
					? { kind: "kept" }
					: isLaunched(task)
						? await removeCheckout(task, preserve, ctx, pushed)
						: { kind: "none" };
				const worktree = { worktree: cleaned.kind, ...("detail" in cleaned && cleaned.detail ? { detail: cleaned.detail } : {}) };
				if (cleaned.kind === "dirty" || cleaned.kind === "unpushed" || cleaned.kind === "failed") return { ...worktree, stopped, archived: false };
				const { place } = await archiveSession(session, true, task.place, ctx);
				// Its place, which brings it back.
				await stored.update((now) => {
					const tasks = now.tasks.map((each) => {
						if (each.session !== session) return each;
						const { stashed: _was, closing: _closing, ...kept } = each;
						return kept;
					});
					return { ...now, tasks: merged(tasks, { session, ...(task.title === undefined ? {} : { title: task.title }), settledAt: Date.now(), ...(place === undefined ? {} : { place }) }) };
				}, ctx);
				return { ...worktree, stopped, archived: true };
			};
			/** Tells the Command session `text` as the plugin, once by `id`. */
			const notify = async (text: string, id: string, ctx: Ctx) => {
				const to = boardNow().coordinator;
				if (to === null) return;
				await runtime.value.host.root(
					async (root) =>
						(await root.get(SessionControl, { session: to })).send(
							{ text, author: { kind: "plugin", plugin: commandPlugin.name, name: "Command board" }, requestId: id, whenBusy: "followUp" },
							root,
						),
					ctx,
				);
			};
			const nameOfTask = (session: SessionId) => `${boardNow().tasks.find((each) => each.session === session)?.title ?? "A task"} (session ${session})`;
			/** Takes in what the person pressed on the open approvals' cards. */
			const readCards = async (ctx: Ctx): Promise<void> => {
				for (const { id, session, ask } of (boardNow().approvals ?? []).filter((each) => each.answer === undefined)) {
					const outcome = await runtime.value.host.root(async (root) => {
						const held = await root.get(RequestOutcomeOf, { request: id as RequestId });
						try {
							return await until(held.outcome, () => true, root);
						} finally {
							held.release();
						}
					}, ctx);
					if (outcome.kind === "open") continue;
					if (outcome.kind !== "resolved" && outcome.kind !== "declined") {
						// Expired or closed unanswered: it can be asked again.
						await stored.update((now) => ({ ...now, approvals: (now.approvals ?? []).filter((each) => each.id !== id || each.answer !== undefined) }), ctx);
						continue;
					}
					const yes = outcome.kind === "resolved";
					await stored.update((now) => answeredWith(now, id, { yes, where: "card", at: Date.now() }), ctx);
					await notify(`Approval answered on its card: ${yes ? "yes" : "not now"}, for ${nameOfTask(session)}: ${ask}. The task has it; don't pass it on.`, `command-approval-answered:${id}`, ctx);
				}
			};
			/** Looks at the tasks' runs: one that failed on a passing error is restarted once, any other is told to Command. */
			const recover = async (ctx: Ctx): Promise<void> => {
				const tasks = boardNow().tasks.filter((task) => isLaunched(task) && task.closing === undefined && task.session !== boardNow().coordinator);
				if (recovering || tasks.length === 0) return;
				recovering = true;
				try {
					const now = Date.now();
					// Archived ones have no facts.
					for (const facts of await things.factsOf({ rows: tasks.map((task) => task.session as string as WorkspaceId) }, ctx)) {
						const task = tasks.find((each) => (each.session as string) === facts.row)!;
						const summary = facts.summary as { readonly run?: Run["kind"]; readonly reason?: string } | null;
						const kind = summary?.run ?? "idle";
						if (kind === "busy") workedAt.set(task.session, now);
						if (kind !== "failed" && task.failed === undefined) continue;
						const watched = now - (workedAt.get(task.session) ?? 0) < 60_000 || (facts.touchedAt >= STARTED && now - facts.touchedAt < 120_000);
						const detail = kind === "failed" && task.failed?.stage !== "told" ? await failureOf(task.session, ctx).catch(() => undefined) : undefined;
						const next = recoveryStep(task.failed, { kind, reason: summary?.reason, detail, watched }, now, Number(process.env.COMMAND_RECOVER_MS) || WAIT);
						if (next.failed !== task.failed)
							await stored.update(
								(board) => ({
									...board,
									tasks: board.tasks.map((each) => {
										if (each.session !== task.session) return each;
										const { failed: _was, ...kept } = each;
										return next.failed === undefined ? kept : { ...kept, failed: next.failed };
									}),
								}),
								ctx,
							);
						const from = boardNow().coordinator;
						const name = `${task.title ?? "A task"} (session ${task.session})`;
						if (next.act === "restart" && from !== null)
							await tell(
								task.session,
								from,
								"Command",
								`Your last turn ended on a model error that usually passes: ${next.failed!.why}. This is the one automatic restart. Look at what is done already, then carry on from where you stopped.`,
								`command-restart:${task.session}:${next.failed!.at}`,
								ctx,
							);
						if (next.act === "tell")
							await notify(
								next.failed!.again
									? `Task failed again after its one restart: ${name}. ${next.failed!.why}. It waits for Justin.`
									: `Task failed: ${name}. ${next.failed!.why}. Not restarted; it waits for Justin.`,
								`command-failed:${task.session}:${next.failed!.at}`,
								ctx,
							);
					}
				} finally {
					recovering = false;
				}
			};
			/** The words of `session`'s failed run, which its row leaves out. */
			const failureOf = (session: SessionId, ctx: Ctx): Promise<string | undefined> =>
				runtime.value.host.root(async (root) => {
					const feed = await root.get(AgentConversation, { session, conversation: ROOT_MAIN });
					try {
						const view = await until(withTicks(feed, "read")!.view, (value) => value !== null, root);
						return (view as { readonly docs?: { readonly "pi.live"?: { readonly runFailure?: { readonly detail?: string } } } } | null)?.docs?.["pi.live"]?.runFailure?.detail;
					} finally {
						feed.release();
					}
				}, ctx);
			/** Tears `task` down as a person confirmed, once its turn is over; Command gets its report and how it went. */
			const tearDown = async (task: Task, ctx: Ctx): Promise<void> => {
				if (closingNow.has(task.session)) return;
				closingNow.add(task.session);
				try {
					const name = `${task.title ?? "A task"} (session ${task.session})`;
					const open = () =>
						stored.update((now) => ({
							...now,
							tasks: now.tasks.map((each) => {
								if (each.session !== task.session) return each;
								const { closing: _was, ...kept } = each;
								return kept;
							}),
						}), ctx);
					const report = `\n\nIts final report:\n${task.report ?? "none"}`;
					// New work since: that goes first, and it isn't torn down under it.
					if (boardNow().outbox?.some((each) => each.session === task.session)) {
						await open();
						return await notify(`Task not cleaned up: ${name}. A follow-up came after Justin confirmed, so it goes on with that.${report}`, `command-teardown:${task.session}:${task.closing}`, ctx);
					}
					const state = await markOfSession(task.session, ctx);
					if (state === "working" || state === "needs-you") return;
					const [pull] = task.pr === undefined ? [] : await readPulls([task.pr]);
					const settled = await settleTask(task, false, false, ctx, pull?.stage === "merged" ? { safe: pull.head } : {});
					if (!settled.archived) await open();
					const why = settled.detail === undefined ? "" : `: ${settled.detail}`;
					const how = {
						removed: "Its worktree is removed; the branch stays, and its chat can be found and brought back.",
						none: "It had no worktree.",
						main: "It worked in the main checkout, which stays.",
						kept: "Its worktree is kept.",
						dirty: `Its worktree has uncommitted work${why}. It was stopped; its worktree and chat stay.`,
						unpushed: `Its worktree has commits on no remote${why}. It was stopped; its worktree and chat stay.`,
						failed: `Its worktree couldn't be removed${why}. It was stopped; its worktree and chat stay.`,
					}[settled.worktree];
					await notify(`${settled.archived ? "Task cleaned up" : "Task only stopped"}, as Justin confirmed in it: ${name}. ${how}${report}`, `command-teardown:${task.session}:${task.closing}`, ctx);
				} finally {
					closingNow.delete(task.session);
				}
			};
			/** Keeps `text` for `session` in the outbox, once by `id`. */
			const post = (session: SessionId, text: string, id: string, ctx: Ctx) =>
				stored.update((now) => {
					const outbox = now.outbox ?? [];
					if (outbox.some((each) => each.id === id)) return now;
					if (outbox.length >= 50) throw invalid("args", "50 follow-ups wait already: reopen their tasks or drop some first");
					return { ...now, outbox: [...outbox, { id, session, text, at: Date.now() }] };
				}, ctx);
			/** Delivers what waits for `session` if it is free, together; where it stands then. */
			const deliverTo = (session: SessionId, ctx: Ctx): Promise<Followed> => {
				const next = delivering.then(async (): Promise<Followed> => {
					const waiting = (boardNow().outbox ?? []).filter((each) => each.session === session);
					if (waiting.length === 0) return { status: "delivered" };
					const from = boardNow().coordinator;
					if (from === null) return { status: "held", detail: "there is no Command session to send it" };
					const state = await markOfSession(session, ctx);
					if (state === "archived") return { status: "held", detail: "the task is cleaned up: reopen it and it gets this" };
					if (state === "working") return { status: "waiting", detail: "the task is working: it gets this once it is done" };
					if (state === "needs-you") return { status: "waiting", detail: "the task waits on Justin's answer: it gets this after" };
					// Those of a try that didn't finish first, under its id: that session may have them already.
					const batch = waiting.find((each) => each.batch !== undefined)?.batch ?? waiting[0]!.id;
					const started = waiting.some((each) => each.batch !== undefined);
					const items = started ? waiting.filter((each) => each.batch === batch) : waiting;
					const ids = new Set(items.map((each) => each.id));
					const put = (change: (each: FollowUp) => FollowUp) =>
						stored.update((now) => ({ ...now, outbox: (now.outbox ?? []).map((each) => (ids.has(each.id) ? change(each) : each)) }), ctx);
					if (!started) await put((each) => ({ ...each, batch }));
					try {
						const text = items.map((each) => each.text).join("\n\n");
						// To Command itself: the board's own words.
						if (session === from) await notify(text, batch.slice(0, 200), ctx);
						else await tell(session, from, "Command", text, batch.slice(0, 200), ctx);
					} catch (error) {
						const why = (error instanceof Error ? error.message : "it couldn't be reached").slice(0, 300);
						// Told once; it stays and goes out once the task can take it.
						if (session !== from && items.some((each) => each.failed === undefined)) {
							const task = boardNow().tasks.find((each) => each.session === session);
							await put((each) => ({ ...each, failed: why }));
							await notify(
								`Follow-up not delivered: ${task?.title ?? "a task"} (session ${session}). ${why}. ${items.length === 1 ? "It is" : `${items.length} are`} kept and tried again by itself; don't send it again. Probe the task. Follow-ups: ${[...ids].join(", ")}`,
								`command-undelivered:${batch}`.slice(0, 200),
								ctx,
							).catch(() => {});
						}
						return { status: "waiting", detail: why };
					}
					await stored.update(
						(now) => ({
							...now,
							outbox: (now.outbox ?? []).filter((each) => !ids.has(each.id)),
							// Worked on again: a teardown confirmed before this is off.
							tasks: now.tasks.map((each) => {
								if (each.session !== session) return each;
								const { closing: _was, ...kept } = each;
								return { ...kept, done: false, blocked: false, resumed: Date.now() };
							}),
						}),
						ctx,
					);
					// Any behind a try that hadn't finished wait for the task to be free again.
					return items.length === waiting.length ? { status: "delivered" } : { status: "waiting", detail: "earlier follow-ups went first" };
				});
				delivering = next.catch(() => {});
				return next;
			};
			/** Brings the goals up to their tasks and pull requests; what it says goes out with the follow-ups. */
			const organizeGoals = async (ctx: Ctx): Promise<void> => {
				const open = (boardNow().goals ?? []).filter((goal) => goal.state === "active").flatMap((goal) => goal.fixes.filter((fix) => !isClosed(fix)));
				if (!boardNow().goals?.some((goal) => goal.state === "active")) return;
				const owned = new Set(open.map((fix) => fix.session));
				const urls = [...open.flatMap((fix) => [fix.pr, ...(fix.waits ?? [])]), ...boardNow().tasks.filter((task) => owned.has(task.session)).map((task) => task.pr)];
				const pulls = new Map((await readPulls(urls.filter((url) => url !== undefined))).map((pull) => [pull.url, pull]));
				const sessions: Map<string, { state: Probed["state"]; touchedAt?: number }> = new Map();
				for (const session of owned) {
					if (session === undefined) continue;
					const state = await markOfSession(session, ctx);
					const [facts] = state === "archived" ? [] : await things.factsOf({ rows: [session as string as WorkspaceId] }, ctx);
					sessions.set(session, { state, ...(facts === undefined ? {} : { touchedAt: facts.touchedAt }) });
				}
				const now = Date.now();
				await stored.update((board) => organize(board, { pulls, sessions, now }), ctx);
			};
			/** Refuses all but people and the Command session's agents. */
			const planners = () => {
				if (caller.kind === "agent" ? caller.session !== boardNow().coordinator : caller.kind !== "person")
					throw forbidden("command: only people and the Command session plan goals and fixes");
			};
			/** The active goal and its fix `id`. */
			const fixNamed = (id: string): { readonly goal: Goal; readonly fix: GoalFix } => {
				for (const goal of boardNow().goals ?? []) {
					const fix = goal.fixes.find((each) => each.id === id);
					if (fix !== undefined && goal.state === "active") return { goal, fix };
				}
				throw invalid("args", `no active goal has a fix ${id}`);
			};
			/** Why a merged task's checkout can't settle by itself now; none when it can. */
			const keptBecause = async (task: Task, pull: Pull, ctx: Ctx): Promise<string | undefined> =>
				((await isStashed(task.session, ctx)) ? "it is stashed until Justin brings it back" : undefined) ??
				// Its checkout takes a while to look at: work that came meanwhile keeps it too.
				(await atWork(task.session, pull, ctx)) ?? (await unsafe(task, pull.head, ctx)) ?? (await atWork(task.session, pull, ctx));
			/** Why the task isn't finished, though `pull` merged, as the board and its session have it now. */
			const atWork = async (session: SessionId, pull: Pull, ctx: Ctx): Promise<string | undefined> => {
				const state = await markOfSession(session, ctx);
				const task = boardNow().tasks.find((each) => each.session === session);
				return task && workLeft(boardNow(), task, state, pull);
			};
			/** What of the task's checkout would be lost. */
			const unsafe = async (task: Task, safe: string | undefined, ctx: Ctx): Promise<string | undefined> => {
				if (task.branch === undefined) return "it has no branch";
				const ran = await onMachine(task, PROBE, [task.folder ?? "", task.branch, task.worktree ?? "", safe ?? ""], 30_000, ctx);
				if (!ran.ok) return ran.detail;
				const seen = checkoutProbeOf(ran.out);
				if (!seen.worktree) return undefined;
				if (ran.out.split("\n").includes(`repo=${seen.path}`)) return "it works in the main checkout";
				if ((seen.dirty ?? 0) > 0) return `${seen.dirty} uncommitted ${seen.dirty === 1 ? "file" : "files"}`;
				if ((seen.unpushed ?? 0) > 0) return `${seen.unpushed} ${seen.unpushed === 1 ? "commit" : "commits"} on no remote`;
				return undefined;
			};
			const sweepPulls = (ctx: Ctx): Promise<void> =>
				(sweeping ??= (async () => {
					const live = boardNow().tasks.filter((task) => isLaunched(task) && task.cleaned !== true && task.session !== boardNow().coordinator);
					// A task without a pull request: the newest of its branch, found from its repository's origin.
					for (const task of live.filter((each) => each.pr === undefined && each.branch !== undefined).slice(0, 20)) {
						const origin = await onMachine(task, ORIGIN, [task.folder ?? ""], 15_000, ctx).catch(() => undefined);
						const slug = origin?.ok ? slugOf(origin.out) : undefined;
						const pr = slug === undefined ? undefined : await pullOfBranch(slug, task.branch!);
						if (pr !== undefined) await stored.update((now) => ({ ...now, tasks: merged(now.tasks, { session: task.session, pr }) }), ctx);
					}
					const tasks = boardNow().tasks.filter((task) => isLaunched(task) && task.cleaned !== true && task.pr !== undefined);
					const pulls = new Map((await readPulls(tasks.map((task) => task.pr!))).map((pull) => [pull.url, pull]));
					for (const task of tasks) {
						const pull = pulls.get(task.pr!);
						if (pull === undefined) continue;
						const name = task.title ?? task.issue ?? "A task";
						if (pull.stage !== task.prStage) {
							await stored.update((now) => ({ ...now, tasks: merged(now.tasks, { session: task.session, prStage: pull.stage }) }), ctx);
							const line =
								pull.stage === "merge"
									? `PR ready to merge: ${name} (session ${task.session}), ${pull.url}. Approved, mergeable and green; merging is Justin's.`
									: pull.stage === "closed"
										? `PR closed without merging: ${name} (session ${task.session}), ${pull.url}.`
										: undefined;
							if (line !== undefined) await notify(line, `command-pr:${task.session}:${pull.stage}`, ctx);
						}
						if (pull.stage !== "merged") continue;
						// Reopened since it merged: a person ends it from here.
						if (boardNow().tasks.find((each) => each.session === task.session)?.reopenedAfter === pull.url) continue;
						// Merged: it settles by itself once nothing would be lost; told once per reason it is kept.
						const why = await keptBecause(task, pull, ctx);
						if (why === undefined) {
							const settled = await settleTask(task, false, false, ctx, { safe: pull.head });
							const done = settled.archived && (settled.worktree === "removed" || settled.worktree === "none");
							const line = done
								? `PR merged: ${name} (session ${task.session}), ${pull.url}. Cleaned up: ${settled.worktree === "removed" ? "its worktree is removed; " : ""}the branch stays.`
								: `PR merged: ${name} (session ${task.session}), ${pull.url}. Not cleaned up: ${settled.detail ?? settled.worktree}.`;
							if (done || task.kept !== line) {
								await notify(line, `command-merged:${task.session}:${done ? "done" : settled.worktree}`, ctx);
								if (!done) await stored.update((now) => ({ ...now, tasks: merged(now.tasks, { session: task.session, kept: line.slice(0, 200) }) }), ctx);
							}
						} else if (task.kept !== why) {
							await stored.update((now) => ({ ...now, tasks: merged(now.tasks, { session: task.session, kept: why.slice(0, 200) }) }), ctx);
							await notify(
								`PR merged: ${name} (session ${task.session}), ${pull.url}. Kept for now: ${why}. It cleans up by itself once that changes; clean it up only if Justin asks.`,
								`command-kept:${task.session}:${why}`,
								ctx,
							);
						}
					}
					await organizeGoals(ctx);
					const now = Date.now();
					const review = boardNow().coordinator === null ? undefined : reviewOf(boardNow(), now);
					if (review !== undefined) {
						await notify(review, `command-friction:${now}`, ctx);
						await stored.update((board) => ({ ...board, frictionAt: now }), ctx);
					}
				})().finally(() => {
					sweeping = undefined;
				}));
			/** One step towards a worktree for `branch` of the repository at `folder` on `machine`. */
			const checkoutStep = async (...args: Parameters<typeof checkoutOnce>): Promise<Checkout> => {
				const ctx = args[5];
				// A look on every machine doesn't wait for one that sleeps; a launch does. Each step finds what an earlier try
				// left, so asking again is safe.
				for (let tried = 0; ; tried++) {
					const answer = await checkoutOnce(...args);
					const pause = AGAIN[tried];
					if (!("unreached" in answer)) return answer;
					const { unreached: _was, ...said } = answer;
					if (pause === undefined || args[3] === "find" || ctx.abortSignal?.aborted) return said;
					await new Promise((resolve) => setTimeout(resolve, Number(process.env.COMMAND_AGAIN_MS) || pause));
				}
			};
			const checkoutOnce = async (
				machine: string,
				folder: string,
				branch: string,
				step: "find" | "fetch" | "add" | "clone",
				team: string | undefined,
				ctx: Ctx,
			): Promise<Checkout | (Checkout & { readonly unreached: true })> => {
				if (!/^(\/|~(\/|$))/.test(folder)) throw invalid("args", "the repository's folder is a full path, or one in ~");
				const on = await reachMachine(things, machines.value, workspace, machine as MachineId, ctx);
				if (on === undefined) return { kind: "failed", detail: "that machine can't be reached", unreached: true };
				const url = step === "find" || step === "clone" ? await addressOf(team) : undefined;
				let out = "";
				const ran = await on.env.exec(
					["sh", "-c", CHECKOUT, "sh", step, folder, branch, process.env.COMMAND_WORKTREES ?? WORKTREES, url ?? ""],
					{
						timeout: step === "find" ? 30_000 : 600_000,
						onOutput: (text, _context, info) => {
							if (info.stream !== "stderr") out += text;
						},
					},
					ctx,
				);
				if (!ran.ok && ran.error.code === "timeout") return { kind: "failed", detail: "it took too long" };
				// 255 is ssh's own: the connection, not the command.
				if (!ran.ok || ran.value.exitCode === 255) return { kind: "failed", detail: "the connection to that machine dropped", unreached: true };
				if (ran.value.exitCode !== 0) return { kind: "failed", detail: "the command failed" };
				const answer = checkoutOf(out);
				return answer.kind === "missing" && url !== undefined ? { ...answer, canClone: true } : answer;
			};
			/** The machine named `name` (or with that id) where the board is; This device's when left out. */
			const machineNamed = (name: string | undefined, ctx: Ctx): Promise<string | undefined> =>
				runtime.value.host.root(async (root) => {
					const list = await root.get(ThingsList, { workspace, kind: Machine.name, from: "" });
					try {
						const { rows } = await until(list.list, () => true, root);
						const wanted = (name ?? "This device").toLowerCase();
						return rows.find((row) => row.thing === name || row.name.toLowerCase() === wanted)?.thing;
					} finally {
						list.release();
					}
				}, ctx);
			/** Clean up's worktree step for `task`, on its machine. */
			const removeCheckout = async (task: Task, preserve: boolean, ctx: Ctx, pushed?: Pushed): Promise<Cleaned> => {
				const session = task.session;
				if (task.machine === undefined || task.branch === undefined) return { kind: "none" };
				const machine = task.machine as MachineId;
				// An archived session's place may give nothing any more: then as the Pi reaches the machine.
				const on =
					(await reachMachine(things, machines.value, session as string as WorkspaceId, machine, ctx)) ??
					(await reachMachine(things, machines.value, workspace, machine, ctx));
				if (on === undefined) return { kind: "failed", detail: "its machine can't be reached" };
				let out = "";
				const ran = await on.env.exec(
					["sh", "-c", CLEAN_UP, "sh", task.folder ?? "", task.branch, preserve ? "1" : "0", pushed ? "1" : "0", pushed?.safe ?? ""],
					{
						timeout: 60_000,
						onOutput: (text, _context, info) => {
							if (info.stream !== "stderr") out += text;
						},
					},
					ctx,
				);
				const cleaned = ran.ok && ran.value.exitCode === 0 ? cleanedOf(out) : ({ kind: "failed", detail: "the command failed" } as const);
				if (cleaned.kind === "removed")
					await stored.update((board) => ({ ...board, tasks: merged(board.tasks, { session, cleaned: true }) }), ctx);
				return cleaned;
			};
			/** `script`'s output on `machine`; `undefined`: it is out of reach, or asleep and silent past `timeout`. */
			const askMachine = async (machine: string, script: string, args: readonly string[], timeout: number, ctx: Ctx): Promise<string | undefined> => {
				const signal = AbortSignal.timeout(timeout);
				const at = withAbortSignal(signal, ctx);
				const asked = (async () => {
					const on = await reachMachine(things, machines.value, workspace, machine as MachineId, at);
					if (on === undefined || on.platform !== "posix") return undefined;
					let out = "";
					const ran = await on.env.exec(["sh", "-c", script, "sh", ...args], { timeout, onOutput: (text, _context, info) => { if (info.stream !== "stderr") out += text; } }, at);
					return ran.ok && ran.value.exitCode === 0 ? out : undefined;
				})().catch(() => undefined);
				return Promise.race([asked, new Promise<undefined>((resolve) => signal.addEventListener("abort", () => resolve(undefined), { once: true }))]);
			};
			/** Refuses all but a person who may use `machine`. */
			const mayUse = async (machine: string, ctx: Ctx): Promise<void> => {
				if (caller.kind !== "person") throw forbidden("command: only people look into machines and stop what runs there");
				checkMachine(machine as MachineId, caller, await machineAnswer(things, workspace, machine as MachineId, caller, ctx));
			};
			/** The folders on `machine` that chats have: those here, and the tasks' whose chat was cleaned up. */
			const homesOn = async (machine: string, ctx: Ctx): Promise<Home[]> => {
				const rows = await chatsNow(ctx);
				const here = new Set<string>(rows.map((row) => row.row));
				const tasks = boardNow().tasks.filter((task) => task.machine === machine && task.worktree !== undefined);
				const away = tasks.filter((task) => !here.has(task.session));
				const archived = away.length === 0 ? [] : await things.archivedOf({ workspaces: away.map((task) => task.session as string as WorkspaceId) }, ctx);
				const homes = await Promise.all(
					rows.map(async (row): Promise<Home[]> => {
						const session = row.row as string as SessionId;
						const place = await ctx.get(PlaceFoldersOf, { workspace: row.row, machine: machine as MachineId });
						try {
							const folders = await until(place.folders, () => true, ctx);
							const task = tasks.find((each) => each.session === session)?.worktree;
							return [...new Set<string>([...folders, ...(task === undefined ? [] : [task])])].map((folder) => ({ folder, session, name: row.name, over: false }));
						} finally {
							place.release();
						}
					}),
				);
				return [
					...homes.flat(),
					...away.flatMap((task, index) => (archived[index]?.archived ? [{ folder: task.worktree!, session: task.session, name: task.title ?? task.branch ?? "A chat", over: true }] : [])),
				];
			};
			/** The server's own pid, where `machine` is the device it runs on. */
			const ownPid = async (machine: string, ctx: Ctx): Promise<number | undefined> =>
				(await things.answerOf({ workspace, thing: machine as MachineId, callerKey: callerKeyOf({ kind: "server" }) }, ctx))?.kind === ThisDevice.name ? process.pid : undefined;
			const lookAt = async (machine: string, ctx: Ctx): Promise<Look | "offline" | "unread"> => {
				const out = await askMachine(machine, LOOK, [], LOOK_TIMEOUT, ctx);
				return out === undefined ? "offline" : (lookOf(out) ?? "unread");
			};
			const launchTask = async ({ task: asked, call }: { readonly task: LaunchArgs; readonly call: string }, ctx: Ctx): Promise<Launched> => {
				const board = boardNow();
				if (caller.kind === "agent" ? caller.session !== board.coordinator : caller.kind !== "person")
					throw forbidden("command: only people and the Command session launch tasks");
				const request = `launch:${call}`;
				// The same call again (a retry, a reload): its launch, never a second one.
				const again = board.tasks.find((each) => each.request === request);
				// With its goal's plan, for a goal's fix.
				const queued = board.fixes?.some((each) => each.id === asked.fix) ? asked.fix : undefined;
				const planned = asked.fix === undefined || queued !== undefined ? undefined : fixNamed(asked.fix);
				if (planned !== undefined && isClosed(planned.fix)) throw invalid("args", `fix ${planned.fix.id} is ${planned.fix.state}: open it again first`);
				const brief = planned === undefined ? asked.brief : `${asked.brief}\n\n${goalBrief(planned.goal, planned.fix)}`;
				if (again !== undefined) {
					// Its id makes the brief arrive once, also when the first try stopped before sending it.
					if (board.coordinator !== null) await tell(again.session, board.coordinator, "Command", brief, `command-launch:${request}`, ctx);
					return { kind: "launched", session: again.session, ...(again.worktree ? { path: again.worktree } : {}) };
				}
				const machine = await machineNamed(asked.machine, ctx);
				if (machine === undefined) return { kind: "failed", detail: `no machine named ${asked.machine ?? "This device"} here` };
				const remembered =
					asked.team === undefined
						? undefined
						: (board.folders?.findLast((each) => each.team === asked.team && each.machine === machine)?.folder ??
							board.folders?.find((each) => each.team === asked.team && each.machine === undefined)?.folder);
				const folder = (asked.folder ?? remembered)?.trim().replace(/\/+$/, "");
				if (folder === undefined || folder === "") return { kind: "failed", detail: "no repository folder: give one" };
				// One writer: a task on the board that owns the branch or the issue gets the work instead.
				const busy = planned?.fix.session === undefined ? undefined : board.tasks.find((each) => each.session === planned.fix.session);
				if (busy !== undefined) return { kind: "exists", session: busy.session, detail: `${busy.title ?? "a task"} owns fix ${planned!.fix.id}` };
				const nameOf = (path: string) => path.replace(/\/+$/, "").split("/").at(-1);
				const owner = board.tasks.find(
					(each) => isLaunched(each) && ((each.branch === asked.branch && nameOf(each.folder!) === nameOf(folder)) || (each.cleaned !== true && asked.issue !== undefined && each.issue === asked.issue)),
				);
				if (owner !== undefined)
					return { kind: "exists", session: owner.session, detail: `${owner.title ?? "a task"} owns ${owner.branch === asked.branch ? asked.branch : asked.issue}` };
				// As the card: find the repository, fetch, make the worktree (or take the branch's own).
				let step: Checkout = await checkoutStep(machine, folder, asked.branch, "find", asked.team, ctx);
				if (step.kind === "next") step = await checkoutStep(machine, step.repo ?? folder, asked.branch, "fetch", asked.team, ctx);
				if (step.kind === "next") step = await checkoutStep(machine, step.repo ?? folder, asked.branch, "add", asked.team, ctx);
				if (step.kind !== "ready" || step.path === undefined) {
					const why =
						step.kind === "missing"
							? `no git repository at ${step.repo ?? folder} on that machine${step.canClone ? " (Justin can clone it from the Launch card)" : ""}`
							: step.kind === "main"
								? `the main checkout at ${step.repo ?? folder} is on ${asked.branch}`
								: (step.detail ?? "the worktree couldn't be made");
					return { kind: "failed", detail: why, ...(step.kind === "missing" ? { missing: true } : {}) };
				}
				const path = step.path;
				// Where the Command session is, as a launch from its card puts it.
				const place = await runtime.value.host.root(async (root) => {
					const own = await root.get(Workspace, { workspace: (boardNow().coordinator ?? "") as string as WorkspaceId }).catch(() => undefined);
					try {
						return own?.info.value.parent ?? workspace;
					} finally {
						own?.release();
					}
				}, ctx);
				const made = await makeWorkspace(
					things,
					SessionWorkspace,
					{
						workspace: place,
						name: asked.title,
						input: { location: { kind: "folder", location: { machine: machine as MachineId, folder: path } } },
						by: { kind: "plugin", plugin: commandPlugin.name, name: "Command" },
					},
					ctx,
				);
				const session = made.workspace as string as SessionId;
				const task: Task = {
					session,
					title: asked.title.slice(0, 200),
					folder: step.repo ?? folder,
					branch: asked.branch,
					machine,
					worktree: path,
					request,
					...(step.base === undefined ? {} : { base: step.base }),
					...(step.sha === undefined ? {} : { baseSha: step.sha }),
					...(asked.issue === undefined ? {} : { issue: asked.issue }),
					...(asked.team === undefined ? {} : { team: asked.team }),
				};
				await stored.update((now) => {
					const next = withFolder({ ...now, tasks: merged(now.tasks, task), ...(queued === undefined ? {} : { fixes: (now.fixes ?? []).filter((each) => each.id !== queued) }) }, task);
					if (planned === undefined) return next;
					const own = (fix: GoalFix): GoalFix => (fix.id === planned.fix.id ? { ...fix, session, branch: asked.branch, ...(asked.issue === undefined ? {} : { issue: asked.issue }) } : fix);
					return { ...next, goals: (next.goals ?? []).map((goal) => (goal.id === planned.goal.id ? { ...goal, fixes: goal.fixes.map(own) } : goal)) };
				}, ctx);
				const from = boardNow().coordinator;
				if (from !== null) await tell(session, from, "Command", brief, `command-launch:${request}`, ctx);
				return { kind: "launched", session, path, ...(step.reused ? { reused: true } : {}), ...(step.base ? { base: step.base } : {}) };
			};
			return {
				board: () => stored.value,
				setIssues: async ({ issues }, ctx) => {
					for (const issue of issues) webLink(issue.url);
					// Read inside the write, so a session that stopped being Command can't slip one in.
					await stored.update((board) => {
						if (caller.kind !== "agent" || caller.session !== board.coordinator)
							throw forbidden("command: only the Command session writes the issues");
						return { ...board, issues, refreshedAt: Date.now() };
					}, ctx);
					return null;
				},
				launched: async (task, ctx) => {
					if (task.pr !== undefined) webLink(task.pr);
					await stored.update((board) => withFolder({ ...board, tasks: merged(board.tasks, task) }, task), ctx);
					return null;
				},
				refresh: async ({ force }, ctx) => {
					if (force !== true && Date.now() - boardNow().refreshedAt < MINUTE) return null;
					reading ??= readLinear().finally(() => {
						reading = undefined;
					});
					await reading;
					const read = latest;
					if (read === undefined) return null;
					await stored.update((board) => {
						// What was there stays beside why it couldn't be read again.
						if (read.kind === "failed") return { ...board, problem: read.why };
						const { problem: _solved, ...rest } = board;
						// The config's folders anew; those launched in stay.
						const folders = [...read.folders, ...(board.folders ?? []).filter((each) => each.machine !== undefined)].slice(-200);
						return { ...rest, issues: read.open, finished: read.finished, folders, refreshedAt: Date.now() };
					}, ctx);
					return null;
				},
				search: async ({ text }) => findIssues(text),
				pulls: async ({ urls }) => readPulls(urls),
				queueFix: async (fix, ctx) => {
					await stored.update(({ fixes = [], ...board }) => ({ ...board, fixes: [...fixes.filter(({ id }) => id !== fix.id), fix].slice(-200) }), ctx);
					return null;
				},
				dropFix: async ({ id }, ctx) => {
					await stored.update(({ fixes = [], ...board }) => ({ ...board, fixes: fixes.filter((fix) => fix.id !== id) }), ctx);
					return null;
				},
				hide: async ({ row, hidden }, ctx) => {
					await stored.update((board) => {
						const others = (board.hidden ?? []).filter((each) => each !== row);
						return { ...board, hidden: hidden ? [...others, row].slice(-1000) : others };
					}, ctx);
					return null;
				},
				resources: async ({ machine, again = false }, ctx) => {
					await mayUse(machine, ctx);
					// One seen offline is left asleep until a person asks again, or something else reached it.
					if (!again && machines.value.status(machine as MachineId) === "unavailable") return { kind: "offline" };
					const look = await lookAt(machine, ctx);
					if (look === "offline") return { kind: "offline" };
					if (look === "unread") return { kind: "failed", detail: "It answered, but not with numbers this page can read." };
					const { host, system, busy, cores, memory, disk } = look;
					return { kind: "live", host, system, cpu: { used: busy, total: cores }, memory, disk, groups: groupsOf(look, await homesOn(machine, ctx), await ownPid(machine, ctx)) };
				},
				stopProcess: async ({ machine, pid, start }, ctx) => {
					await mayUse(machine, ctx);
					const look = await lookAt(machine, ctx);
					if (look === "offline" || look === "unread") return { kind: "offline" };
					const now = look.processes.find((each) => each.pid === pid);
					if (now === undefined) return { kind: "gone" };
					if (now.start !== start) return { kind: "changed" };
					const unit = unitsOf(look, await homesOn(machine, ctx), await ownPid(machine, ctx)).units.find(({ root }) => root === now);
					if (unit === undefined || !unit.stoppable) throw forbidden("command: that process isn't one to stop from here");
					const said = await askMachine(machine, STOP, unit.members.flatMap((each) => [String(each.pid), each.start]), 30_000, ctx);
					const word = said?.trim();
					return { kind: word === "stopped" || word === "gone" || word === "changed" || word === "running" ? word : "offline" };
				},
				cleanUp: async ({ session, preserve }, ctx) => {
					const task = boardNow().tasks.find((each) => each.session === session);
					if (task === undefined || !isLaunched(task)) throw invalid("args", "only a task launched from the board has a checkout to clean up");
					return removeCheckout(task, preserve, ctx);
				},
				settle: async ({ session, title, preserve = false, archiveOnly = false }, ctx): Promise<Settled> => {
					const task = asCommand(session, "settle tasks", { title, anyChat: true });
					if (preserve) return settleTask(task, true, archiveOnly, ctx);
					// Commits on no remote keep their worktree, as in Rex, but for those a merged pull request has.
					const [pull] = task.pr === undefined ? [] : await readPulls([task.pr]);
					return settleTask(task, false, archiveOnly, ctx, pull?.stage === "merged" ? { safe: pull.head } : {});
				},
				past: async ({ query }, ctx) => {
					if (caller.kind !== "person") throw forbidden("command: only people look through the sessions put away");
					return pastOf(boardNow(), workspace, query, ctx);
				},
				sweep: async (_args, ctx) => {
					await sweepPulls(ctx);
					return null;
				},
				stash: async ({ session, until: at = FOREVER }, ctx) => {
					asCommand(session, "stash chats", { anyChat: true });
					if (at <= Date.now()) throw invalid("args", "that time is over: give one ahead, or none to stash it until it is brought back");
					const failed = (await markOfSession(session, ctx)) === "failed";
					await asPerson((person) => stash(session, at, failed, person), ctx);
					return null;
				},
				unstash: async ({ session }, ctx) => {
					asCommand(session, "bring chats back", { anyChat: true });
					await asPerson((person) => unstash(session, person), ctx);
					return null;
				},
				chats: async ({ query, cleanedUp }, ctx) => {
					const board = boardNow();
					if (caller.kind !== "agent" || caller.session !== board.coordinator) throw forbidden("command: only the Command session looks through the chats");
					if (cleanedUp) {
						const { rows, more } = await asPerson(async (person) => pastOf(board, await everywhere(person), query, person), ctx);
						return { chats: rows.map(({ place: _place, at: _at, ...row }): Chat => ({ ...row, state: "cleaned-up" })), more };
					}
					const words = wordsIn(query);
					const now = Date.now();
					const found = (await chatsNow(ctx)).flatMap((row): Chat[] => {
						const session = row.row as string as SessionId;
						const task = board.tasks.find((each) => each.session === session) ?? { session };
						if (session === board.coordinator || !matches(words, board, task, row.name)) return [];
						const until = stashedUntil(row, now);
						const { issue, branch, pr } = task;
						return [
							{
								session,
								title: row.name,
								state: row.attention === "none" ? "idle" : row.attention,
								...(until === undefined ? {} : { stashed: until >= FOREVER ? "until brought back" : new Date(until).toISOString() }),
								...(issue === undefined ? {} : { issue }),
								...(branch === undefined ? {} : { branch }),
								...(pr === undefined ? {} : { pr }),
							},
						];
					});
					return { chats: found.slice(0, 100), more: found.length > 100 };
				},
				probe: async ({ session }, ctx): Promise<Probed> => {
					const task = asCommand(session, "probe tasks");
					const flags = { done: task.done === true, blocked: task.blocked === true, stashed: await isStashed(session, ctx), cleaned: task.cleaned === true };
					const state = await markOfSession(session, ctx);
					if (!isLaunched(task) || task.branch === undefined)
						return { state, ...flags, checkout: { repository: false, worktree: false }, detail: "it wasn't launched from the board" };
					const ran = await onMachine(task, PROBE, [task.folder ?? "", task.branch, task.worktree ?? ""], 30_000, ctx);
					return ran.ok
						? { state, ...flags, checkout: checkoutProbeOf(ran.out) }
						: { state, ...flags, checkout: { repository: false, worktree: false }, detail: ran.detail };
				},
				reopen: async ({ session, place, message, call }, ctx): Promise<Reopened> => {
					const task = asCommand(session, "reopen tasks", { anyChat: true });
					// Its worktree first, where the session works: there, or made again on its branch at the same path.
					let worktree: Reopened["worktree"] = "none";
					let path: string | undefined;
					let detail: string | undefined;
					if (isLaunched(task) && task.branch !== undefined && task.folder !== undefined) {
						const looked = await onMachine(task, PROBE, [task.folder, task.branch, task.worktree ?? ""], 30_000, ctx);
						const seen = looked.ok ? checkoutProbeOf(looked.out) : undefined;
						if (seen?.worktree) {
							worktree = "there";
							path = seen.path;
						} else if (seen?.repository && task.worktree !== undefined) {
							const made = await onMachine(
								task,
								CHECKOUT,
								["add", task.folder, task.branch, process.env.COMMAND_WORKTREES ?? WORKTREES, "", task.worktree],
								600_000,
								ctx,
							);
							const answer = made.ok ? checkoutOf(made.out) : { kind: "failed" as const, detail: made.detail };
							worktree = answer.kind === "ready" ? "made" : "failed";
							path = answer.kind === "ready" ? answer.path : undefined;
							detail = answer.kind === "ready" ? undefined : (answer.detail ?? answer.kind);
						} else {
							worktree = "failed";
							detail = looked.ok ? "its repository isn't on its machine" : looked.detail;
						}
					}
					const where = task.place ?? place ?? (await asPerson(async (at) => (await archivedOf(await everywhere(at), at)).find((row) => row.workspace === (session as string))?.parent, ctx));
					const { changed } = await archiveSession(session, false, where, ctx);
					// Cleaned up while it was stashed: back means back in the list.
					if (await isStashed(session, ctx)) await asPerson((at) => unstash(session, at), ctx);
					await stored.update((now) => {
						const tasks = now.tasks.map((each) => {
							if (each.session !== session) return each;
							const { cleaned: _was, ...kept } = broughtBack(each, Date.now());
							return { ...kept, ...(path === undefined ? {} : { worktree: path }) };
						});
						return { ...now, tasks };
					}, ctx);
					const from = boardNow().coordinator;
					// With what waited for it while it was away, in order.
					if (message !== undefined && from !== null) await post(session, message, `command-reopen:${from}:${call}`, ctx);
					const waited = boardNow().outbox?.some((each) => each.session === session) === true;
					const sent = waited && (await deliverTo(session, ctx)).status === "delivered";
					return { restored: changed, worktree, ...(path ? { path } : {}), ...(detail ? { detail } : {}), sent };
				},
				checkout: async ({ machine, folder, branch, step, team }, ctx): Promise<Checkout> =>
					checkoutStep(machine, folder, branch, step, team, ctx),
				launch: (args, ctx): Promise<Launched> => {
					const next = launching.then(() => launchTask(args, ctx));
					launching = next.catch(() => {});
					return next;
				},
				setCoordinator: async ({ session }, ctx) => {
					await stored.update((board) => ({ ...board, coordinator: session }), ctx);
					return null;
				},
				// The session is the caller's own, never an argument: no session reports for another.
				report: async ({ report, call }, ctx) => {
					if (caller.kind !== "agent") throw forbidden("command: a session's agents report their own work");
					if (report.pr !== undefined) webLink(report.pr);
					const session = caller.session;
					// Each report says where the work stands now: an older done or blocked goes unless said again.
					const next = { done: false, blocked: false, ...report, session };
					let told: { readonly to: SessionId; readonly task: Task } | undefined;
					await stored.update((board) => {
						const tasks = merged(board.tasks, next).map((each) => {
							if (each.session !== session || !report.done) return each;
							const { resumed: _was, ...finished } = each;
							return finished;
						});
						const task = tasks.at(-1)!;
						const to = board.coordinator;
						told = to !== null && to !== session && isLaunched(task) ? { to, task } : undefined;
						return { ...board, tasks };
					}, ctx);
					// Only what the person would want to hear: ready, or stuck. Progress notes stay on the card.
					if (told !== undefined && (report.done || report.blocked)) {
						const { to, task } = told;
						const name = task.title ?? task.issue ?? "Task";
						const lines = [
							`Task report: ${report.blocked ? "stuck" : "ready for review"}.`,
							`Task: ${name} (session ${session})`,
							...(report.note ? [`Note: ${report.note}`] : []),
							...(task.pr ? [`PR: ${task.pr}`] : []),
						];
						await tell(to, session, name, lines.join("\n"), `command-report:${session}:${call}`, ctx);
					}
					return null;
				},
				followUp: async ({ session, message, call }, ctx): Promise<Followed> => {
					const board = boardNow();
					if (caller.kind !== "agent" || caller.session !== board.coordinator) throw forbidden("command: only the Command session sends follow-ups");
					const task = board.tasks.find((each) => each.session === session);
					if (task === undefined || !isLaunched(task)) throw invalid("args", `no task launched from Command works in session ${session}`);
					await post(session, message, `command-follow-up:${caller.session}:${call}`, ctx);
					return deliverTo(session, ctx);
				},
				saveGoal: async ({ id, title, state, call }, ctx): Promise<Goal> => {
					planners();
					let saved: Goal | undefined;
					await stored.update((now) => {
						const goals = now.goals ?? [];
						const before = goals.find((goal) => (id === undefined ? goal.made === call : goal.id === id));
						if (id !== undefined && before === undefined) throw invalid("args", `there is no goal ${id}`);
						if (before !== undefined) {
							saved = { ...before, ...(title === undefined ? {} : { title }), ...(state === undefined ? {} : { state }) };
							return { ...now, goals: goals.map((goal) => (goal === before ? saved! : goal)) };
						}
						if (title === undefined) throw invalid("args", "a goal needs a title");
						const number = now.nextWork ?? 1;
						saved = { id: `g${number}`, title, state: state ?? "active", at: Date.now(), fixes: [], made: call };
						// The oldest finished one makes room.
						const old = goals.length >= 60 ? goals.find((goal) => goal.state !== "active") : undefined;
						if (goals.length >= 60 && old === undefined) throw invalid("args", "60 goals are active already: finish or drop some first");
						return { ...now, goals: [...goals.filter((goal) => goal !== old), saved], nextWork: number + 1 };
					}, ctx);
					// Read again: what the update made holds parts of the board that are over with it.
					return boardNow().goals!.find((goal) => goal.id === saved!.id)!;
				},
				saveFix: async ({ goal: at, id, title, position, call, ...changes }, ctx): Promise<Goal> => {
					planners();
					if (changes.pr !== undefined && !PULL.test(changes.pr)) throw invalid("args", "pr is a GitHub pull request's link");
					if (changes.session !== undefined && !boardNow().tasks.some((task) => task.session === changes.session)) throw invalid("args", `no task on the board works in session ${changes.session}`);
					let saved: Goal | undefined;
					await stored.update((now) => {
						const goal = now.goals?.find((each) => each.id === at);
						if (goal === undefined) throw invalid("args", `there is no goal ${at}`);
						const before = goal.fixes.find((fix) => (id === undefined ? fix.made === call : fix.id === id));
						if (id !== undefined && before === undefined) throw invalid("args", `goal ${at} has no fix ${id}`);
						if (before === undefined && title === undefined) throw invalid("args", "a fix needs a title");
						if (before === undefined && goal.fixes.length >= 30) throw invalid("args", "a goal has at most 30 fixes");
						const number = now.nextWork ?? 1;
						const base: GoalFix = before ?? { id: `w${number}`, title: title!, state: "open", dependsOn: [], made: call };
						// Another pull request starts without the last one's stage.
						const { stage, ...unstaged } = base;
						const fix: GoalFix = {
							...(changes.pr !== undefined && changes.pr !== base.pr ? unstaged : { ...unstaged, ...(stage === undefined ? {} : { stage }) }),
							...(title === undefined ? {} : { title }),
							...changes,
						};
						const others = goal.fixes.filter((each) => each !== before);
						const place = position !== undefined ? position - 1 : before === undefined ? others.length : goal.fixes.indexOf(before);
						const fixes = [...others.slice(0, place), fix, ...others.slice(place)];
						const problem = dependencyProblem(fixes);
						if (problem !== undefined) throw invalid("args", problem);
						// Work added or reopened wakes a finished goal.
						saved = { ...goal, fixes, ...(goal.state === "done" && fix.state === "open" ? { state: "active" as const } : {}) };
						return { ...now, goals: now.goals!.map((each) => (each === goal ? saved! : each)), ...(before === undefined ? { nextWork: number + 1 } : {}) };
					}, ctx);
					// What this closes may unblock others at once.
					if (changes.state !== undefined) await organizeGoals(ctx);
					return boardNow().goals!.find((goal) => goal.id === at)!;
				},
				teardown: async ({ report }, ctx) => {
					if (caller.kind !== "agent") throw forbidden("command: a task's own agent asks for its teardown");
					const task = boardNow().tasks.find((each) => each.session === caller.session);
					if (task === undefined || !isLaunched(task) || task.session === boardNow().coordinator) throw invalid("args", "this session isn't a task launched from Command");
					await stored.update((now) => ({ ...now, tasks: merged(now.tasks, { session: task.session, report, closing: Date.now() }) }), ctx);
					return null;
				},
				approvalAsked: async ({ id, ask, commits }, ctx) => {
					if (caller.kind !== "agent") throw forbidden("command: a task's own agent asks for an approval");
					const session = caller.session;
					await stored.update((now) => withApproval(now, { id, session, ask, ...(commits === undefined ? {} : { commits }), at: Date.now() }), ctx);
					await notify(
						`Approval asked by ${nameOfTask(session)}: ${ask}${commits?.length ? ` (${commits.join(", ")})` : ""}. Approval id: ${id}. Its card is in that chat and the board's Inbox.`,
						`command-approval-asked:${id}`,
						ctx,
					);
					return null;
				},
				approvalAnswered: async ({ id, session: named, ask, commits, yes, words, call }, ctx) => {
					const board = boardNow();
					const coordinator = caller.kind === "agent" && caller.session === board.coordinator;
					if (caller.kind !== "agent") throw forbidden("command: a person answers on the card");
					let approval = board.approvals?.find((each) => each.id === id);
					if (id !== undefined && approval === undefined) throw invalid("args", `there is no approval ${id}`);
					const session = approval?.session ?? named;
					if (!coordinator && session !== caller.session) throw forbidden("command: only the Command session answers for another task");
					const where = coordinator ? ("command" as const) : ("task" as const);
					const answer = { yes, words, where, at: Date.now() };
					if (approval === undefined) {
						if (session === undefined || ask === undefined || !board.tasks.some((each) => each.session === session && isLaunched(each))) throw invalid("args", "name the approval's id, or a launched task's session and what he approved");
						const open = coveredBy(board, { session, ask, commits });
						approval = open ?? { id: `said:${caller.session}:${call}`, session, ask, ...(commits === undefined ? {} : { commits }), at: Date.now() };
					}
					const at = approval.id;
					const known: Approval = approval;
					if (known.answer !== undefined) return { detail: `Answered before: ${wordsOf(known)}` };
					await stored.update((now) => answeredWith(withApproval(now, known), at, answer), ctx);
					const text = wordsOf({ ...known, answer });
					if (!coordinator) {
						await notify(`Approval answered in its task: ${text} Task: ${nameOfTask(session!)}. Don't ask him again.`, `command-approval-answered:${at}`, ctx);
						return { detail: text };
					}
					if ((await markOfSession(session!, ctx)) === "archived") return { detail: "Kept, but that task is cleaned up: reopen it and it can go on." };
					// Into the run it is in: a yes shouldn't wait behind work that waits for it.
					await runtime.value.host.root(
						async (root) =>
							(await root.get(SessionControl, { session: session! })).send(
								{
									text: `Justin answered in Command. ${text} Approval id: ${at}. Call jalco__command__board__approval with that id before you act: it closes the card. Don't ask him again.`,
									author: { kind: "agent", session: caller.session, name: "Command" },
									requestId: `command-approval:${at}`.slice(0, 200),
									whenBusy: "steer",
								},
								root,
							),
						ctx,
					);
					// Passed in other words than the task asked in, its card is still open.
					const waiting = id === undefined ? boardNow().approvals?.find((each) => each.session === session && each.answer === undefined) : undefined;
					return {
						detail: `The task has it now, also if it is working.${waiting ? ` It still waits for his answer to "${waiting.ask}" (approval id ${waiting.id}): if he answered that, pass it by that id too.` : ""}`,
					};
				},
				noteFriction: async ({ kind, text, session, call }, ctx) => {
					const board = boardNow();
					if (caller.kind !== "agent" || !(caller.session === board.coordinator || board.tasks.some((each) => each.session === caller.session && isLaunched(each))))
						throw forbidden("command: only tasks launched from Command and the Command session note friction");
					const about = session ?? (caller.session === board.coordinator ? undefined : caller.session);
					await stored.update((now) => noted(now, { kind, text, session: about, made: `${caller.session}:${call}` }, Date.now()), ctx);
					return null;
				},
				endFriction: async ({ ids, how }, ctx) => {
					planners();
					await stored.update((now) => {
						const missing = ids.find((id) => !now.friction?.some((each) => each.id === id));
						if (missing !== undefined) throw invalid("args", `there is no friction entry ${missing}`);
						return { ...now, friction: now.friction!.map((each) => (ids.includes(each.id) ? { ...each, ended: how } : each)) };
					}, ctx);
					return null;
				},
				planFix: async ({ text, friction = [], call }, ctx): Promise<Fix> => {
					planners();
					const id = `fix:${call}`;
					const fix: Fix = { id, text, at: Date.now() };
					await stored.update((now) => {
						const missing = friction.find((each) => !now.friction?.some((entry) => entry.id === each));
						if (missing !== undefined) throw invalid("args", `there is no friction entry ${missing}`);
						const fixes = now.fixes ?? [];
						return {
							...now,
							fixes: fixes.some((each) => each.id === id) ? fixes : [...fixes, fix].slice(-100),
							...(friction.length > 0 ? { friction: now.friction!.map((each) => (friction.includes(each.id) ? { ...each, fix: id } : each)) } : {}),
						};
					}, ctx);
					return fix;
				},
				sibling: async ({ kind, to, request, pr, call }, ctx) => {
					if (caller.kind !== "agent") throw forbidden("command: a session's agents reach their own goal's tasks");
					const mine = (boardNow().goals ?? []).filter((goal) => goal.state === "active" && goal.fixes.some((fix) => fix.session === caller.session));
					if (mine.length === 0) throw invalid("args", "this session isn't a task of an active goal, so it has no siblings");
					if (kind === "status") return { text: mine.map(planOf).join("\n\n") };
					if (kind === "ask") {
						if (to === undefined || request === undefined) throw invalid("args", "ask needs `to` and `request`");
						const wanted = to.trim().toLowerCase();
						const found = mine.flatMap((goal) => goal.fixes.map((fix) => ({ goal, fix }))).filter(({ fix }) => [fix.id, fix.title.toLowerCase(), fix.session].includes(wanted));
						const target = found.find(({ fix }) => fix.session !== undefined && fix.session !== caller.session);
						if (target === undefined) throw invalid("args", found.length > 0 ? `${to} has no task of its own to ask` : `no sibling ${to} in your goal: name a fix by its id, as status lists them`);
						const from = target.goal.fixes.find((fix) => fix.session === caller.session)!;
						const session = target.fix.session!;
						await post(
							session,
							`Request from sibling fix ${from.id} (${from.title}), goal ${target.goal.id}:\n${request}\n\nDo it if it is mechanical and within your brief; it doesn't authorize a push, a PR or a merge Justin hasn't. Answer with jalco__command__board__sibling, kind ask, to ${from.id}. If it needs a judgment call, ask Justin here.`,
							`command-sibling:${caller.session}:${call}`,
							ctx,
						);
						const { status, detail } = await deliverTo(session, ctx);
						// Only Command can reopen it.
						if (status === "held") {
							await stored.update((now) => noted(now, { kind: "stale", text: `${from.id} asked ${target.fix.id} for something, but that task is cleaned up`, session, made: `held:${caller.session}:${call}` }, Date.now()), ctx);
							await notify(
								`Goals: ${from.id} (${from.title}) asked ${target.fix.id} (${target.fix.title}, session ${session}) for something, but that task is cleaned up. The request is kept: reopen it to deliver it.`,
								`command-held:${caller.session}:${call}`,
								ctx,
							);
						}
						return { text: status === "delivered" ? `Delivered to ${target.fix.id}. Its answer arrives here by itself.` : `Kept for ${target.fix.id}: ${detail}. Its answer arrives here by itself; don't ask again.` };
					}
					if (pr === undefined || !PULL.test(pr)) throw invalid("args", "wait needs `pr`, a GitHub pull request's link");
					const [pull] = await readPulls([pr]);
					if (pull?.stage === "merged") return { text: `${pr} has landed already: carry on.` };
					if (pull?.stage === "closed") return { text: `${pr} was closed without merging. Decide what that means for your work.` };
					let open = true;
					await stored.update((now) => {
						const goals = (now.goals ?? []).map((goal) => {
							const fix = goal.state === "active" ? goal.fixes.findLast((each) => each.session === caller.session && !isClosed(each)) : undefined;
							if (fix === undefined) return goal;
							const waits = [...(fix.waits ?? []).filter((each) => each !== pr), pr].slice(-10);
							return { ...goal, fixes: goal.fixes.map((each) => (each === fix ? { ...fix, waits } : each)) };
						});
						open = goals.some((goal) => goal.fixes.some((fix) => fix.session === caller.session && fix.waits?.includes(pr)));
						return { ...now, goals };
					}, ctx);
					if (!open) throw invalid("args", "your fix is closed already, so nothing waits");
					return { text: `Noted. Finish what you can and stop: you are told here when ${pr} lands.` };
				},
				dropFollowUp: async ({ id }, ctx) => {
					if (caller.kind === "agent" && caller.session !== boardNow().coordinator) throw forbidden("command: only the Command session drops follow-ups");
					const dropped = boardNow().outbox?.some((each) => each.id === id) === true;
					if (dropped) await stored.update((now) => ({ ...now, outbox: (now.outbox ?? []).filter((each) => each.id !== id) }), ctx);
					return { dropped };
				},
				deliver: async (_args, ctx) => {
					await readCards(ctx).catch(() => {});
					await recover(ctx).catch(() => {});
					for (const task of boardNow().tasks.filter((each) => each.closing !== undefined)) await tearDown(task, ctx).catch(() => {});
					// One task's trouble doesn't keep the others' waiting.
					for (const session of new Set((boardNow().outbox ?? []).map((each) => each.session))) await deliverTo(session, ctx).catch(() => {});
					return null;
				},
			};
		},
	});
});
