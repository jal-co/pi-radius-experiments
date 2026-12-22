// Command's row at the top of the coding app's sidebar, with how many requests wait on you.
import { ButtonLink } from "@earendil-works/elanor-react";
import { RequestInbox, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { InboxIcon, useAction, useHeld, useLinks, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow, CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import styles from "./app.module.css";
import { BoardKind } from "./contract.ts";
import { commandPlugin } from "./plugin.ts";

function CommandRow({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const links = useLinks();
	const boards = useThings(root, { kind: BoardKind });
	const board = boards.kind === "ready" ? boards.rows[0]?.thing : undefined;
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [count, setCount] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision` is the reason to count again
	useEffect(() => {
		if (held === undefined) return;
		let live = true;
		void overlap((ctx) => held.plain.count({}, ctx)).then((result) => {
			if (live && result.kind === "done") setCount(result.value);
		});
		return () => {
			live = false;
		};
	}, [held, revision, overlap]);
	// Selection is told by the row's kind and ids alone (the rail's `isSelected`).
	const shown = model.state.useSelected({ kind: "thing", workspace: root, thing: board ?? "" } as RailRow);
	if (board === undefined) return null;
	return (
		<ButtonLink
			aria-current={shown ? "page" : undefined}
			className={styles.rail}
			hierarchy="tertiary"
			semantic="neutral"
			iconStart={<InboxIcon />}
			href={links.href({ kind: "thing", workspace: root, thing: board }, { kind: "app", app: CodingApp })}
		>
			<span className={styles.railRow}>
				Command
				{count > 0 && <span className={styles.count} role="img" aria-label={`${count} waiting on you`}>{count}</span>}
			</span>
		</ButtonLink>
	);
}

export const COMMAND_SECTION: CodingRailSection = {
	slot: "header",
	part: commandPlugin.id("rail"),
	order: 3,
	component: CommandRow,
};

/** The board's own row, which the tree adds while the board shows: marked, and hidden (app.module.css). */
export const BOARD_ROW: CodingRailRow = {
	kind: BoardKind.name,
	icon: () => <span className={styles.treeRow} />,
};
