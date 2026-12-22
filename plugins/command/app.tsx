// The Command view, after rex-linear: one line to talk to Command, then a dense list a tab. Inbox (what needs you), Issues
// (Linear, with Launch) and Tasks (every session by its state). A row is a status dot, its title, its repository and id
// at the end, and a dim line of facts; keys act on the selected row, and the legend at the foot says which. Session
// states and requests are Pi Roam's, read live; the board adds issues, notes and PRs.

import { Button, ButtonLink, Input, Tabs } from "@earendil-works/elanor-react";
import {
	idOf,
	RequestInbox,
	type RequestInboxPage,
	type SelectionRow,
	type SessionId,
	sessionOf,
	type Static,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type InstructionsId, InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld, useLinks, useSelection, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type RefObject, useEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import { COORDINATOR_RULES, REFRESH } from "./brief.ts";
import { AllProjects, AllSessions, type Board, BoardKind, type BoardId, EMPTY, type Issue, type Task } from "./contract.ts";
import { ErrorLine, IN_CODING, LaunchModal, type Outgoing, Sender, useStartModel } from "./launch.tsx";
import { ago, List, type Row, type Section } from "./list.tsx";

const NONE = [] as const;
const RULES_NAME = "Command rules";
const READ_BOARD = ["board"] as const;
const TABS = ["inbox", "issues", "tasks"] as const;
type Tab = (typeof TABS)[number];

/** The board's view: `workspace` the root it lives in, by its own id. */
export function Command({ workspace: rootId, thing }: { readonly workspace: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: rootId, thing }, READ_BOARD);
	const root = useWorkspace(rootId, NONE);
	const sessions = useSelection(AllSessions, { workspace: rootId });
	const projects = useSelection(AllProjects, { workspace: rootId });
	const inbox = useWaiting();
	const action = useAction();
	const links = useLinks();
	const model = useStartModel(rootId);
	const [tab, setTab] = useState<Tab>("inbox");
	const [backlog, setBacklog] = useState(false);
	const [launching, setLaunching] = useState<Issue>();
	const [outgoing, setOutgoing] = useState<Outgoing>();
	const [stopping, setStopping] = useState<SelectionRow>();
	const [rules, setRules] = useState<WorkspaceId>();
	const talk = useRef<HTMLInputElement>(null);

	const board: Board = hold.kind === "ready" ? hold.held.data.board : EMPTY;
	const write = hold.kind === "ready" ? hold.held.can.write : undefined;
	const make = root.kind === "ready" ? root.held.can.make : undefined;
	const all = sessions.kind === "ready" ? sessions.rows : [];
	const command = all.find((row) => row.row === board.coordinator);
	const tasks = all.filter((row) => row.row !== board.coordinator);
	const taskOf = new Map(board.tasks.map((task) => [task.session as string, task]));
	const projectOf = new Map(projects.kind === "ready" ? projects.rows.map((row) => [row.row as string, row.name]) : []);
	const issueOf = new Map(board.issues.map((issue) => [issue.id, issue]));

	const to = (workspace: string) => links.href({ kind: "workspace", workspace: workspace as WorkspaceId }, IN_CODING);
	const send = (row: SelectionRow, text: string) =>
		setOutgoing({ id: uuidv7(), session: row.row as SessionId, conversation: mainOf(row), text });

	const makeCommand = () =>
		action.run(async (ctx) => {
			if (make === undefined || write === undefined) throw new Error("You need Editor at Global to make the Command session.");
			if (model === undefined) throw new Error("No model to start a session with.");
			const { workspace } = await make.makeWorkspace({ kind: SessionWorkspace.name, name: "Command", input: { model } }, ctx);
			await write.setCoordinator({ session: sessionOf(workspace) }, ctx);
			setRules(workspace);
		});

	/** `said`: its section says its state already. */
	const taskRow = (row: SelectionRow, said = false): Row => {
		const task = taskOf.get(row.row);
		const state = stateOf(row, task);
		const issue = task?.issue === undefined ? undefined : issueOf.get(task.issue);
		return {
			key: row.row,
			dot: DOTS[state],
			title: row.name,
			end: [projectOf.get(row.parent), task?.issue],
			facts: [said ? undefined : LABELS[state], state === "failed" ? reasonOf(row) : task?.note, task?.pr && `PR #${task.pr.split("/").at(-1)}`, ago(row.touchedAt)],
			open: { label: "open", href: to(row.row) },
			reply: (text) => send(row, text),
			...(state === "working" ? { stop: () => setStopping(row) } : {}),
			...(task?.pr ? { pr: task.pr } : {}),
			...(issue ? { linear: issue.url } : {}),
		};
	};
	const issueRow = (issue: Issue): Row => {
		const session = tasks.find((row) => taskOf.get(row.row)?.issue === issue.id);
		if (session) return { ...taskRow(session), key: issue.id, title: issue.title, end: [issue.project, issue.id], linear: issue.url };
		return {
			key: issue.id,
			dot: "dim",
			title: issue.title,
			end: [issue.project, issue.id],
			facts: [PRIORITY[issue.priority ?? 0]],
			open: { label: "launch", run: () => setLaunching(issue) },
			linear: issue.url,
		};
	};

	const failed = tasks.filter((row) => stateOf(row, taskOf.get(row.row)) === "failed");
	const ready = tasks.filter((row) => ["stuck", "done"].includes(stateOf(row, taskOf.get(row.row))));
	const answers = tasks.filter((row) => stateOf(row, taskOf.get(row.row)) === "unread");
	const inboxSections: Section[] = [
		{
			title: "Waiting on you",
			rows: (inbox.rows ?? []).map((request) => ({
				key: request.request,
				dot: "red",
				title: request.description,
				end: [request.conversation ? all.find((row) => row.row === request.conversation?.session)?.name : undefined],
				facts: [request.why, ago(request.raisedAt)],
				open: { label: "answer", href: to(request.conversation?.session ?? request.workspace) },
			})),
		},
		{ title: "Failed", rows: failed.map((row) => taskRow(row, true)) },
		{ title: "Stuck or ready for review", rows: ready.map((row) => taskRow(row)) },
		{ title: "New answers", rows: answers.map((row) => taskRow(row, true)) },
	];
	const needsYou = inboxSections.reduce((sum, section) => sum + section.rows.length, 0);

	const byPriority = [...board.issues].sort((a, b) => (a.priority || 5) - (b.priority || 5) || a.id.localeCompare(b.id, undefined, { numeric: true }));
	const later = byPriority.filter((issue) => LATER.has(issue.stateType ?? ""));
	const states = [...new Set(byPriority.filter((issue) => !later.includes(issue)).map((issue) => issue.state))].sort(
		(a, b) => started(byPriority, b) - started(byPriority, a),
	);
	const issueSections: Section[] = [
		...states.map((state) => ({ title: state, rows: byPriority.filter((issue) => issue.state === state && !later.includes(issue)).map(issueRow) })),
		{ title: "Backlog", rows: backlog ? later.map(issueRow) : [] },
	];
	const taskSections: Section[] = GROUPS.map(({ title, states: of }) => ({
		title,
		rows: tasks.filter((row) => of.includes(stateOf(row, taskOf.get(row.row)))).map((row) => taskRow(row, of.length === 1)),
	}));

	const refresh = command && (() => send(command, REFRESH));
	const sections = tab === "inbox" ? inboxSections : tab === "issues" ? issueSections : taskSections;
	const loading = sessions.kind === "loading" || (tab === "inbox" && inbox.rows === undefined && inbox.error === undefined);
	const empty = loading
		? "Loading…"
		: tab === "inbox"
			? "Nothing needs you right now."
			: tab === "tasks"
				? "No sessions yet."
				: later.length > 0
					? undefined
					: board.refreshedAt > 0
						? "No open issues assigned to you."
						: command
							? "Your Linear issues show here once Command has read them."
							: "Make the Command session first. It reads your issues from Linear.";
	const error = action.error ?? inbox.error ?? (hold.kind === "failed" ? hold.error : sessions.kind === "failed" ? sessions.error : undefined);

	return (
		<div className={styles.page}>
			<div className={styles.column}>
				<h1 className={styles.hidden}>Command</h1>
				{command ? (
					<Talk field={talk} href={to(command.row)} onSend={(text) => send(command, text)} />
				) : (
					<div className={styles.talk}>
						<span className={styles.dim}>No Command session yet</span>
						<Button density="compact" pending={action.pending} disabled={sessions.kind !== "ready" || model === undefined} onClick={makeCommand}>
							Make the Command session
						</Button>
					</div>
				)}
				{outgoing && <Sender key={outgoing.id} message={outgoing} onDone={() => setOutgoing(undefined)} />}
				{stopping && <Stopper key={stopping.row} session={stopping.row as SessionId} conversation={mainOf(stopping)} onDone={() => setStopping(undefined)} />}
				{rules && <Rules workspace={rules} onDone={() => setRules(undefined)} />}
				{!rules && board.coordinator && <RulesCheck workspace={board.coordinator} />}
				<ErrorLine text={error} />
				<Tabs.Root value={tab} onValueChange={(next) => setTab(next as Tab)}>
					<div className={styles.bar}>
						<Tabs.List className={styles.tabs}>
							<Tabs.Tab value="inbox">Inbox<Count of={needsYou} /></Tabs.Tab>
							<Tabs.Tab value="issues">Issues<Count of={board.issues.length} /></Tabs.Tab>
							<Tabs.Tab value="tasks">Tasks<Count of={tasks.length} /></Tabs.Tab>
							<Tabs.Indicator />
						</Tabs.List>
						{tab === "issues" && refresh && (
							<span className={styles.fresh}>
								{board.refreshedAt > 0 && <span>Read {ago(board.refreshedAt)}</span>}
								<Button density="compact" hierarchy="tertiary" semantic="neutral" disabled={outgoing !== undefined} onClick={refresh}>Refresh</Button>
							</span>
						)}
					</div>
					<Tabs.Panel value={tab} className={styles.panel}>
						<List
							key={tab}
							sections={sections}
							empty={empty}
							onKey={(key) => {
								if (key === "1" || key === "2" || key === "3") setTab(TABS[Number(key) - 1]!);
								else if (key === "c" && command) talk.current?.focus();
								else if (key === "r" && tab === "issues" && refresh) refresh();
								else if (key === "b" && tab === "issues") setBacklog(!backlog);
								else return false;
								return true;
							}}
							keys={[
								...(command ? [["c", "tell Command"] as const] : []),
								...(tab === "issues" && refresh ? [["r", "refresh"] as const] : []),
								["1–3", "tabs"],
							]}
						>
							{tab === "issues" && later.length > 0 && (
								<Button density="compact" hierarchy="tertiary" semantic="neutral" onClick={() => setBacklog(!backlog)}>
									{backlog ? "Hide the backlog" : `Show ${later.length} in the backlog`}
								</Button>
							)}
							{tab === "tasks" && sessions.kind === "ready" && sessions.moreAfter && (
								<Button density="compact" hierarchy="tertiary" semantic="neutral" onClick={() => action.run((ctx) => sessions.more(ctx))}>Show more</Button>
							)}
						</List>
					</Tabs.Panel>
				</Tabs.Root>
			</div>
			{launching && <LaunchModal rootId={rootId} thing={thing} issue={launching} onClose={() => setLaunching(undefined)} />}
		</div>
	);
}

type State = "failed" | "working" | "stuck" | "done" | "unread" | "idle";

/** Where a session stands: what runs now first, then what its own report said, then whether you have read it. */
function stateOf(row: SelectionRow, task: Task | undefined): State {
	const mark = markOf(row);
	if (mark === "failed" || mark === "working") return mark;
	return task?.blocked ? "stuck" : task?.done ? "done" : mark;
}

const LABELS: Record<State, string> = {
	failed: "Failed",
	working: "Working",
	stuck: "Stuck",
	done: "Ready for review",
	unread: "New answer",
	idle: "Idle",
};
const DOTS: Record<State, Row["dot"]> = { failed: "red", working: "live", stuck: "red", done: "green", unread: "blue", idle: "dim" };
const GROUPS: readonly { readonly title: string; readonly states: readonly State[] }[] = [
	{ title: "Needs you", states: ["failed", "stuck"] },
	{ title: "Working", states: ["working"] },
	{ title: "Ready for review", states: ["done"] },
	{ title: "New answers", states: ["unread"] },
	{ title: "Idle", states: ["idle"] },
];
const PRIORITY = [undefined, "Urgent", "High", "Medium", "Low"];
const LATER = new Set(["backlog", "triage"]);
/** Whether `state` holds started work, which goes first. */
const started = (issues: readonly Issue[], state: string) =>
	Number(issues.some((issue) => issue.state === state && issue.stateType === "started"));

const mainOf = (row: SelectionRow): ConversationKey =>
	typeof row.summary?.main === "string" ? (row.summary.main as ConversationKey) : ROOT_MAIN;

function Count({ of }: { readonly of: number }) {
	return of > 0 ? <span className={styles.number}>{of}</span> : null;
}

/** The line to Command: Enter sends, Escape gives the list its keys back. */
function Talk({ field, href, onSend }: { readonly field: RefObject<HTMLInputElement | null>; readonly href: string; readonly onSend: (text: string) => void }) {
	const [text, setText] = useState("");
	return (
		<form
			className={styles.talk}
			onSubmit={(event) => {
				event.preventDefault();
				if (text.trim() === "") return;
				onSend(text.trim());
				setText("");
			}}
		>
			<Input
				ref={field}
				aria-label="Tell Command"
				placeholder="Tell Command what you need…"
				value={text}
				onValueChange={setText}
				onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
			/>
			{text.trim() === "" ? (
				<ButtonLink hierarchy="tertiary" semantic="neutral" href={href}>Open chat</ButtonLink>
			) : (
				<Button type="submit">Send</Button>
			)}
		</form>
	);
}

type Waiting = Static<typeof RequestInboxPage>["rows"];

/** The requests waiting on you, read again each time the inbox says it changed. */
function useWaiting(): { readonly rows: Waiting | undefined; readonly error: string | undefined } {
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [rows, setRows] = useState<Waiting>();
	const [error, setError] = useState<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision` is the reason to read again
	useEffect(() => {
		if (held === undefined) return;
		let live = true;
		void overlap((ctx) => held.plain.actionablePage({ limit: 50 }, ctx)).then((result) => {
			if (!live) return;
			setError(result.kind === "failed" ? result.error : undefined);
			if (result.kind === "done") setRows(result.value.rows);
		});
		return () => {
			live = false;
		};
	}, [held, revision, overlap]);
	return { rows, error: error ?? (hold.kind === "failed" ? hold.error : undefined) };
}

/** Gives the new Command session its rules as instructions, which stay in its prompt through compaction. */
function Rules({ workspace, onDone }: { readonly workspace: WorkspaceId; readonly onDone: () => void }) {
	const hold = useWorkspace(workspace, NONE);
	const make = hold.kind === "ready" ? hold.held.can.make : undefined;
	const action = useAction();
	const started = useRef(false);
	useEffect(() => {
		if (make === undefined || started.current) return;
		started.current = true;
		void action
			.run((ctx) => make.makeThing({ kind: InstructionsKind.name, name: RULES_NAME, input: { text: COORDINATOR_RULES } }, ctx))
			.then((result) => result.kind === "done" && onDone());
	}, [make, action, onDone]);
	return <ErrorLine text={action.error && `The Command session was made without its rules: ${action.error}`} />;
}

function Stopper({ session, conversation, onDone }: { readonly session: SessionId; readonly conversation: ConversationKey; readonly onDone: () => void }) {
	const hold = useHeld(AgentConversation, { session, conversation }, NONE);
	const stop = hold.kind === "ready" ? hold.held.can.stop : undefined;
	const action = useAction();
	const started = useRef(false);
	useEffect(() => {
		if (stop === undefined || started.current) return;
		started.current = true;
		void action.run((ctx) => stop.abort(ctx)).then((result) => result.kind === "done" && onDone());
	}, [stop, action, onDone]);
	return <ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />;
}

/** Command's rules as this version has them: offered when the session's differ (a person's own edits are theirs to keep). */
function RulesCheck({ workspace }: { readonly workspace: WorkspaceId }) {
	const things = useThings(workspace, { kind: InstructionsKind, from: "here" });
	if (things.kind !== "ready") return null;
	const row = things.rows.find((each) => each.name === RULES_NAME);
	const thing = row && idOf(InstructionsKind, row);
	return thing ? <RulesText workspace={workspace} thing={thing} /> : <RulesMissing workspace={workspace} />;
}

function RulesMissing({ workspace }: { readonly workspace: WorkspaceId }) {
	const [making, setMaking] = useState(false);
	return making ? (
		<Rules workspace={workspace} onDone={() => setMaking(false)} />
	) : (
		<div className={styles.notice}>
			<span>Command has no rules yet.</span>
			<Button density="compact" hierarchy="secondary" onClick={() => setMaking(true)}>Add rules</Button>
		</div>
	);
}

function RulesText({ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: InstructionsId }) {
	const hold = useHeld(InstructionsKind.contract, { workspace, thing }, ["text"]);
	const action = useAction();
	if (hold.kind !== "ready" || hold.held.data.text === COORDINATOR_RULES) return null;
	const edit = hold.held.can.edit;
	return (
		<div className={styles.notice}>
			<span>New rules let Command launch tasks and follow them up. They replace the ones it has.</span>
			<Button density="compact" hierarchy="secondary" pending={action.pending} disabled={edit === undefined} onClick={() => edit && action.run((ctx) => edit.set({ text: COORDINATOR_RULES }, ctx))}>
				Update rules
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}
