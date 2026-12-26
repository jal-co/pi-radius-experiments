// What a reported limit means to a person: how much is used, when it starts over, whether it lasts until then.
import {
	estimatedTimeToHitLimitSeconds,
	type ReportedAllowance,
	type SubscriptionAccount,
	type UsageWindow,
	usageWindowTiming,
} from "./contract.ts";

const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const timestamps = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const clamp = (percent: number) => Math.max(0, Math.min(100, percent));

export const percent = (value: number) => `${Math.round(value)}%`;

export function money(currency: string, value: number): string {
	try {
		return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);
	} catch {
		return `${currency} ${value.toFixed(2)}`;
	}
}

export function timestamp(at: string): string {
	const ms = Date.parse(at);
	return Number.isFinite(ms) ? timestamps.format(ms) : at;
}

export function duration(seconds: number): string {
	if (seconds < 60) return "<1m";
	const minutes = Math.floor(seconds / 60);
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor(minutes / 60) % 24;
	if (days > 0) return `${days}d${hours ? ` ${hours}h` : ""}`;
	if (hours > 0) return `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
	return `${minutes}m`;
}

export type Tone = "neutral" | "warning" | "reached";

export interface LimitView {
	/** For a tight row: `5h`. */
	readonly short: string;
	readonly label: string;
	readonly used: number;
	/** How much of the window is over: where even use would stand. */
	readonly elapsed: number | undefined;
	readonly resets: string;
	readonly forecast: string | undefined;
	readonly tone: Tone;
}

/** Even use is ahead of itself by chance early on; from here on running out is worth a colour. */
const WORTH_A_WARNING = 50;

function windowLength({ durationSeconds: seconds }: UsageWindow): string {
	if (seconds === null) return "";
	if (seconds % 86400 === 0) return `${seconds / 86400}d`;
	return seconds % 3600 === 0 ? `${seconds / 3600}h` : duration(seconds);
}

export function limitView(limit: UsageWindow, now: number): LimitView {
	const timing = usageWindowTiming(limit, new Date(now));
	const untilReset = limit.resetsAt === null ? undefined : Date.parse(limit.resetsAt) - now;
	const runsOutIn = estimatedTimeToHitLimitSeconds({ reported: limit, timing });
	const reached = limit.limitReached === true || limit.usedPercent >= 100;
	const runsOut = Number.isFinite(runsOutIn);
	const length = windowLength(limit);
	return {
		short: length || limit.limitName,
		label: `${limit.limitName}${length && ` ${length}`}`,
		used: clamp(limit.usedPercent),
		elapsed: timing.state === "active" ? timing.elapsedPercent : undefined,
		resets:
			untilReset === undefined
				? "Reset time not reported"
				: untilReset <= 0
					? "Resets now"
					: `Resets in ${duration(untilReset / 1000)}${limit.periodBasis ? " (estimate)" : ""}`,
		forecast: reached
			? "Limit reached"
			: timing.state !== "active"
				? undefined
				: runsOut
					? `Runs out in ${duration(runsOutIn)}`
					: "Lasts until then",
		tone: reached ? "reached" : runsOut && limit.usedPercent >= WORTH_A_WARNING ? "warning" : "neutral",
	};
}

/** An account's limits: those in use, and those a plan has but nothing was spent of. */
export function limitsOf(account: SubscriptionAccount): {
	readonly shown: readonly UsageWindow[];
	readonly unused: readonly UsageWindow[];
} {
	const windows = account.usage?.windows ?? [];
	const used = windows.filter((limit) => limit.usedPercent > 0 || !limit.meteredFeature || limit.limitReached);
	const shown = used.length === 0 ? windows.slice(0, 1) : used;
	return { shown, unused: windows.filter((limit) => !shown.includes(limit)) };
}

/** The `most` fullest limits, in the order the provider gave them. */
export function fullest(limits: readonly UsageWindow[], most: number): readonly UsageWindow[] {
	const kept = new Set(limits.toSorted((a, b) => b.usedPercent - a.usedPercent).slice(0, most));
	return limits.filter((limit) => kept.has(limit));
}

export type Fact = readonly [label: string, value: string];

export function accountFacts({ usage, provider }: SubscriptionAccount): readonly Fact[] {
	if (!usage) return [];
	const besidePlan = provider === "radius" && usage.windows.length > 0;
	const facts: Fact[] = (usage.details ?? []).map(({ label, value }) => [label, value]);
	const { balance, credits, resets } = usage;
	if (credits?.unlimited) facts.push(["Credit balance", "Unlimited"]);
	else if (credits?.balance != null) facts.push(["Credit balance", credits.balance]);
	if (resets) facts.push(["Available resets", numbers.format(resets.available)]);
	if (balance)
		facts.push([
			besidePlan ? "Credit beyond the plan" : "Available credit",
			money(balance.currency, balance.available),
		]);
	if (balance && balance.monthSpend !== null)
		facts.push([
			besidePlan ? "Spent beyond the plan" : "Spent this month",
			money(balance.currency, balance.monthSpend),
		]);
	if (usage.limitReached) facts.push(["Account status", "Limit reached"]);
	return facts;
}

export function allowanceFacts(allowance: ReportedAllowance): readonly Fact[] {
	const facts: Fact[] = [];
	const unit = allowance.unit === "unknown" ? "" : ` ${allowance.unit}`;
	const total = allowance.entitlement !== null && allowance.entitlement > 0 ? allowance.entitlement : undefined;
	if (allowance.unlimited) facts.push(["Allowance", "Unlimited"]);
	else if (allowance.remaining !== null || total !== undefined) {
		const left = allowance.remaining === null ? "Not reported" : numbers.format(allowance.remaining);
		facts.push(["Left", `${left}${total === undefined ? "" : ` of ${numbers.format(total)}`}${unit}`]);
	} else if (allowance.remainingPercent !== null) facts.push(["Left", percent(allowance.remainingPercent)]);
	else facts.push(["Usage", "Not reported"]);
	if (allowance.creditsUsed !== null) facts.push(["Credits used", numbers.format(allowance.creditsUsed)]);
	if (allowance.overagePermitted !== null)
		facts.push(["Overage", allowance.overagePermitted ? "Allowed" : "Not allowed"]);
	if (allowance.overageCount) facts.push(["Over the allowance", numbers.format(allowance.overageCount)]);
	return facts;
}
