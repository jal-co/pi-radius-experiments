// What the page says of the sessions: which wait for the person, which work, and the rest. The order and the kinds of
// waiting are the board's Inbox; what is stashed is in none of them.
import type { RequestInboxPage, SelectionRow, Static, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import type { CommandSays, CommandTask } from "./from-command.ts";
import { isStashed } from "./stash.ts";

export type Session = Pick<
	SelectionRow<WorkspaceId>,
	"row" | "name" | "parent" | "touchedAt" | "attention" | "summary" | "marks"
>;
export type Request = Pick<
	Static<typeof RequestInboxPage>["rows"][number],
	"request" | "description" | "asker" | "raisedAt" | "conversation"
>;

export type Wait = {
	readonly key: string;
	readonly kind: "asks" | "merge" | "merged" | "failed" | "stuck" | "ready" | "answer";
	readonly title: string;
	readonly why: string;
	readonly at: number;
	/** Where it is answered; a request no session raised is in Pi's own Inbox. */
	readonly session?: Session | undefined;
	readonly request?: Request["request"] | undefined;
};

export type Standing = {
	readonly waiting: readonly Wait[];
	readonly working: readonly Session[];
	readonly earlier: readonly Session[];
};

const ORDER = ["asks", "merge", "merged", "failed", "stuck", "ready", "answer"] as const;

/** What a session waits for, where it raised no request. */
function waitOf(session: Session, task: CommandTask | undefined): Pick<Wait, "kind" | "why"> | undefined {
	const mark = markOf(session);
	const why = (said: string) => (task?.note ? `${said}: ${task.note}` : said);
	if (mark === "failed") {
		const reason = reasonOf(session);
		return { kind: "failed", why: reason === undefined ? "Failed" : `Failed: ${reason.replaceAll("_", " ")}` };
	}
	if (task?.says === "merge") return { kind: "merge", why: why("Ready to merge") };
	if (task?.says === "merged") return { kind: "merged", why: "Merged, ready to clean up" };
	if (mark === "working") return undefined;
	if (task?.says === "stuck") return { kind: "stuck", why: why("Stuck") };
	if (task?.says === "ready") return { kind: "ready", why: why("Ready for you") };
	return mark === "unread" ? { kind: "answer", why: "New answer" } : undefined;
}

export function standingOf(
	sessions: Iterable<Session>,
	requests: readonly Request[],
	{ tasks, coordinator, answered, hidden }: CommandSays,
	now: number,
): Standing {
	const rows = new Map<string, Session>();
	for (const session of sessions) if (!rows.has(session.row)) rows.set(session.row, session);
	const open = requests.filter(({ request }) => !answered.includes(request) && !hidden.includes(request));
	const askedAt = new Map<string, number>();
	for (const { conversation, raisedAt } of open)
		if (conversation) askedAt.set(conversation.session, Math.max(raisedAt, askedAt.get(conversation.session) ?? 0));
	const away = new Set<string>();
	for (const session of rows.values())
		if (isStashed(session, askedAt.get(session.row) ?? 0, now)) away.add(session.row);

	const waiting: Wait[] = [];
	for (const { request, description, asker, raisedAt, conversation } of open) {
		if (conversation && away.has(conversation.session)) continue;
		const session = conversation && rows.get(conversation.session);
		waiting.push({
			key: request,
			kind: "asks",
			title: session?.name ?? asker,
			why: description,
			at: raisedAt,
			session,
			request,
		});
	}
	const taskOf = new Map(tasks.map((task) => [task.session, task]));
	const working: Session[] = [];
	const earlier: Session[] = [];
	for (const session of rows.values()) {
		if (away.has(session.row) || askedAt.has(session.row)) continue;
		const wait =
			session.row === coordinator || hidden.includes(session.row)
				? undefined
				: waitOf(session, taskOf.get(session.row));
		if (wait) waiting.push({ key: session.row, title: session.name, at: session.touchedAt, session, ...wait });
		else if (session.attention === "working") working.push(session);
		else earlier.push(session);
	}
	waiting.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.at - a.at);
	const newest = (a: Session, b: Session) => b.touchedAt - a.touchedAt;
	return { waiting, working: working.sort(newest), earlier: earlier.sort(newest) };
}
