// The board on the server: one stored value, its writes merged in the store's commit.
import { type Context, defineFacet, forbidden, invalid, type JsonValue, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveRequestTypes, serveSelections, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { CLEAN_UP, cleanedOf } from "./clean-up.ts";
import { AllSessions, Board, BoardKind, Dispatch, EMPTY, isLaunched, type Task } from "./contract.ts";
import { findIssues, myIssues, readConfig } from "./linear.ts";
import { commandPlugin } from "./plugin.ts";
import { readPulls } from "./pulls.ts";

/** Versions 2 and 3 added only optional fields: a board of an earlier version is one already. */
export const migrate = (old: JsonValue): Board => old as Board;

const Stored = commandPlugin.thingValue(BoardKind, "state", { version: 3, schema: Board, empty: EMPTY, migrate });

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
		const folders = Object.entries(repositories).map(([team, folder]) => ({ team, folder }));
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
					await stored.update((board) => ({ ...board, tasks: merged(board.tasks, task) }), ctx);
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
						return { ...rest, issues: read.open, finished: read.finished, folders: read.folders, refreshedAt: Date.now() };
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
