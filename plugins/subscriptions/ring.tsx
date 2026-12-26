import { cn } from "./kit/kit.js";
import { TONES } from "./limit-meter.tsx";
import type { LimitView } from "./limits.ts";

/** A limit as a circle that fills clockwise. What it says stands beside it, so screen readers skip it. */
export function Ring({ limit, className }: { readonly limit: LimitView; readonly className?: string }) {
	return (
		<svg
			aria-hidden="true"
			className={cn("shrink-0 -rotate-90", limit.tone === "neutral" ? "text-primary" : TONES[limit.tone], className)}
			data-subscriptions-ring=""
			fill="none"
			strokeWidth="2"
			viewBox="0 0 20 20"
		>
			<circle className="stroke-input" cx="10" cy="10" r="9" />
			{limit.used > 0 ? (
				<circle
					cx="10"
					cy="10"
					pathLength="100"
					r="9"
					stroke="currentColor"
					strokeDasharray={limit.used < 100 ? `${limit.used} 100` : undefined}
				/>
			) : null}
		</svg>
	);
}
