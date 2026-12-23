// Stash, for the board and for Command: the marks jalco-sidebar lists a session's stash by, which are the person's own.
// Two plugins share no code, so they are named here; without that plugin nothing declares them, and a stash is refused.
import { type Ctx, MyMarks, type PiRoamPrincipal, type SelectionRow, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";

const FILED = "dbachelder.threads.filed";
const FILED_AT = "dbachelder.threads.filed-at";
const UNTIL = "dbachelder.threads.snoozed-until";
const FAILED_BEFORE = "dbachelder.threads.failed-before";

/** The time of a stash that only the person ends (jalco-sidebar's `INDEFINITE`). */
export const FOREVER = Date.UTC(9999, 11, 31, 23, 59, 59);

type Changes = readonly (readonly [mark: string, value: boolean | number | string])[];

/** Sets marks of the person `ctx` acts as, in the order jalco-sidebar's `filing.ts` does. */
async function write(session: SessionId, changes: Changes, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const marks = await ctx.get(MyMarks, {});
	const row = session as string as WorkspaceId;
	for (const [mark, value] of changes) await marks.set({ workspace: row, row, mark, value }, ctx);
}

export const stash = (session: SessionId, until: number, failed: boolean, ctx: Ctx<PiRoamPrincipal>) =>
	write(session, [[FAILED_BEFORE, failed], [FILED, "snoozed"], [FILED_AT, Date.now()], [UNTIL, until]], ctx);

export const unstash = (session: SessionId, ctx: Ctx<PiRoamPrincipal>) => write(session, [[FILED, "returned"], [FILED_AT, Date.now()], [UNTIL, 0]], ctx);

/**
 * Until when `row` is stashed; `undefined`: it isn't, as its time came, or it failed or asked something since, which is
 * jalco-sidebar's rule (`groupOf`). `askedAt`: when it last asked, where that is known; else what last happened in it.
 */
export function stashedUntil({ marks, attention, touchedAt }: Pick<SelectionRow, "marks" | "attention" | "touchedAt">, now: number, askedAt = attention === "needs-you" ? touchedAt : 0): number | undefined {
	const until = marks[UNTIL];
	if (marks[FILED] !== "snoozed" || typeof until !== "number" || until <= now) return undefined;
	const at = Number(marks[FILED_AT] ?? 0);
	if (askedAt > at || (attention === "failed" && (marks[FAILED_BEFORE] !== true || touchedAt > at))) return undefined;
	return until;
}
