import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { SubscriptionAccount } from "./contract.ts";
import { Button, cn } from "./kit/kit.js";
import { TONES } from "./limit-meter.tsx";
import { fullest, limitsOf, limitView, money, percent } from "./limits.ts";
import { type LimitsActions, LimitsPopover } from "./limits-popover.tsx";
import { messages } from "./messages.ts";
import { RingedMark } from "./ringed-mark.tsx";

const MOST_LIMITS = 2;

/** One line for each account above the sidebar's foot. A press shows the rest. */
export function SidebarLimits({
	accounts,
	now,
	actions,
}: {
	readonly accounts: readonly SubscriptionAccount[];
	readonly now: number;
	readonly actions: LimitsActions;
}) {
	const { t } = useMessages(messages);
	return (
		<section
			aria-label={t("title")}
			className="max-h-44 overflow-y-auto border-t p-2 font-sans"
			data-subscriptions-rail=""
		>
			{accounts.map((account) => {
				const [limit] = fullest(limitsOf(account).shown, 1);
				return (
					<LimitsPopover accounts={[account]} actions={actions} key={account.providerId} now={now} side="top">
						<Button
							className="w-full justify-start gap-2 px-1 font-normal text-sidebar-foreground"
							data-subscription-row={account.providerId}
							variant="ghost"
						>
							<RingedMark account={account} limit={limit && limitView(limit, now)} size={26} />
							<span className="min-w-0 flex-1 truncate text-start">{account.accountName}</span>
							<Figures account={account} now={now} />
						</Button>
					</LimitsPopover>
				);
			})}
		</section>
	);
}

function Figures({ account, now }: { readonly account: SubscriptionAccount; readonly now: number }) {
	const { t } = useMessages(messages);
	const { usage } = account;
	const limits = fullest(limitsOf(account).shown, MOST_LIMITS);
	if (limits.length === 0) {
		const said = usage?.balance
			? money(usage.balance.currency, usage.balance.available)
			: account.error
				? t("unavailable")
				: undefined;
		return said ? <span className="text-xs text-muted-foreground tabular-nums">{said}</span> : null;
	}
	return (
		<span className={cn("flex shrink-0 gap-3 text-xs tabular-nums", account.stale && "opacity-60")}>
			{limits.map((limit) => {
				const view = limitView(limit, now);
				return (
					<span className="flex gap-1" key={`${view.label}:${limit.kind}`}>
						<span className="max-w-16 truncate text-muted-foreground">{view.short}</span>
						<span className={view.tone === "neutral" ? undefined : TONES[view.tone]}>{percent(view.used)}</span>
					</span>
				);
			})}
		</span>
	);
}
