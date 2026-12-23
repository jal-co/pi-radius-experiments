// Which repository each listed session works in, for the list's groups. Each session has a hold of its own; what they
// said is kept on this device, so the groups stand at the first paint.
import { arr, obj, type SelectionRow, sessionOf, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useEffect, useMemo } from "react";
import { SessionRepos } from "./contract.ts";
import { threadsWeb } from "./web-plugin.ts";

type Row = SelectionRow<WorkspaceId>;
export type RepoName = { readonly key: string; readonly name: string };

const Kept = threadsWeb.pageSlot<readonly { readonly session: string; readonly key: string; readonly name: string }[]>(
	"repos",
	{ initial: [], stored: { version: 1, schema: arr(obj({ session: str(), key: str(), name: str() })) } },
);
const MOST = 500;
const READ = ["repos", "home"] as const;

/** A row's repository (`undefined`: none known), and what must be drawn to keep them current. */
export function useRepos(rows: readonly Row[]): readonly [(row: Row) => RepoName | undefined, ReactNode] {
	const [kept, setKept] = usePageSlot(Kept);
	const known = useMemo(() => new Map(kept.map(({ session, ...repo }) => [session, repo])), [kept]);
	const say = useCallback(
		(session: string, repo: RepoName | undefined) =>
			setKept((before) => {
				const old = before.find((each) => each.session === session);
				if (old?.key === repo?.key && old?.name === repo?.name) return before;
				const others = before.filter((each) => each.session !== session);
				return repo === undefined ? others : [...others, { session, ...repo }].slice(-MOST);
			}),
		[setKept],
	);
	return [
		useCallback((row) => known.get(row.row), [known]),
		rows.map((row) => <Watch key={row.row} say={say} session={row.row} />),
	];
}

function Watch({
	session,
	say,
}: {
	readonly session: WorkspaceId;
	readonly say: (session: string, repo: RepoName | undefined) => void;
}) {
	const hold = useHeld(SessionRepos, { session: sessionOf(session) }, READ);
	const data = hold.kind === "ready" ? hold.held.data : undefined;
	const home = data?.home.rows[0];
	const likeliest = data?.repos.rows[0];
	const top = home ?? likeliest;
	const ready = hold.kind === "ready";
	const key = top?.key;
	const name = top?.name;
	useEffect(() => {
		if (ready) say(session, key === undefined || name === undefined ? undefined : { key, name });
	}, [ready, session, key, name, say]);
	return null;
}
