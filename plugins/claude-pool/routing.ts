// The pool's routing state and its rules, on the server: which account a session gets, and which are set aside until
// when. Plain data in a document: every change is one transaction of the server's, which serializes the sessions' requests.
import { createHash } from "node:crypto";
import { arr, int, map, num, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";

/** An account as routing knows it: its token's fingerprint, when it was last given to a session, and its block. */
export const AccountRow = obj({
	id: str(),
	fingerprint: str(),
	/** The turn it was last given to a new session in (higher: later); the lowest goes next. */
	assigned: int({ min: 0 }),
	/** Until when (ms) it is set aside; 0: it isn't. */
	blockedUntil: num({ min: 0 }),
	reason: oneOf("none", "quota", "auth"),
});
export type AccountRow = Static<typeof AccountRow>;

export const RoutingNow = obj({
	accounts: arr(AccountRow),
	/** Each session's account, and when the session last asked (ms): sessions unseen for 30 days are dropped. */
	sessions: map(obj({ account: str(), seen: num() })),
	/** The last turn an account was given in (`AccountRow.assigned`). */
	turn: int({ min: 0 }),
});
export type RoutingNow = Static<typeof RoutingNow>;

export const NO_ROUTING: RoutingNow = { accounts: [], sessions: {}, turn: 0 };

const FORGET_MS = 30 * 24 * 60 * 60 * 1000;

/** An account whose token could be read: its name and token. */
export type Readable = { readonly id: string; readonly token: string };

/** A token's fingerprint: what routing keeps of it, so that a changed token starts with a clean slate. */
export const fingerprintOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Why an account can't take a request now, in words for a session's error. */
export type Unavailable = { readonly id: string; readonly why: string };

/**
 * The account for `session` among `readable` (in their order), none of `excluded`: the session's own while it may answer,
 * else the one given out longest ago. Brings `draft` up to date with the tokens read: a changed token clears its
 * block. `undefined` when none may answer.
 */
export function select(
	draft: RoutingNow,
	readable: readonly Readable[],
	session: string,
	excluded: ReadonlySet<string>,
	now: number,
): Readable | undefined {
	for (const account of readable) {
		const fingerprint = fingerprintOf(account.token);
		const row = draft.accounts.find(({ id }) => id === account.id);
		if (row === undefined) {
			draft.accounts.push({ id: account.id, fingerprint, assigned: 0, blockedUntil: 0, reason: "none" });
		} else if (row.fingerprint !== fingerprint) {
			Object.assign(row, { fingerprint, blockedUntil: 0, reason: "none" });
		}
	}
	for (const [id, { seen }] of Object.entries(draft.sessions)) if (seen < now - FORGET_MS) delete draft.sessions[id];
	const eligible = draft.accounts
		.filter((row) => readable.some(({ id }) => id === row.id) && !excluded.has(row.id) && !(row.blockedUntil > now))
		.toSorted((a, b) => a.assigned - b.assigned || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const previous = draft.sessions[session]?.account;
	const chosen = eligible.find(({ id }) => id === previous) ?? eligible[0];
	if (chosen === undefined) return undefined;
	if (chosen.id !== previous) {
		draft.turn += 1;
		chosen.assigned = draft.turn;
	}
	draft.sessions[session] = { account: chosen.id, seen: now };
	return readable.find(({ id }) => id === chosen.id);
}

/** Sets account `id` aside until `until` for `reason`, while its token is still the one of `fingerprint`. */
export function block(
	draft: RoutingNow,
	id: string,
	fingerprint: string,
	reason: "quota" | "auth",
	until: number,
): void {
	const row = draft.accounts.find((each) => each.id === id && each.fingerprint === fingerprint);
	if (row === undefined) return;
	if (until >= row.blockedUntil) row.reason = reason;
	row.blockedUntil = Math.max(row.blockedUntil, until);
}

/** Drops what routing keeps of accounts no longer set up, and the sessions that went to them. */
export function keepOnly(draft: RoutingNow, ids: readonly string[]): void {
	draft.accounts = draft.accounts.filter(({ id }) => ids.includes(id));
	for (const [session, { account }] of Object.entries(draft.sessions))
		if (!ids.includes(account)) delete draft.sessions[session];
}
