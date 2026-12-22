// The Command view, after rex-linear: one line to talk to Command, then a dense list a tab: Inbox (what needs you) and
// Issues (Linear, with Launch). The sessions themselves are in the sidebar, by repository (the Threads plugin). A row is a status
// dot, its title, its repository and id at the end, and a dim line of facts; keys act on the selected row, and the
// legend at the foot says which. Session states and requests are Pi Roam's, read live; the board adds issues, notes, PRs.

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
import { reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { COORDINATOR_RULES, REFRESH } from "./brief.ts";
import { AllSessions, type Board, BoardKind, type BoardId, EMPTY, type Issue, SCREEN, type Task } from "./contract.ts";
import { Alert, AlertAction, AlertDescription, Badge, Button, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, Kbd, Tabs, TabsContent, TabsList, TabsTrigger } from "./kit/kit.js";
import { Busy, ErrorLine, IN_CODING, LaunchModal, type Outgoing, Sender, useStartModel } from "./launch.tsx";
import { ago, List, type Row, type Section } from "./list.tsx";
import { type State, stateOf } from "./state.ts";

const NONE = [] as const;
const RULES_NAME = "Command rules";
const READ_BOARD = ["board"] as const;
const TABS = ["inbox", "issues"] as const;
type Tab = (typeof TABS)[number];

/** The board's view: `workspace` the root it lives in, by its own id. */
export function Command({ workspace: rootId, thing }: { readonly workspace: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: rootId, thing }, READ_BOARD);
	const root = useWorkspace(rootId, NONE);
	const sessions = useSelection(AllSessions, { workspace: rootId, ...SCREEN });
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
	const issueOf = new Map(board.issues.map((issue) => [issue.id, issue]));

	const to = (workspace: string) => links.href({ kind: "workspace", workspace: workspace as WorkspaceId }, IN_CODING);
	const send = (row: SelectionRow, text: string) =>
		setOutgoing({ id: uuidv7(), session: row.row as SessionId, conversation: mainOf(row), text });

	const makeCommand = () =>
		action.run(async (ctx) => {
			if (make === undefined || write === undefined) throw new Error("You need Editor at Global to make the coordinator.");
			if (model === undefined) throw new Error("No model to start a session with.");
			const { workspace } = await make.makeWorkspace({ kind: SessionWorkspace.name, name: "Coordinator", input: { model } }, ctx);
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
			end: [repoOf(task?.folder), task?.issue],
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
	const refresh = command && (() => send(command, REFRESH));
	const sections = tab === "inbox" ? inboxSections : issueSections;
	const loading = sessions.kind === "loading" || (tab === "inbox" && inbox.rows === undefined && inbox.error === undefined);
	const empty = loading
		? "Loading…"
		: tab === "inbox"
			? "Nothing needs you right now."
			: later.length > 0
				? undefined
				: board.refreshedAt > 0
					? "No open issues assigned to you."
					: command
						? "Your Linear issues show here once the coordinator has read them."
						: "Make the coordinator first. It reads your issues from Linear.";
	const error = action.error ?? inbox.error ?? (hold.kind === "failed" ? hold.error : sessions.kind === "failed" ? sessions.error : undefined);

	return (
		<div data-ui="command" style={{ display: "contents" }}>
			<div className="flex min-h-full">
			<div className="@container mx-auto flex w-full max-w-5xl flex-col gap-3 font-sans text-sm text-foreground">
				<h1 className="sr-only">Board</h1>
				{command ? (
					<Talk field={talk} href={to(command.row)} onSend={(text) => send(command, text)} />
				) : (
					<div className="flex min-h-10 items-center gap-3">
						<span className="flex-1 text-muted-foreground">No coordinator yet</span>
						<Button disabled={action.pending || sessions.kind !== "ready" || model === undefined} onClick={makeCommand}>
							{action.pending && <Busy />}
							Make the coordinator
						</Button>
					</div>
				)}
				{outgoing && <Sender key={outgoing.id} message={outgoing} onDone={() => setOutgoing(undefined)} />}
				{stopping && <Stopper key={stopping.row} session={stopping.row as SessionId} conversation={mainOf(stopping)} onDone={() => setStopping(undefined)} />}
				{rules && <Rules workspace={rules} onDone={() => setRules(undefined)} />}
				{!rules && board.coordinator && <RulesCheck workspace={board.coordinator} />}
				<ErrorLine text={error} />
				<Tabs value={tab} onValueChange={(next: string) => setTab(next as Tab)} className="flex-1">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<TabsList>
							<TabsTrigger value="inbox" className="px-3">Inbox<Count of={needsYou} /></TabsTrigger>
							<TabsTrigger value="issues" className="px-3">Issues<Count of={board.issues.length} /></TabsTrigger>
						</TabsList>
						{tab === "issues" && refresh && (
							<span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground @xl:w-auto">
								{board.refreshedAt > 0 && <span>Read {ago(board.refreshedAt)}</span>}
								<Button size="sm" variant="ghost" disabled={outgoing !== undefined} onClick={refresh}>Refresh</Button>
							</span>
						)}
					</div>
					<TabsContent value={tab} className="flex flex-col">
						<List
							key={tab}
							sections={sections}
							empty={empty}
							onKey={(key) => {
								if (key === "1" || key === "2") setTab(TABS[Number(key) - 1]!);
								else if (key === "c" && command) talk.current?.focus();
								else if (key === "r" && tab === "issues" && refresh) refresh();
								else if (key === "b" && tab === "issues") setBacklog(!backlog);
								else return false;
								return true;
							}}
							keys={[
								...(command ? [["c", "tell coordinator"] as const] : []),
								...(tab === "issues" && refresh ? [["r", "refresh"] as const] : []),
								["1 2", "tabs"],
							]}
						>
							{tab === "issues" && later.length > 0 && (
								<Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setBacklog(!backlog)}>
									{backlog ? "Hide the backlog" : `Show ${later.length} in the backlog`}
								</Button>
							)}
						</List>
					</TabsContent>
				</Tabs>
			</div>
			</div>
			{launching && <LaunchModal rootId={rootId} thing={thing} issue={launching} onClose={() => setLaunching(undefined)} />}
		</div>
	);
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
const PRIORITY = [undefined, "Urgent", "High", "Medium", "Low"];
const LATER = new Set(["backlog", "triage"]);
/** Whether `state` holds started work, which goes first. */
const started = (issues: readonly Issue[], state: string) =>
	Number(issues.some((issue) => issue.state === state && issue.stateType === "started"));

const mainOf = (row: SelectionRow): ConversationKey =>
	typeof row.summary?.main === "string" ? (row.summary.main as ConversationKey) : ROOT_MAIN;

/** The folder's own name: a launched task's repository. */
const repoOf = (folder: string | undefined) => folder?.replace(/\/+$/, "").split("/").at(-1);

function Count({ of }: { readonly of: number }) {
	return of > 0 ? <Badge variant="secondary" className="tabular-nums">{of}</Badge> : null;
}

/** The line to Command: Enter sends, Escape gives the list its keys back. */
function Talk({ field, href, onSend }: { readonly field: RefObject<HTMLInputElement | null>; readonly href: string; readonly onSend: (text: string) => void }) {
	const [text, setText] = useState("");
	return (
		<form
			className={CLEAR_CORNER}
			onSubmit={(event) => {
				event.preventDefault();
				if (text.trim() === "") return;
				onSend(text.trim());
				setText("");
			}}
		>
			<InputGroup className="h-10">
				<InputGroupInput
					ref={field}
					aria-label="Tell the coordinator"
					placeholder="Tell the coordinator what you need…"
					value={text}
					onChange={(event) => setText(event.target.value)}
					onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
				/>
				<InputGroupAddon align="inline-end">
					{text.trim() === "" ? (
						<Button asChild size="sm" variant="ghost"><a href={href}>Open chat</a></Button>
					) : (
						<InputGroupButton type="submit" size="sm" variant="default">Send<Kbd className="bg-primary-foreground/20 text-primary-foreground">⏎</Kbd></InputGroupButton>
					)}
				</InputGroupAddon>
			</InputGroup>
		</form>
	);
}

/** A foldable's status cluster (clock, battery) hangs from the top corner past the title bar, whose area ends before it:
 * the row under the bar keeps that same gap. By touch only: a desktop's window buttons stay in the bar. */
const CLEAR_CORNER = "pointer-coarse:me-[max(0px,calc(100vw-var(--titlebar-area-x,0px)-var(--titlebar-area-width,100vw)-8px))]";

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
	return <ErrorLine text={action.error && `The coordinator was made without its rules: ${action.error}`} />;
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
		<Notice text="The coordinator has no rules yet.">
			<Button size="xs" variant="outline" onClick={() => setMaking(true)}>Add rules</Button>
		</Notice>
	);
}

function RulesText({ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: InstructionsId }) {
	const hold = useHeld(InstructionsKind.contract, { workspace, thing }, ["text"]);
	const action = useAction();
	if (hold.kind !== "ready" || hold.held.data.text === COORDINATOR_RULES) return null;
	const edit = hold.held.can.edit;
	return (
		<>
			<Notice text="New rules let the coordinator launch tasks and follow them up. They replace the ones it has.">
				<Button size="xs" variant="outline" disabled={action.pending || edit === undefined} onClick={() => edit && action.run((ctx) => edit.set({ text: COORDINATOR_RULES }, ctx))}>
					{action.pending && <Busy />}
					Update rules
				</Button>
			</Notice>
			<ErrorLine text={action.error} />
		</>
	);
}

function Notice({ text, children }: { readonly text: string; readonly children: ReactNode }) {
	return (
		<Alert className="flex flex-wrap items-center justify-between gap-2 has-data-[slot=alert-action]:pr-2.5">
			<AlertDescription className="min-w-0 flex-1 basis-60">{text}</AlertDescription>
			<AlertAction className="static">{children}</AlertAction>
		</Alert>
	);
}
