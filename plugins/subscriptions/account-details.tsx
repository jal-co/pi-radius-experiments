import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { AccountMark } from "./account-mark.tsx";
import type { SubscriptionAccount, UsageWindow } from "./contract.ts";
import { CreditsOffSwitch } from "./credits-off-switch.tsx";
import { Facts } from "./facts.tsx";
import { Button, ChevronRightIcon, Collapsible, CollapsibleContent, CollapsibleTrigger, ErrorLine } from "./kit/kit.js";
import { LimitMeter } from "./limit-meter.tsx";
import { accountFacts, allowanceFacts, limitsOf, timestamp } from "./limits.ts";
import { messages } from "./messages.ts";
import { tintOf } from "./tint.ts";

/** Everything one account reports: its limits, balance and allowances. */
export function AccountDetails({ account, now }: { readonly account: SubscriptionAccount; readonly now: number }) {
	const { t } = useMessages(messages);
	const { usage, error, stale } = account;
	const { shown, unused } = limitsOf(account);
	const facts = accountFacts(account);
	const allowances = usage?.allowances ?? [];
	const metered = new Set(usage?.windows.map((limit) => limit.meteredFeature));
	const others = allowances.filter((allowance) => !metered.has(allowance.quotaId));
	const empty = usage && shown.length === 0 && facts.length === 0 && others.length === 0;
	const meter = (limit: UsageWindow) => {
		const allowance = allowances.find((each) => each.quotaId === limit.meteredFeature);
		return (
			<div className="flex flex-col gap-1.5" key={`${limit.limitName}:${limit.kind}:${limit.durationSeconds}`}>
				<LimitMeter limit={limit} now={now} tint={tintOf(account)} />
				{allowance ? <Facts facts={allowanceFacts(allowance)} /> : null}
			</div>
		);
	};
	return (
		<section
			aria-label={account.accountName}
			className="flex flex-col gap-3"
			data-subscription-account={account.providerId}
		>
			<header className="flex items-center gap-2">
				<AccountMark account={account} />
				<h3 className="min-w-0 truncate font-medium">{account.accountName}</h3>
				{usage?.plan ? <span className="ms-auto shrink-0 text-muted-foreground">{usage.plan}</span> : null}
			</header>
			<ErrorLine text={error ?? undefined} />
			{stale && usage ? (
				<p className="text-xs text-muted-foreground">{t("lastChecked", timestamp(usage.checkedAt))}</p>
			) : null}
			{shown.map(meter)}
			<Facts facts={facts} />
			{account.provider === "anthropic" ? <CreditsOffSwitch account={account} /> : null}
			{unused.length > 0 ? <Fold title={t("unusedLimits", unused.length)}>{unused.map(meter)}</Fold> : null}
			{others.length > 0 ? (
				<Fold title={t("otherAllowances")}>
					{others.map((allowance) => (
						<div className="flex flex-col gap-1" key={allowance.quotaId}>
							<span className="font-medium">{allowance.label}</span>
							<Facts facts={allowanceFacts(allowance)} />
						</div>
					))}
				</Fold>
			) : null}
			{account.provider === "openai" && !error ? (
				<Button asChild className="self-start" size="sm" variant="outline">
					<a href="https://chatgpt.com/settings/usage" rel="noopener noreferrer" target="_blank">
						{t("viewChatGPTUsage")}
					</a>
				</Button>
			) : empty ? (
				<p className="text-muted-foreground">{t("noMetered")}</p>
			) : null}
		</section>
	);
}

function Fold({ title, children }: { readonly title: string; readonly children: ReactNode }) {
	return (
		<Collapsible>
			<CollapsibleTrigger asChild>
				<Button className="group -ms-2 text-muted-foreground" size="sm" variant="ghost">
					<ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
					{title}
				</Button>
			</CollapsibleTrigger>
			<CollapsibleContent className="flex flex-col gap-3 pt-2">{children}</CollapsibleContent>
		</Collapsible>
	);
}
