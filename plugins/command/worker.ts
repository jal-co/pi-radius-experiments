// The agents' tools on the board: read it, write the issues read from Linear, report a session's own work.
import { arr, defineFacet, obj } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { Board, BoardId, BoardKind, Issue, Report } from "./contract.ts";

const FROM = '`board` from pi__things__workspace__things({ kind: "jalco__command__board" })';

export default defineFacet((_host, self) => {
	thingTools(self, BoardKind, {
		description: "The person's command center: their Linear issues, the task sessions and their PRs.",
		tools: () => [
			defineTool({
				name: "read",
				description: `Reads the command board (${FROM}): its issues, tasks and the Command session.`,
				parameters: obj({ board: BoardId }),
				structuredOutputSchema: Board,
				replay: "safe",
				execute: async ({ board }, _api, context) =>
					answered(
						await chord(async (ctx) => {
							const held = await getThingWith(BoardKind, board, "read", ctx);
							return held.board.value;
						}, context),
					),
			}),
			defineTool({
				name: "set-issues",
				description:
					`Replaces the board's issues (${FROM}) with the person's open Linear issues as you just read them: ` +
					"`id` the identifier (ENG-12), `url`, `state` its name and `stateType` Linear's type, `priority` 0 to 4, " +
					"`team` its key, `branch` Linear's gitBranchName, `description` at most 4000 characters. Never invent one. " +
					"Only the Command session may.",
				parameters: obj({ board: BoardId, issues: arr(Issue, { max: 200 }) }),
				structuredOutputSchema: obj({}),
				execute: async ({ board, issues }, _api, context) => {
					await chord(
						async (ctx) => (await getThingWith(BoardKind, board, "use", ctx)).setIssues({ issues }, ctx),
						context,
					);
					return answered({});
				},
			}),
			defineTool({
				name: "report",
				description:
					`Puts your own session's progress on its card (${FROM}): \`pr\` the pull request's address, \`note\` one ` +
					"line on where it stands, `done` true once the work is ready for the person's review.",
				parameters: obj({ board: BoardId, report: Report }),
				structuredOutputSchema: obj({}),
				execute: async ({ board, report }, _api, context) => {
					await chord(
						async (ctx) => (await getThingWith(BoardKind, board, "use", ctx)).report(report, ctx),
						context,
					);
					return answered({});
				},
			}),
		],
	});
});
