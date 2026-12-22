// The Command view: Inbox (requests waiting on you, finished work to look at), Issues (Linear, with Launch) and Tasks
// (every session with its state). Session states and requests are Pi Roam's, read live; the board adds issues and PRs.

import { Button, ButtonLink, Heading, Input, Stack, Tabs, Text } from "@earendil-works/elanor-react";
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
import { markOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import { COORDINATOR_RULES, REFRESH } from "./brief.ts";
import { AllSessions, type Board, BoardKind, type BoardId, EMPTY, type Issue, type Task } from "./contract.ts";
import { ErrorLine, IN_CODING, LaunchModal, type Outgoing, Sender, useStartModel } from "./launch.tsx";

const NONE = [] as const;
const RULES_NAME = "Command rules";
const READ_BOARD = ["board"] as const;

/** The board's view: `workspace` the root it lives in, by its own id. */
export function Command({ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: BoardId }) {
	return <Center rootId={workspace} thing={thing} />;
}

function Page({ children }: { readonly children: ReactNode }) {
	return <div className={styles.page}><div className={styles.column}>{children}</div></div>;
}

function Center({ rootId, thing }: { readonly rootId: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: rootId, thing }, READ_BOARD);
	const root = useWorkspace(rootId, NONE);
	const sessions = useSelection(AllSessions, { workspace: rootId });
	const action = useAction();
	const links = useLinks();
	const model = useStartModel(rootId);
	const [launching, setLaunching] = useState<Issue>();
	const [outgoing, setOutgoing] = useState<Outgoing>();
	const board: Board = hold.kind === "ready" ? hold.held.data.board : EMPTY;
	const write = hold.kind === "ready" ? hold.held.can.write : undefined;
	const make = root.kind === "ready" ? root.held.can.make : undefined;
	const rows = sessions.kind === "ready" ? sessions.rows : [];
	const taskOf = new Map(board.tasks.map((task) => [task.session as string, task]));
	const command = rows.find((row) => row.row === board.coordinator);

	const send = (session: SessionId, text: string, conversation: ConversationKey = ROOT_MAIN) =>
		setOutgoing({ id: uuidv7(), session, conversation, text });

	const makeCommand = () =>
		action.run(async (ctx) => {
			if (make === undefined || write === undefined) throw new Error("You need Editor at Global to make the Command session.");
			if (model === undefined) throw new Error("No model to start a session with.");
			const { workspace } = await make.makeWorkspace({ kind: SessionWorkspace.name, name: "Command", input: { model } }, ctx);
			await write.setCoordinator({ session: sessionOf(workspace) }, ctx);
			setRules(workspace);
		});
	const [rules, setRules] = useState<WorkspaceId>();

	return (
		<Page>
			<header className={styles.head}>
				<Heading level={1} className={styles.heading}>Command</Heading>
				<span className={styles.grow} />
				{command === undefined ? (
					<Button hierarchy="secondary" semantic="neutral" pending={action.pending} disabled={sessions.kind !== "ready" || model === undefined} onClick={makeCommand}>
						Make the Command session
					</Button>
				) : (
					<ButtonLink hierarchy="secondary" semantic="neutral" href={links.href({ kind: "workspace", workspace: command.row as WorkspaceId }, IN_CODING)}>
						<SessionMark status={markOf(command)} /> Open Command
					</ButtonLink>
				)}
			</header>
			<ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />
			{rules && <Rules workspace={rules} onDone={() => setRules(undefined)} />}
			{!rules && board.coordinator && <RulesCheck workspace={board.coordinator} />}
			{outgoing && <Sender key={outgoing.id} message={outgoing} onDone={() => setOutgoing(undefined)} />}
			<Tabs.Root defaultValue="inbox">
				<Tabs.List className={styles.tabs}>
					<Tabs.Tab value="inbox">Inbox</Tabs.Tab>
					<Tabs.Tab value="issues">Issues</Tabs.Tab>
					<Tabs.Tab value="tasks">Tasks</Tabs.Tab>
					<Tabs.Indicator />
				</Tabs.List>
				<Tabs.Panel value="inbox" className={styles.panel}>
					<Inbox finished={rows.filter((row) => markOf(row) === "unread")} taskOf={taskOf} />
				</Tabs.Panel>
				<Tabs.Panel value="issues" className={styles.panel}>
					<Issues
						board={board}
						rows={rows}
						onLaunch={setLaunching}
						onRefresh={command === undefined ? undefined : () => send(command.row as SessionId, REFRESH, mainOf(command))}
					/>
				</Tabs.Panel>
				<Tabs.Panel value="tasks" className={styles.panel}>
					{sessions.kind === "failed" && <ErrorLine text={sessions.error} />}
					<div className={styles.cards}>
						{rows.filter((row) => row.row !== board.coordinator).map((row) => (
							<TaskCard key={row.row} row={row} task={taskOf.get(row.row)} onSend={(text) => send(row.row as SessionId, text, mainOf(row))} />
						))}
					</div>
					{sessions.kind === "ready" && sessions.moreAfter && (
						<Button hierarchy="tertiary" semantic="neutral" onClick={() => action.run((ctx) => sessions.more(ctx))}>Show more</Button>
					)}
				</Tabs.Panel>
			</Tabs.Root>
			{launching && (
				<LaunchModal rootId={rootId} thing={thing} issue={launching} onClose={() => setLaunching(undefined)} />
			)}
		</Page>
	);
}

const mainOf = (row: SelectionRow): ConversationKey =>
	typeof row.summary?.main === "string" ? (row.summary.main as ConversationKey) : ROOT_MAIN;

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

type Waiting = Static<typeof RequestInboxPage>["rows"];

function Inbox({ finished, taskOf }: { readonly finished: readonly SelectionRow[]; readonly taskOf: ReadonlyMap<string, Task> }) {
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const links = useLinks();
	const [waiting, setWaiting] = useState<Waiting>();
	const [error, setError] = useState<string>();
	// The inbox says only that it changed (`revision`): its page is read again each time.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision` is the reason to read again
	useEffect(() => {
		if (held === undefined) return;
		let live = true;
		void overlap((ctx) => held.plain.actionablePage({ limit: 50 }, ctx)).then((result) => {
			if (!live) return;
			setError(result.kind === "failed" ? result.error : undefined);
			if (result.kind === "done") setWaiting(result.value.rows);
		});
		return () => {
			live = false;
		};
	}, [held, revision, overlap]);
	const failed = error ?? (hold.kind === "failed" ? hold.error : undefined);
	return (
		<Stack align="stretch" gap="medium">
			<ErrorLine text={failed} />
			<h2 className={styles.group}>Waiting on you</h2>
			{waiting === undefined && !failed && <Text className={styles.meta}>Loading…</Text>}
			{waiting?.length === 0 && <Text className={styles.meta}>Nothing needs an answer.</Text>}
			<div className={styles.cards}>
				{waiting?.map((request) => (
					<a key={request.request} className={styles.card} href={links.href({ kind: "workspace", workspace: request.conversation?.session ?? request.workspace }, IN_CODING)}>
						<span className={styles.meta}>{request.place}</span>
						<span className={styles.title}>{request.description}</span>
						{request.why && <span className={styles.clamp}>{request.why}</span>}
					</a>
				))}
			</div>
			<h2 className={styles.group}>New answers</h2>
			{finished.length === 0 && <Text className={styles.meta}>You're caught up.</Text>}
			<div className={styles.cards}>
				{finished.map((row) => (
					<a key={row.row} className={styles.card} href={links.href({ kind: "workspace", workspace: row.row as WorkspaceId }, IN_CODING)}>
						<span className={styles.title}>{row.name}</span>
						<span className={styles.clamp}>{taskOf.get(row.row)?.note ?? "Answered since you last looked."}</span>
					</a>
				))}
			</div>
		</Stack>
	);
}

const PRIORITY = ["", "Urgent", "High", "Medium", "Low"];

function Issues({
	board,
	rows,
	onLaunch,
	onRefresh,
}: {
	readonly board: Board;
	readonly rows: readonly SelectionRow[];
	readonly onLaunch: (issue: Issue) => void;
	readonly onRefresh: (() => void) | undefined;
}) {
	const links = useLinks();
	const states = [...new Set(board.issues.map((issue) => issue.state))];
	return (
		<Stack align="stretch" gap="medium">
			<div className={styles.head}>
				<Text className={styles.meta}>
					{board.refreshedAt === 0 ? "Not read from Linear yet" : `Read from Linear ${new Date(board.refreshedAt).toLocaleString()}`}
				</Text>
				<span className={styles.grow} />
				<Button density="compact" hierarchy="secondary" semantic="neutral" disabled={onRefresh === undefined} onClick={onRefresh}>Refresh</Button>
			</div>
			{board.issues.length === 0 && (
				<Text className={styles.meta}>
					{onRefresh === undefined ? "Make the Command session first: it reads your issues from Linear." : "No issues yet. Refresh asks Command to read them."}
				</Text>
			)}
			{states.map((state) => (
				<section key={state}>
					<h2 className={styles.group}>{state}</h2>
					<div className={styles.cards}>
						{board.issues.filter((issue) => issue.state === state).map((issue) => {
							const session = rows.find((row) => board.tasks.some((task) => task.issue === issue.id && task.session === row.row));
							return (
								<article key={issue.id} className={styles.card}>
									<span className={styles.meta}>
										<a href={issue.url} target="_blank" rel="noreferrer">{issue.id}</a>
										{[PRIORITY[issue.priority ?? 0], issue.project].filter(Boolean).map((text) => ` · ${text}`)}
									</span>
									<span className={styles.title}>{issue.title}</span>
									<div className={styles.actions}>
										{session ? (
											<ButtonLink density="compact" hierarchy="secondary" semantic="neutral" href={links.href({ kind: "workspace", workspace: session.row as WorkspaceId }, IN_CODING)}>
												<SessionMark status={markOf(session)} /> Open session
											</ButtonLink>
										) : (
											<Button density="compact" onClick={() => onLaunch(issue)}>Launch</Button>
										)}
									</div>
								</article>
							);
						})}
					</div>
				</section>
			))}
		</Stack>
	);
}

const STATUS = { failed: "Failed", working: "Working", unread: "New answer", idle: "Idle" } as const;

function TaskCard({ row, task, onSend }: { readonly row: SelectionRow; readonly task: Task | undefined; readonly onSend: (text: string) => void }) {
	const links = useLinks();
	const status = markOf(row);
	const [text, setText] = useState<string>();
	const [stopping, setStopping] = useState(false);
	return (
		<article className={styles.card}>
			<span className={styles.meta}>
				<SessionMark status={status} /> {status === "working" ? STATUS.working : task?.blocked ? "Stuck" : task?.done ? "Ready for review" : STATUS[status]}
				{task?.issue && ` · ${task.issue}`}
			</span>
			<a className={styles.title} href={links.href({ kind: "workspace", workspace: row.row as WorkspaceId }, IN_CODING)}>{row.name}</a>
			{task?.note && <span className={styles.clamp}>{task.note}</span>}
			{text !== undefined && (
				<form
					className={styles.reply}
					onSubmit={(event) => {
						event.preventDefault();
						if (text.trim() === "") return;
						onSend(text.trim());
						setText(undefined);
					}}
				>
					<Input autoFocus aria-label={`Message ${row.name}`} placeholder="Message…" value={text} onValueChange={setText} />
					<Button density="compact" type="submit" disabled={text.trim() === ""}>Send</Button>
				</form>
			)}
			{stopping && <Stopper session={row.row as SessionId} conversation={mainOf(row)} onDone={() => setStopping(false)} />}
			<div className={styles.actions}>
				{task?.pr && <a className={styles.meta} href={task.pr} target="_blank" rel="noreferrer">PR #{task.pr.split("/").at(-1)}</a>}
				<span className={styles.grow} />
				{text === undefined && <Button density="compact" hierarchy="tertiary" semantic="neutral" onClick={() => setText("")}>Message</Button>}
				{status === "working" && (
					<Button density="compact" hierarchy="tertiary" semantic="negative" pending={stopping} onClick={() => setStopping(true)}>Stop</Button>
				)}
			</div>
		</article>
	);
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
			<Text>Command has no rules yet.</Text>
			<Button density="compact" hierarchy="secondary" onClick={() => setMaking(true)}>Add them</Button>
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
			<Text>Command's rules differ from this version's, which cover launching tasks, follow-ups and reports.</Text>
			<Button density="compact" pending={action.pending} disabled={edit === undefined} onClick={() => edit && action.run((ctx) => edit.set({ text: COORDINATOR_RULES }, ctx))}>
				Replace them
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}
