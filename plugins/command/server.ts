// The board on the server: one stored value, its writes merged in the store's commit.
import {
	type Context,
	defineFacet,
	forbidden,
	invalid,
	type JsonValue,
	type SessionId,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveRequestTypes, serveSelections, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { CHECKOUT, checkoutOf, WORKTREES } from "./checkout.ts";
import { CLEAN_UP, cleanedOf } from "./clean-up.ts";
import { AllSessions, Board, BoardKind, type Checkout, type Cleaned, Dispatch, EMPTY, isLaunched, type Settled, type Task } from "./contract.ts";
import { findIssues, myIssues, readConfig, TOOLS } from "./linear.ts";
import { commandPlugin } from "./plugin.ts";
import { readPulls } from "./pulls.ts";

/** Versions 2 to 5 added only optional fields: a board of an earlier version is one already. */
export const migrate = (old: JsonValue): Board => old as Board;

const Stored = commandPlugin.thingValue(BoardKind, "state", { version: 5, schema: Board, empty: EMPTY, migrate });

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
	serveRequestTypes(facet, [Dispatch]);
	serveSelections(host, [AllSessions]);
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
			/** Clean up's worktree step for `task`, on its machine. */
			const removeCheckout = async (task: Task, preserve: boolean, ctx: Parameters<typeof stored.update>[1]): Promise<Cleaned> => {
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
					["sh", "-c", CLEAN_UP, "sh", task.folder ?? "", task.branch, preserve ? "1" : "0"],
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
				stash: async ({ session, title, stashed, place }, ctx) => {
					await stored.update((board) => {
						const { stashed: _was, ...task } = board.tasks.find((each) => each.session === session) ?? { session, title };
						const next: Task = { title, ...task, place, ...(stashed ? { stashed: Date.now() } : {}) };
						return { ...board, tasks: [...board.tasks.filter((each) => each.session !== session), next].slice(-500) };
					}, ctx);
					return null;
				},
				cleanUp: async ({ session, preserve }, ctx) => {
					const task = boardNow().tasks.find((each) => each.session === session);
					if (task === undefined || !isLaunched(task)) throw invalid("args", "only a task launched from the board has a checkout to clean up");
					return removeCheckout(task, preserve, ctx);
				},
				settle: async ({ session, preserve = false, archiveOnly = false }, ctx): Promise<Settled> => {
					const board = boardNow();
					if (caller.kind === "agent" ? caller.session !== board.coordinator : caller.kind !== "person")
						throw forbidden("command: only people and the Command session settle tasks");
					if (session === board.coordinator) throw invalid("args", "the Command session doesn't settle itself");
					const task = board.tasks.find((each) => each.session === session);
					if (task === undefined) throw invalid("args", `no task on the board works in session ${session}`);
					// As Clean up on the board: stop it, then its worktree, then its chat (not while work would be lost).
					const stopped = await runtime.value.host.root(async (root) => {
						const conversation = withTicks(await root.get(AgentConversation, { session, conversation: ROOT_MAIN }), "stop");
						if (conversation === undefined) return false;
						await conversation.abort(root);
						return true;
					}, ctx);
					const cleaned: Cleaned | { readonly kind: "kept" } = archiveOnly
						? { kind: "kept" }
						: isLaunched(task)
							? await removeCheckout(task, preserve, ctx)
							: { kind: "none" };
					const worktree = { worktree: cleaned.kind, ...("detail" in cleaned && cleaned.detail ? { detail: cleaned.detail } : {}) };
					if (cleaned.kind === "dirty" || cleaned.kind === "failed") return { ...worktree, stopped, archived: false };
					// An archived session gives nothing any more: archived already, in the place the board has for it.
					const place = await runtime.value.host.root(async (root) => {
						const own = await root.get(Workspace, { workspace: session as string as WorkspaceId }).catch((error: unknown) => {
							if ((error as { code?: string }).code === "forbidden") return undefined;
							throw error;
						});
						if (own === undefined) return task.place;
						try {
							const { parent } = own.info.value;
							if (parent === null) throw invalid("args", `session ${session} has no place to archive it in`);
							const above = await root.get(Workspace, { workspace: parent });
							try {
								await withTicks(above, "move")!.archiveWorkspace({ workspace: session as string as WorkspaceId, archived: true }, root);
							} finally {
								above.release();
							}
							return parent;
						} finally {
							own.release();
						}
					}, ctx);
					// Its place, which brings it back; not stashed, so it shows as stopped or cleaned up.
					await stored.update((now) => {
						const tasks = now.tasks.map((each) => {
							if (each.session !== session) return each;
							const { stashed: _was, ...kept } = each;
							return kept;
						});
						return { ...now, tasks: merged(tasks, { session, ...(place === undefined ? {} : { place }) }) };
					}, ctx);
					return { ...worktree, stopped, archived: true };
				},
				checkout: async ({ machine, folder, branch, step, team }, ctx): Promise<Checkout> => {
					if (!/^(\/|~(\/|$))/.test(folder)) throw invalid("args", "the repository's folder is a full path, or one in ~");
					const on = await reachMachine(things, machines.value, workspace, machine as MachineId, ctx);
					if (on === undefined) return { kind: "failed", detail: "that machine can't be reached" };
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
					if (!ran.ok || ran.value.exitCode !== 0) return { kind: "failed", detail: "the command failed" };
					const answer = checkoutOf(out);
					return answer.kind === "missing" && url !== undefined ? { ...answer, canClone: true } : answer;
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
						const tasks = merged(board.tasks, next);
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
				followUp: async ({ session, message, call }, ctx) => {
					let own = false;
					let found = false;
					await stored.update((board) => {
						own = caller.kind === "agent" && caller.session === board.coordinator;
						const task = board.tasks.find((each) => each.session === session);
						found = task !== undefined && isLaunched(task);
						if (!own || !found) return board;
						return { ...board, tasks: merged(board.tasks, { session, done: false, blocked: false }) };
					}, ctx);
					if (!own || caller.kind !== "agent") throw forbidden("command: only the Command session sends follow-ups");
					if (!found) throw invalid("args", `no task launched from Command works in session ${session}`);
					await tell(session, caller.session, "Command", message, `command-follow-up:${caller.session}:${call}`, ctx);
					return null;
				},
			};
		},
	});
});
