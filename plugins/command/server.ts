// The board on the server: one stored value, its writes merged in the store's commit.
import { defineFacet, forbidden, invalid } from "@earendil-works/pi-roam/v1";
import { serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { AllProjects, AllSessions, Board, BoardKind, EMPTY, type Task } from "./contract.ts";
import { commandPlugin } from "./plugin.ts";

const Stored = commandPlugin.thingValue(BoardKind, "state", { version: 1, schema: Board, empty: EMPTY });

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

export default defineFacet((host) => {
	serveSelections(host, [AllSessions, AllProjects]);
	thingServer(host, BoardKind, {
		values: [Stored],
		implement: ({ thing, self, caller }) => {
			const stored = Stored.at(self, thing);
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
				report: async (report, ctx) => {
					if (caller.kind !== "agent") throw forbidden("command: a session's agents report their own work");
					if (report.pr !== undefined) webLink(report.pr);
					const session = caller.session;
					await stored.update((board) => ({ ...board, tasks: merged(board.tasks, { session, ...report }) }), ctx);
					return null;
				},
			};
		},
	});
});
