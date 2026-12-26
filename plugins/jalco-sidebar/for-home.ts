// The repository a session works in, for the home page: a component that draws what its child makes of it. Two plugins
// share no code, so the same file is in jalco.sidebar (`for-home.ts`), which offers it, and in jalco.home-page
// (`from-sidebar.ts`), which draws it.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** `undefined`: none known. */
export const FromSidebar = plugin("jalco.sidebar").component<{
	readonly session: WorkspaceId;
	readonly children: (repository: string | undefined) => ReactNode;
}>("repository");
