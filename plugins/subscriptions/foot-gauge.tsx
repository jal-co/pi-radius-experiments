import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { AccountMark } from "./account-mark.tsx";
import type { SubscriptionAccount } from "./contract.ts";
import { SubscriptionsIcon } from "./icon.tsx";
import { Button } from "./kit/kit.js";
import { limitsOf, limitView, money, percent } from "./limits.ts";
import { type LimitsActions, LimitsPopover } from "./limits-popover.tsx";
import { messages } from "./messages.ts";
import { Ring } from "./ring.tsx";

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
						{view ? <Ring className="absolute inset-1 size-5" limit={view} /> : null}
						<AccountMark account={featured} size={view ? 10 : 16} />
					</>
				) : (
					<SubscriptionsIcon />
				)}
			</Button>
		</LimitsPopover>
	);
}
