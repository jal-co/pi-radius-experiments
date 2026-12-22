// Launching a task, from an issue (a modal) or from the Command session's dispatch (its card): the machine and folder,
// the brief to read over, then the repository's project (made when there is none), the session in it, its place on the
// board, and the brief sent. All as the person who pressed Launch. Every step is one try whose refusal shows, and a
// dispatch launched halfway (the page closed) is finished, never launched twice.

import { Button, ButtonLink, Input, Modal, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import {
	idOf,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	type Static,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine as BaseErrorLine,
	type RequestFormProps,
	useAction,
	useHeld,
	useLinks,
	useSelection,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import { branchOf, issueBrief } from "./brief.ts";
import { AllProjects, type Board, type BoardId, BoardKind, type Dispatch, type Issue, type Task } from "./contract.ts";

const NONE = [] as const;
const READ_BOARD = ["board"] as const;
/** Sessions open in the coding app. */
export const IN_CODING = { kind: "app", app: CodingApp } as const;

/** A refusal's words; nothing while there are none. */
export function ErrorLine({ text }: { readonly text: string | undefined }) {
	return text ? <BaseErrorLine text={text} /> : null;
}

/** The model a session made at `place` starts with, as the start screen picks it; `undefined` until known or with none. */
export function useStartModel(place: WorkspaceId) {
	const nearest = useNearestDefaults(place);
	const offered = useSessionModels(place, "new");
	if (nearest.kind !== "ready") return undefined;
	return nearest.defaults?.model ?? (offered.kind === "ready" ? firstOffered(offered.rows) : null) ?? undefined;
}

/** A message on its way into a session. */
export type Outgoing = { readonly id: string; readonly session: SessionId; readonly conversation: ConversationKey; readonly text: string };

/** Sends one message as you, once its session's worker answers. Its id makes a retry safe. */
export function Sender({ message, onDone }: { readonly message: Outgoing; readonly onDone: () => void }) {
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

/** What to launch. */
type Draft = {
	readonly title: string;
	readonly branch: string;
	readonly brief: string;
	readonly issue?: string;
	readonly team?: string;
	/** A machine's name or id, and a folder, when already known. */
	readonly machine?: string;
	readonly folder?: string;
	readonly request?: string;
};

/** A dispatch's edits while its card is redrawn (a foldable opened, a scroll away and back): kept until it launches. */
type Edits = { readonly machine?: string; readonly folder?: string; readonly brief?: string };
const EDITS = new Map<string, Edits>();

function LaunchForm({
	rootId,
	thing,
	draft,
	rows,
	cancel,
	onCancel,
	onLaunched,
}: {
	readonly rootId: WorkspaceId;
	readonly thing: BoardId;
	readonly draft: Draft;
	readonly rows: number;
	readonly cancel: string;
	readonly onCancel: () => void;
	readonly onLaunched: (session: SessionId) => void;
}) {
	const hold = useHeld(BoardKind.contract, { workspace: rootId, thing }, READ_BOARD);
	const board: Board | undefined = hold.kind === "ready" ? hold.held.data.board : undefined;
	const write = hold.kind === "ready" ? hold.held.can.write : undefined;
	const machines = useThings(rootId, { kind: Machine });
	const projects = useSelection(AllProjects, { workspace: rootId });
	const root = useWorkspace(rootId, NONE);
	const action = useAction();
	const [edits, setEdits] = useState<Edits>(() => EDITS.get(draft.request ?? "") ?? {});
	const edit = (next: Edits) => {
		const all = { ...edits, ...next };
		setEdits(all);
		if (draft.request !== undefined) EDITS.set(draft.request, all);
	};
	const brief = edits.brief ?? draft.brief;
	const [project, setProject] = useState<WorkspaceId>();
	const [made, setMade] = useState<SessionId>();
	const [message, setMessage] = useState<Outgoing>();
	// This dispatch's session, launched before (the page closed before its answer went): finished, not made again.
	const before = draft.request === undefined ? undefined : board?.tasks.find((task) => task.request === draft.request);
	const last = board?.tasks.findLast((task) => task.team !== undefined && task.team === draft.team);
	const known = machines.kind === "ready" ? machines.rows : [];
	const asked = draft.machine?.toLowerCase();
	const machine = edits.machine ?? known.find((row) => row.thing === draft.machine || row.name.toLowerCase() === asked)?.thing;
	const folder = edits.folder ?? draft.folder ?? last?.folder ?? "";
	const path = folder.trim().replace(/\/+$/, "");
	const started = project !== undefined || made !== undefined;
	const makeAtRoot = root.kind === "ready" ? root.held.can.make : undefined;
	const ready =
		write !== undefined && machine !== undefined && /^(\/|~\/)./.test(path) && brief.trim() !== "" && projects.kind === "ready";

	const send = (session: SessionId) =>
		// A dispatch's brief goes under the dispatch's id, so finishing it sends it once.
		setMessage({ id: draft.request ? `command-launch:${draft.request}` : uuidv7(), session, conversation: ROOT_MAIN, text: brief });
	const record = (session: SessionId) => {
		setMade(session);
		const task: Task = {
			session,
			title: draft.title.slice(0, 200),
			folder: path,
			...(machine === undefined ? {} : { machine }),
			...(draft.issue === undefined ? {} : { issue: draft.issue }),
			...(draft.team === undefined ? {} : { team: draft.team }),
			...(draft.request === undefined ? {} : { request: draft.request }),
		};
		void action
			.overlap(async (ctx) => {
				if (write === undefined) throw new Error("You need Editor at Global to put this on the board.");
				await write.launched(task, ctx);
			})
			.then((result) => result.kind === "done" && send(session));
	};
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
	const sending = message && <Sender key={message.id} message={message} onDone={() => {
				if (draft.request !== undefined) EDITS.delete(draft.request);
				onLaunched(message.session);
			}} />;

	if (before && !started)
		return (
			<Stack align="stretch" gap="small">
				<Text>Its session was made, but the launch didn't finish.</Text>
				{sending ?? (
					<div className={styles.foot}>
						<Button onClick={() => send(before.session)}>Finish launching</Button>
					</div>
				)}
			</Stack>
		);
	return (
		<Stack align="stretch" gap="medium">
			<div className={styles.machines} role="radiogroup" aria-label="Machine">
				{known.map((row) => (
					<label key={row.thing} className={styles.machine} data-on={machine === row.thing || undefined}>
						<input type="radio" name={`machine-${draft.request ?? "issue"}`} checked={machine === row.thing} disabled={started} onChange={() => edit({ machine: row.thing })} />
						{row.name}
					</label>
				))}
			</div>
			<label className={styles.field}>
				Repository folder on that machine
				<Input value={folder} onValueChange={(next) => edit({ folder: next })} placeholder="/home/justin/dev/platform" disabled={started} />
			</label>
			<label className={styles.field}>
				Brief · branch {draft.branch}
				<TextArea rows={rows} value={brief} onValueChange={(next) => edit({ brief: next })} disabled={started} />
			</label>
			<ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />
			{project && made === undefined && machine && (
				<MakeSession
					project={project}
					name={draft.title.slice(0, 120)}
					machine={machine as MachineId}
					folder={path}
					onMade={(workspace) => record(sessionOf(workspace))}
					onRetry={() => setProject(undefined)}
				/>
			)}
			{sending}
			<div className={styles.foot}>
				<Button hierarchy="tertiary" semantic="neutral" disabled={started && action.error === undefined} onClick={onCancel}>{cancel}</Button>
				{made && !message && action.error ? (
					<Button onClick={() => record(made)}>Try again</Button>
				) : (
					<Button disabled={!ready || started} pending={action.pending || started} onClick={launch}>Launch</Button>
				)}
			</div>
		</Stack>
	);
}

/** An issue's Launch. */
export function LaunchModal({
	rootId,
	thing,
	issue,
	onClose,
}: {
	readonly rootId: WorkspaceId;
	readonly thing: BoardId;
	readonly issue: Issue;
	readonly onClose: () => void;
}) {
	const links = useLinks();
	const [draft] = useState<Draft>(() => ({
		title: `${issue.id} ${issue.title}`,
		branch: branchOf(issue),
		brief: issueBrief(issue),
		issue: issue.id,
		...(issue.team === undefined ? {} : { team: issue.team }),
	}));
	return (
		<Modal.Root open onOpenChange={(open) => !open && onClose()}>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup className={styles.launch}>
						<Modal.Title>Launch {issue.id}</Modal.Title>
						<Modal.Body>
							<Stack align="stretch" gap="medium">
								<Text>{issue.title}</Text>
								<LaunchForm
									rootId={rootId}
									thing={thing}
									draft={draft}
									rows={10}
									cancel="Cancel"
									onCancel={onClose}
									onLaunched={(session) => {
										onClose();
										links.open({ kind: "workspace", workspace: session }, IN_CODING);
									}}
								/>
							</Stack>
						</Modal.Body>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

type DispatchProps = RequestFormProps<Static<typeof Dispatch.input>, Static<typeof Dispatch.answer>>;

/** A dispatch's card: Launch in place; once launched, the way to its session. */
export function DispatchForm(props: DispatchProps) {
	const { request, input, compact, status, mine, canAnswer, refreshing, answer, decline, failed } = props;
	const links = useLinks();
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	if (!refreshing && status === "resolved" && mine)
		return (
			<div>
				<ButtonLink density="compact" hierarchy="secondary" href={links.href({ kind: "workspace", workspace: mine.session }, IN_CODING)}>
					Open the session
				</ButtonLink>
			</div>
		);
	// Launching makes a project and a session, which refreshes the request: the form stays through it, its launch with it.
	if (!(canAnswer || refreshing) || root === undefined) return null;
	return (
		<>
			<ErrorLine text={failed ? "Launched, but Command wasn't told. Press Finish launching." : undefined} />
			<OnBoard
				root={root}
				draft={{ ...input, request }}
				rows={compact ? 6 : 12}
				onCancel={() => void decline()}
				onLaunched={(session) => void answer({ session })}
			/>
		</>
	);
}

/** `LaunchForm` on the Pi's one board, found from its root. */
function OnBoard({ root, ...form }: { readonly root: WorkspaceId } & Pick<Parameters<typeof LaunchForm>[0], "draft" | "rows" | "onCancel" | "onLaunched">) {
	const boards = useThings(root, { kind: BoardKind });
	const row = boards.kind === "ready" ? boards.rows[0] : undefined;
	const thing = row && idOf(BoardKind, row);
	return thing ? <LaunchForm rootId={root} thing={thing} cancel="Not now" {...form} /> : null;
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
	readonly onMade: (workspace: WorkspaceId) => void;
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
		void action
			.run((ctx) =>
				make.makeWorkspace(
					{ kind: SessionWorkspace.name, name, input: { model, location: { kind: "folder", location: { machine, folder } } } },
					ctx,
				),
			)
			.then((result) => result.kind === "done" && onMade(result.value.workspace));
	}, [make, model, action, name, machine, folder, onMade]);
	const error = action.error ?? (hold.kind === "failed" ? hold.error : undefined);
	return error ? (
		<Stack align="start" gap="small">
			<ErrorLine text={error} />
			<Button density="compact" hierarchy="secondary" onClick={onRetry}>Change it</Button>
		</Stack>
	) : null;
}
