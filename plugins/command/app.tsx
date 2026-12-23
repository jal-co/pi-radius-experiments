// The board, after rex-linear: one line to the coordinator, then a dense list a tab: Inbox (what needs you), Today,
// Issues (Linear) and Tasks, and Search beside them. A row is a status dot, its title, its repository and id at the end,
// and a dim line of facts; keys act on the selected row, the legend says which, and a row's menu has them all. Sessions'
// states and requests are Pi Roam's, read live; the server reads Linear and GitHub (`server.ts`).

import {
	idOf,
	type RequestId,
	type SelectionRow,
	type SessionId,
	sessionOf,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type InstructionsId, InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld, useLinks, useSelection, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Answer, endOf, type Requests, useRequests } from "./answer.tsx";
import { COORDINATOR_RULES } from "./brief.ts";
import { AllSessions, type Board, BoardKind, type BoardId, EMPTY, type Fix, type Goal, type GoalFix, isLaunched, type Issue, type Pull, SCREEN, type Task } from "./contract.ts";
import { CleanUpBody, cleanedWords } from "./endings.tsx";
import { goalBrief, isClosed, standingOf, waitsOf } from "./goals.ts";
import { Alert, AlertAction, AlertDescription, Badge, Button, CircleStopIcon, ErrorLine, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, Kbd, PlusIcon, SearchIcon, Tabs, TabsContent, TabsList, TabsTrigger } from "./kit/kit.js";
import { Busy, type Draft, goalDraft, IN_CODING, issueDraft, LaunchModal, type Outgoing, Sender, useStartModel } from "./launch.tsx";
import { type Act, ago, List, type Row, type Section } from "./list.tsx";
import { Machines } from "./machines.tsx";
import { Confirm, Doing, Keys, Prompt, type Question } from "./prompts.tsx";
import { FOREVER, stashedUntil } from "./stash.ts";
import { type State, stateOf } from "./state.ts";

/** What an action's work gets to call with. */
type Call = Parameters<Parameters<ReturnType<typeof useAction>["run"]>[0]>[0];

const NONE = [] as const;
const WHEN = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const RULES_NAME = "Command rules";
const READ_BOARD = ["board"] as const;
const TABS = ["inbox", "today", "issues", "tasks", "machines"] as const;
type Tab = (typeof TABS)[number] | "search";

/** Draws the board again at `time`, looking each minute, as a timer stops while a device sleeps. */
function useAgainAt(time: number): void {
	const [, again] = useState(0);
	useEffect(() => {
		if (time >= FOREVER) return;
		const timer = setInterval(() => again(Date.now()), Math.min(Math.max(time - Date.now(), 0) + 50, 60_000));
		return () => clearInterval(timer);
	}, [time]);
}

/** The board's view: `workspace` the root it lives in, by its own id. */
export function Command({ workspace: rootId, thing }: { readonly workspace: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: rootId, thing }, READ_BOARD);
	const root = useWorkspace(rootId, NONE);
	const sessions = useSelection(AllSessions, { workspace: rootId, ...SCREEN });
	const [past, setPast] = useState(false);
	const inbox = useRequests(false);
	const history = useRequests(true, past);
	const [answering, setAnswering] = useState<{ readonly request: RequestId; readonly href: string | undefined }>();
	const action = useAction();
	const links = useLinks();
	const model = useStartModel(rootId);
	const [tab, setTab] = useState<Tab>("inbox");
	const tabs = useRef<HTMLDivElement>(null);
	// A phone cuts the row of tabs off: the one picked scrolls into it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as the tab changes
	useEffect(() => {
		tabs.current?.querySelector("[data-state=active]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [tab]);
	const [more, setMore] = useState(false);
	const [showHidden, setShowHidden] = useState(false);
	const [launching, setLaunching] = useState<{ readonly draft: Draft; readonly onDone?: (session: SessionId) => void }>();
	const [asking, setAsking] = useState<"task" | "fix">();
	const [question, setQuestion] = useState<Question>();
	const [keys, setKeys] = useState(false);
	const [found, setFound] = useState<Found>();
	const [outgoing, setOutgoing] = useState<Outgoing>();
	const [stopping, setStopping] = useState<{ readonly row: SelectionRow; readonly then?: () => void }>();
	const [doing, setDoing] = useState<{ readonly id: string; readonly label: string; readonly work: () => Promise<string | undefined> }>();
	const [said, setSaid] = useState<string>();
	const [rules, setRules] = useState<WorkspaceId>();
	const closeAnswer = useCallback(() => setAnswering(undefined), []);
	const talk = useRef<HTMLInputElement>(null);
	const searchField = useRef<HTMLInputElement>(null);

	const board: Board = hold.kind === "ready" ? hold.held.data.board : EMPTY;
	const write = hold.kind === "ready" ? hold.held.can.write : undefined;
	const make = root.kind === "ready" ? root.held.can.make : undefined;
	const all = sessions.kind === "ready" ? sessions.rows : [];
	const command = all.find((row) => row.row === board.coordinator);
	const chats = all.filter((row) => row.row !== board.coordinator);
	const askedAt = new Map<string | undefined, number>();
	for (const { conversation, raisedAt } of inbox.rows ?? []) askedAt.set(conversation?.session, Math.max(raisedAt, askedAt.get(conversation?.session) ?? 0));
	const stashEnd = (row: SelectionRow) => stashedUntil(row, Date.now(), inbox.rows && (askedAt.get(row.row) ?? 0));
	const stashed = chats.filter((row) => stashEnd(row) !== undefined);
	useAgainAt(Math.min(...stashed.map((row) => stashEnd(row) ?? FOREVER)));
	const tasks = chats.filter((row) => !stashed.includes(row));
	const here = new Set<string>(all.map((row) => row.row));
	const taskOf = new Map(board.tasks.map((task) => [task.session as string, task]));
	const issueOf = new Map([...(board.finished ?? []), ...board.issues].map((issue) => [issue.id, issue]));
	const hidden = new Set(board.hidden ?? []);
	const away = board.tasks.filter((task) => sessions.kind === "ready" && !here.has(task.session) && task.title !== undefined);

	const { overlap } = useAction(hold.kind === "ready" ? hold.held : undefined);
	const read = (force: boolean) => void (write && overlap((ctx) => write.refresh({ force }, ctx)));
	const latestRead = useRef(read);
	latestRead.current = read;
	const canWrite = write !== undefined;
	useEffect(() => {
		if (!canWrite) return;
		const look = () => document.visibilityState === "visible" && latestRead.current(false);
		look();
		const timer = setInterval(look, 5 * 60_000);
		return () => clearInterval(timer);
	}, [canWrite]);

	/** A task's own pull request, else all its issue links. */
	const prsOf = (task: Task | undefined, issue?: Issue) => (task?.pr ? [task.pr] : (issue?.prs ?? []));
	const pulls = usePulls(
		[
			...chats.flatMap((row) => prsOf(taskOf.get(row.row), issueOf.get(taskOf.get(row.row)?.issue ?? ""))),
			...board.issues.filter((issue) => issue.stateType === "started").flatMap((issue) => prsOf(undefined, issue)),
		],
		canWrite ? (urls) => overlap((ctx) => write!.pulls({ urls }, ctx)).then((result) => (result.kind === "done" ? result.value : [])) : undefined,
	);
	/** The one that says most of where the work is: one still open, the furthest along; the newest among equals. */
	const prOf = (task: Task | undefined, issue?: Issue) => {
		const rank = (url: string) => STAGE_ORDER.indexOf(pulls.get(url)?.stage ?? "review");
		return prsOf(task, issue).toReversed().sort((a, b) => rank(a) - rank(b))[0];
	};

	const to = (workspace: string) => links.href({ kind: "workspace", workspace: workspace as WorkspaceId }, IN_CODING);
	const send = (row: SelectionRow, text: string) => setOutgoing({ id: uuidv7(), session: row.row as SessionId, conversation: mainOf(row), text });
	const on = (what: (ctx: Call) => Promise<unknown>) => void action.run(what);
	const run = (label: string, work: (ctx: Call) => Promise<string | undefined>) =>
		setDoing({
			id: uuidv7(),
			label,
			work: async () => {
				const result = await overlap(work);
				if (result.kind === "failed") throw new Error(result.error);
				return result.kind === "done" ? result.value : undefined;
			},
		});

	const makeCommand = () =>
		action.run(async (ctx) => {
			if (make === undefined || write === undefined) throw new Error("You need Editor at Global to make the coordinator.");
			if (model === undefined) throw new Error("No model to start a session with.");
			const { workspace } = await make.makeWorkspace({ kind: SessionWorkspace.name, name: "Coordinator", input: { model } }, ctx);
			await write.setCoordinator({ session: sessionOf(workspace) }, ctx);
			setRules(workspace);
		});

	/** Stops `row` if it works, then does `next`. */
	const stopped = (row: SelectionRow, next: () => void) => (stateOf(row, undefined) === "working" ? setStopping({ row, then: next }) : next());
	const stash = (row: SelectionRow) =>
		on(async (ctx) => {
			if (write === undefined) throw new Error("You need Editor at Global.");
			await write.stash({ session: row.row as SessionId }, ctx);
			setSaid(`${row.name} is stashed, at the end of Tasks.`);
		});
	const unstash = (row: SelectionRow) =>
		on(async (ctx) => {
			if (write === undefined) throw new Error("You need Editor at Global.");
			await write.unstash({ session: row.row as SessionId }, ctx);
			setSaid(`${row.name} is back in the list.`);
		});
	const bringBack = (task: Task) =>
		run(`Bringing back ${task.title}…`, async (ctx) => {
			if (write === undefined) throw new Error("You need Editor at Global.");
			const { worktree, detail } = await write.reopen({ session: task.session, place: task.place ?? rootId, call: uuidv7() }, ctx);
			return worktree === "failed" ? `${task.title} is back, but without its worktree: ${detail ?? "git refused"}.` : `${task.title} is back.`;
		});
	const cleanUp = async (session: SessionId, name: string, preserve: boolean, ctx: Call): Promise<string> => {
		if (write === undefined) throw new Error("You need Editor at Global.");
		return cleanedWords(name, await write.settle({ session, title: name.slice(0, 200), preserve }, ctx));
	};
	const askCleanUp = (row: SelectionRow, task: Task | undefined) => {
		const { name } = row;
		const go = (preserve: boolean) => () => {
			const next = () => run(`Cleaning up ${name}…`, (ctx) => cleanUp(row.row as SessionId, name, preserve, ctx));
			stopped(row, next);
		};
		setQuestion({
			title: `Clean up ${name}?`,
			body: <CleanUpBody task={task} />,
			verb: "Clean up",
			danger: true,
			...(task && isLaunched(task) ? { also: { key: "p", label: "Commit first", run: go(true) } } : {}),
			run: go(false),
		});
	};
	const merged = tasks.filter((row) => {
		const task = taskOf.get(row.row);
		return pulls.get(prOf(task, issueOf.get(task?.issue ?? "")) ?? "")?.stage === "merged" && task?.cleaned !== true;
	});
	const askCleanAll = () => {
		const ready = merged.filter((row) => stateOf(row, undefined) !== "working" && isLaunched(taskOf.get(row.row)!));
		if (ready.length === 0) return setSaid("No merged tasks to clean up.");
		setQuestion({
			title: `Clean up ${ready.length} merged ${ready.length === 1 ? "task" : "tasks"}?`,
			body: <p>Removes each one's worktree and takes its chat out of the list. Any with work that isn't committed and pushed is left alone and named.</p>,
			verb: "Clean up",
			danger: true,
			run: () =>
				run(`Cleaning up ${ready.length} merged tasks…`, async (ctx) => {
					const told: string[] = [];
					for (const row of ready) told.push(await cleanUp(row.row as SessionId, row.name, false, ctx));
					return told.join(" ");
				}),
		});
	};

	const hide = (key: string): Act => ({
		key: "h",
		label: hidden.has(key) ? "Show again" : "Hide",
		run: () => write && on((ctx) => write.hide({ row: key, hidden: !hidden.has(key) }, ctx)),
	});
	const openPr = (url: string | undefined, issue?: Issue): Act[] => {
		const at = url ?? issue?.url;
		return [
			...(at ? [{ key: "o", label: url ? "Open pull request" : "Open issue", href: at }] : []),
			...(issue ? [{ key: "l", label: "Open in Linear", href: issue.url }] : []),
		];
	};
	const prFact = (url: string | undefined) => {
		if (url === undefined) return undefined;
		const stage = pulls.get(url)?.stage;
		return `PR #${url.split("/").at(-1)}${stage ? ` ${STAGES[stage]}` : ""}`;
	};

	/** How many of Command's follow-ups wait for it. */
	const waitingFact = (session: string) => {
		const waiting = board.outbox?.filter((each) => each.session === session) ?? [];
		if (waiting.length === 0) return undefined;
		return `${waiting.length} ${waiting.length === 1 ? "follow-up" : "follow-ups"} ${waiting.some((each) => each.failed) ? "not delivered yet" : "waiting"}`;
	};

	/** `said`: its section says its state already. */
	const taskRow = (row: SelectionRow, known = false): Row => {
		const task = taskOf.get(row.row);
		const state = stateOf(row, task);
		const issue = task?.issue === undefined ? undefined : issueOf.get(task.issue);
		const pr = prOf(task, issue);
		const until = stashEnd(row);
		return {
			key: row.row,
			dot: DOTS[state],
			title: row.name,
			end: [repoOf(task?.folder), task?.issue],
			facts: [until === undefined ? undefined : until >= FOREVER ? "Stashed" : `Stashed until ${WHEN.format(until)}`, known ? undefined : LABELS[state], task?.closing ? "Cleans up once idle" : undefined, state === "failed" ? reasonOf(row) : task?.note, waitingFact(row.row), prFact(pr), ago(row.touchedAt)],
			open: { label: "open", href: to(row.row) },
			reply: (text) => send(row, text),
			acts: [
				...(state === "failed" ? [{ key: "u", label: "Resume", run: () => send(row, "Carry on from where you stopped.") }] : []),
				...openPr(pr, issue),
				until === undefined ? { key: "z", label: "Stash", run: () => stash(row) } : { key: "z", label: "Bring back", run: () => unstash(row) },
				hide(row.row),
				...(state === "working" ? [{ key: "d", label: "Stop", danger: true as const, quick: <CircleStopIcon />, run: () => setStopping({ row }) }] : []),
				{ key: "D", label: "Clean up…", danger: true, run: () => askCleanUp(row, task) },
			],
		};
	};
	const awayRow = (task: Task): Row => {
		const issue = task.issue === undefined ? undefined : issueOf.get(task.issue);
		const pr = prOf(task, issue);
		return {
			key: task.session,
			dot: "dim",
			title: task.title ?? "",
			end: [repoOf(task.folder), task.issue],
			facts: ["Cleaned up", task.settledAt ? ago(task.settledAt) : undefined, task.note, waitingFact(task.session), prFact(pr)],
			open: { label: "bring back", button: "Bring back", run: () => bringBack(task) },
			acts: [
				{ key: "u", label: "Bring back", run: () => bringBack(task) },
				...openPr(pr, issue),
				hide(task.session),
			],
		};
	};
	const issueRow = (issue: Issue): Row => {
		const session = chats.find((row) => taskOf.get(row.row)?.issue === issue.id);
		if (session) return { ...taskRow(session), title: issue.title, end: [issue.project, issue.id] };
		const closed = ["completed", "canceled"].includes(issue.stateType ?? "");
		const pr = prOf(undefined, issue);
		return {
			key: issue.id,
			dot: closed ? "green" : "dim",
			title: issue.title,
			end: [issue.project, issue.id],
			facts: [tab === "issues" ? undefined : issue.state, PRIORITY[issue.priority ?? 0], prFact(pr)],
			open: closed ? { label: "open", href: issue.url } : { label: "launch", run: () => setLaunching({ draft: issueDraft(issue) }) },
			acts: [...openPr(pr, issue), hide(issue.id)],
		};
	};
	const requestRow = (request: Requests[number]): Row => {
		const session = request.conversation?.session;
		const href = session === undefined ? undefined : to(session);
		return {
			key: request.request,
			dot: request.outcome ? "dim" : "red",
			title: request.description,
			end: [session === undefined ? undefined : all.find((row) => row.row === session)?.name],
			facts: request.outcome ? [endOf(request), ago(request.outcome.at)] : [request.why, ago(request.raisedAt)],
			open: { label: request.outcome ? "read" : "answer", button: request.outcome ? "Read" : "Answer", run: () => setAnswering({ request: request.request, href }) },
			acts: href === undefined ? [] : [{ key: "o", label: "Open session", run: () => window.location.assign(href) }],
		};
	};
	const fixRow = (fix: Fix): Row => ({
		key: fix.id,
		dot: "dim",
		title: fix.text,
		end: [],
		facts: [`Queued ${ago(fix.at)}`],
		open: { label: "launch", run: () => setLaunching({ draft: goalDraft(fix.text), onDone: () => write && on((ctx) => write.dropFix({ id: fix.id }, ctx)) }) },
		acts: [{ key: "d", label: "Drop", danger: true, run: () => write && on((ctx) => write.dropFix({ id: fix.id }, ctx)) }],
	});

	/** A goal's fix without a chat of its own here: open, landed or dropped. */
	const goalFixRow = (goal: Goal, fix: GoalFix): Row => {
		const save = (state: GoalFix["state"]) => write && on((ctx) => write.saveFix({ goal: goal.id, id: fix.id, state, call: uuidv7() }, ctx));
		const standing = standingOf(goal, fix);
		const launch = () =>
			setLaunching({
				draft: goalDraft(fix.title, [goalBrief(goal, fix)]),
				onDone: (session) => write && on((ctx) => write.saveFix({ goal: goal.id, id: fix.id, session, call: uuidv7() }, ctx)),
			});
		// Cleaned up: its own task comes back, never a second one beside it.
		const task = isClosed(fix) ? undefined : away.find((each) => each.session === fix.session);
		const openOf = (): Row["open"] => {
			if (task) return { label: "bring back", button: "Bring back", run: () => bringBack(task) };
			if (fix.pr) return { label: "open", href: fix.pr };
			if (isClosed(fix)) return { label: "open again", button: "Open again", run: () => save("open") };
			return { label: "launch", run: launch };
		};
		return {
			key: `${goal.id} ${fix.id}`,
			dot: fix.flag ? "red" : fix.state === "done" ? "green" : "dim",
			title: fix.title,
			end: [fix.issue, fix.id],
			facts: [task && "Cleaned up", standing[0]!.toUpperCase() + standing.slice(1), fix.flag],
			open: openOf(),
			acts: isClosed(fix)
				? [{ key: "u", label: "Open again", run: () => save("open") }]
				: [
						{ key: "e", label: "Mark done", run: () => save("done") },
						{ key: "d", label: "Drop", danger: true, run: () => save("dropped") },
					],
		};
	};

	const stageOf = (row: SelectionRow) => pulls.get(prOf(taskOf.get(row.row), issueOf.get(taskOf.get(row.row)?.issue ?? "")) ?? "")?.stage;
	const failed = tasks.filter((row) => stateOf(row, taskOf.get(row.row)) === "failed");
	const mergeable = tasks.filter((row) => stageOf(row) === "merge" && !failed.includes(row));
	const claimed = new Set([...failed, ...mergeable, ...merged]);
	const ready = tasks.filter((row) => !claimed.has(row) && ["stuck", "done"].includes(stateOf(row, taskOf.get(row.row))));
	const answers = tasks.filter((row) => !claimed.has(row) && stateOf(row, taskOf.get(row.row)) === "unread");
	const inboxSections: Section[] = [
		{
			title: "Waiting on you",
			// One answered in words is over, though its card closes only once its task picks that up.
			rows: (inbox.rows ?? []).filter((request) => !board.approvals?.some((each) => each.id === request.request && each.answer)).map((request) => requestRow(request)),
		},
		{ title: "Ready to merge", rows: mergeable.map((row) => taskRow(row, true)) },
		{ title: "Merged, ready to clean up", rows: merged.map((row) => taskRow(row, true)) },
		{ title: "Failed", rows: failed.map((row) => taskRow(row, true)) },
		{ title: "Stuck or ready for review", rows: ready.map((row) => taskRow(row)) },
		{ title: "New answers", rows: answers.map((row) => taskRow(row, true)) },
		{ title: "Answered before", rows: past ? (history.rows ?? []).map((request) => requestRow(request)) : [] },
	];

	const byPriority = [...board.issues].sort((a, b) => (a.priority || 5) - (b.priority || 5) || a.id.localeCompare(b.id, undefined, { numeric: true }));
	const later = byPriority.filter((issue) => LATER.has(issue.stateType ?? ""));
	const states = [...new Set(byPriority.filter((issue) => !later.includes(issue)).map((issue) => issue.state))].sort(
		(a, b) => started(byPriority, b) - started(byPriority, a),
	);
	const issueSections: Section[] = [
		...states.map((state) => ({ title: state, rows: byPriority.filter((issue) => issue.state === state && !later.includes(issue)).map(issueRow) })),
		{ title: "Backlog", rows: more ? later.map(issueRow) : [] },
	];

	const active = tasks.filter((row) => ["working", "stuck", "failed"].includes(stateOf(row, taskOf.get(row.row))));
	const issueOfRow = (row: SelectionRow) => taskOf.get(row.row)?.issue;
	const inProgress = byPriority.filter((issue) => issue.stateType === "started" && !active.some((row) => issueOfRow(row) === issue.id));
	const upNext = byPriority.filter((issue) => issue.stateType === "unstarted" && !chats.some((row) => issueOfRow(row) === issue.id)).slice(0, 10);
	const since = startOfYesterday();
	const finished = board.finished ?? [];
	const doneTasks = tasks.filter((row) => taskOf.get(row.row)?.done && row.touchedAt >= since && !active.includes(row) && !finished.some((issue) => issue.id === issueOfRow(row)));
	const todaySections: Section[] = [
		{ title: "In progress", rows: [...active.map((row) => taskRow(row)), ...inProgress.map(issueRow)] },
		{ title: "Up next", rows: upNext.map(issueRow) },
		{ title: "Done since yesterday", rows: [...finished.map(issueRow), ...doneTasks.map((row) => taskRow(row))] },
	];

	const repoOfRow = (row: SelectionRow) => repoOf(taskOf.get(row.row)?.folder) ?? "Chats";
	// A goal's tasks stand in its plan, in landing order, instead of under their repository.
	const planned = new Set<string>();
	const goalSections = (board.goals ?? [])
		.filter((goal) => goal.state === "active")
		.map((goal): Section => ({
			title: goal.title,
			count: `${goal.fixes.filter((fix) => fix.state === "done").length} of ${goal.fixes.filter((fix) => fix.state !== "dropped").length} done`,
			rows: goal.fixes.map((fix) => {
				const row = isClosed(fix) || planned.has(fix.session ?? "") ? undefined : chats.find((each) => each.row === fix.session);
				if (row === undefined) return goalFixRow(goal, fix);
				planned.add(row.row);
				const task = taskRow(row);
				const waits = waitsOf(goal, fix);
				return { ...task, end: [...task.end, fix.id], facts: [task.facts[0], waits.length > 0 ? `Waits on ${waits.join(", ")}` : undefined, fix.flag, ...task.facts.slice(1)] };
			}),
		}));
	const loose = tasks.filter((row) => !planned.has(row.row));
	const repos = [...new Set(loose.map(repoOfRow))].sort((a, b) => Number(a === "Chats") - Number(b === "Chats") || a.localeCompare(b));
	const taskSections: Section[] = [
		...goalSections,
		...repos.map((repo) => ({ title: repo, rows: loose.filter((row) => repoOfRow(row) === repo).map((row) => taskRow(row)) })),
		{ title: "Queued fixes", rows: (board.fixes ?? []).map(fixRow) },
		{ title: "Stashed", rows: stashed.filter((row) => !planned.has(row.row)).map((row) => taskRow(row)) },
		{ title: "Cleaned up", rows: more ? away.map(awayRow) : [] },
	];
	const searchSections: Section[] = [{ title: "Results", rows: (found?.issues ?? []).map(issueRow) }];

	const every = { inbox: inboxSections, today: todaySections, issues: issueSections, tasks: taskSections, machines: NONE, search: searchSections };
	const seen = (sections: readonly Section[]) => sections.map((section) => ({ ...section, rows: section.rows.filter((row) => !hidden.has(row.key)) }));
	const hiddenRows = [...new Map(Object.values(every).flatMap((sections) => sections.flatMap(({ rows }) => rows)).filter((row) => hidden.has(row.key)).map((row) => [row.key, row])).values()];
	const sections = showHidden ? [{ title: "Hidden", rows: hiddenRows }] : seen(every[tab]);
	const needsYou = seen(inboxSections.slice(0, -1)).reduce((sum, section) => sum + section.rows.length, 0);

	const search = (text: string) => {
		if (text.trim() === "" || write === undefined) return;
		setFound({ text, status: "Searching Linear…" });
		void overlap((ctx) => write.search({ text: text.trim() }, ctx)).then((result) => {
			if (result.kind === "failed") return setFound({ text, status: result.error });
			if (result.kind !== "done") return;
			setFound({ text, issues: result.value, ...(result.value.length === 0 ? { status: `No issues match “${text}”.` } : {}) });
			const [only] = result.value;
			// A pasted link or id is one issue: straight to launching it, unless it is taken on or finished.
			const asked = only && result.value.length === 1 && text.toUpperCase().includes(only.id);
			if (asked && !["completed", "canceled"].includes(only.stateType ?? "") && !chats.some((row) => issueOfRow(row) === only.id))
				setLaunching({ draft: issueDraft(only) });
		});
	};
	const change = (next: Tab) => {
		setTab(next);
		setShowHidden(false);
		setSaid(undefined);
	};
	const toSearch = () => {
		change("search");
		requestAnimationFrame(() => searchField.current?.select());
	};

	const loading = sessions.kind === "loading" || (tab === "inbox" && inbox.rows === undefined && inbox.error === undefined);
	const empty = showHidden
		? "Nothing hidden. Press h on a row to hide it."
		: loading
			? "Loading…"
			: {
					inbox: "Nothing needs you right now.",
					today: "Nothing in flight.",
					issues: later.length > 0 ? undefined : board.refreshedAt > 0 ? "No open issues assigned to you." : "Reading Linear…",
					tasks: away.length > 0 ? undefined : "No tasks yet. Press n to start one, or w to queue a fix.",
					machines: undefined,
					search: found?.status ?? "Search by words, or paste an issue's link or id.",
				}[tab];
	const error = action.error ?? inbox.error ?? history.error ?? (hold.kind === "failed" ? hold.error : sessions.kind === "failed" ? sessions.error : undefined);
	const toggleMore = () => (tab === "inbox" ? setPast(!past) : setMore(!more));
	const moreLabel = tab === "inbox" ? (past ? "Hide history" : "Show history") : tab === "issues" && later.length > 0 ? (more ? "Hide the backlog" : `Show ${later.length} in the backlog`) : tab === "tasks" && away.length > 0 ? (more ? "Hide cleaned up tasks" : `Show ${away.length} cleaned up`) : undefined;

	const onKey = (key: string): boolean => {
		if (/^[1-5]$/.test(key)) change(TABS[Number(key) - 1]!);
		else if (key === "c" && command) talk.current?.focus();
		else if (key === "r") read(true);
		else if (key === "x") toggleMore();
		else if (key === "H") setShowHidden(!showHidden);
		else if (key === "Escape" && showHidden) setShowHidden(false);
		else if (key === "n" && canWrite) setAsking("task");
		else if (key === "w" && canWrite) setAsking("fix");
		else if (key === "a" && tab === "inbox") askCleanAll();
		else if (key === "/") toSearch();
		else if (key === "?") setKeys(true);
		else return false;
		return true;
	};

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
				{stopping && (
					<Stopper
						key={stopping.row.row}
						session={stopping.row.row as SessionId}
						conversation={mainOf(stopping.row)}
						onDone={() => {
							setStopping(undefined);
							stopping.then?.();
						}}
					/>
				)}
				{doing && (
					<Doing
						key={doing.id}
						label={doing.label}
						work={doing.work}
						onDone={(told) => {
							setDoing(undefined);
							setSaid(told);
						}}
					/>
				)}
				{said && !doing && (
					<p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
						<span className="flex-1">{said}</span>
						<Button size="xs" variant="ghost" onClick={() => setSaid(undefined)}>Dismiss</Button>
					</p>
				)}
				{rules && <Rules workspace={rules} onDone={() => setRules(undefined)} />}
				{!rules && board.coordinator && <RulesCheck workspace={board.coordinator} />}
				<ErrorLine text={error} />
				{board.problem && ["issues", "today"].includes(tab) && <ErrorLine text={board.problem} />}
				<Tabs value={tab} onValueChange={(next: string) => change(next as Tab)} className="flex-1">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<TabsList ref={tabs} className="max-w-full justify-start overflow-x-auto [scrollbar-width:none]">
							<TabsTrigger value="inbox" className="px-3">Inbox<Count of={needsYou} /></TabsTrigger>
							<TabsTrigger value="today" className="px-3">Today</TabsTrigger>
							<TabsTrigger value="issues" className="px-3">Issues<Count of={board.issues.length} /></TabsTrigger>
							<TabsTrigger value="tasks" className="px-3">Tasks<Count of={tasks.length} /></TabsTrigger>
							<TabsTrigger value="machines" className="px-3">Machines</TabsTrigger>
							{tab === "search" && <TabsTrigger value="search" className="px-3">Search</TabsTrigger>}
						</TabsList>
						<span className="flex w-full items-center justify-end gap-1 text-xs text-muted-foreground @xl:w-auto">
							{["issues", "today"].includes(tab) && board.refreshedAt > 0 && <span className="mr-auto pr-1">Read {ago(board.refreshedAt)}</span>}
							<Button size="sm" variant="ghost" onClick={toSearch}><SearchIcon data-icon="inline-start" />Search</Button>
							<Button size="sm" variant="ghost" disabled={!canWrite} onClick={() => setAsking("task")}><PlusIcon data-icon="inline-start" />New task</Button>
						</span>
					</div>
					<TabsContent value={tab} className="flex flex-col">
						{tab === "search" && !showHidden && (
							<form
								className="pt-2"
								onSubmit={(event) => {
									event.preventDefault();
									search(searchField.current?.value ?? "");
								}}
							>
								<InputGroup>
									<InputGroupInput
										ref={searchField}
										autoFocus
										aria-label="Search Linear"
										placeholder="Words, or an issue's link or id"
										defaultValue={found?.text}
										onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
									/>
									<InputGroupAddon align="inline-end"><InputGroupButton type="submit">Search</InputGroupButton></InputGroupAddon>
								</InputGroup>
							</form>
						)}
						{tab === "machines" && !showHidden && (
							<Machines rootId={rootId} write={write} chatHref={to} ask={setQuestion} run={run} busy={doing !== undefined} onKey={onKey} />
						)}
						{(tab !== "machines" || showHidden) && <List
							key={`${tab} ${showHidden}`}
							sections={sections}
							empty={empty}
							onKey={onKey}
							keys={[["n", "new"], ["/", "search"], ["?", "all keys"]]}
						>
							{moreLabel && !showHidden && (
								<Button size="sm" variant="ghost" className="text-muted-foreground" onClick={toggleMore}>{moreLabel}</Button>
							)}
							{hiddenRows.length > 0 && !showHidden && (
								<Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setShowHidden(true)}>{hiddenRows.length} hidden</Button>
							)}
							{showHidden && (
								<Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setShowHidden(false)}>Back</Button>
							)}
						</List>}
					</TabsContent>
				</Tabs>
			</div>
			</div>
			{launching && (
				<LaunchModal
					rootId={rootId}
					thing={thing}
					draft={launching.draft}
					onDone={launching.onDone}
					onClose={() => setLaunching(undefined)}
				/>
			)}
			{answering && <Answer key={answering.request} {...answering} onClose={closeAnswer} />}
			{asking === "task" && (
				<Prompt title="New task" placeholder="What should it do?" verb="Continue" onSubmit={(goal) => setLaunching({ draft: goalDraft(goal) })} onClose={() => setAsking(undefined)} />
			)}
			{asking === "fix" && (
				<Prompt
					title="Queue a fix"
					placeholder="One sentence. Nothing starts yet."
					verb="Queue it"
					onSubmit={(text) => write && on((ctx) => write.queueFix({ id: uuidv7(), text: text.slice(0, 1000), at: Date.now() }, ctx))}
					onClose={() => setAsking(undefined)}
				/>
			)}
			{question && <Confirm question={question} onClose={() => setQuestion(undefined)} />}
			{keys && <Keys onClose={() => setKeys(false)} />}
		</div>
	);
}

/** What a search answered, or how it stands. */
type Found = { readonly text: string; readonly status?: string; readonly issues?: readonly Issue[] };

const startOfYesterday = () => {
	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
};

const STAGE_ORDER: readonly Pull["stage"][] = ["merge", "review", "draft", "merged", "closed"];
const STAGES: Record<Pull["stage"], string> = { draft: "draft", review: "in review", merge: "ready to merge", merged: "merged", closed: "closed" };

/** The pull requests `urls` name as GitHub has them, asked again each minute while the page shows. */
function usePulls(urls: readonly (string | undefined)[], ask: ((urls: string[]) => Promise<readonly Pull[]>) | undefined): ReadonlyMap<string, Pull> {
	const wanted = [...new Set(urls.filter((url) => url !== undefined))].sort().slice(0, 40).join(" ");
	const [pulls, setPulls] = useState<ReadonlyMap<string, Pull>>(new Map());
	const latest = useRef(ask);
	latest.current = ask;
	const can = ask !== undefined;
	useEffect(() => {
		if (wanted === "" || !can) return;
		let live = true;
		const look = () => {
			if (document.visibilityState !== "visible") return;
			void latest.current?.(wanted.split(" ")).then((read) => live && setPulls((before) => new Map([...before, ...read.map((pull) => [pull.url, pull] as const)])));
		};
		look();
		const timer = setInterval(look, 60_000);
		return () => {
			live = false;
			clearInterval(timer);
		};
	}, [wanted, can]);
	return pulls;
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
