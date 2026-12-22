// The board on the server: one stored value, its writes merged in the store's commit.
import { type Context, defineFacet, forbidden, invalid, type JsonValue, type SessionId } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveRequestTypes, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { AllProjects, AllSessions, Board, BoardKind, Dispatch, EMPTY, isLaunched, type Task } from "./contract.ts";
import { commandPlugin } from "./plugin.ts";

/** Version 2 added only optional fields to a task (`blocked`, `title`, `request`): a version 1 board is one already. */
export const migrate = (old: JsonValue): Board => old as Board;

const Stored = commandPlugin.thingValue(BoardKind, "state", { version: 2, schema: Board, empty: EMPTY, migrate });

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

export default defineFacet((host, facet) => {
	serveRequestTypes(facet, [Dispatch]);
	serveSelections(host, [AllSessions, AllProjects]);
	thingServer(host, BoardKind, {
		values: [Stored],
		implement: ({ thing, self, caller }) => {
			const stored = Stored.at(self, thing);
			const runtime = self.registry(ServerRuntime);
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
