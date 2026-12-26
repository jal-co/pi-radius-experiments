import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { SubscriptionAccount, UsageWindow } from "./contract.ts";
import { EXTRA_USAGE_ON } from "./window-math.ts";

const LIMIT_REFUSAL = /(?<![a-z0-9])429(?![a-z0-9])|rate_limit_error/i;

/** Whether `error` is a request refused for its account's limit. An overloaded service answers otherwise. */
export function isLimitRefusal(error: string | undefined): boolean {
	return error !== undefined && LIMIT_REFUSAL.test(error);
}

/**
 * The Claude accounts that can take over from `from` for `model`, the one with the most room first. Only an account an
 * owner marked as having credits off counts, and never one that Anthropic says goes on for money. Anthropic often
 * refuses to tell an account's usage, so an account without a reading comes last instead of never.
 */
export function nextAccounts(
	accounts: readonly SubscriptionAccount[],
	{ from, model, refused }: { readonly from: string; readonly model: string; readonly refused: ReadonlySet<string> },
): readonly ProviderId[] {
	if (!accounts.some(({ providerId, provider }) => providerId === from && provider === "anthropic")) return [];
	return accounts
		.filter(
			(account) =>
				account.provider === "anthropic" &&
				account.providerId !== from &&
				account.creditsOff === true &&
				!paysPastLimits(account) &&
				!refused.has(account.providerId),
		)
		.map((account) => ({ providerId: account.providerId, used: usedFor(model, account) }))
		.filter(({ used }) => used === undefined || used < 100)
		.toSorted((a, b) => (a.used ?? 100) - (b.used ?? 100))
		.map(({ providerId }) => providerId);
}

/** Whether Anthropic last said that `account` has extra usage on. */
export function paysPastLimits({ usage }: SubscriptionAccount): boolean {
	return (
		usage?.details?.some(({ label, value }) => label === EXTRA_USAGE_ON.label && value === EXTRA_USAGE_ON.value) ===
		true
	);
}

/** How full the fullest limit that counts for `model` is; `undefined` without a current reading. */
function usedFor(model: string, { usage, stale }: SubscriptionAccount): number | undefined {
	if (!usage || stale) return undefined;
	const named = model.toLowerCase();
	const counts = ({ meteredFeature, limitName }: UsageWindow) =>
		meteredFeature === null || named.includes(limitName.toLowerCase());
	const used = usage.windows.filter(counts).map((limit) => (limit.limitReached ? 100 : limit.usedPercent));
	return used.length > 0 ? Math.max(...used) : undefined;
}
