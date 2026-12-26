import { BACKGROUND_CONTEXT, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	formatBytesCompact,
	formatDurationCompact,
	formatPercentCompact,
	formatRateCompact,
	type LinuxPsiWindow,
	PowertoysSystemMetrics,
	type ResolvedMeterRow,
	resolveCurrentRssBytes,
	resolveSystemMeterRows,
	SPARKLINE_HEIGHT,
	SPARKLINE_WIDTH,
	type SystemMetricsSnapshot,
} from "./contract.ts";
import { Button, ChevronRightIcon, cn, Popover, PopoverContent, PopoverTrigger, RefreshCwIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { useRailSlots } from "./rail-slot.ts";
import { Sparkline } from "./sparkline.tsx";

const EMPTY_READ = [] as const;
/** Under 10, where Subscriptions docks its lines in the same place. */
const POWERTOYS_METERS_DOCK_ORDER = 20;
export const METERS_COLLAPSED_STORAGE_KEY = "jalco.powertoys.meters.collapsed";
const DEFAULT_POLL_MS = 2_000;

function readStoredCollapsed(): boolean {
	try {
		return window.localStorage.getItem(METERS_COLLAPSED_STORAGE_KEY) === "true";
	} catch {
		return false;
	}
}

function writeStoredCollapsed(collapsed: boolean): void {
	try {
		window.localStorage.setItem(METERS_COLLAPSED_STORAGE_KEY, collapsed ? "true" : "false");
	} catch {
		// Ignore private-mode storage quotas.
	}
}

/** The colours only say that a figure is out of the ordinary. */
const TONES = "data-[tone=critical]:text-destructive data-[tone=warning]:text-warning";
const POP = {
	section: "flex flex-col gap-1 not-first:border-t not-first:pt-3",
	head: "flex items-baseline justify-between gap-3",
	title: "font-medium",
	sub: "text-xs text-muted-foreground",
	row: "flex items-baseline justify-between gap-3 text-xs",
	key: "shrink-0 text-muted-foreground",
	val: `text-end tabular-nums ${TONES}`,
} as const;

export function SystemMetersDockController() {
	const mounts = useRailSlots("powertoys-meters", POWERTOYS_METERS_DOCK_ORDER);
	const activeMounts = mounts.filter((m) => !m.collapsed);
	const hold = useHeld(PowertoysSystemMetrics, activeMounts.length > 0 ? {} : undefined, EMPTY_READ);
	const client = hold.kind === "ready" ? hold.held.plain : undefined;
	const clientRef = useRef(client);
	clientRef.current = client;

	const [collapsed, setCollapsed] = useState<boolean>(() => readStoredCollapsed());
	const [snapshot, setSnapshot] = useState<SystemMetricsSnapshot | null>(null);

	const toggleCollapsed = useCallback(() => {
		setCollapsed((prev) => {
			const next = !prev;
			writeStoredCollapsed(next);
			return next;
		});
	}, []);

	const shouldPoll = activeMounts.length > 0 && !collapsed && client !== undefined;

	const refreshNow = useCallback(async (signal?: AbortSignal) => {
		const remote = clientRef.current;
		if (!remote) return;
		try {
			const ctx = signal ? withAbortSignal(signal, BACKGROUND_CONTEXT) : BACKGROUND_CONTEXT;
			const next = await remote.read({}, ctx);
			if (!signal?.aborted) {
				setSnapshot(next);
			}
		} catch {
			// Keep previous reading on transient reconnects.
		}
	}, []);

	// Fetch at least one snapshot when mounted & ready (even if collapsed, so the summary line shows live numbers),
	// and poll every `sampleIntervalMs` while expanded & visible.
	useEffect(() => {
		if (activeMounts.length === 0 || client === undefined) return;
		const abort = new AbortController();
		const intervalMs = snapshot?.sampleIntervalMs ?? DEFAULT_POLL_MS;
		let inFlight = false;

		const tick = async () => {
			if (inFlight || abort.signal.aborted || document.visibilityState === "hidden") return;
			inFlight = true;
			try {
				await refreshNow(abort.signal);
			} finally {
				inFlight = false;
			}
		};

		void tick();
		if (!shouldPoll) {
			return () => abort.abort();
		}

		const timer = window.setInterval(() => {
			void tick();
		}, intervalMs);
		const onVis = () => {
			if (document.visibilityState !== "hidden") void tick();
		};
		document.addEventListener("visibilitychange", onVis, { signal: abort.signal });

		return () => {
			window.clearInterval(timer);
			abort.abort();
		};
	}, [activeMounts.length, client, refreshNow, shouldPoll, snapshot?.sampleIntervalMs]);

	if (activeMounts.length === 0) return null;

	return (
		<>
			{activeMounts.map((mount) =>
				createPortal(
					<div data-ui="powertoys">
						<SystemMetersRailSection
							collapsed={collapsed}
							onRefresh={() => void refreshNow()}
							onToggleCollapsed={toggleCollapsed}
							snapshot={snapshot}
						/>
					</div>,
					mount.slot,
					String(mount.id),
				),
			)}
		</>
	);
}

export function SystemMetersRailSection({
	snapshot,
	collapsed,
	onToggleCollapsed,
	onRefresh,
}: {
	readonly snapshot: SystemMetricsSnapshot | null;
	readonly collapsed: boolean;
	readonly onToggleCollapsed: () => void;
	readonly onRefresh: () => void;
}) {
	const { t } = useMessages(messages);

	const rows = useMemo(() => (snapshot ? resolveSystemMeterRows(snapshot) : []), [snapshot]);

	const compactHeadline = useMemo(() => {
		if (!snapshot) return "";
		const parts: string[] = [];
		if (snapshot.cpuPercent !== null) parts.push(`CPU ${formatPercentCompact(snapshot.cpuPercent)}`);
		parts.push(`RAM ${formatPercentCompact(snapshot.ramPercent)}`);
		if (snapshot.storageAvailableBytes !== null) {
			parts.push(`${formatBytesCompact(snapshot.storageAvailableBytes)} free`);
		}
		return parts.join(", ");
	}, [snapshot]);

	return (
		<section aria-label={t("metersTitle")} className="border-t p-2 font-sans" data-powertoys-meters="">
			<header className="flex items-center gap-1">
				<Button
					aria-expanded={!collapsed}
					className="min-w-0 flex-1 justify-start gap-2 px-2 font-normal text-sidebar-foreground"
					data-powertoys-meters-toggle=""
					onClick={onToggleCollapsed}
					variant="ghost"
				>
					<ChevronRightIcon
						className={cn("text-muted-foreground transition-transform", !collapsed && "rotate-90")}
					/>
					<span className="shrink-0">{t("metersTitle")}</span>
					{collapsed && compactHeadline ? (
						<span
							className="ms-auto truncate text-xs text-muted-foreground tabular-nums"
							data-powertoys-meters-summary=""
						>
							{compactHeadline}
						</span>
					) : null}
				</Button>
				{collapsed ? null : (
					<Button
						aria-label={t("metersRefresh")}
						className="text-muted-foreground"
						data-powertoys-meters-refresh=""
						onClick={onRefresh}
						size="icon-sm"
						title={t("metersRefresh")}
						variant="ghost"
					>
						<RefreshCwIcon />
					</Button>
				)}
			</header>

			{!collapsed && rows.length > 0 ? (
				<Popover>
					<PopoverTrigger asChild>
						<Button
							aria-label={t("metersInspectDetails")}
							className="h-auto w-full flex-col items-stretch gap-0.5 p-2 font-normal text-sidebar-foreground"
							data-powertoys-meters-rows=""
							variant="ghost"
						>
							{rows.map((row) => (
								<MeterSparklineRow key={row.id} row={row} />
							))}
						</Button>
					</PopoverTrigger>
					<PopoverContent
						align="end"
						className="max-h-[min(36rem,var(--radix-popover-content-available-height))] w-88 max-w-[calc(100vw-1rem)] overflow-y-auto p-3 font-sans"
						collisionPadding={8}
						side="right"
					>
						{snapshot ? <SystemMetersPopoverContent snapshot={snapshot} /> : null}
					</PopoverContent>
				</Popover>
			) : null}
		</section>
	);
}

function MeterSparklineRow({ row }: { readonly row: ResolvedMeterRow }) {
	return (
		<div
			className="grid min-h-5 grid-cols-[2.5rem_minmax(2.5rem,1fr)_3.5rem] items-center gap-2 text-xs"
			data-kind={row.kind}
			data-powertoys-meter-row={row.id}
			data-severity={row.severity}
			title={row.subtitle}
		>
			<span className="text-start text-muted-foreground">{row.label}</span>
			<span className="block h-3.5">
				<Sparkline
					tone={row.kind === "rss" ? "ram" : row.kind === "swap" || row.kind === "buf" ? "neutral" : row.kind}
					severity={row.severity}
					width={SPARKLINE_WIDTH}
					height={SPARKLINE_HEIGHT}
					strokePath={row.strokePath}
					areaPath={row.areaPath}
					secondaryDashedPath={row.secondaryDashedPath}
				/>
			</span>
			<span
				className={cn("text-end tabular-nums", TONES)}
				data-powertoys-meter-value={row.id}
				data-tone={row.severity}
			>
				{row.value}
			</span>
		</div>
	);
}

function formatCompactPct(val: number): string {
	return val >= 10 ? `${Math.round(val)}%` : `${val.toFixed(1)}%`;
}

/**
 * Formats Linux PSI (`some` = partial ≥1-task wait, `full` = all runnable tasks blocked) into a
 * compact plain-English summary (`<= 24 chars`) plus a full 10s/1m/5m hover tooltip.
 */
function formatPsiDisplay(
	resource: "CPU" | "I/O" | "Memory",
	psi: LinuxPsiWindow,
): { readonly text: string; readonly title: string; readonly tone?: "warning" | "critical" } {
	const some10 = psi.someAvg10;
	const full10 = psi.fullAvg10 ?? 0;
	const burst = psi.windowStallPercent ?? 0;

	const parts: string[] = [];
	if (some10 >= 0.05) {
		parts.push(`${formatCompactPct(some10)} partial`);
	} else if (burst >= 0.1) {
		parts.push(`${formatCompactPct(burst)} burst`);
	}
	if (full10 >= 0.05) {
		parts.push(`${formatCompactPct(full10)} blocked`);
	}
	if (parts.length === 0) {
		if ((psi.someAvg300 ?? 0) >= 0.1) {
			parts.push(`0% (5m ${formatCompactPct(psi.someAvg300!)})`);
		} else if ((psi.someAvg60 ?? 0) >= 0.1) {
			parts.push(`0% (1m ${formatCompactPct(psi.someAvg60!)})`);
		} else {
			parts.push("0%");
		}
	}

	const winSome = [
		`10s ${some10.toFixed(2)}%`,
		psi.someAvg60 !== null ? `1m ${psi.someAvg60.toFixed(2)}%` : null,
		psi.someAvg300 !== null ? `5m ${psi.someAvg300.toFixed(2)}%` : null,
	]
		.filter(Boolean)
		.join(", ");

	const winFull =
		psi.fullAvg10 !== null
			? [
					`10s ${psi.fullAvg10.toFixed(2)}%`,
					psi.fullAvg60 !== null ? `1m ${psi.fullAvg60.toFixed(2)}%` : null,
					psi.fullAvg300 !== null ? `5m ${psi.fullAvg300.toFixed(2)}%` : null,
				]
					.filter(Boolean)
					.join(", ")
			: null;

	const title = `${resource} stall time (Linux PSI), partial (≥1 task waiting): ${winSome}${
		winFull ? `, blocked (all tasks stalled): ${winFull}` : ""
	}`;

	const effective = Math.max(some10, burst);
	const tone = full10 >= 10 || effective >= 40 ? "critical" : full10 >= 1 || effective >= 15 ? "warning" : undefined;

	return { text: parts.join(", "), title, tone };
}

function hasNonZeroPsi(psi: LinuxPsiWindow | null | undefined): psi is LinuxPsiWindow {
	if (!psi) return false;
	return (
		psi.someAvg10 >= 0.05 ||
		(psi.someAvg60 ?? 0) >= 0.1 ||
		(psi.someAvg300 ?? 0) >= 0.1 ||
		(psi.windowStallPercent ?? 0) >= 0.1
	);
}

export function SystemMetersPopoverContent({ snapshot }: { readonly snapshot: SystemMetricsSnapshot }) {
	const currentRss = resolveCurrentRssBytes(snapshot);
	const freePct =
		snapshot.storageAvailableBytes !== null && snapshot.storageTotalBytes && snapshot.storageTotalBytes > 0
			? ((snapshot.storageAvailableBytes / snapshot.storageTotalBytes) * 100).toFixed(1)
			: null;

	const io = snapshot.io;
	const rt = snapshot.runtime;
	const workers = snapshot.workers;

	const cacheDetails: string[] = [];
	if (snapshot.bufferCacheBytes !== null && snapshot.bufferCacheBytes > 0) {
		cacheDetails.push(formatBytesCompact(snapshot.bufferCacheBytes));
	}
	if ((io?.dirtyBytes ?? 0) > 0) {
		cacheDetails.push(`dirty ${formatBytesCompact(io?.dirtyBytes)}`);
	}
	if ((io?.writebackBytes ?? 0) > 0) {
		cacheDetails.push(`wb ${formatBytesCompact(io?.writebackBytes)}`);
	}

	const ioActivityParts: string[] = [];
	const ioIsSyscallSource = io?.source === "process" || io?.source === "rusage";
	if (io && (io.readIops !== null || io.writeIops !== null)) {
		ioActivityParts.push(`R ${Math.round(io.readIops ?? 0)}, W ${Math.round(io.writeIops ?? 0)}`);
	}
	if (io?.busyPercent !== null && io?.busyPercent !== undefined) {
		ioActivityParts.push(`${io.busyPercent.toFixed(1)}% busy`);
	}

	const cpuPsiDisplay = hasNonZeroPsi(snapshot.cpuPsi) ? formatPsiDisplay("CPU", snapshot.cpuPsi) : null;
	const ioPsiWindow: LinuxPsiWindow | null =
		snapshot.ioPsi ??
		(snapshot.ioPressureSomePercent !== null
			? {
					someAvg10: snapshot.ioPressureSomePercent,
					someAvg60: null,
					someAvg300: null,
					fullAvg10: snapshot.ioPressureFullPercent,
					fullAvg60: null,
					fullAvg300: null,
					windowStallPercent: null,
				}
			: null);
	const ioPsiDisplay = ioPsiWindow ? formatPsiDisplay("I/O", ioPsiWindow) : null;
	const memPsiDisplay = hasNonZeroPsi(snapshot.memoryPsi) ? formatPsiDisplay("Memory", snapshot.memoryPsi) : null;

	const runtimeHeadSub = rt
		? `${rt.engine === "bun" ? "Bun" : "Node"} ${rt.runtimeVersion}, up ${formatDurationCompact(rt.uptimeSec)}`
		: `${formatBytesCompact(currentRss)} RSS`;

	const rssExtras: string[] = [];
	if (snapshot.processMemory.vmHwmBytes !== null && snapshot.processMemory.vmHwmBytes > 0) {
		rssExtras.push(`peak ${formatBytesCompact(snapshot.processMemory.vmHwmBytes)}`);
	}
	if (snapshot.processMemory.pssBytes !== null && snapshot.processMemory.pssBytes > 0) {
		rssExtras.push(`${formatBytesCompact(snapshot.processMemory.pssBytes)} PSS`);
	}

	const workerTotal = workers ? workers.running + workers.starting + workers.stopping + workers.failed : 0;
	const workerParts: string[] = [];
	if (workers && workerTotal > 0) {
		workerParts.push(`${workers.running} running`);
		if (workers.starting > 0) workerParts.push(`${workers.starting} starting`);
		if (workers.stopping > 0) workerParts.push(`${workers.stopping} stopping`);
		if (workers.failed > 0) workerParts.push(`${workers.failed} failed`);
		if (workers.rssBytes !== null && workers.rssBytes > 0) {
			workerParts.push(`${formatBytesCompact(workers.rssBytes)} RSS`);
		}
	}

	const eventLoopParts: string[] = [];
	if (rt) {
		if (rt.eventLoopUtilizationPercent !== null) {
			eventLoopParts.push(`ELU ${rt.eventLoopUtilizationPercent.toFixed(1)}%`);
		}
		if (rt.eventLoopLagP95Ms !== null) {
			eventLoopParts.push(`p95 ${rt.eventLoopLagP95Ms.toFixed(1)}ms`);
		}
		if (rt.eventLoopLagP99Ms !== null) {
			eventLoopParts.push(`p99 ${rt.eventLoopLagP99Ms.toFixed(1)}ms`);
		} else if (rt.eventLoopLagMaxMs !== null) {
			eventLoopParts.push(`max ${rt.eventLoopLagMaxMs.toFixed(1)}ms`);
		}
	}
	const eventLoopTone =
		(rt?.eventLoopLagP99Ms ?? 0) >= 200
			? "critical"
			: (rt?.eventLoopLagP99Ms ?? 0) >= 50 || (rt?.eventLoopUtilizationPercent ?? 0) >= 85
				? "warning"
				: undefined;

	const allocGcParts: string[] = [];
	if (rt?.allocRateBytesPerSec !== null && rt?.allocRateBytesPerSec !== undefined) {
		allocGcParts.push(`${formatRateCompact(rt.allocRateBytesPerSec)} alloc`);
	}
	if (rt?.gcCountDelta !== null && rt?.gcCountDelta !== undefined) {
		if (rt.gcCountDelta === 0) {
			allocGcParts.push("0 GC");
		} else {
			const pauseStr =
				rt.gcPauseMsDelta !== null
					? ` (${rt.gcPauseMsDelta.toFixed(1)}ms${
							rt.gcMaxPauseMs !== null && rt.gcCountDelta > 1 ? `, max ${rt.gcMaxPauseMs.toFixed(1)}ms` : ""
						})`
					: "";
			allocGcParts.push(`${rt.gcCountDelta} GC${pauseStr}`);
		}
	}

	const physProcIoTotal = (io?.processReadBytes ?? 0) + (io?.processWriteBytes ?? 0);
	const vfsProcIoTotal = (io?.processReadChars ?? 0) + (io?.processWriteChars ?? 0);

	const fdThreadParts: string[] = [];
	if (rt?.openFds !== null && rt?.openFds !== undefined) {
		const showLimit =
			rt.maxFds !== null && (rt.maxFds <= 16_384 || (rt.maxFds > 0 && rt.openFds / rt.maxFds >= 0.25));
		fdThreadParts.push(showLimit ? `${rt.openFds} / ${rt.maxFds} FDs` : `${rt.openFds} FDs`);
	}
	if (snapshot.processMemory.threads !== null) {
		fdThreadParts.push(`${snapshot.processMemory.threads} threads`);
	}

	return (
		<div className="flex flex-col gap-3" data-powertoys-meters-popover="">
			<div className={POP.section}>
				<div className={POP.head}>
					<span className={POP.title}>{snapshot.hostname}</span>
					<span className={POP.sub}>
						{snapshot.platform}/{snapshot.arch}, {snapshot.logicalCores} cores
					</span>
				</div>
				<div className={POP.row}>
					<span className={POP.key}>CPU use</span>
					<span className={POP.val}>
						{snapshot.cpuPercent === null ? "Sampling…" : `${snapshot.cpuPercent.toFixed(1)}%`}
					</span>
				</div>
				<div className={POP.row}>
					<span className={POP.key}>Load average (1m / 5m / 15m)</span>
					<span className={POP.val}>{snapshot.loadAvg.map((v) => v.toFixed(2)).join(" / ")}</span>
				</div>
				{cpuPsiDisplay ? (
					<div className={POP.row} title={cpuPsiDisplay.title}>
						<span className={POP.key}>CPU wait (PSI)</span>
						<span className={POP.val} data-tone={cpuPsiDisplay.tone}>
							{cpuPsiDisplay.text}
						</span>
					</div>
				) : null}
			</div>

			<div className={POP.section}>
				<div className={POP.head}>
					<span className={POP.title}>Memory, storage & I/O</span>
					<span className={POP.sub}>{snapshot.ramPercent.toFixed(1)}% RAM</span>
				</div>
				<div className={POP.row}>
					<span className={POP.key}>Host RAM</span>
					<span className={POP.val}>
						{formatBytesCompact(snapshot.ramUsedBytes)} / {formatBytesCompact(snapshot.ramTotalBytes)}
					</span>
				</div>
				{cacheDetails.length > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Buffer / page cache</span>
						<span className={POP.val}>{cacheDetails.join(", ")}</span>
					</div>
				) : null}
				{snapshot.swapTotalBytes > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Swap</span>
						<span className={POP.val}>
							{formatBytesCompact(snapshot.swapUsedBytes)} / {formatBytesCompact(snapshot.swapTotalBytes)}
						</span>
					</div>
				) : null}
				{snapshot.storageAvailableBytes !== null && snapshot.storageTotalBytes !== null ? (
					<div className={POP.row}>
						<span className={POP.key}>Disk available</span>
						<span className={POP.val}>
							{formatBytesCompact(snapshot.storageAvailableBytes)} /{" "}
							{formatBytesCompact(snapshot.storageTotalBytes)} ({freePct}%)
						</span>
					</div>
				) : null}
				{io && io.source !== null ? (
					<div className={POP.row}>
						<span className={POP.key}>{ioIsSyscallSource ? "Process I/O rate" : "Disk throughput"}</span>
						<span className={POP.val}>
							{io.readBytesPerSec !== null && io.writeBytesPerSec !== null
								? `R ${formatRateCompact(io.readBytesPerSec)}, W ${formatRateCompact(io.writeBytesPerSec)}`
								: "Sampling…"}
						</span>
					</div>
				) : null}
				{ioActivityParts.length > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>{ioIsSyscallSource ? "I/O ops/s" : "Disk IOPS"}</span>
						<span className={POP.val}>{ioActivityParts.join(", ")}</span>
					</div>
				) : null}
				{ioPsiDisplay ? (
					<div className={POP.row} title={ioPsiDisplay.title}>
						<span className={POP.key}>I/O stall (PSI)</span>
						<span className={POP.val} data-tone={ioPsiDisplay.tone}>
							{ioPsiDisplay.text}
						</span>
					</div>
				) : null}
				{memPsiDisplay ? (
					<div className={POP.row} title={memPsiDisplay.title}>
						<span className={POP.key}>RAM stall (PSI)</span>
						<span className={POP.val} data-tone={memPsiDisplay.tone}>
							{memPsiDisplay.text}
						</span>
					</div>
				) : null}
			</div>

			<div className={POP.section}>
				<div className={POP.head}>
					<span className={POP.title}>Pi Roam runtime</span>
					<span className={POP.sub}>{runtimeHeadSub}</span>
				</div>
				<div className={POP.row}>
					<span className={POP.key}>Server RSS</span>
					<span className={POP.val}>
						{formatBytesCompact(currentRss)}
						{rssExtras.length > 0 ? ` (${rssExtras.join(", ")})` : ""}
					</span>
				</div>
				{workerParts.length > 0 ? (
					<div
						className={POP.row}
						title="Child worker.js processes spawned by Pi Roam (one isolated OS process per active session)"
					>
						<span className={POP.key}>Session workers</span>
						<span className={POP.val} data-tone={workers && workers.failed > 0 ? "warning" : undefined}>
							{workerParts.join(", ")}
						</span>
					</div>
				) : null}
				{snapshot.processMemory.cgroupMemoryBytes !== null ? (
					<div className={POP.row}>
						<span className={POP.key}>Cgroup memory</span>
						<span className={POP.val}>
							{formatBytesCompact(snapshot.processMemory.cgroupMemoryBytes)}
							{rt?.constrainedMemoryBytes ? ` / ${formatBytesCompact(rt.constrainedMemoryBytes)}` : ""}
						</span>
					</div>
				) : null}
				{rt && rt.cpuPercent !== null ? (
					<div className={POP.row}>
						<span className={POP.key}>Process CPU</span>
						<span className={POP.val}>
							{rt.cpuPercent.toFixed(1)}%
							{rt.cpuUserPercent !== null && rt.cpuSysPercent !== null
								? ` (user ${rt.cpuUserPercent.toFixed(1)}%, sys ${rt.cpuSysPercent.toFixed(1)}%)`
								: ""}
						</span>
					</div>
				) : null}
				{eventLoopParts.length > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Event loop</span>
						<span className={POP.val} data-tone={eventLoopTone}>
							{eventLoopParts.join(", ")}
						</span>
					</div>
				) : null}
				<div className={POP.row}>
					<span className={POP.key}>JS heap (used / total)</span>
					<span className={POP.val}>
						{formatBytesCompact(snapshot.processMemory.heapUsedBytes)} /{" "}
						{formatBytesCompact(snapshot.processMemory.heapTotalBytes)}
						{rt?.heapLimitBytes ? ` (limit ${formatBytesCompact(rt.heapLimitBytes)})` : ""}
					</span>
				</div>
				{rt?.engine === "node" && rt.heapOldUsedBytes !== null ? (
					<div className={POP.row}>
						<span className={POP.key}>V8 spaces</span>
						<span className={POP.val}>
							old {formatBytesCompact(rt.heapOldUsedBytes)}, new {formatBytesCompact(rt.heapNewUsedBytes)}, code{" "}
							{formatBytesCompact(rt.heapCodeBytes)}
						</span>
					</div>
				) : null}
				{rt?.engine === "bun" && (rt.jscObjectCount !== null || rt.mimallocCommittedBytes !== null) ? (
					<div className={POP.row}>
						<span className={POP.key}>{rt.allocatorName ? `JSC, ${rt.allocatorName}` : "JSC heap"}</span>
						<span className={POP.val}>
							{[
								rt.jscObjectCount !== null ? `${rt.jscObjectCount.toLocaleString("en-US")} objs` : null,
								rt.mimallocCommittedBytes !== null
									? `${formatBytesCompact(rt.mimallocCommittedBytes)} committed`
									: null,
							]
								.filter(Boolean)
								.join(", ")}
						</span>
					</div>
				) : null}
				{snapshot.processMemory.externalBytes > 0 || snapshot.processMemory.arrayBuffersBytes > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>External / Buffers</span>
						<span className={POP.val}>
							{formatBytesCompact(snapshot.processMemory.externalBytes)}
							{snapshot.processMemory.arrayBuffersBytes > 0
								? ` (${formatBytesCompact(snapshot.processMemory.arrayBuffersBytes)} ArrayBuffers)`
								: ""}
						</span>
					</div>
				) : null}
				{allocGcParts.length > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>{rt?.engine === "bun" ? "Allocation" : "Allocation & GC"}</span>
						<span className={POP.val}>{allocGcParts.join(", ")}</span>
					</div>
				) : null}
				{rt && (rt.detachedContexts ?? 0) > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Detached VM contexts</span>
						<span className={POP.val} data-tone="warning">
							{rt.detachedContexts} detached
							{rt.nativeContexts !== null ? `, ${rt.nativeContexts} native` : ""}
						</span>
					</div>
				) : null}
				{physProcIoTotal > 0 ? (
					<div
						className={POP.row}
						title="Cumulative physical storage bytes read and written by the Pi Roam server and active session workers"
					>
						<span className={POP.key}>Pi Roam disk I/O</span>
						<span className={POP.val}>
							R {formatBytesCompact(io?.processReadBytes)}, W {formatBytesCompact(io?.processWriteBytes)}
						</span>
					</div>
				) : vfsProcIoTotal > 0 ? (
					<div
						className={POP.row}
						title="Cumulative VFS read/write syscall bytes across the Pi Roam server and active session workers"
					>
						<span className={POP.key}>Pi Roam VFS I/O</span>
						<span className={POP.val}>
							R {formatBytesCompact(io?.processReadChars)}, W {formatBytesCompact(io?.processWriteChars)}
						</span>
					</div>
				) : null}
				{rt?.activeResourcesSummary ? (
					<div className={POP.row}>
						<span className={POP.key}>Active handles</span>
						<span className={POP.val}>{rt.activeResourcesSummary}</span>
					</div>
				) : null}
				{fdThreadParts.length > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Descriptors & threads</span>
						<span className={POP.val}>{fdThreadParts.join(", ")}</span>
					</div>
				) : null}
				{rt && (rt.majorPageFaults ?? 0) > 0 ? (
					<div className={POP.row}>
						<span className={POP.key}>Major page faults</span>
						<span className={POP.val} data-tone={(rt.majorPageFaultsDelta ?? 0) > 0 ? "warning" : undefined}>
							{rt.majorPageFaults}
							{(rt.majorPageFaultsDelta ?? 0) > 0 ? ` (+${rt.majorPageFaultsDelta})` : ""}
						</span>
					</div>
				) : null}
			</div>

			{snapshot.gpus.length > 0 ? (
				<div className={POP.section}>
					{snapshot.gpus.map((gpu) => (
						<div key={gpu.id} className="flex flex-col gap-1">
							<div className={POP.head}>
								<span className={POP.title}>{gpu.name}</span>
								<span className={POP.sub}>{gpu.driver}</span>
							</div>
							<div className={POP.row}>
								<span className={POP.key}>Engine busy</span>
								<span className={POP.val}>
									{gpu.busyPercent === null ? "n/a" : `${gpu.busyPercent.toFixed(1)}%`}
								</span>
							</div>
							{gpu.clockCurMhz !== null ? (
								<div className={POP.row}>
									<span className={POP.key}>Graphics clock</span>
									<span className={POP.val}>
										{Math.round(gpu.clockCurMhz)}
										{gpu.clockMaxMhz !== null ? ` / ${Math.round(gpu.clockMaxMhz)}` : ""} MHz
									</span>
								</div>
							) : null}
							{gpu.memoryUsedBytes !== null ? (
								<div className={POP.row}>
									<span className={POP.key}>{gpu.memoryTotalBytes ? "VRAM" : "DRM resident"}</span>
									<span className={POP.val}>
										{formatBytesCompact(gpu.memoryUsedBytes)}
										{gpu.memoryTotalBytes ? ` / ${formatBytesCompact(gpu.memoryTotalBytes)}` : ""}
									</span>
								</div>
							) : null}
							{gpu.engines.map((eng) => (
								<div className={POP.row} key={eng.name}>
									<span className={POP.key}>Engine: {eng.name}</span>
									<span className={POP.val}>
										{eng.busyPercent === null ? "n/a" : `${eng.busyPercent.toFixed(1)}%`}
									</span>
								</div>
							))}
						</div>
					))}
				</div>
			) : null}
		</div>
	);
}
