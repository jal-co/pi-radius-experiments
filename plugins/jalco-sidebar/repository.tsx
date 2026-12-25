// The repository the list groups a session under, for the home page (`for-home.ts`).
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { SessionRepos } from "./contract.ts";

const READ = ["repos", "home"] as const;

export function Repository({
	session,
	children,
}: {
	readonly session: WorkspaceId;
	readonly children: (repository: string | undefined) => ReactNode;
}) {
	const hold = useHeld(SessionRepos, { session: sessionOf(session) }, READ);
	const data = hold.kind === "ready" ? hold.held.data : undefined;
	return children((data?.home.rows[0] ?? data?.repos.rows[0])?.name);
}
