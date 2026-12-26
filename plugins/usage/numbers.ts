const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const dayName = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const moment = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const tokens = (count: number) => (count < 1000 ? whole : compact).format(count);
export const exact = (count: number) => whole.format(count);
export const percent = (share: number | null, digits = 1) => (share === null ? "Unknown" : `${share.toFixed(digits)}%`);
export const cost = (usd: number) => (usd > 0 && usd < 0.01 ? "<$0.01" : money.format(usd));
/** A UTC day, `2026-12-24`, as people write it. */
export const dayLabel = (day: string) => dayName.format(new Date(`${day}T00:00:00Z`));
export const when = (time: number) => moment.format(new Date(time));

/** The highest line of a chart and the lines under it: round numbers that hold `highest`. */
export function scaleFor(highest: number): readonly number[] {
	const rough = Math.max(highest, 1) / 3;
	const size = 10 ** Math.floor(Math.log10(rough));
	const step = ([1, 2, 2.5, 5, 10].find((each) => each * size >= rough) ?? 10) * size;
	const lines = Math.ceil(Math.max(highest, 1) / step);
	return Array.from({ length: lines + 1 }, (_, index) => index * step);
}
