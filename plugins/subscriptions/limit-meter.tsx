import type { UsageWindow } from "./contract.ts";
import { Progress } from "./kit/kit.js";
import { limitView, percent, type Tone } from "./limits.ts";

export const TONES: Record<Tone, string> = {
	neutral: "text-muted-foreground",
	warning: "text-warning",
	reached: "text-destructive",
};

const FILLS: Record<Tone, string> = {
	neutral: "",
	warning: "*:data-[slot=progress-indicator]:bg-warning",
	reached: "*:data-[slot=progress-indicator]:bg-destructive",
};

/** One limit: a bar with a tick where even use would stand, and what comes of it. */
export function LimitMeter({ limit, now }: { readonly limit: UsageWindow; readonly now: number }) {
	const view = limitView(limit, now);
	return (
		<div className="flex flex-col gap-1.5" data-subscription-window={limit.limitName}>
			<div className="flex items-baseline justify-between gap-3">
				<span className="min-w-0 truncate font-medium">{view.label}</span>
				<span className="shrink-0 text-muted-foreground tabular-nums">{percent(view.used)} used</span>
			</div>
			<div className="relative">
				<Progress aria-label={view.label} className={FILLS[view.tone]} value={view.used} />
				{view.elapsed === undefined ? null : (
					<span
						aria-hidden="true"
						className="absolute -inset-y-0.5 w-px bg-foreground"
						style={{ insetInlineStart: `${view.elapsed}%` }}
					/>
				)}
			</div>
			<div className="flex flex-wrap justify-between gap-x-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
				<span>{view.resets}</span>
				<span className={TONES[view.tone]}>{view.forecast}</span>
			</div>
		</div>
	);
}
