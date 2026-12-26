import { oneOf, type Static } from "@earendil-works/pi-roam/v1";

/** Whether an account goes on for money past its plan's limits, as Anthropic last said. */
export const ExtraUsage = oneOf("unknown", "off", "on");
export type ExtraUsage = Static<typeof ExtraUsage>;

const HEADER = "anthropic-ratelimit-unified-";
const MINUTE_MS = 60_000;
/** For a limit without a reset time. */
const UNTOLD_MS = 5 * MINUTE_MS;
/** No plan limit lasts longer than a week. */
const LONGEST_MS = 8 * 24 * 60 * MINUTE_MS;

const USAGE_LIMIT = /usage limit reached(?:\|(\d{10,13}))?/i;

/**
 * Until when the account behind a refused request is at its plan's limit; `undefined` when it isn't. A 429 alone says
 * nothing: Anthropic also sends it for too many requests at once.
 */
export function limitedUntil(status: number, headers: Headers, body: string, now: number): number | undefined {
	if (status < 400) return undefined;
	const said = USAGE_LIMIT.exec(body);
	if (headers.get(`${HEADER}status`) !== "rejected" && said === null) return undefined;
	const retryAfter = Number(headers.get("retry-after") ?? Number.NaN);
	const told = [
		timeOf(headers.get(`${HEADER}reset`)),
		timeOf(said?.[1]),
		retryAfter > 0 ? now + retryAfter * 1000 : undefined,
	].find((time) => time !== undefined && time > now);
	return heldUntil(told ?? now + UNTOLD_MS, now);
}

/** `until` as a time an account may be passed over until. */
export function heldUntil(until: number, now: number): number {
	return Math.round(Math.min(Math.max(until, now + MINUTE_MS), now + LONGEST_MS));
}

/** Whether an answer's headers say that the account goes on for money at its limit, or did for this answer. */
export function paysPastLimit(headers: Headers): boolean {
	return headers.get(`${HEADER}overage-status`)?.startsWith("allowed") === true;
}

function timeOf(told: string | null | undefined): number | undefined {
	if (!told) return undefined;
	const number = Number(told);
	const time = Number.isFinite(number) ? (number < 1e11 ? number * 1000 : number) : Date.parse(told);
	return Number.isFinite(time) ? time : undefined;
}

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";

/** What Anthropic says about extra usage for the account of `token`, which is sent to Anthropic and nowhere else. */
export async function readExtraUsage(token: string, signal: AbortSignal): Promise<ExtraUsage> {
	const response = await fetch(USAGE_URL, {
		headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", Accept: "application/json" },
		redirect: "error",
		signal,
	});
	if (!response.ok) return "unknown";
	const usage = (await response.json()) as { extra_usage?: { is_enabled?: unknown } | null } | null;
	const enabled = usage?.extra_usage?.is_enabled;
	return typeof enabled === "boolean" ? (enabled ? "on" : "off") : "unknown";
}
