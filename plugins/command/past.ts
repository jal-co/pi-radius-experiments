// Finding a session that was stashed or cleaned up: by its name, by what the board knows of its task (branch, pull
// request, issue, note, report) and by the words said in it (`words.ts`).
import { ArchivedList, type Ctx, type PiRoamPrincipal, type SessionId, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { Board, Past, PastFound } from "./contract.ts";
import { matches, wordsOf } from "./history.ts";
import { commandPlugin } from "./plugin.ts";
import { ChatWords } from "./words.ts";

type Archived = { readonly workspace: WorkspaceId; readonly name: string; readonly parent: WorkspaceId; readonly archivedAt: number };

/** The archived sessions below `root` that the caller may bring back, the newest first. */
async function archivedOf(root: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<Archived[]> {
	const list = await ctx.get(ArchivedList, { workspace: root, screen: commandPlugin.id("past") });
	try {
		let page = await until(list.list, () => true, ctx);
		while (page.moreAfter) {
			const { length } = page.rows;
			await list.more(ctx);
			page = await until(list.list, (next) => next.rows.length > length || !next.moreAfter, ctx);
		}
		return page.rows.filter((row) => row.kind === SessionWorkspace.name);
	} finally {
		list.release();
	}
}

const MOST = 50;

/** The sessions put away that have every word of `query`, those known by name before those by what was said. */
export async function pastOf(board: Board, root: WorkspaceId, query: string, ctx: Ctx<PiRoamPrincipal>): Promise<PastFound> {
	const words = wordsOf(query);
	const rows = await archivedOf(root, ctx);
	const sessions = rows.map(({ workspace }) => workspace as string as SessionId);
	const heard = new Map((await (await ctx.get(ChatWords, {})).find({ words, sessions }, ctx)).map((each) => [each.session as string, each]));
	const all = rows.map((row): { readonly past: Past; readonly named: boolean; readonly found: boolean } => {
		const session = row.workspace as string as SessionId;
		const task = board.tasks.find((each) => each.session === session) ?? { session };
		const said = heard.get(session);
		return {
			past: {
				session,
				title: row.name,
				place: row.parent,
				at: row.archivedAt,
				stashed: task.stashed !== undefined,
				...(task.branch === undefined ? {} : { branch: task.branch }),
				...(task.pr === undefined ? {} : { pr: task.pr }),
				...(task.issue === undefined ? {} : { issue: task.issue }),
				...(said?.snippet ? { snippet: said.snippet } : {}),
			},
			named: matches(words, board, task, row.name),
			found: matches(words, board, task, row.name, said?.has),
		};
	});
	const found = [...all.filter(({ named }) => named), ...all.filter(({ named, found }) => found && !named)];
	return { rows: found.slice(0, MOST).map(({ past }) => past), more: found.length > MOST, unheard: rows.length - heard.size };
}
