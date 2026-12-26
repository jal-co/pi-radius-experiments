import { BACKGROUND_CONTEXT, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type Held, useHeld, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { messages, UsageAdmin, type UsageReport, type UsageWindowDays } from "./contract.ts";
import { UsageWindowSlot } from "./contract.web.ts";
import { Button, ErrorLine, RefreshCwIcon, Skeleton, Tabs, TabsList, TabsTrigger } from "./kit/kit.js";
import { UsageReportView } from "./usage-report.tsx";

const STATUS_READ = ["status"] as const;

function Pane({
	state,
	busy = false,
	children,
}: {
	readonly state: string;
	readonly busy?: boolean;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<div data-ui="usage" style={{ display: "contents" }}>
			<section
				aria-busy={busy}
				aria-label={t("paneTitle")}
				className="h-full overflow-y-auto overscroll-contain bg-background text-sm text-foreground"
				data-usage-pane={state}
			>
				<div className="mx-auto flex min-h-full max-w-2xl flex-col gap-6 p-4">{children}</div>
			</section>
		</div>
	);
}

function Loading() {
	const { t } = useMessages(messages);
	return (
		<div className="flex flex-col gap-4">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-10 w-40" />
			<Skeleton className="h-40 w-full" />
			<Skeleton className="h-24 w-full" />
		</div>
	);
}

export function UsageSidePane() {
	const { t } = useMessages(messages);
	const hold = useHeld(UsageAdmin, {}, STATUS_READ);
	if (hold.kind === "ready") return <UsageOf held={hold.held} />;
	return (
		<Pane busy={hold.kind === "loading"} state={hold.kind}>
			{hold.kind === "loading" ? (
				<Loading />
			) : hold.kind === "failed" ? (
				<ErrorLine text={hold.error} />
			) : (
				<p className="text-muted-foreground">{t("noAccess")}</p>
			)}
		</Pane>
	);
}

function UsageOf({ held }: { readonly held: Held<typeof UsageAdmin, typeof STATUS_READ> }) {
	const { t } = useMessages(messages);
	const [windowDays, setWindowDays] = usePageSlot(UsageWindowSlot);
	const [report, setReport] = useState<UsageReport>();
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string>();
	const running = useRef<AbortController>(undefined);
	const { revision } = held.data.status;

	const read = useCallback(
		(days: UsageWindowDays) => {
			running.current?.abort();
			const run = new AbortController();
			running.current = run;
			setLoading(true);
			setError(undefined);
			void held.plain
				.queryUsage({ windowDays: days }, withAbortSignal(run.signal, BACKGROUND_CONTEXT))
				.then(
					(next) => {
						if (!run.signal.aborted) setReport(next);
					},
					(failure: unknown) => {
						if (!run.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure));
					},
				)
				.finally(() => {
					if (!run.signal.aborted) setLoading(false);
				});
		},
		[held.plain],
	);

	useEffect(() => {
		void revision;
		read(windowDays);
		return () => running.current?.abort();
	}, [read, revision, windowDays]);

	return (
		<Pane busy={loading} state="ready">
			<header className="flex items-center justify-between gap-2">
				<Tabs onValueChange={(next: string) => setWindowDays(next === "30" ? 30 : 7)} value={`${windowDays}`}>
					<TabsList aria-label={t("windowLabel")}>
						<TabsTrigger data-usage-window="7" value="7">
							{t("window7d")}
						</TabsTrigger>
						<TabsTrigger data-usage-window="30" value="30">
							{t("window30d")}
						</TabsTrigger>
					</TabsList>
				</Tabs>
				<Button
					aria-label={t("refresh")}
					data-usage-refresh=""
					onClick={() => read(windowDays)}
					size="icon-sm"
					title={t("refresh")}
					variant="ghost"
				>
					<RefreshCwIcon />
				</Button>
			</header>
			<ErrorLine text={error} />
			{report ? <UsageReportView report={report} /> : loading ? <Loading /> : null}
		</Pane>
	);
}
