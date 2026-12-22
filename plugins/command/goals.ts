// Goals: the fixes of one effort in landing order, what each waits on, and the organizer that keeps them true to the
// tasks and pull requests (after the Rex coordinator's `rex_work` and its heartbeat). Pure: the server reads and writes.
import type { Board, FollowUp, Goal, GoalFix, Probed, Pull, Task } from "./contract.ts";

const HOURS = 3_600_000;
export const isClosed = (fix: GoalFix) => fix.state !== "open";
export const numberOf = (pr: string) => `#${pr.split("/").at(-1)}`;

/** `fix`'s dependencies that haven't landed. */
export const blockersOf = (goal: Goal, fix: GoalFix): GoalFix[] =>
	goal.fixes.filter((each) => fix.dependsOn.includes(each.id) && !isClosed(each));

/** Whether `fixes`' dependencies name each other's ids only, none of its own, in no circle. */
export function dependencyProblem(fixes: readonly GoalFix[]): string | undefined {
	const byId = new Map(fixes.map((fix) => [fix.id, fix]));
	const done = new Set<string>();
	const visit = (id: string, path: readonly string[]): string | undefined => {
		if (path.includes(id)) return `that would go in a circle: ${[...path.slice(path.indexOf(id)), id].join(" → ")}`;
		if (done.has(id)) return undefined;
		const fix = byId.get(id);
		if (fix === undefined) return `there is no fix ${id} in that goal`;
		for (const next of fix.dependsOn) {
			const problem = visit(next, [...path, id]);
			if (problem !== undefined) return problem;
		}
		done.add(id);
		return undefined;
	};
	for (const { id } of fixes) {
		const problem = visit(id, []);
		if (problem !== undefined) return problem;
	}
	return undefined;
}

const STAGES: Record<Pull["stage"], string> = { draft: "draft", review: "in review", merge: "ready to merge", merged: "merged", closed: "closed" };

/** What a fix waits on: the goal's fixes by id, and pull requests by number. */
export const waitsOf = (goal: Goal, fix: GoalFix): string[] => [...blockersOf(goal, fix).map((each) => each.id), ...(fix.waits ?? []).map((each) => `PR ${numberOf(each)}`)];

/** Where a fix stands, in words. */
export function standingOf(goal: Goal, fix: GoalFix): string {
	if (fix.state === "dropped") return "dropped";
	const pr = fix.pr ? `PR ${numberOf(fix.pr)}${fix.stage ? ` ${STAGES[fix.stage]}` : ""}` : undefined;
	if (fix.state === "done") return pr ? `landed, ${pr}` : "done";
	const waits = waitsOf(goal, fix);
	return [pr ?? (fix.session ? "in progress" : "not started"), ...(waits.length > 0 ? [`waits on ${waits.join(", ")}`] : [])].join(", ");
}

/** The goal's plan, a fix a line in landing order. */
export const planOf = (goal: Goal): string =>
	[
		`Goal ${goal.id}: ${goal.title} (${goal.state})`,
		...goal.fixes.map((fix, at) => `${at + 1}. ${fix.id} ${fix.title}: ${standingOf(goal, fix)}${fix.pr ? ` ${fix.pr}` : ""}${fix.session ? ` [task ${fix.session}]` : ""}`),
	].join("\n");

/** What a task launched for `fix` is told of its goal, after its brief. */
export const goalBrief = (goal: Goal, fix: GoalFix): string =>
	[
		`This is fix ${fix.id} of goal ${goal.id}. The plan, in landing order:`,
		planOf(goal),
		"For a mechanical request to a sibling task, such as merging its base branch or telling you when it pushed, use jalco__command__board__sibling with kind ask. To wait for a PR to land, use it with kind wait and stop: you are told when it lands. kind status shows the plan as it is now. Questions of judgment go to Justin, not to a sibling.",
	].join("\n");

export type Seen = {
	readonly pulls: ReadonlyMap<string, Pull>;
	readonly sessions: ReadonlyMap<string, { readonly state: Probed["state"]; readonly touchedAt?: number | undefined }>;
	readonly now: number;
};

/**
 * `board` with its goals brought up to what was `seen`: fixes linked to their task, pull request and issue; landed ones
 * done; tasks that waited for a pull request told; a goal whose fixes are all closed done. What only Command can act on
 * goes to it in one message. Everything said is in the board's outbox, so it is written in the same commit.
 */
export function organize(board: Board, { pulls, sessions, now }: Seen): Board {
	if (!board.goals?.some((goal) => goal.state === "active")) return board;
	const said: string[] = [];
	const wakes: FollowUp[] = [];
	const goals = board.goals.map((goal): Goal => {
		if (goal.state !== "active") return goal;
		const log = [...(goal.log ?? [])];
		const note = (text: string) => log.push({ at: now, text: text.slice(0, 300) });
		const nameOf = (fix: GoalFix) => `${goal.id} ${fix.id} (${fix.title})`;
		const linked = goal.fixes.map((fix): GoalFix => {
			if (isClosed(fix)) return fix;
			const matches = (task: Task) =>
				task.folder !== undefined && (fix.session !== undefined ? task.session === fix.session : (fix.branch !== undefined && task.branch === fix.branch) || (fix.issue !== undefined && task.issue === fix.issue));
			const task = board.tasks.findLast(matches);
			// A task with several of the goal's fixes: its pull request is the last one's.
			const last = task && goal.fixes.findLast((each) => !isClosed(each) && (each.id === fix.id || each.session === task.session));
			const pr = fix.pr ?? (last?.id === fix.id ? task?.pr : undefined);
			const stage = pr === undefined ? undefined : (pulls.get(pr)?.stage ?? (task?.pr === pr ? task.prStage : undefined) ?? fix.stage);
			const next: GoalFix = {
				...fix,
				...(task === undefined ? {} : { session: task.session }),
				...(fix.branch ?? task?.branch ? { branch: fix.branch ?? task!.branch! } : {}),
				...(fix.issue ?? task?.issue ? { issue: fix.issue ?? task!.issue! } : {}),
				...(pr === undefined ? {} : { pr }),
				...(stage === undefined ? {} : { stage }),
			};
			if (pr !== undefined && fix.pr === undefined) note(`${fix.id} opened ${numberOf(pr)}`);
			if (stage !== "merged") return next;
			note(`${fix.id} landed (${numberOf(pr!)})`);
			const { flag: _flag, waits: _waits, ...landed } = next;
			return { ...landed, state: "done" };
		});
		const plan: Goal = { ...goal, fixes: linked };
		const fixes = linked.map((fix): GoalFix => {
			if (isClosed(fix)) return fix;
			const session = fix.session === undefined ? undefined : sessions.get(fix.session);
			let next = fix;
			// Unblocked: the plan's word, so Command decides what happens; blocked again when a dependency is reopened.
			const blocked = blockersOf(plan, fix).length > 0;
			if (fix.dependsOn.length > 0 && !blocked && fix.unblocked !== true) {
				next = { ...next, unblocked: true };
				note(`${fix.id} is unblocked`);
				said.push(`${nameOf(fix)} is unblocked: nothing it depends on is open any more. ${fix.session ? `Its task is ${fix.session}: tell it to go on, unless it finished already.` : "It isn't started: launch it if Justin approved this goal's work."}`);
			} else if (blocked && fix.unblocked) {
				const { unblocked: _was, ...rest } = next;
				next = rest;
			}
			// Pull requests its task said it waits for.
			const over = (fix.waits ?? []).filter((pr) => ["merged", "closed"].includes(pulls.get(pr)?.stage ?? ""));
			if (over.length > 0) {
				const left = fix.waits!.filter((pr) => !over.includes(pr));
				const { waits: _was, ...rest } = next;
				next = left.length > 0 ? { ...rest, waits: left } : rest;
				for (const pr of over) {
					const landed = pulls.get(pr)!.stage === "merged";
					note(`${fix.id}: ${numberOf(pr)}, which it waited for, ${landed ? "landed" : "was closed"}`);
					if (fix.session !== undefined)
						wakes.push({
							id: `command-landed:${fix.id}:${pr}:${now}`.slice(0, 300),
							session: fix.session,
							at: now,
							text: landed ? `${pr}, which you waited for, has landed. Carry on.` : `${pr}, which you waited for, was closed without merging. Decide what that means for your work; ask Justin if it needs him.`,
						});
				}
				if (session?.state === "archived") said.push(`${nameOf(fix)}: what its task waited for is over, but that task is settled or stashed. Reopen it to go on.`);
			}
			const waiting = blocked || (next.waits?.length ?? 0) > 0;
			const flag =
				next.stage === "closed"
					? "its PR was closed without merging: replace it, or drop the fix"
					: next.pr !== undefined || waiting || fix.session === undefined
						? undefined
						: session?.state === "archived"
							? "its task is settled or stashed, and it has no PR: reopen it, mark it done, or drop it"
							: session?.state === "failed"
								? "its task failed, and it has no PR"
								: session?.state === "idle" && session.touchedAt !== undefined && now - session.touchedAt > 2 * HOURS
									? "its task has been idle for over two hours with no PR"
									: undefined;
			if (flag !== undefined && flag !== fix.flag) said.push(`${nameOf(fix)}: ${flag}.`);
			if (flag !== undefined) return { ...next, flag };
			const { flag: _was, ...rest } = next;
			return rest;
		});
		const over = fixes.length > 0 && fixes.every(isClosed);
		if (over) {
			const landed = fixes.filter((fix) => fix.state === "done").length;
			note("finished");
			said.push(`${goal.id} (${goal.title}) is finished: ${landed} done${landed < fixes.length ? `, ${fixes.length - landed} dropped` : ""}.`);
		}
		return { ...goal, fixes, ...(over ? { state: "done" as const } : {}), ...(log.length > 0 ? { log: log.slice(-50) } : {}) };
	});
	const news: FollowUp[] =
		said.length > 0 && board.coordinator !== null
			? [{ id: `command-goals:${now}`, session: board.coordinator, at: now, text: `Goals:\n${said.map((line) => `- ${line}`).join("\n")}`.slice(0, 20_000) }]
			: [];
	const more = [...wakes, ...news];
	return { ...board, goals, ...(more.length > 0 ? { outbox: [...(board.outbox ?? []), ...more].slice(-100) } : {}) };
}
