// The sidebar: Command's row at the top, with how many requests wait on you; each session led by where it stands; and
// each repository's group open the first time it shows.
import { ButtonLink } from "@earendil-works/elanor-react";
import { RequestInbox, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { InboxIcon, useAction, useHeld, useLinks, useSelection, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow, CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import { AllProjects, AllSessions, type BoardId, BoardKind } from "./contract.ts";
import { commandPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { type State, stateOf } from "./state.ts";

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
		<>
		<Dots root={root} thing={board as BoardId} />
		<OpenGroups root={root} model={model} />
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
		</>
	);
}

/** Each state's dot; an idle session keeps the ring. */
const DOTS: Record<Exclude<State, "idle">, string> = {
	failed: "var(--semantic-color-text-negative)",
	stuck: "var(--semantic-color-text-negative)",
	working: "var(--semantic-color-text-warning)",
	done: "var(--semantic-color-text-positive)",
	unread: "var(--semantic-color-text-information)",
};

/** What a task reported, in place of the Threads plugin's own word or time on its row (dbachelder.threads: the row's
 * second child). Not over "Needs you", nor on a snoozed or settled session. */
function threadsWord(session: string, state: "stuck" | "done"): string {
	const word = `:is([data-threads-group="inbox"], [data-threads-group="project"], [data-threads-group="pinned"]) [data-threads-row="${CSS.escape(session)}"] > :nth-child(2) > :not([data-tone="warning"])`;
	return `${word} { font-size: 0; } ${word} > svg { display: none; } ${word}::after { content: "${state === "stuck" ? "Stuck" : "Ready"}"; color: ${DOTS[state]}; font: var(--semantic-typography-ui-tertiary); }`;
}

/** Publishes every session's dot as a stylesheet keyed by its row's id: the rows are the coding app's, untouched. */
function Dots({ root, thing }: { readonly root: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: root, thing }, ["board"]);
	const sessions = useSelection(AllSessions, { workspace: root });
	const tasks = hold.kind === "ready" ? hold.held.data.board.tasks : [];
	const rows = sessions.kind === "ready" ? sessions.rows : [];
	const css = rows
		.map((row) => {
			const state = stateOf(row, tasks.find((task) => task.session === row.row));
			if (state === "idle") return "";
			const live = state === "working" ? ` --command-live: ${styles["command-live"] ?? "none"} 1.6s ease-in-out infinite;` : "";
			const dot = `[data-coding-rail] [data-coding-row="${CSS.escape(row.row)}"] { --command-dot: ${DOTS[state]}; --command-ring: none;${live} }`;
			return state === "stuck" || state === "done" ? `${dot}\n${threadsWord(row.row, state)}` : dot;
		})
		.join("\n");
	const [sheet] = useState(() => new CSSStyleSheet());
	useEffect(() => {
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [sheet]);
	useEffect(() => sheet.replaceSync(css), [sheet, css]);
	return null;
}

const OPENED = "jalco.command.opened";

/** Opens each project the first time this browser shows it; from then on its fold is yours. */
function OpenGroups({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const projects = useSelection(AllProjects, { workspace: root });
	const ids = projects.kind === "ready" ? projects.rows.map((row) => row.row).join(" ") : "";
	const { toggle } = model;
	useEffect(() => {
		if (ids === "") return;
		try {
			const before = new Set((localStorage.getItem(OPENED) ?? "").split(" ").filter(Boolean));
			const fresh = ids.split(" ").filter((id) => !before.has(id));
			if (fresh.length === 0) return;
			localStorage.setItem(OPENED, [...before, ...fresh].join(" "));
			for (const id of fresh) toggle(id as WorkspaceId, true);
		} catch {
			// No storage: the groups open as the person opens them.
		}
	}, [ids, toggle]);
	return null;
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
