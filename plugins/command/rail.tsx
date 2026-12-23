// The sidebar: Command's group at the top, its board and its coordinator; each session led by where it stands.
import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useHeld, useLinks, useSelection, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow, CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import { useRequests } from "./answer.tsx";
import { AllSessions, type Board, type BoardId, BoardKind, SCREEN } from "./contract.ts";
import { Endings } from "./endings.tsx";
import { Badge, LayoutListIcon, MessageSquareIcon, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { commandPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { useSaysReady, useShowsElsewhere, useShowsInbox } from "./shown-elsewhere.ts";
import { type State, stateOf } from "./state.ts";

/** Command's two: the board (what waits on you, your issues) and the coordinator (the chat that runs it). */
function CommandRows({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const links = useLinks();
	const boards = useThings(root, { kind: BoardKind });
	const board = boards.kind === "ready" ? boards.rows[0]?.thing : undefined;
	const waiting = (useRequests(false).rows ?? []).map((row) => row.conversation?.session as string | undefined);
	useShowsInbox(board !== undefined);
	// Selection is told by the row's kind and ids alone (the rail's `isSelected`).
	const shown = model.state.useSelected({ kind: "thing", workspace: root, thing: board ?? "" } as RailRow);
	if (board === undefined) return null;
	return (
		<div data-ui="command">
			<Dots root={root} thing={board as BoardId} />
			<SidebarMenu className="font-sans">
				<SidebarMenuItem>
					<SidebarMenuButton asChild isActive={shown}>
						<a
							aria-current={shown ? "page" : undefined}
							href={links.href({ kind: "thing", workspace: root, thing: board }, { kind: "app", app: CodingApp })}
						>
							<LayoutListIcon />
							<span className="flex-1">Board</span>
							{waiting.length > 0 && (
								<Badge className="h-4 min-w-4 px-1 tabular-nums" role="img" aria-label={`${waiting.length} waiting on you`}>
									{waiting.length}
								</Badge>
							)}
						</a>
					</SidebarMenuButton>
				</SidebarMenuItem>
				<Coordinator root={root} thing={board as BoardId} model={model} waiting={waiting} />
			</SidebarMenu>
		</div>
	);
}

function Coordinator({
	root,
	thing,
	model,
	waiting,
}: {
	readonly root: WorkspaceId;
	readonly thing: BoardId;
	readonly model: RailModel;
	readonly waiting: readonly (string | undefined)[];
}) {
	const links = useLinks();
	const { board, sessions } = useBoard(root, thing);
	const row = sessions?.find((each) => each.row === board?.coordinator);
	useShowsElsewhere(row?.row);
	const shown = model.state.useSelected({ kind: "workspace", workspace: row?.row ?? "" } as RailRow);
	if (row === undefined) return null;
	const state = stateOf(row, undefined);
	return (
		<SidebarMenuItem>
			<SidebarMenuButton asChild isActive={shown}>
				<a
					aria-current={shown ? "page" : undefined}
					href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}
				>
					<MessageSquareIcon />
					<span className="flex-1 truncate">Coordinator</span>
					<span className="text-xs text-muted-foreground tabular-nums">
						{waiting.includes(row.row) ? (
							<span className="text-warning">Needs you</span>
						) : state === "working" ? (
							<span aria-label="Working" className="flex" role="img" title="Working"><WorkingMark working /></span>
						) : state === "failed" ? (
							<span className="text-destructive">Failed</span>
						) : state === "unread" ? (
							<span className="text-success">New</span>
						) : (
							<TimeAgo at={row.touchedAt} className="font-mono text-[11px]" />
						)}
					</span>
				</a>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}

/**
 * The board and the sessions, as last known while either is read again: the rail stays through every page, and a row
 * gone for a frame would move all below it.
 */
function useBoard(root: WorkspaceId, thing: BoardId) {
	const hold = useHeld(BoardKind.contract, { workspace: root, thing }, ["board"]);
	const list = useSelection(AllSessions, { workspace: root, ...SCREEN });
	return {
		board: useLast<Board>(hold.kind === "ready" ? hold.held.data.board : undefined, hold.kind === "loading"),
		sessions: useLast<readonly SelectionRow<WorkspaceId>[]>(list.kind === "ready" ? list.rows : undefined, list.kind === "loading"),
	};
}

/** `value`, or the one before it while `loading`. */
function useLast<T>(value: T | undefined, loading: boolean): T | undefined {
	const last = useRef(value);
	useEffect(() => {
		if (!loading) last.current = value;
	}, [value, loading]);
	return loading ? last.current : value;
}

/** Each state's dot; an idle session keeps the ring. */
const DOTS: Record<Exclude<State, "idle">, string> = {
	failed: "var(--semantic-color-text-negative)",
	stuck: "var(--semantic-color-text-negative)",
	working: "var(--semantic-color-text-warning)",
	done: "var(--semantic-color-text-positive)",
	unread: "var(--semantic-color-text-information)",
};

/** What a task reported, in place of jalco-sidebar's own word or time on its row (jalco.sidebar: the row's
 * second child). Not over "Needs you", nor on a snoozed session. */
function sidebarWord(session: string, state: "stuck" | "done"): string {
	const word = `:is([data-threads-group="inbox"], [data-threads-group="repo"], [data-threads-group="pinned"]) [data-threads-row="${CSS.escape(session)}"] > :nth-child(2) > :not([data-tone="warning"])`;
	return `${word} { font-size: 0; } ${word} > svg { display: none; } ${word}::after { content: "${state === "stuck" ? "Stuck" : "Ready"}"; color: ${DOTS[state]}; font: var(--semantic-typography-ui-tertiary); }`;
}

/** Publishes every session's dot as a stylesheet keyed by its row's id: the rows are the coding app's, untouched. And
 * which are ready or stuck, which jalco-sidebar puts first. */
function Dots({ root, thing }: { readonly root: WorkspaceId; readonly thing: BoardId }) {
	const { board, sessions } = useBoard(root, thing);
	const tasks = board?.tasks ?? [];
	const rows = (sessions ?? []).map((row) => ({ row: row.row, state: stateOf(row, tasks.find((task) => task.session === row.row)) }));
	useSaysReady(rows.filter(({ state }) => state === "done" || state === "stuck").map(({ row }) => row));
	const css = rows
		.map(({ row, state }) => {
			if (state === "idle") return "";
			const live = state === "working" ? ` --command-live: ${styles["command-live"] ?? "none"} 1.6s ease-in-out infinite;` : "";
			const dot = `[data-coding-rail] [data-coding-row="${CSS.escape(row)}"] { --command-dot: ${DOTS[state]}; --command-ring: none;${live} }`;
			return state === "stuck" || state === "done" ? `${dot}\n${sidebarWord(row, state)}` : dot;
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

export const COMMAND_SECTION: CodingRailSection = {
	slot: "body",
	title: messages.message("view"),
	part: commandPlugin.id("rail"),
	// Before the pins (10).
	order: 5,
	component: CommandRows,
};

/** The stashed sessions and the search for past ones, below the list. */
function EndingRows({ root }: { readonly root: WorkspaceId }) {
	const boards = useThings(root, { kind: BoardKind });
	const list = useSelection(AllSessions, { workspace: root, ...SCREEN });
	const board = boards.kind === "ready" ? boards.rows[0]?.thing : undefined;
	if (board === undefined) return null;
	const rows = list.kind === "ready" ? list.rows : [];
	return <Endings root={root} thing={board as BoardId} working={(session) => rows.find(({ row }) => row === session)?.attention === "working"} />;
}

export const ENDINGS_SECTION: CodingRailSection = { slot: "body", part: commandPlugin.id("endings"), order: 60, component: EndingRows };

/** The board's own row, which the tree adds while the board shows: marked, and hidden (app.module.css). */
export const BOARD_ROW: CodingRailRow = {
	kind: BoardKind.name,
	icon: () => <span className={styles.treeRow} />,
};
