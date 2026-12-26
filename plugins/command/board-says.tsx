// What the home page draws from the board (`for-home.ts`).
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useThing, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { BoardKind } from "./contract.ts";
import type { CommandSays } from "./for-home.ts";
import { saysOfBoard } from "./says.ts";

const NOTHING: CommandSays = { tasks: [], answered: [], hidden: [] };

export function Says({ children }: { readonly children: (says: CommandSays | undefined) => ReactNode }) {
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const boards = useThings(PI_WORKSPACE, { kind: BoardKind });
	const row = boards.kind === "ready" ? boards.rows[0] : undefined;
	const hold = useThing(BoardKind, root ?? PI_WORKSPACE, root && row && idOf(BoardKind, row), ["board"]);
	if (hold.kind === "ready") return children(saysOfBoard(hold.held.data.board));
	return children(boards.kind === "loading" || (row && hold.kind === "loading") ? undefined : NOTHING);
}
