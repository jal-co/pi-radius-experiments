// The Command app: Inbox (requests waiting on you, finished work to look at), Issues (Linear, with Launch) and Tasks
// (every session with its state). Session states and requests are Pi Roam's, read live; the board adds issues and PRs.

import { Button, ButtonLink, Heading, Input, Modal, Stack, Tabs, Text, TextArea } from "@earendil-works/elanor-react";
import {
	idOf,
	PI_WORKSPACE,
	RequestInbox,
	type RequestInboxPage,
	type SelectionRow,
	type SessionId,
	sessionOf,
	type Static,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine as BaseErrorLine, useAction, useHeld, useLinks, useSelection, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { markOf, SessionMark, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import { branchOf, COORDINATOR_RULES, issueBrief, REFRESH } from "./brief.ts";
import { AllProjects, AllSessions, type Board, BoardKind, type BoardId, EMPTY, type Issue, type Task } from "./contract.ts";

/** A refusal's words; nothing while there are none. */
function ErrorLine({ text }: { readonly text: string | undefined }) {
	return text ? <BaseErrorLine text={text} /> : null;
}

const NONE = [] as const;
const INFO = ["info"] as const;
const READ_BOARD = ["board"] as const;
/** Sessions open in the coding app, not in this one. */
const IN_CODING = { kind: "app", app: CodingApp } as const;

/** The model a session made at `place` starts with, as the start screen picks it; `undefined` until known or with none. */
function useStartModel(place: WorkspaceId) {
	const nearest = useNearestDefaults(place);
	const offered = useSessionModels(place, "new");
	if (nearest.kind !== "ready") return undefined;
	return nearest.defaults?.model ?? (offered.kind === "ready" ? firstOffered(offered.rows) : null) ?? undefined;
}

/** A message on its way into a session. */
type Outgoing = { readonly id: string; readonly session: SessionId; readonly conversation: ConversationKey; readonly text: string };

/** `PI_WORKSPACE` is an alias: lists and makes need the root's own id, which its info says. */
export function CommandAppView() {
	const hold = useWorkspace(PI_WORKSPACE, INFO);
	if (hold.kind === "failed") return <Page><ErrorLine text={hold.error} /></Page>;
	if (hold.kind === "unavailable") return <Page><Text>Command isn't available to you.</Text></Page>;
	if (hold.kind !== "ready") return <Page><Text>Loading…</Text></Page>;
	return <Boarded root={hold.held.data.info.workspace} />;
}

function Boarded({ root }: { readonly root: WorkspaceId }) {
	const things = useThings(root, { kind: BoardKind });
	const row = things.kind === "ready" ? things.rows[0] : undefined;
	if (things.kind === "failed") return <Page><ErrorLine text={things.error} /></Page>;
	if (things.kind === "loading") return <Page><Text>Loading…</Text></Page>;
	if (row === undefined) return <Page><Text>The Command board isn't available to you.</Text></Page>;
	const thing = idOf(BoardKind, row);
	return thing === undefined ? null : <Center rootId={root} thing={thing} />;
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
				<Heading level={1}>Command</Heading>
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
			{outgoing && <Sender key={outgoing.id} message={outgoing} onDone={() => setOutgoing(undefined)} />}
			<Tabs.Root defaultValue="inbox">
				<Tabs.List>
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
				<Launch
					rootId={rootId}
					issue={launching}
					board={board}
					onClose={() => setLaunching(undefined)}
					onLaunched={async (task, ctx) => {
						if (write === undefined) throw new Error("You need Editor at Global to put this on the board.");
						await write.launched(task, ctx);
					}}
				/>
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
			.run((ctx) => make.makeThing({ kind: InstructionsKind.name, name: "Command rules", input: { text: COORDINATOR_RULES } }, ctx))
			.then((result) => result.kind === "done" && onDone());
	}, [make, action, onDone]);
	return <ErrorLine text={action.error && `The Command session was made without its rules: ${action.error}`} />;
}

/** Sends one message as you, once its session's worker answers. Its id makes a retry safe. */
function Sender({ message, onDone }: { readonly message: Outgoing; readonly onDone: () => void }) {
	const hold = useHeld(AgentConversation, { session: message.session, conversation: message.conversation }, NONE);
	const sender = hold.kind === "ready" ? hold.held.can.send : undefined;
	const action = useAction();
	const started = useRef(false);
	useEffect(() => {
		if (sender === undefined || started.current) return;
		started.current = true;
		void action
			.run((ctx) => sender.submit({ parts: [message.text], whenBusy: "followUp", requestId: message.id }, ctx))
			.then((result) => result.kind === "done" && onDone());
	}, [sender, action, message, onDone]);
	const error = action.error ?? (hold.kind === "failed" ? hold.error : undefined);
	return error ? <ErrorLine text={`Not sent: ${error}`} /> : <Text className={styles.meta}>Sending…</Text>;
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
				<SessionMark status={status} /> {task?.done && status === "idle" ? "Ready for review" : STATUS[status]}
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

/** Launch: which machine and folder, the brief to read over, then a session in the repository's project. */
function Launch({
	rootId,
	issue,
	board,
	onClose,
	onLaunched,
}: {
	readonly rootId: WorkspaceId;
	readonly issue: Issue;
	readonly board: Board;
	readonly onClose: () => void;
	readonly onLaunched: (task: Task, ctx: Parameters<Parameters<ReturnType<typeof useAction>["run"]>[0]>[0]) => Promise<void>;
}) {
	const machines = useThings(rootId, { kind: Machine });
	const projects = useSelection(AllProjects, { workspace: rootId });
	const root = useWorkspace(rootId, NONE);
	const action = useAction();
	const links = useLinks();
	// The folder last used for this team; the machine is asked every time.
	const last = board.tasks.findLast((task) => task.team !== undefined && task.team === issue.team);
	const [machine, setMachine] = useState<string>();
	const [folder, setFolder] = useState(last?.folder ?? "");
	const [brief, setBrief] = useState(() => issueBrief(issue));
	const [made, setMade] = useState<WorkspaceId>();
	const [project, setProject] = useState<WorkspaceId>();
	const [message, setMessage] = useState<Outgoing>();
	const path = folder.trim().replace(/\/+$/, "");
	const ready = machine !== undefined && /^(\/|~\/)./.test(path) && brief.trim() !== "" && projects.kind === "ready";
	const makeAtRoot = root.kind === "ready" ? root.held.can.make : undefined;

	const launch = () =>
		action.run(async (ctx) => {
			if (projects.kind !== "ready" || machine === undefined) return;
			const name = path.split("/").at(-1)!;
			const found = projects.rows.find((row) => row.name === name);
			if (found) return setProject(found.row as WorkspaceId);
			if (makeAtRoot === undefined) throw new Error("You need Editor at Global to make a project.");
			const { workspace } = await makeAtRoot.makeWorkspace(
				{ kind: Project.name, name, input: { folder: path, machine: machine as MachineId } },
				ctx,
			);
			setProject(workspace);
		});

	return (
		<Modal.Root open onOpenChange={(open) => !open && !message && onClose()}>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup>
						<Modal.Title>Launch {issue.id}</Modal.Title>
						<Modal.Body>
							<Stack align="stretch" gap="medium">
								<Text>{issue.title}</Text>
								<div className={styles.machines} role="radiogroup" aria-label="Machine">
									{machines.kind === "ready" &&
										machines.rows.map((row) => (
											<label key={row.thing} className={styles.machine} data-on={machine === row.thing || undefined}>
												<input type="radio" name="machine" checked={machine === row.thing} disabled={project !== undefined} onChange={() => setMachine(row.thing)} />
												{row.name}
											</label>
										))}
								</div>
								<label className={styles.field}>
									Repository folder on that machine
									<Input value={folder} onValueChange={setFolder} placeholder="/home/justin/dev/platform" disabled={project !== undefined} />
								</label>
								<label className={styles.field}>
									Brief · branch {branchOf(issue)}
									<TextArea rows={10} value={brief} onValueChange={setBrief} disabled={project !== undefined} />
								</label>
								<ErrorLine text={action.error} />
								{project && made === undefined && machine && (
									<MakeSession
										project={project}
										name={`${issue.id} ${issue.title}`.slice(0, 120)}
										machine={machine as MachineId}
										folder={path}
										onMade={async (workspace, ctx) => {
											const session = sessionOf(workspace);
											setMade(workspace);
											setMessage({ id: uuidv7(), session, conversation: ROOT_MAIN, text: brief });
											await onLaunched({ session, issue: issue.id, machine, folder: path, ...(issue.team ? { team: issue.team } : {}) }, ctx);
										}}
										onRetry={() => setProject(undefined)}
									/>
								)}
								{message && (
									<Sender
										key={message.id}
										message={message}
										onDone={() => {
											onClose();
											if (made) links.open({ kind: "workspace", workspace: made }, IN_CODING);
										}}
									/>
								)}
							</Stack>
						</Modal.Body>
						<Modal.Actions>
							<Button hierarchy="tertiary" semantic="neutral" onClick={onClose}>{made ? "Close" : "Cancel"}</Button>
							<Button disabled={!ready || project !== undefined} pending={action.pending || (project !== undefined && made === undefined)} onClick={launch}>Launch</Button>
						</Modal.Actions>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

/** Makes the task's session in its project once the project is held; one try, its refusal shown with a way back. */
function MakeSession({
	project,
	name,
	machine,
	folder,
	onMade,
	onRetry,
}: {
	readonly project: WorkspaceId;
	readonly name: string;
	readonly machine: MachineId;
	readonly folder: string;
	readonly onMade: (workspace: WorkspaceId, ctx: Parameters<Parameters<ReturnType<typeof useAction>["run"]>[0]>[0]) => Promise<void>;
	readonly onRetry: () => void;
}) {
	const hold = useWorkspace(project, NONE);
	const make = hold.kind === "ready" ? hold.held.can.make : undefined;
	const model = useStartModel(project);
	const action = useAction();
	const started = useRef(false);
	useEffect(() => {
		if (make === undefined || model === undefined || started.current) return;
		started.current = true;
		void action.run(async (ctx) => {
			const { workspace } = await make.makeWorkspace(
				{ kind: SessionWorkspace.name, name, input: { model, location: { kind: "folder", location: { machine, folder } } } },
				ctx,
			);
			await onMade(workspace, ctx);
		});
	}, [make, model, action, name, machine, folder, onMade]);
	const error = action.error ?? (hold.kind === "failed" ? hold.error : undefined);
	return error ? (
		<Stack align="start" gap="small">
			<ErrorLine text={error} />
			<Button density="compact" hierarchy="secondary" onClick={onRetry}>Change it</Button>
		</Stack>
	) : null;
}
