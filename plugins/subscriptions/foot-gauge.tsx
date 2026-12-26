import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { AccountMark } from "./account-mark.tsx";
import type { SubscriptionAccount } from "./contract.ts";
import { SubscriptionsIcon } from "./icon.tsx";
import { Button, cn } from "./kit/kit.js";
import { TONES } from "./limit-meter.tsx";
import { limitsOf, limitView, money, percent } from "./limits.ts";
import { type LimitsActions, LimitsPopover } from "./limits-popover.tsx";
import { messages } from "./messages.ts";

const MOST_ACCOUNTS = 3;

/** The sidebar's lines in one small ring, for when it is folded or the lines are hidden. */
export function FootGauge({
	accounts,
	featured,
	collapsed,
	now,
	actions,
}: {
	readonly accounts: readonly SubscriptionAccount[];
	readonly featured: SubscriptionAccount | undefined;
	readonly collapsed: boolean;
	readonly now: number;
	readonly actions: LimitsActions;
}) {
	const { t } = useMessages(messages);
	const first = featured && limitsOf(featured).shown[0];
	const view = first && limitView(first, now);
	const balance = featured?.usage?.balance;
	const said = !featured
		? t("title")
		: view
			? `${featured.accountName}, ${percent(view.used)} used. ${view.resets}`
			: balance
				? `${featured.accountName}, ${money(balance.currency, balance.available)} left`
				: featured.accountName;
	return (
		<LimitsPopover
			accounts={accounts.slice(0, MOST_ACCOUNTS)}
			actions={actions}
			now={now}
			side={collapsed ? "right" : "top"}
		>
			<Button
				aria-label={said}
				className="relative text-sidebar-foreground"
				data-subscriptions-foot-gauge={featured?.providerId ?? ""}
				size="icon-sm"
				title={said}
				variant="ghost"
			>
				{featured ? (
					<>
						{view ? (
							<Ring className={view.tone === "neutral" ? "text-primary" : TONES[view.tone]} used={view.used} />
						) : null}
						<AccountMark account={featured} size={view ? 10 : 16} />
					</>
				) : (
					<SubscriptionsIcon />
				)}
			</Button>
		</LimitsPopover>
	);
}

function Ring({ used, className }: { readonly used: number; readonly className: string }) {
	return (
		<svg
			aria-hidden="true"
			className={cn("absolute inset-1 size-5 -rotate-90", className)}
			fill="none"
			strokeWidth="2"
			viewBox="0 0 20 20"
		>
			<circle className="stroke-input" cx="10" cy="10" r="9" />
			{used > 0 ? (
				<circle cx="10" cy="10" pathLength="100" r="9" stroke="currentColor" strokeDasharray={`${used} 100`} />
			) : null}
		</svg>
	);
}
