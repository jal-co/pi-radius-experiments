import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo, useState } from "react";
import { assignRouteColors, CACHE_COLORS } from "./colors.ts";
import type { CacheRebillEvent, UsageModelSeries, UsageReport } from "./contract.ts";
import { DayChart } from "./day-chart.tsx";
import {
	Button,
	ChevronRightIcon,
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { cost, dayLabel, exact, percent, scaleFor, tokens, when } from "./numbers.ts";

const MISSES_SHOWN = 10;
const routeOf = ({ provider, model }: { readonly provider: string; readonly model: string }) => `${provider}/${model}`;

export function UsageReportView({ report }: { readonly report: UsageReport }) {
	const { t } = useMessages(messages);
	if (report.totals.batches === 0)
		return (
			<Empty data-usage-empty="">
				<EmptyHeader>
					<EmptyTitle>{t("emptyTitle")}</EmptyTitle>
					<EmptyDescription>{t("emptyNote")}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	return (
		<>
			<TokensSection key={report.windowDays} report={report} />
			<CacheSection key={`cache-${report.windowDays}`} report={report} />
			<MissesSection misses={report.cacheRebills} />
			<p className="text-xs text-muted-foreground">{t("footnote")}</p>
		</>
	);
}

function Heading({
	title,
	figure,
	note,
}: {
	readonly title: string;
	readonly figure: ReactNode;
	readonly note: ReactNode;
}) {
	return (
		<header className="flex flex-col gap-0.5">
			<h3 className="text-sm text-muted-foreground">{title}</h3>
			<div className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
				<span className="text-xl font-semibold">{figure}</span>
				<span className="text-muted-foreground">{note}</span>
			</div>
		</header>
	);
}

function TokensSection({ report }: { readonly report: UsageReport }) {
	const { t } = useMessages(messages);
	const [day, setDay] = useState<number>();
	const [lit, setLit] = useState<string>();
	const { colors, orderedSeries } = useMemo(() => assignRouteColors(report.series), [report.series]);
	const lines = useMemo(() => scaleFor(Math.max(...report.days.map(({ total }) => total))), [report.days]);
	const picked = day === undefined ? undefined : report.days[day];
	const shown = picked ?? report.totals;
	return (
		<section aria-label={t("tokensTitle")} className="flex flex-col gap-4" data-usage-section="tokens">
			<Heading
				figure={<span data-usage-total-tokens="">{t("tokenCount", tokens(shown.total))}</span>}
				note={cost(shown.cost)}
				title={picked ? t("tokensOn", dayLabel(picked.day)) : t("tokensTitle")}
			/>
			<DayChart
				day={day}
				days={report.days}
				describe={(index) => {
					const each = report.days[index]!;
					return `${dayLabel(each.day)}: ${t("tokenCount", exact(each.total))}, ${cost(each.cost)}`;
				}}
				lineLabel={tokens}
				lines={lines}
				lit={lit}
				name={t("tokensByDay")}
				onDay={setDay}
				parts={orderedSeries.map((route) => ({
					key: routeOf(route),
					color: colors.get(routeOf(route)) ?? "",
					amounts: route.dailyTokens,
				}))}
			/>
			<ul className="-mx-2 flex flex-col">
				{orderedSeries.map((route) => (
					<ModelRow
						color={colors.get(routeOf(route)) ?? ""}
						count={day === undefined ? route.total : (route.dailyTokens[day] ?? 0)}
						key={routeOf(route)}
						onLit={setLit}
						route={route}
					/>
				))}
			</ul>
		</section>
	);
}

function ModelRow({
	route,
	color,
	count,
	onLit,
}: {
	readonly route: UsageModelSeries;
	readonly color: string;
	/** The tokens of the day in view, or of them all. */
	readonly count: number;
	readonly onLit: (route: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const key = routeOf(route);
	const facts: readonly (readonly [string, string])[] = [
		[t("newInput"), exact(route.input)],
		[t("cacheRead"), exact(route.cacheRead)],
		[t("cacheWrite"), exact(route.cacheWrite)],
		[t("output"), exact(route.output)],
		[t("fromCache"), percent(route.hitRatePercent)],
		[t("cost"), cost(route.cost)],
	];
	return (
		<li data-usage-route={key}>
			<Collapsible>
				<CollapsibleTrigger asChild>
					<Button
						className="group h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal"
						onBlur={() => onLit(undefined)}
						onFocus={() => onLit(key)}
						onPointerEnter={() => onLit(key)}
						onPointerLeave={() => onLit(undefined)}
						variant="ghost"
					>
						<span aria-hidden="true" className="size-2.5 shrink-0 rounded-xs" style={{ background: color }} />
						<span className="min-w-0 truncate" title={key}>
							{route.model}
						</span>
						<span className="min-w-0 shrink-[99] truncate text-muted-foreground">{route.provider}</span>
						<span className="ms-auto shrink-0 tabular-nums">{tokens(count)}</span>
						<ChevronRightIcon className="text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
					</Button>
				</CollapsibleTrigger>
				<CollapsibleContent>
					<dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 ps-6.5 pe-8 pt-0.5 pb-2 text-muted-foreground tabular-nums">
						{facts.map(([label, value]) => (
							<div className="col-span-full grid grid-cols-subgrid" key={label}>
								<dt>{label}</dt>
								<dd className="text-end text-foreground">{value}</dd>
							</div>
						))}
					</dl>
				</CollapsibleContent>
			</Collapsible>
		</li>
	);
}

function CacheSection({ report }: { readonly report: UsageReport }) {
	const { t } = useMessages(messages);
	const [day, setDay] = useState<number>();
	const picked = day === undefined ? undefined : report.days[day];
	const shown = picked ?? report.totals;
	const parts = (["cacheRead", "cacheWrite", "input"] as const).map((key) => ({
		key,
		label: t(key === "input" ? "newInput" : key),
		color: CACHE_COLORS[key],
		count: shown[key],
		amounts: report.days.map((each) => (each.promptTokens > 0 ? (100 * each[key]) / each.promptTokens : 0)),
	}));
	return (
		<section aria-label={t("cacheTitle")} className="flex flex-col gap-4 border-t pt-6" data-usage-section="cache">
			<Heading
				figure={<span data-usage-hit-rate="">{t("cachedShare", percent(shown.hitRatePercent))}</span>}
				note={t("cachedOf", tokens(shown.cacheRead), tokens(shown.promptTokens))}
				title={picked ? t("cacheOn", dayLabel(picked.day)) : t("cacheTitle")}
			/>
			<DayChart
				day={day}
				days={report.days}
				describe={(index) => {
					const each = report.days[index]!;
					return `${dayLabel(each.day)}: ${t("cachedShare", percent(each.hitRatePercent))}`;
				}}
				lineLabel={(share) => `${share}%`}
				lines={[0, 50, 100]}
				name={t("cacheByDay")}
				onDay={setDay}
				parts={parts}
			/>
			<ul className="flex flex-wrap gap-x-4 gap-y-1">
				{parts.map(({ key, label, color, count }) => (
					<li className="flex items-center gap-2" key={key}>
						<span aria-hidden="true" className="size-2.5 shrink-0 rounded-xs" style={{ background: color }} />
						<span className="text-muted-foreground">{label}</span>
						<span className="tabular-nums">{tokens(count)}</span>
					</li>
				))}
			</ul>
		</section>
	);
}

function MissesSection({ misses }: { readonly misses: readonly CacheRebillEvent[] }) {
	const { t } = useMessages(messages);
	const [all, setAll] = useState(false);
	const shown = all ? misses : misses.slice(0, MISSES_SHOWN);
	return (
		<section aria-label={t("missesTitle")} className="flex flex-col gap-3 border-t pt-6" data-usage-section="misses">
			<header className="flex flex-col gap-0.5">
				<h3 className="text-sm font-medium">{t("missesTitle")}</h3>
				<p className="text-muted-foreground">{misses.length === 0 ? t("missesNone") : t("missesNote")}</p>
			</header>
			{shown.length > 0 ? (
				<ul className="flex flex-col gap-3">
					{shown.map((miss) => (
						<li
							className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 tabular-nums"
							data-usage-miss={miss.id}
							key={miss.id}
						>
							<span className="truncate" title={routeOf(miss)}>
								{miss.model}
							</span>
							<span className="text-end">
								{miss.estimatedExtraCost > 0 ? t("extraCost", cost(miss.estimatedExtraCost)) : null}
							</span>
							<span className="truncate text-xs text-muted-foreground">{when(miss.timestamp)}</span>
							<span className="text-end text-xs text-muted-foreground">
								{t("sentAgain", tokens(miss.reBilledTokens), tokens(miss.prevPromptTokens))}
							</span>
						</li>
					))}
				</ul>
			) : null}
			{shown.length < misses.length ? (
				<Button className="self-start" onClick={() => setAll(true)} size="sm" variant="outline">
					{t("showAll", misses.length)}
				</Button>
			) : null}
		</section>
	);
}
