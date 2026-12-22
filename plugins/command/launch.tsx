// Launching a task, from an issue (a modal) or from the Command session's dispatch (its card): the machine and folder,
// the brief to read over, then the task's worktree on that machine, the session in it, its place on the board, and the
// brief sent. All as the person who pressed Launch. Every step is one try whose refusal shows, and a
// dispatch launched halfway (the page closed) is finished, never launched twice.

import {
	type Context,
	idOf,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	type Static,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type RequestFormProps,
	useAction,
	useHeld,
	useLinks,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useId, useRef, useState } from "react";
import { branchOf, issueBrief, taskBrief } from "./brief.ts";
import {
	Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, ErrorLine, Field, FieldGroup, FieldLabel, FieldTitle,
	Input, RadioGroup, RadioGroupItem, Spinner, Textarea,
} from "./kit/kit.js";
import { type Board, type BoardId, BoardKind, type Checkout, type CheckoutStep, type Dispatch, type Issue, type Task } from "./contract.ts";

const NONE = [] as const;
const READ_BOARD = ["board"] as const;
/** Sessions open in the coding app. */
export const IN_CODING = { kind: "app", app: CodingApp } as const;

/** A refusal's words; nothing while there are none. */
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
export type Draft = {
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
	const action = useAction();
	const id = useId();
	const [edits, setEdits] = useState<Edits>(() => EDITS.get(draft.request ?? "") ?? {});
	const edit = (next: Edits) => {
		const all = { ...edits, ...next };
		setEdits(all);
		if (draft.request !== undefined) EDITS.set(draft.request, all);
	};
	const brief = edits.brief ?? draft.brief;
	const [making, setMaking] = useState(false);
	/** The worktree the session starts in, once there. */
	const [tree, setTree] = useState<Ready>();
	/** The worktree's steps stopped, saying why. */
	const [halted, setHalted] = useState(false);
	const [made, setMade] = useState<SessionId>();
	const [message, setMessage] = useState<Outgoing>();
	// This dispatch's session, launched before (the page closed before its answer went): finished, not made again.
	const before = draft.request === undefined ? undefined : board?.tasks.find((task) => task.request === draft.request);
	const known = machines.kind === "ready" ? machines.rows : [];
	const asked = draft.machine?.toLowerCase();
	const named = known.find((row) => row.thing === draft.machine || row.name.toLowerCase() === asked)?.thing;
	const team = draft.team;
	// The folder to try on machine `m`: the dispatch's on its own machine; the one this team's repository was launched
	// from there; the dispatch's; the config's, which is within the home and so the same on each.
	const tryOn = (m: string) =>
		(m === named && draft.folder ? draft.folder : undefined) ??
		(team === undefined
			? undefined
			: (board?.folders?.findLast((each) => each.team === team && each.machine === m)?.folder ??
				board?.tasks.findLast((task) => task.team === team && task.machine === m)?.folder)) ??
		draft.folder ??
		board?.folders?.find((each) => each.team === team && each.machine === undefined)?.folder ??
		"";
	// Each machine looked at, with what the person typed for the one picked: where the repository is, and the branch's
	// worktree. Nothing changes there.
	const typed = useSettled(edits.folder, 400);
	const looks = known.map((row) => ({
		machine: row.thing,
		folder: (row.thing === edits.machine && typed !== undefined ? typed : tryOn(row.thing)).trim().replace(/\/+$/, ""),
	}));
	const probes = useProbes(write, looks, draft.branch, team);
	const probeOf = (m: string | undefined): Probe | undefined => {
		const look = looks.find((each) => each.machine === m);
		return look === undefined ? undefined : probes.get(keyOf(look));
	};
	const has = (m: string) => {
		const probe = probeOf(m);
		return probe !== undefined && probe !== "looking" && (probe.kind === "ready" || probe.kind === "next");
	};
	// Unless the person picked one: the dispatch's machine; one with the branch's worktree; the one this team last
	// launched on, while its repository isn't known to be missing there; else the first with the repository.
	const lastUsed =
		team === undefined
			? undefined
			: ([...(board?.folders ?? [])].reverse().find((each) => each.team === team && each.machine !== undefined && known.some((row) => row.thing === each.machine))
					?.machine ?? board?.tasks.findLast((task) => task.team === team && known.some((row) => row.thing === task.machine))?.machine);
	// Looked at, or with no folder to look in.
	const settled = (m: string) => {
		const look = looks.find((each) => each.machine === m);
		return look === undefined || !/^(\/|~(\/|$))/.test(look.folder) || (probeOf(m) !== undefined && probeOf(m) !== "looking");
	};
	const reusable = known.find((row) => {
		const probe = probeOf(row.thing);
		return probe !== undefined && probe !== "looking" && probe.kind === "ready";
	})?.thing;
	const picked =
		named ??
		reusable ??
		(lastUsed !== undefined && (!settled(lastUsed) || has(lastUsed)) ? lastUsed : undefined) ??
		known.find((row) => has(row.thing))?.thing ??
		(known.every((row) => settled(row.thing)) ? (lastUsed ?? known[0]?.thing) : undefined);
	const machine = edits.machine ?? picked;
	const machineName = known.find((row) => row.thing === machine)?.name ?? "that machine";
	const probe = probeOf(machine);
	// The repository as found there, unless the person typed a folder.
	const found = probe !== undefined && probe !== "looking" && (probe.kind === "ready" || probe.kind === "next" || probe.kind === "main") ? probe.repo : undefined;
	const folder = edits.folder ?? found ?? (machine === undefined ? "" : tryOn(machine));
	const path = folder.trim().replace(/\/+$/, "");
	const started = making || made !== undefined;
	const ready =
		write !== undefined &&
		machine !== undefined &&
		/^(\/|~\/)./.test(path) &&
		brief.trim() !== "" &&
		!(probe !== undefined && probe !== "looking" && probe.kind === "main");

	const send = (session: SessionId) =>
		// A dispatch's brief goes under the dispatch's id, so finishing it sends it once.
		setMessage({ id: draft.request ? `command-launch:${draft.request}` : uuidv7(), session, conversation: ROOT_MAIN, text: brief });
	const record = (session: SessionId) => {
		setMade(session);
		const task: Task = {
			session,
			title: draft.title.slice(0, 200),
			folder: tree?.repo ?? path,
			branch: draft.branch,
			...(tree === undefined ? {} : { worktree: tree.path }),
			...(tree?.base === undefined ? {} : { base: tree.base }),
			...(tree?.sha === undefined ? {} : { baseSha: tree.sha }),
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
					onValueChange={(next: string) => edit({ machine: next, folder: undefined })}
				>
					{known.map((row) => (
						<FieldLabel key={row.thing} htmlFor={`${id}-${row.thing}`}>
							<Field orientation="horizontal">
								<div className="flex min-w-0 flex-1 flex-col gap-0.5">
									<FieldTitle>{row.name}</FieldTitle>
									<span className="truncate text-xs text-muted-foreground">{lookText(probeOf(row.thing))}</span>
								</div>
								<RadioGroupItem id={`${id}-${row.thing}`} value={row.thing} />
							</Field>
						</FieldLabel>
					))}
				</RadioGroup>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-folder`}>Repository folder on {machine === undefined ? "that machine" : machineName}</FieldLabel>
				<Input id={`${id}-folder`} value={folder} onChange={(event) => edit({ folder: event.target.value, ...(machine === undefined ? {} : { machine }) })} placeholder="~/dev/repository" disabled={started} />
				{!started && <FolderNote probe={probe} branch={draft.branch} machineName={machineName} />}
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-brief`}>Brief <span className="font-normal text-muted-foreground">branch {draft.branch}</span></FieldLabel>
				<Textarea id={`${id}-brief`} className="field-sizing-fixed resize-y" rows={rows} value={brief} onChange={(event) => edit({ brief: event.target.value })} disabled={started} />
			</Field>
			<ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />
			{making && made === undefined && machine && write && (
				<MakeCheckout
					checkout={(args, ctx) =>
						write.checkout({ machine, branch: draft.branch, ...(team === undefined ? {} : { team }), ...args }, ctx)
					}
					machineName={machineName}
					folder={path}
					branch={draft.branch}
					onReady={setTree}
					onHalted={setHalted}
					onChange={(found) => {
						setHalted(false);
						setMaking(false);
						setTree(undefined);
						if (found !== undefined && found !== path) edit({ folder: found });
					}}
				/>
			)}
			{making && made === undefined && machine && tree && (
				<MakeSession
					place={rootId}
					name={draft.title.slice(0, 120)}
					machine={machine as MachineId}
					folder={tree.path}
					onMade={(workspace) => record(sessionOf(workspace))}
					onRetry={() => {
						setMaking(false);
						setTree(undefined);
					}}
				/>
			)}
			{sending}
			<div className="flex justify-end gap-2">
				<Button variant="ghost" disabled={started && !halted && action.error === undefined} onClick={onCancel}>{cancel}</Button>
				{made && !message && action.error ? (
					<Button onClick={() => record(made)}>Try again</Button>
				) : (
					<Button disabled={!ready || started || action.pending} onClick={() => setMaking(true)}>
						{(action.pending || (started && !halted)) && <Busy />}
						Launch
					</Button>
				)}
			</div>
		</FieldGroup>
	);
}

/** An issue as what to launch. */
export const issueDraft = (issue: Issue): Draft => ({
	title: `${issue.id} ${issue.title}`,
	branch: branchOf(issue),
	brief: issueBrief(issue),
	issue: issue.id,
	...(issue.team === undefined ? {} : { team: issue.team }),
});

/** A line of the person's own as what to launch. */
/** `context`: what its agent is told after the goal. */
export function goalDraft(goal: string, context: readonly string[] = []): Draft {
	const title = goal.split("\n")[0]!.slice(0, 120);
	const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "");
	const branch = `jal/${slug || "task"}`;
	return { title, branch, brief: taskBrief({ goal, context, branch }) };
}

/** Launch, from the board. */
export function LaunchModal({
	rootId,
	thing,
	draft,
	onClose,
	onDone,
}: {
	readonly rootId: WorkspaceId;
	readonly thing: BoardId;
	readonly draft: Draft;
	readonly onClose: () => void;
	/** Once it is launched. */
	readonly onDone?: ((session: SessionId) => void) | undefined;
}) {
	const links = useLinks();
	return (
		<Dialog open onOpenChange={(open: boolean) => !open && onClose()}>
			<DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain font-sans sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Launch {draft.issue ?? "a task"}</DialogTitle>
					<DialogDescription>{draft.title.replace(`${draft.issue} `, "")}</DialogDescription>
				</DialogHeader>
				<LaunchForm
					rootId={rootId}
					thing={thing}
					draft={draft}
					rows={10}
					cancel="Cancel"
					onCancel={onClose}
					onLaunched={(session) => {
						onDone?.(session);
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
	// Launching makes a session, which refreshes the request: the form stays through it, its launch with it.
	if (!(canAnswer || refreshing) || root === undefined) return null;
	return (
		// `data-ask-dock`: Ask stands it stacked on the composer while it waits, where it can't scroll away.
		<div data-ask-dock="" data-ui="command" style={{ display: "contents" }}>
			<div className="flex w-full flex-col gap-3 font-sans text-sm text-foreground">
			<ErrorLine text={failed ? "Launched, but the coordinator wasn't told. Press Finish launching." : undefined} />
			<OnBoard
				root={root}
				draft={{ ...input, request }}
				rows={compact ? 4 : 12}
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

/** What is known of a machine: being looked at, or the find step's answer. */
type Probe = Checkout | "looking";
const keyOf = ({ machine, folder }: { readonly machine: string; readonly folder: string }) => `${machine}\n${folder}`;

/** `value` once it has stayed the same for `ms`. */
function useSettled<T>(value: T, ms: number): T {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), ms);
		return () => clearTimeout(timer);
	}, [value, ms]);
	return settled;
}

/** The find step on each machine and folder, once each: where the repository is there, and the branch's worktree. */
function useProbes(
	write: { checkout: (args: { machine: string; folder: string; branch: string; step: CheckoutStep; team?: string }, ctx: Context) => Promise<Checkout> } | undefined,
	looks: readonly { readonly machine: string; readonly folder: string }[],
	branch: string,
	team: string | undefined,
): ReadonlyMap<string, Probe> {
	const [probes, setProbes] = useState<ReadonlyMap<string, Probe>>(new Map());
	const asked = useRef(new Set<string>());
	const action = useAction();
	const wanted = looks.filter(({ folder }) => /^(\/|~(\/|$))/.test(folder)).map(keyOf).join("\t");
	useEffect(() => {
		if (write === undefined) return;
		for (const key of wanted.split("\t")) {
			if (key === "" || asked.current.has(key)) continue;
			asked.current.add(key);
			const [machine = "", folder = ""] = key.split("\n");
			const set = (probe: Probe) => setProbes((before) => new Map(before).set(key, probe));
			set("looking");
			void action
				.overlap((ctx) => write.checkout({ machine, folder, branch, step: "find", ...(team === undefined ? {} : { team }) }, ctx))
				.then((result) => set(result.kind === "done" ? result.value : { kind: "failed", detail: result.error }));
		}
	}, [wanted, write, action, branch, team]);
	return probes;
}

/** A machine's line under its name. */
function lookText(probe: Probe | undefined): string {
	if (probe === undefined) return "";
	if (probe === "looking") return "Looking…";
	if (probe.kind === "ready") return "Worktree there";
	if (probe.kind === "next") return "Repository there";
	if (probe.kind === "main") return "Main checkout on it";
	if (probe.kind === "missing") return "No repository";
	return "Can't reach";
}

/** What Launch will do with the folder on the machine picked, when that is worth saying. */
function FolderNote({ probe, branch, machineName }: { readonly probe: Probe | undefined; readonly branch: string; readonly machineName: string }) {
	if (probe === undefined || probe === "looking" || probe.kind === "next") return null;
	if (probe.kind === "ready")
		return (
			<p className="text-xs text-muted-foreground">
				Launch reuses the worktree on {branch}: <span className="font-mono">{probe.path}</span>
			</p>
		);
	if (probe.kind === "main") return <ErrorLine text={`The main checkout at ${probe.repo ?? "this folder"} is on ${branch}, and a task never works there. Switch it to another branch on ${machineName}.`} />;
	if (probe.kind === "missing")
		return (
			<p className="text-xs text-muted-foreground">
				No git repository there on {machineName}.{probe.canClone ? " Launch offers to clone it." : " Pick another folder or machine."}
			</p>
		);
	return <p className="text-xs text-muted-foreground">Couldn't look on {machineName}: {probe.detail ?? "it didn't answer"}.</p>;
}

/** A worktree that is there. */
type Ready = Checkout & { readonly path: string };

const DOING: Record<CheckoutStep, string> = {
	find: "Finding the repository",
	clone: "Cloning the repository",
	fetch: "Fetching",
	add: "Creating the worktree",
};
const NEXT: Record<CheckoutStep, CheckoutStep> = { find: "fetch", clone: "fetch", fetch: "add", add: "add" };

/**
 * The task's worktree on `machine`, a step at a time: find the repository, fetch, make the worktree (or find the
 * branch's own). Each step shows; a stop says why, with a way on (clone it, try again) and a way back.
 */
function MakeCheckout({
	checkout,
	machineName,
	folder,
	branch,
	onReady,
	onHalted,
	onChange,
}: {
	/** One step at `folder`, on the machine and branch the form has. */
	readonly checkout: (args: { readonly folder: string; readonly step: CheckoutStep }, ctx: Context) => Promise<Checkout>;
	readonly machineName: string;
	readonly folder: string;
	readonly branch: string;
	readonly onReady: (tree: Ready) => void;
	/** Whether its steps stopped, saying why. */
	readonly onHalted: (halted: boolean) => void;
	/** Back to the form, with the repository's folder if it was found elsewhere. */
	readonly onChange: (found: string | undefined) => void;
}) {
	const [step, setStep] = useState<CheckoutStep>("find");
	const [attempt, setAttempt] = useState(0);
	const [repo, setRepo] = useState<string>();
	const [stop, setStop] = useState<Checkout>();
	const [ready, setReady] = useState<Ready>();
	const action = useAction();
	const ran = useRef("");
	useEffect(() => {
		const key = `${step}:${attempt}`;
		if (ran.current === key) return;
		ran.current = key;
		setStop(undefined);
		void action
			.overlap((ctx) => checkout({ folder: repo ?? folder, step }, ctx))
			.then((result) => {
				if (result.kind !== "done") return;
				const answer = result.value;
				if (answer.repo !== undefined) setRepo(answer.repo);
				if (answer.kind === "ready" && answer.path !== undefined) {
					const tree = { ...answer, path: answer.path };
					setReady(tree);
					onReady(tree);
				} else if (answer.kind === "next") setStep(NEXT[step]);
				else setStop(answer);
			});
	}, [step, attempt, action, checkout, folder, repo, onReady]);
	const halted = action.error !== undefined || stop !== undefined;
	useEffect(() => onHalted(halted), [halted, onHalted]);
	const again = (next: CheckoutStep = step) => {
		setStep(next);
		setAttempt((n) => n + 1);
	};
	const back = (
		<Button size="sm" variant="outline" onClick={() => onChange(stop?.kind === "missing" ? undefined : repo)}>
			Change it
		</Button>
	);
	const found = repo !== undefined && repo !== folder.replace(/^~/, "") && !repo.endsWith(folder.replace(/^~/, "")) ? repo : undefined;
	if (ready)
		return (
			<p className="text-xs text-muted-foreground">
				{ready.reused ? "Reusing the worktree" : "Made the worktree"} for {branch} on {machineName}: <span className="font-mono">{ready.path}</span>
			</p>
		);
	const why =
		action.error ??
		(stop?.kind === "missing"
			? `There is no git repository at ${stop.repo ?? folder} on ${machineName}.`
			: stop?.kind === "main"
				? `The main checkout at ${stop.repo ?? folder} is on ${branch}, and a task never works there. Switch it to another branch on ${machineName}, then try again.`
				: stop?.kind === "failed"
					? `${DOING[step]} failed on ${machineName}: ${stop.detail ?? "git refused"}`
					: undefined);
	if (why !== undefined)
		return (
			<div className="flex flex-col items-start gap-2">
				<ErrorLine text={why} />
				<div className="flex gap-2">
					{stop?.kind === "missing" && stop.canClone ? (
						<Button size="sm" onClick={() => again("clone")}>Clone it there</Button>
					) : stop?.kind !== "missing" ? (
						<Button size="sm" onClick={() => again()}>Try again</Button>
					) : null}
					{back}
				</div>
			</div>
		);
	return (
		<div className="flex flex-col gap-1 text-xs text-muted-foreground" role="status">
			{found && <p>Found the repository at <span className="font-mono">{found}</span>.</p>}
			<p className="flex items-center gap-2">
				<Spinner /> {DOING[step]} on {machineName}…
			</p>
		</div>
	);
}

/** Makes the task's session in `place`; one try, its refusal shown with a way back. */
function MakeSession({
	place,
	name,
	machine,
	folder,
	onMade,
	onRetry,
}: {
	readonly place: WorkspaceId;
	readonly name: string;
	readonly machine: MachineId;
	readonly folder: string;
	readonly onMade: (workspace: WorkspaceId) => void;
	readonly onRetry: () => void;
}) {
	const hold = useWorkspace(place, NONE);
	const make = hold.kind === "ready" ? hold.held.can.make : undefined;
	const model = useStartModel(place);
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
