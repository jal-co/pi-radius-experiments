// Launching a task, from an issue (a modal) or from the Command session's dispatch (its card): the machine and folder,
// the brief to read over, then the repository's project (made when there is none), the session in it, its place on the
// board, and the brief sent. All as the person who pressed Launch. Every step is one try whose refusal shows, and a
// dispatch launched halfway (the page closed) is finished, never launched twice.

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
import { useEffect, useId, useRef, useState } from "react";
import { branchOf, issueBrief } from "./brief.ts";
import {
	Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Field, FieldGroup, FieldLabel, FieldTitle,
	Input, RadioGroup, RadioGroupItem, Spinner, Textarea,
} from "./kit/kit.js";
import { AllProjects, type Board, type BoardId, BoardKind, type Dispatch, type Issue, type Task } from "./contract.ts";

const NONE = [] as const;
const READ_BOARD = ["board"] as const;
/** Sessions open in the coding app. */
export const IN_CODING = { kind: "app", app: CodingApp } as const;

/** A refusal's words; nothing while there are none. */
export function ErrorLine({ text }: { readonly text: string | undefined }) {
	return text ? (
		<Alert variant="destructive">
			<AlertDescription>{text}</AlertDescription>
		</Alert>
	) : null;
}

/** A button's spinner while its press runs. */
export function Busy() {
	return <Spinner data-icon="inline-start" />;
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
	return error ? <ErrorLine text={`Not sent: ${error}`} /> : <p className="text-xs text-muted-foreground">Sending…</p>;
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
	const id = useId();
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
			<div className="flex flex-col gap-2">
				<p>Its session was made, but the launch didn't finish.</p>
				{sending ?? <Button className="self-end" onClick={() => send(before.session)}>Finish launching</Button>}
			</div>
		);
	return (
		<FieldGroup className="gap-4">
			<Field>
				<FieldTitle id={`${id}-machine`}>Machine</FieldTitle>
				<RadioGroup
					aria-labelledby={`${id}-machine`}
					className="grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
					value={machine ?? ""}
					disabled={started}
					onValueChange={(next: string) => edit({ machine: next })}
				>
					{known.map((row) => (
						<FieldLabel key={row.thing} htmlFor={`${id}-${row.thing}`}>
							<Field orientation="horizontal">
								<FieldTitle>{row.name}</FieldTitle>
								<RadioGroupItem id={`${id}-${row.thing}`} value={row.thing} />
							</Field>
						</FieldLabel>
					))}
				</RadioGroup>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-folder`}>Repository folder on that machine</FieldLabel>
				<Input id={`${id}-folder`} value={folder} onChange={(event) => edit({ folder: event.target.value })} placeholder="/home/justin/dev/platform" disabled={started} />
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-brief`}>Brief <span className="font-normal text-muted-foreground">branch {draft.branch}</span></FieldLabel>
				<Textarea id={`${id}-brief`} className="field-sizing-fixed resize-y" rows={rows} value={brief} onChange={(event) => edit({ brief: event.target.value })} disabled={started} />
			</Field>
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
			<div className="flex justify-end gap-2">
				<Button variant="ghost" disabled={started && action.error === undefined} onClick={onCancel}>{cancel}</Button>
				{made && !message && action.error ? (
					<Button onClick={() => record(made)}>Try again</Button>
				) : (
					<Button disabled={!ready || started || action.pending} onClick={launch}>
						{(action.pending || started) && <Busy />}
						Launch
					</Button>
				)}
			</div>
		</FieldGroup>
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
		<Dialog open onOpenChange={(open: boolean) => !open && onClose()}>
			<DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain font-sans sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Launch {issue.id}</DialogTitle>
					<DialogDescription>{issue.title}</DialogDescription>
				</DialogHeader>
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
			</DialogContent>
		</Dialog>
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
			<div data-ui="command">
				<Button asChild size="sm" variant="outline">
					<a href={links.href({ kind: "workspace", workspace: mine.session }, IN_CODING)}>Open the session</a>
				</Button>
			</div>
		);
	// Launching makes a project and a session, which refreshes the request: the form stays through it, its launch with it.
	if (!(canAnswer || refreshing) || root === undefined) return null;
	return (
		<div data-ui="command" style={{ display: "contents" }}>
			<div className="flex w-full flex-col gap-3 font-sans text-sm text-foreground">
			<ErrorLine text={failed ? "Launched, but Command wasn't told. Press Finish launching." : undefined} />
			<OnBoard
				root={root}
				draft={{ ...input, request }}
				rows={compact ? 6 : 12}
				onCancel={() => void decline()}
				onLaunched={(session) => void answer({ session })}
			/>
			</div>
		</div>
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
		<div className="flex flex-col items-start gap-2">
			<ErrorLine text={error} />
			<Button size="sm" variant="outline" onClick={onRetry}>Change it</Button>
		</div>
	) : null;
}
