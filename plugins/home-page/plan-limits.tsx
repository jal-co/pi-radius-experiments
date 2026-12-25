// How much of each plan is used. Claude (pool) alone can say, from its accounts' own answers; where nothing can be read
// the page says so and shows no number.
import { useComponent } from "@earendil-works/pi-roam/v1/web";
import { FromPool, type PlanAccount, type PlanWindow } from "./from-pool.ts";
import { cn, Skeleton } from "./kit/kit.js";
import { Heading } from "./rows.tsx";
import { length } from "./words.ts";

export function PlanLimits({ now }: { readonly now: number }) {
	const Pool = useComponent(FromPool);
	return (
		<section aria-labelledby="home-limits">
			<Heading id="home-limits" title="Plan limits" />
			{Pool === undefined ? <None /> : <Pool>{(accounts) => <Accounts accounts={accounts} now={now} />}</Pool>}
		</section>
	);
}

const None = () => (
	<p className="border-b py-3 text-sm text-muted-foreground">None of your model providers reports its limits.</p>
);

function Accounts({ accounts, now }: { readonly accounts: readonly PlanAccount[] | undefined; readonly now: number }) {
	if (accounts === undefined) return <Skeleton className="mt-3 h-10" />;
	if (accounts.length === 0) return <None />;
	return (
		<ul>
			{accounts.map((account) => (
				<Account account={account} key={account.id} now={now} />
			))}
		</ul>
	);
}

/** The limit that stops the account first. */
const tightest = (windows: readonly PlanWindow[]) =>
	windows.reduce<PlanWindow | undefined>((most, each) => (most && most.share >= each.share ? most : each), undefined);

const TONES = { neutral: "text-foreground", warning: "text-warning", reached: "text-destructive" } as const;

function Account({ account, now }: { readonly account: PlanAccount; readonly now: number }) {
	const window = account.problem ? undefined : tightest(account.windows);
	const percent = window && `${Math.round(window.share * 100)}%`;
	const line = account.problem
		? account.problem === "refused"
			? "Its token was refused"
			: "Its token can't be read"
		: window === undefined
			? "Shows after its next answer"
			: window.resetsAt === undefined
				? window.label
				: `${window.label}, resets in ${length(window.resetsAt - now)}`;
	return (
		<li className="flex items-center gap-3 border-b py-2.5 text-sm" data-home-account={account.id}>
			<Ring share={window?.share} tone={window ? TONES[window.standing] : "text-muted-foreground"} />
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">Claude {account.id}</span>
				<span className="block text-muted-foreground">{line}</span>
			</span>
			{window && (
				<span
					className={cn(
						"shrink-0 tabular-nums",
						window.standing === "neutral" ? "text-muted-foreground" : TONES[window.standing],
					)}
				>
					{percent}
				</span>
			)}
		</li>
	);
}

function Ring({ share, tone }: { readonly share: number | undefined; readonly tone: string }) {
	return (
		<svg aria-hidden="true" className={cn("size-8 shrink-0 -rotate-90", tone)} fill="none" viewBox="0 0 32 32">
			<circle className="stroke-input" cx="16" cy="16" r="13" strokeWidth="3" />
			{share !== undefined && share > 0 && (
				<circle
					cx="16"
					cy="16"
					pathLength="100"
					r="13"
					stroke="currentColor"
					strokeDasharray={`${Math.min(share, 1) * 100} 100`}
					strokeWidth="3"
				/>
			)}
		</svg>
	);
}
