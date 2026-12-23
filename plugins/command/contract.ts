// The command center's contract. Data only: every facet imports it.
//
// `BoardKind`: one board per Pi. It keeps what Pi Roam doesn't know: the Linear issues as an agent last read them, which
// session works on which issue (with its folder, machine and PR), and which session coordinates. Sessions' states and
// waiting requests are Pi Roam's own and read live, never copied here.

import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { commandPlugin } from "./plugin.ts";

/** The board's view: the coding app hosts it in its main area, its sidebar beside it. */
export const CommandView = commandPlugin.view("board");

/** A Linear issue as its card shows it. */
export const Issue = obj({
	id: str({ min: 1, max: 40 }),
	title: str({ max: 500 }),
	url: str({ max: 500 }),
	state: str({ max: 80 }),
	stateType: opt(str({ max: 40 })),
	priority: opt(int({ min: 0, max: 4 })),
	team: opt(str({ max: 40 })),
	project: opt(str({ max: 200 })),
	branch: opt(str({ max: 200 })),
	description: opt(str({ max: 4000 })),
	completedAt: opt(int({ min: 0 })),
	/** GitHub pull requests Linear links it to. */
	prs: opt(arr(str({ max: 300 }), { max: 10 })),
});
export type Issue = Static<typeof Issue>;

/** A session launched for an issue, or one that reported itself. */
export const Task = obj({
	session: SessionId,
	issue: opt(str({ max: 40 })),
	team: opt(str({ max: 40 })),
	machine: opt(str({ max: 200 })),
	folder: opt(str({ max: 1000 })),
	pr: opt(str({ max: 500 })),
	note: opt(str({ max: 300 })),
	done: opt(bool()),
	blocked: opt(bool()),
	/** What it was launched as; a session that only reported has none. */
	title: opt(str({ max: 200 })),
	/** The dispatch it was launched from (a request's id). */
	request: opt(str({ max: 200 })),
	branch: opt(str({ max: 200 })),
	/** Put away for later: its session archived, its branch, checkout and uncommitted work as they were. */
	stashed: opt(int({ min: 0 })),
	/** The place its archived session was in, which restores it. */
	place: opt(str({ max: 100 })),
	/** Its checkout was removed. */
	cleaned: opt(bool()),
	/** Its run failed: when this stage began, why, and what was done. Gone once it works or is stopped. */
	failed: opt(obj({ at: int({ min: 0 }), why: str({ max: 300 }), stage: oneOf("waiting", "restarted", "running", "told"), again: opt(bool()) })),
	/** When it was settled last: its chat archived. */
	settledAt: opt(int({ min: 0 })),
	/** A person confirmed its teardown then: it goes once its agent is idle. */
	closing: opt(int({ min: 0 })),
	/** Its final report, as it asked to be torn down. */
	report: opt(str({ max: 2000 })),
	/** Its pull request's stage as the sweep last told Command, and why a merged one's checkout was kept, as told. */
	prStage: opt(oneOf("draft", "review", "merge", "merged", "closed")),
	kept: opt(str({ max: 200 })),
	/** When it last got a follow-up or was reopened, until it reports done. */
	resumed: opt(int({ min: 0 })),
	/** The merged pull request it was reopened after: the sweep doesn't clean it up for that one again. */
	reopenedAfter: opt(str({ max: 500 })),
	/** The worktree it was launched in, and the default remote branch (with its commit) it was made from. */
	worktree: opt(str({ max: 1000 })),
	base: opt(str({ max: 200 })),
	baseSha: opt(str({ max: 80 })),
});
export type Task = Static<typeof Task>;

/** A fix written down for later; it starts nothing. */
export const Fix = obj({ id: str({ min: 1, max: 60 }), text: str({ min: 1, max: 1000 }), at: int({ min: 0 }) });
export type Fix = Static<typeof Fix>;

/**
 * A follow-up Command sent that its task hasn't got yet: kept here, as a Stop drops what waits in a session's own
 * queue. `batch`: those sent together, under one id, so a retry arrives once. `failed`: why, once Command was told.
 */
export const FollowUp = obj({
	id: str({ min: 1, max: 300 }),
	session: SessionId,
	text: str({ min: 1, max: 20_000 }),
	at: int({ min: 0 }),
	batch: opt(str({ max: 300 })),
	failed: opt(str({ max: 300 })),
});
export type FollowUp = Static<typeof FollowUp>;

/** One fix of a goal: usually one task and one pull request. The organizer (goals.ts) keeps all but the title. */
export const GoalFix = obj({
	id: str({ min: 1, max: 20 }),
	title: str({ min: 1, max: 300 }),
	state: oneOf("open", "done", "dropped"),
	/** The goal's fixes that must land first, by id. */
	dependsOn: arr(str({ max: 20 }), { max: 30 }),
	session: opt(SessionId),
	branch: opt(str({ max: 200 })),
	issue: opt(str({ max: 40 })),
	pr: opt(str({ max: 500 })),
	stage: opt(oneOf("draft", "review", "merge", "merged", "closed")),
	/** Pull requests its task said it waits for. */
	waits: opt(arr(str({ max: 500 }), { max: 10 })),
	/** What needs a decision, and that what it depended on landed, as last told to Command. */
	flag: opt(str({ max: 300 })),
	unblocked: opt(bool()),
	/** The call that added it, so one run again adds nothing. */
	made: opt(str({ max: 200 })),
});
export type GoalFix = Static<typeof GoalFix>;

/** An effort of several fixes, in landing order. */
export const Goal = obj({
	id: str({ min: 1, max: 20 }),
	title: str({ min: 1, max: 200 }),
	state: oneOf("active", "done", "dropped"),
	at: int({ min: 0 }),
	fixes: arr(GoalFix, { max: 30 }),
	log: opt(arr(obj({ at: int({ min: 0 }), text: str({ max: 300 }) }), { max: 50 })),
	made: opt(str({ max: 200 })),
});
export type Goal = Static<typeof Goal>;

/** What a task asks the person's yes for. `id` its card's request, or Command's call where he said yes unasked. */
export const Approval = obj({
	id: str({ min: 1, max: 200 }),
	session: SessionId,
	ask: str({ min: 1, max: 300 }),
	/** The commits it covers, short or whole. */
	commits: opt(arr(str({ min: 7, max: 40 }), { max: 30 })),
	at: int({ min: 0 }),
	answer: opt(obj({ yes: bool(), words: opt(str({ max: 500 })), where: oneOf("card", "command", "task"), at: int({ min: 0 }) })),
});
export type Approval = Static<typeof Approval>;

/** Something that got in the way: `relay` a message carried by hand, `stale` a state that was wrong, `interrupt` the
 * person asked something that was no real question. */
export const FrictionKind = oneOf("relay", "stale", "interrupt", "other");
export const Friction = obj({
	id: str({ min: 1, max: 20 }),
	kind: FrictionKind,
	text: str({ min: 1, max: 500 }),
	at: int({ min: 0 }),
	/** The task it was about, or that noted it. */
	session: opt(SessionId),
	/** The queued fix that is to end it. */
	fix: opt(str({ max: 100 })),
	/** How it ended. */
	ended: opt(str({ max: 300 })),
	made: str({ max: 200 }),
});
export type Friction = Static<typeof Friction>;

export const Board = obj({
	issues: arr(Issue, { max: 200 }),
	refreshedAt: int({ min: 0 }),
	tasks: arr(Task, { max: 500 }),
	coordinator: union([SessionId, nul()]),
	/** Issues finished since yesterday. */
	finished: opt(arr(Issue, { max: 100 })),
	/** Why Linear couldn't be read, last time. */
	problem: opt(str({ max: 500 })),
	/**
	 * Each team's repository folder: on a machine where it was launched (`machine`), else from rex-linear's own config,
	 * within the home as `~/…` so it names the same folder on every machine.
	 */
	folders: opt(arr(obj({ team: str({ max: 40 }), folder: str({ max: 1000 }), machine: opt(str({ max: 200 })) }), { max: 200 })),
	fixes: opt(arr(Fix, { max: 200 })),
	/** Follow-ups waiting for their tasks, the oldest first. */
	outbox: opt(arr(FollowUp, { max: 100 })),
	goals: opt(arr(Goal, { max: 60 })),
	/** The next goal's or fix's number. */
	nextWork: opt(int({ min: 1 })),
	approvals: opt(arr(Approval, { max: 100 })),
	friction: opt(arr(Friction, { max: 200 })),
	nextFriction: opt(int({ min: 1 })),
	/** When Command last got the review. */
	frictionAt: opt(int({ min: 0 })),
	/** The rows put out of sight, by key. */
	hidden: opt(arr(str({ max: 100 }), { max: 1000 })),
});
export type Board = Static<typeof Board>;
export const EMPTY: Board = { issues: [], refreshedAt: 0, tasks: [], coordinator: null };

/** A pull request as GitHub has it now. `merge`: approved, mergeable and every check passed. */
export const Pull = obj({
	url: str(),
	title: str(),
	stage: oneOf("draft", "review", "merge", "merged", "closed"),
	mergedAt: opt(int({ min: 0 })),
	/** Its newest commit. */
	head: opt(str()),
});
export type Pull = Static<typeof Pull>;

/**
 * What became of a task's checkout: `removed`; `none` there; `dirty`: it has uncommitted work, so nothing was done;
 * `unpushed`: it has commits on no remote, so nothing was done (asked by Command, not by a person's Clean up);
 * `main`: the task worked in the main checkout, which is never removed; `failed`, with what git said.
 */
export const Cleaned = obj({ kind: oneOf("removed", "none", "dirty", "unpushed", "main", "failed"), detail: opt(str()) });
export type Cleaned = Static<typeof Cleaned>;

/**
 * A step towards a task's worktree on its machine: `next` step; `ready` at `path` (`reused`: the branch had it already);
 * `main`: the main checkout is on the branch, which is never a task's; `missing`: no repository at the folder
 * (`canClone`: its address is known); `failed`, with why. `repo` the main checkout's folder there.
 */
export const Checkout = obj({
	kind: oneOf("ready", "next", "main", "missing", "failed"),
	repo: opt(str()),
	path: opt(str()),
	base: opt(str()),
	sha: opt(str()),
	reused: opt(bool()),
	canClone: opt(bool()),
	detail: opt(str()),
});
export type Checkout = Static<typeof Checkout>;
export const CheckoutStep = oneOf("find", "fetch", "add", "clone");
export type CheckoutStep = Static<typeof CheckoutStep>;

/**
 * A task settled: what became of its worktree (as Clean up says, or `kept` when only its chat was to be archived),
 * whether it was told to stop, and whether its chat is archived now (never while its worktree has uncommitted work).
 */
export const Settled = obj({
	worktree: oneOf("removed", "none", "dirty", "unpushed", "main", "failed", "kept"),
	detail: opt(str()),
	stopped: bool(),
	archived: bool(),
});
export type Settled = Static<typeof Settled>;

/** A task as it is now: its session (`state` its mark, or `archived`), and its checkout on its machine. */
export const Probed = obj({
	state: oneOf("working", "idle", "needs-you", "failed", "archived", "unknown"),
	done: bool(),
	blocked: bool(),
	stashed: bool(),
	cleaned: bool(),
	checkout: obj({
		repository: bool(),
		worktree: bool(),
		branch: opt(bool()),
		path: opt(str()),
		head: opt(str()),
		upstream: opt(str()),
		dirty: opt(int({ min: 0 })),
		unpushed: opt(int({ min: 0 })),
		ahead: opt(int({ min: 0 })),
		behind: opt(int({ min: 0 })),
	}),
	/** Why the checkout couldn't be looked at. */
	detail: opt(str()),
});
export type Probed = Static<typeof Probed>;

/** A follow-up: with its task now, or kept until it can take it (`waiting`: when it is free; `held`: once reopened). */
export const Followed = obj({ status: oneOf("delivered", "waiting", "held"), detail: opt(str()) });
export type Followed = Static<typeof Followed>;

/** A task brought back: its chat restored or open already, its worktree there, made again, or why not; the message sent. */
export const Reopened = obj({
	restored: bool(),
	worktree: oneOf("there", "made", "none", "failed"),
	path: opt(str()),
	detail: opt(str()),
	sent: bool(),
});
export type Reopened = Static<typeof Reopened>;

/** What Command asks to launch itself, once Justin approved the work. */
export const LaunchArgs = obj({
	title: str({ min: 1, max: 120 }),
	brief: str({ min: 1, max: 20_000 }),
	branch: str({ min: 1, max: 200 }),
	issue: opt(str({ max: 40 })),
	team: opt(str({ max: 40 })),
	/** A machine's name or id; This device when left out. */
	machine: opt(str({ max: 200 })),
	/** The repository's folder on that machine; the team's remembered one when left out. */
	folder: opt(str({ max: 1000 })),
	/** The goal's fix or the queued one it is for, by id. */
	fix: opt(str({ max: 100 })),
});
export type LaunchArgs = Static<typeof LaunchArgs>;

/**
 * A launch: `launched` (the session, its worktree, whether it was the branch's own), `exists` (a task on the board
 * already owns that branch or issue: follow it up or reopen it), or `failed` with why (`missing`: no repository there).
 */
export const Launched = obj({
	kind: oneOf("launched", "exists", "failed"),
	session: opt(SessionId),
	path: opt(str()),
	reused: opt(bool()),
	base: opt(str()),
	missing: opt(bool()),
	detail: opt(str()),
});
export type Launched = Static<typeof Launched>;

/** Something running on a machine, with what it started (`count` processes in all). `start` tells its pid from a later one's. */
export const ResourceProcess = obj({
	pid: int({ min: 1 }),
	start: str({ min: 1, max: 60 }),
	/** Its program and script: never its command line, which may hold a secret. */
	label: str(),
	/** Seconds since it began. */
	age: int({ min: 0 }),
	/** How many cores it keeps busy, and the bytes it holds. */
	cores: num({ min: 0 }),
	memory: int({ min: 0 }),
	ports: arr(int({ min: 1 })),
	count: int({ min: 1 }),
	/** Minutes since its page was used, as roam-run counts. */
	idle: opt(int({ min: 0 })),
	/** Whether it can be stopped from here: never Pi Roam's own, another account's or one nothing says who started. */
	stop: bool(),
});
export type ResourceProcess = Static<typeof ResourceProcess>;

/** What one chat, worktree or folder has running. `over`: the chat was cleaned up; `stale`: why it is left over. */
export const ResourceGroup = obj({
	key: str(),
	kind: oneOf("chat", "worktree", "folder", "unknown", "pi"),
	name: opt(str()),
	session: opt(SessionId),
	folder: opt(str()),
	over: opt(bool()),
	stale: opt(str()),
	processes: arr(ResourceProcess),
});
export type ResourceGroup = Static<typeof ResourceGroup>;

const Share = obj({ used: num({ min: 0 }), total: num({ min: 0 }) });
/** A machine as it is now, or that it can't be reached. Bytes, and cores for the processor. */
export const Resources = union([
	obj({ kind: lit("offline") }),
	obj({ kind: lit("failed"), detail: str() }),
	obj({ kind: lit("live"), host: str(), system: str(), cpu: Share, memory: Share, disk: Share, groups: arr(ResourceGroup) }),
]);
export type Resources = Static<typeof Resources>;

/** `gone`: it had ended; `changed`: its pid is another process's now; `running`: it didn't stop. */
export const StoppedProcess = obj({ kind: oneOf("stopped", "gone", "changed", "running", "offline") });
export type StoppedProcess = Static<typeof StoppedProcess>;

/** What a session says of its own work. */
export const Report = obj({
	pr: opt(str({ max: 500 })),
	note: opt(str({ max: 300 })),
	done: opt(bool()),
	blocked: opt(bool()),
});

/** A tool call's id: a call run again after a restart sends its message once. */
const Call = str({ min: 1, max: 200 });

/** Whether `task` was launched by a person (a session's own report never sets a folder). */
export const isLaunched = (task: Task): boolean => task.folder !== undefined;

/** Launch this? Raised by the Command session; the answer is the session the person launched. */
/** A task in the history. `state`: here (its chat is, stashed or not), closing or settled (cleaned up). */
export const Record = obj({
	session: SessionId,
	state: oneOf("here", "closing", "settled"),
	title: opt(str()),
	issue: opt(str()),
	branch: opt(str()),
	machine: opt(str()),
	folder: opt(str()),
	pr: opt(str()),
	prStage: opt(oneOf("draft", "review", "merge", "merged", "closed")),
	goal: opt(str()),
	note: opt(str()),
	report: opt(str()),
	settledAt: opt(int({ min: 0 })),
});
export type Record = Static<typeof Record>;

/** A chat of the person's as Command sees it: in the list, stashed (`stashed`: until when), or cleaned up. */
export const Chat = obj({
	session: SessionId,
	title: str(),
	state: oneOf("idle", "working", "needs-you", "failed", "cleaned-up"),
	stashed: opt(str()),
	issue: opt(str()),
	branch: opt(str()),
	pr: opt(str()),
	snippet: opt(str()),
});
export type Chat = Static<typeof Chat>;

/** A session put away, as it is found again. `snippet`: what was said in it that has the words asked for. */
export const Past = obj({
	session: SessionId,
	title: str(),
	/** Where it was, which brings it back. */
	place: str(),
	at: int({ min: 0 }),
	branch: opt(str()),
	pr: opt(str()),
	issue: opt(str()),
	snippet: opt(str()),
});
export type Past = Static<typeof Past>;
/** `more` than these were found; `unheard`: how many put away have no words kept, found by the rest alone. */
export const PastFound = obj({ rows: arr(Past), more: bool(), unheard: int({ min: 0 }) });
export type PastFound = Static<typeof PastFound>;

/** The card of an `Approval`: a press is a yes. The agent goes on or ends its turn meanwhile, and hears the answer. */
export const ApprovalAsk = commandPlugin.request("approval", {
	version: 1,
	input: obj({ ask: str({ min: 1, max: 300 }), about: opt(str({ max: 1000 })), commits: opt(arr(str({ min: 7, max: 40 }), { max: 30 })) }),
	answer: obj({}),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	title: messages.message("approval"),
	describe: ({ ask }) => ask,
	waiting: "Waiting for a person's yes",
});

/** A task asks to be torn down: a person's yes, which its parked call waits for. */
export const Teardown = commandPlugin.request("teardown", {
	version: 1,
	input: obj({ title: str({ min: 1, max: 200 }), report: str({ min: 1, max: 2000 }) }),
	answer: obj({}),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("teardown"),
	describe: ({ title }) => `Clean up: ${title}`,
	waiting: "Waiting for a person to confirm the cleanup",
});

export const Dispatch = commandPlugin.request("dispatch", {
	version: 1,
	input: obj({
		title: str({ min: 1, max: 120 }),
		brief: str({ min: 1, max: 20_000 }),
		branch: str({ min: 1, max: 200 }),
		issue: opt(str({ max: 40 })),
		machine: opt(str({ max: 200 })),
		folder: opt(str({ max: 1000 })),
	}),
	answer: obj({ session: SessionId }),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	title: messages.message("dispatch"),
	describe: ({ title }) => `Launch: ${title}`,
	waiting: "Waiting for a person to launch it",
	toAgent: (outcome) =>
		outcome.kind === "resolved"
			? `Launched as session ${outcome.result.session}. It has its brief; its report will arrive here.`
			: outcome.kind === "declined"
				? "Not launched: the person declined. Don't dispatch it again unless asked."
				: undefined,
});

export const BoardKind = commandPlugin.thing("board", {
	version: 1,
	state: { board: Board },
	methods: {
		setIssues: method(obj({ issues: arr(Issue, { max: 200 }) })),
		launched: method(Task),
		/** Reads the person's issues from Linear, unless that was done in the last minute (`force`: anyway). */
		refresh: method(obj({ force: opt(bool()) })),
		/** Linear's issues for some words, an issue's id or its link. */
		search: method(obj({ text: str({ min: 1, max: 500 }) }), arr(Issue)),
		pulls: method(obj({ urls: arr(str({ max: 300 }), { max: 40 }) }), arr(Pull)),
		queueFix: method(Fix),
		dropFix: method(obj({ id: str({ max: 60 }) })),
		hide: method(obj({ row: str({ max: 100 }), hidden: bool() })),
		/** Removes a launched task's worktree, never by force; `preserve` commits uncommitted work first. */
		cleanUp: method(obj({ session: SessionId, preserve: bool() }), Cleaned),
		/**
		 * Settles a task on the board, as Clean up does: stops it, removes its worktree (`archiveOnly`: keeps it, for work
		 * that moved elsewhere; `preserve`: commits uncommitted work first), then archives its chat. People, and the
		 * Command session's agents. A chat that is no task (`title`: its name) loses no folder: only its chat goes.
		 */
		settle: method(obj({ session: SessionId, title: opt(str({ max: 200 })), preserve: opt(bool()), archiveOnly: opt(bool()) }), Settled),
		/**
		 * Brings a cleaned up chat back: restores its chat, makes its worktree again on its branch where it was if
		 * it is gone, and sends it `message` (as Command). People, and the Command session's agents. `place`: where a chat
		 * the board doesn't know was.
		 */
		reopen: method(obj({ session: SessionId, place: opt(str({ max: 100 })), message: opt(str({ min: 1, max: 20_000 })), call: Call }), Reopened),
		/**
		 * Looks at every launched task's pull request (found by its branch when it has none): tells the Command session
		 * once when one is ready to merge, merged or closed, and settles a merged one whose agent is idle and whose
		 * checkout is clean and on a remote. Run every few minutes by the server.
		 */
		sweep: method(obj({})),
		/**
		 * Launches a task as the Launch card does, without a press: its worktree on the machine, a session in it named
		 * `title`, its brief sent as Command. Once per call, and never a second writer for a branch or issue on the board.
		 */
		launch: method(obj({ task: LaunchArgs, call: Call }), Launched),
		/** A task as it is now, its checkout read on its machine; changes nothing. */
		probe: method(obj({ session: SessionId }), Probed),
		/**
		 * Stashes a chat as the sidebar does, `until` a time or until it is brought back: it leaves the list, and nothing
		 * in it stops. For the person who asks; for the machine's owner when the Command session's agents do.
		 */
		stash: method(obj({ session: SessionId, until: opt(int({ min: 0 })) }), nul()),
		unstash: method(obj({ session: SessionId }), nul()),
		/** The chats with every word of `query`: those in the list, or those cleaned up. For the Command session's agents. */
		chats: method(obj({ query: str({ max: 300 }), cleanedUp: bool() }), obj({ chats: arr(Chat), more: bool() })),
		/** The sessions cleaned up that have every word of `query` (none: the newest). For people. */
		past: method(obj({ query: str({ max: 300 }) }), PastFound),
		/** One step towards the worktree for `branch` of the repository at `folder` on `machine` (a machine's thing). */
		checkout: method(
			obj({ machine: str({ max: 200 }), folder: str({ min: 1, max: 1000 }), branch: str({ min: 1, max: 200 }), step: CheckoutStep, team: opt(str({ max: 40 })) }),
			Checkout,
		),
		/** What `machine` has in use. One last seen offline is only connected to again when `again`. For people. */
		resources: method(obj({ machine: str({ max: 200 }), again: opt(bool()) }), Resources),
		/** Stops a process and those it started, looked at anew first. For people. */
		stopProcess: method(obj({ machine: str({ max: 200 }), pid: int({ min: 2 }), start: str({ min: 1, max: 60 }) }), StoppedProcess),
		setCoordinator: method(obj({ session: SessionId })),
		report: method(obj({ report: Report, call: Call })),
		followUp: method(obj({ session: SessionId, message: str({ min: 1, max: 20_000 }), call: Call }), Followed),
		/** Makes a goal, or changes one (`id`): its title, or its state. */
		saveGoal: method(obj({ id: opt(str({ max: 20 })), title: opt(str({ min: 1, max: 200 })), state: opt(oneOf("active", "done", "dropped")), call: Call }), Goal),
		/** Adds a fix to a goal, or changes one (`id`); `position` (from 1) its place in landing order. */
		saveFix: method(
			obj({
				goal: str({ max: 20 }),
				id: opt(str({ max: 20 })),
				title: opt(str({ min: 1, max: 300 })),
				state: opt(oneOf("open", "done", "dropped")),
				dependsOn: opt(arr(str({ max: 20 }), { max: 30 })),
				position: opt(int({ min: 1, max: 30 })),
				session: opt(SessionId),
				branch: opt(str({ max: 200 })),
				issue: opt(str({ max: 40 })),
				pr: opt(str({ max: 500 })),
				call: Call,
			}),
			Goal,
		),
		/** A task's ask, with its card raised: kept, and told to Command. */
		approvalAsked: method(obj({ id: str({ min: 1, max: 200 }), ask: str({ min: 1, max: 300 }), commits: opt(arr(str({ min: 7, max: 40 }), { max: 30 })) }), nul()),
		/** The person's answer, in his words: to a task in Command (`session` and `ask` where nothing asked), or in the task. */
		approvalAnswered: method(
			obj({
				id: opt(str({ max: 200 })),
				session: opt(SessionId),
				ask: opt(str({ min: 1, max: 300 })),
				commits: opt(arr(str({ min: 7, max: 40 }), { max: 30 })),
				yes: bool(),
				words: str({ min: 1, max: 500 }),
				call: Call,
			}),
			obj({ detail: str() }),
		),
		/** Notes something that got in the way; any task's agent may, and Command. */
		noteFriction: method(obj({ kind: FrictionKind, text: str({ min: 1, max: 500 }), session: opt(SessionId), call: Call }), nul()),
		/** Says how entries ended. */
		endFriction: method(obj({ ids: arr(str({ max: 20 }), { min: 1, max: 50 }), how: str({ min: 1, max: 300 }) }), nul()),
		/** Command queues a fix, starting nothing; `friction` the entries it is to end. */
		planFix: method(obj({ text: str({ min: 1, max: 1000 }), friction: opt(arr(str({ max: 20 }), { max: 50 })), call: Call }), Fix),
		/** A task in a goal: asks a sibling, waits for a pull request, or reads the plan. */
		sibling: method(
			obj({ kind: oneOf("ask", "wait", "status"), to: opt(str({ max: 300 })), request: opt(str({ min: 1, max: 4000 })), pr: opt(str({ max: 500 })), call: Call }),
			obj({ text: str() }),
		),
		/** A task's teardown, confirmed: its report kept, itself settled once its turn is over. */
		teardown: method(obj({ report: str({ min: 1, max: 2000 }) }), nul()),
		/** Takes a waiting follow-up back (its `id` in the board's outbox). */
		dropFollowUp: method(obj({ id: str({ max: 300 }) }), obj({ dropped: bool() })),
		/** Delivers the waiting follow-ups whose tasks are free. Run every few seconds by the server. */
		deliver: method(obj({})),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["board"], atLeast: viewer },
		/** People put launches on the board and pick the Command session. */
		write: {
			label: messages.message("tickWrite"),
			for: "people",
			gives: [
				"read", "launched", "setCoordinator", "refresh", "search", "pulls", "queueFix", "dropFix", "hide", "cleanUp", "checkout", "settle", "reopen", "probe", "stash", "unstash", "past", "sweep", "launch", "deliver", "dropFollowUp", "saveGoal", "saveFix", "resources", "stopProcess",
			],
			atLeast: editor,
		},
		/** Every session's agents: a report on their own work; the issues, follow-ups and settling only as the Command session (server.ts). */
		use: {
			label: messages.message("tickUse"),
			for: "agents",
			gives: ["read", "setIssues", "report", "followUp", "dropFollowUp", "saveGoal", "saveFix", "sibling", "teardown", "approvalAsked", "approvalAnswered", "noteFriction", "endFriction", "planFix", "settle", "reopen", "probe", "stash", "unstash", "chats", "launch"],
			atLeast: viewer,
		},
	},
	seed: { name: "Board", input: {} },
});
export type BoardId = IdOf<typeof BoardKind>;
export const BoardId = str<BoardId>();

/** The sessions' screen: one for the sidebar and the board, so moving between pages reads no list again. */
export const SCREEN = { screen: commandPlugin.id("sessions") };

/** Every session of the Pi, the newest activity first. */
export const AllSessions = commandPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
