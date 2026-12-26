import { AccountMark } from "./account-mark.tsx";
import type { SubscriptionAccount } from "./contract.ts";
import { cn } from "./kit/kit.js";
import { TONES } from "./limit-meter.tsx";
import type { LimitView } from "./limits.ts";
import { tintOf } from "./tint.ts";

/** An account's logo on a disc of its colour, whose edge fills clockwise with `limit`. Without one, the logo alone. */
export function RingedMark({
	account,
	limit,
	size,
}: {
	readonly account: SubscriptionAccount;
	readonly limit: LimitView | undefined;
	readonly size: number;
}) {
	return (
		<span
			className={cn("relative isolate grid shrink-0 place-items-center", account.stale && "opacity-60")}
			style={{ width: size, height: size }}
		>
			{limit ? <Disc limit={limit} tint={tintOf(account)} /> : null}
			<AccountMark account={account} size={limit ? Math.round(size * 0.54) : 16} />
		</span>
	);
}

function Disc({ limit, tint }: { readonly limit: LimitView; readonly tint: string }) {
	return (
		<svg
			aria-hidden="true"
			className={cn("absolute inset-0 -z-10 size-full -rotate-90", TONES[limit.tone])}
			data-subscriptions-ring=""
			fill="none"
			style={limit.tone === "neutral" ? { color: tint } : undefined}
			viewBox="0 0 26 26"
		>
			<circle cx="13" cy="13" fill="currentColor" fillOpacity="0.18" r="13" />
			{limit.used > 0 ? (
				<circle
					cx="13"
					cy="13"
					pathLength="100"
					r="12.125"
					stroke="currentColor"
					strokeDasharray={limit.used < 100 ? `${limit.used} 100` : undefined}
					strokeLinecap="round"
					strokeWidth="1.75"
				/>
			) : null}
		</svg>
	);
}
