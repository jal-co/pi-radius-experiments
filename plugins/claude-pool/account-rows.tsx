// Each account of the pool: how it stands, when it last answered, and a bar per limit of its plan.
import { NO_TIME } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import type { AccountView, UsageWindow } from "./contract.ts";
import {
	Badge,
	cn,
	Item,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemHeader,
	ItemTitle,
	Progress,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { standing } from "./usage.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function AccountRows({
	accounts,
	credits,
	children,
}: {
	readonly accounts: readonly AccountView[];
	readonly credits: boolean;
	/** The accounts' editor, for those who may change them. */
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const now = useNow();
	return (
		// The kit's styles reach what is inside its scope's element, not the element itself.
		<div data-ui="pool">
			<section className="mb-8 flex flex-col gap-3 font-sans" data-pool-accounts="">
				<div className="flex min-h-8 items-center justify-between gap-3 px-1.5">
					<h3 className="text-sm font-medium text-muted-foreground">{t("accounts")}</h3>
					{children}
				</div>
				{accounts.length === 0 ? (
					<p className="px-1.5 text-sm">{t("noAccountsHere")}</p>
				) : (
					<ItemGroup className="gap-2">
						{accounts.map((account) => (
							<Account account={account} key={account.id} now={now} />
						))}
					</ItemGroup>
				)}
				<p className="px-1.5 text-sm text-muted-foreground">
					{t("accountsNote")} {t(credits ? "counts" : "countsAndStops")}
				</p>
			</section>
		</div>
	);
}

function Account({ account, now }: { readonly account: AccountView; readonly now: number }) {
	const { t } = useMessages(messages);
	const { id, state, until, problem, usage, lastUsed } = account;
	// A cooldown that ended since is over: the next request tries the account again.
	const shown = state === "cooling" && until <= now ? "ready" : state;
	const badge =
		shown === "ready"
			? { text: t("stateReady"), tone: "text-success" }
			: shown === "unknown"
				? { text: t("stateUnknown"), tone: "text-muted-foreground" }
				: shown === "cooling"
					? { text: t("stateCooling", until), tone: "text-warning" }
					: shown === "refused"
						? { text: t("stateRefused"), tone: "text-destructive" }
						: { text: t("problem", problem), tone: "text-destructive" };
	return (
		<Item
			className="flex-col items-stretch gap-3"
			data-pool-account={id}
			data-state={shown}
			size="sm"
			variant="outline"
		>
			<ItemHeader className="flex-wrap gap-x-3 gap-y-1">
				<ItemContent className="min-w-0">
					<ItemTitle className="break-all font-mono">{id}</ItemTitle>
					{lastUsed === NO_TIME ? null : <ItemDescription>{t("lastUsed", lastUsed)}</ItemDescription>}
				</ItemContent>
				<Badge className={cn("max-w-full whitespace-normal text-left", badge.tone)} variant="outline">
					{badge.text}
				</Badge>
			</ItemHeader>
			{usage.at === NO_TIME ? (
				<p className="text-sm text-muted-foreground">{t("noUsage")}</p>
			) : (
				<ul className="flex flex-col gap-3">
					{usage.windows.map((window) => (
						<Limit key={window.name} now={now} window={window} />
					))}
				</ul>
			)}
		</Item>
	);
}

function Limit({ window, now }: { readonly window: UsageWindow; readonly now: number }) {
	const { t } = useMessages(messages);
	const { kind, share } = standing(window, now);
	const said = kind === "reset" ? t("hasReset") : kind === "reached" ? t("reached") : t("used", share);
	const { resetsAt } = window;
	const tone =
		kind === "reached"
			? "[&>[data-slot=progress-indicator]]:bg-destructive"
			: kind === "warning"
				? "[&>[data-slot=progress-indicator]]:bg-warning"
				: undefined;
	return (
		<li className="flex flex-col gap-1.5" data-pool-limit={window.name} data-standing={kind}>
			<div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
				<span>{t("limit", window.name)}</span>
				<span className={cn("tabular-nums text-muted-foreground", kind === "reached" && "text-destructive")}>
					{said}
				</span>
			</div>
			<Progress aria-label={t("limit", window.name)} aria-valuetext={said} className={tone} value={share * 100} />
			{kind === "reset" || resetsAt === NO_TIME ? null : (
				<span className="text-xs text-muted-foreground">
					{t(resetsAt - now < DAY ? "resetsToday" : "resets", resetsAt)}
				</span>
			)}
		</li>
	);
}

/** The time, again each minute. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), MINUTE);
		return () => clearInterval(timer);
	}, []);
	return now;
}
