import { useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { AccountDetails } from "./account-details.tsx";
import { SubscriptionsIcon } from "./icon.tsx";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, ErrorLine, Skeleton } from "./kit/kit.js";
import { timestamp } from "./limits.ts";
import { messages } from "./messages.ts";
import { RefreshButton } from "./refresh-button.tsx";
import { type SubscriptionPollState, useSubscriptionsData } from "./usage-data.ts";

/** Every account's limits, beside a chat. */
export function SubscriptionsSidePane() {
	const { t } = useMessages(messages);
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	const state = useSubscriptionsData(owner);
	return (
		<div data-ui="subscriptions" style={{ display: "contents" }}>
			<div className="h-full overflow-y-auto font-sans text-sm text-foreground" data-subscriptions-pane="">
				<div className="mx-auto flex min-h-full max-w-xl flex-col gap-6 px-5 py-4">
					{owner ? <Accounts state={state} /> : <ErrorLine text={t("ownersOnly")} />}
				</div>
			</div>
		</div>
	);
}

function Accounts({ state }: { readonly state: SubscriptionPollState }) {
	const { t } = useMessages(messages);
	const { accounts, loading, error, now, refresh } = state;
	if (accounts.length === 0 && loading) return <Skeleton className="h-32" />;
	const checkedAt = accounts.find((account) => account.usage && !account.stale)?.usage?.checkedAt;
	return (
		<>
			<ErrorLine text={error} />
			{accounts.length === 0 && !error ? (
				<Empty>
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<SubscriptionsIcon />
						</EmptyMedia>
						<EmptyTitle>{t("noAccounts")}</EmptyTitle>
						<EmptyDescription>{t("noAccountsHint")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<div className="flex items-center justify-between gap-3 text-muted-foreground">
					<span className="min-w-0 truncate">{checkedAt ? t("checked", timestamp(checkedAt)) : null}</span>
					<RefreshButton loading={loading} onRefresh={refresh} />
				</div>
			)}
			<div className="flex flex-col gap-6 divide-y *:not-last:pb-6">
				{accounts.map((account) => (
					<AccountDetails account={account} key={account.providerId} now={now} />
				))}
			</div>
		</>
	);
}
