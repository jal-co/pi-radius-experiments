import { arr, EpochMs, NO_TIME, obj, oneOf, type Static } from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ExtraUsage } from "./limit.ts";

/** What keeps an account out whatever its limit: it is gone, isn't a subscription's sign-in, or its sign-in ended. */
export const Problem = oneOf("none", "gone", "notSubscription", "signIn");

/** What is known of an account. `checkedAt`: Anthropic last told its extra usage. `triedAt`: it was last asked. */
export const Account = obj({
	account: ProviderId,
	exhaustedUntil: EpochMs,
	extraUsage: ExtraUsage,
	checkedAt: EpochMs,
	triedAt: EpochMs,
	problem: Problem,
});
export type Account = Static<typeof Account>;
export const Accounts = arr(Account);

export const unseen = (account: ProviderId): Account => ({
	account,
	exhaustedUntil: NO_TIME,
	extraUsage: "unknown",
	checkedAt: NO_TIME,
	triedAt: NO_TIME,
	problem: "none",
});

const MINUTE_MS = 60_000;
/** Someone may turn extra usage on at any time. */
const CHECK_MS = 30 * MINUTE_MS;
/** Anthropic also limits how often usage is read. */
const AGAIN_MS = 5 * MINUTE_MS;
/** An "off" that couldn't be confirmed for this long no longer counts. */
const TRUST_MS = 24 * 60 * MINUTE_MS;

export type Standing = "ready" | "limited" | "paid" | "unconfirmed" | Exclude<Static<typeof Problem>, "none">;

/** Whether `account` may answer at `now`, or what keeps it from that. Only one known to have extra usage off may. */
export function standing(account: Account, now: number): Standing {
	if (account.problem !== "none") return account.problem;
	if (account.extraUsage === "on") return "paid";
	if (account.exhaustedUntil > now) return "limited";
	return account.extraUsage === "off" && now - account.checkedAt < TRUST_MS ? "ready" : "unconfirmed";
}

export function checkDue({ extraUsage, checkedAt, triedAt }: Account, now: number): boolean {
	return now - triedAt >= AGAIN_MS && (extraUsage !== "off" || now - checkedAt >= CHECK_MS);
}
