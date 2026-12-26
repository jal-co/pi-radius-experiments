import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewerProps } from "@earendil-works/pi-roam/v1/web/files";
import { PPTXViewer } from "pptxviewjs";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Highlighted } from "./data-table.tsx";
import { Frame, Nothing } from "./frame.tsx";
import { Button, ChevronLeftIcon, ChevronRightIcon, cn, Input } from "./kit/kit.js";
import { markSelectable, useOfficeLoader } from "./loading.ts";
import { messages } from "./messages.ts";
import {
	computeFittedSlideSize,
	DEFAULT_PPTX_HEIGHT_PX,
	DEFAULT_PPTX_WIDTH_PX,
	type LoadedPptxData,
	loadPptxFile,
	supportsBrowserCanvas2d,
} from "./slides.ts";
import { Find, Toolbar, Zoom } from "./toolbar.tsx";

/** `.pptx`: one slide at a time, drawn on a canvas. */
export function OfficePresentationViewer({ file, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const loaded = useOfficeLoader(file, loadPptxFile, onStatus);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<HTMLDivElement>(null);
	const viewerRef = useRef<PPTXViewer | null>(null);
	const reportStatus = useEffectEvent(onStatus);

	const [slideState, setSlideState] = useState<{
		readonly loaded: LoadedPptxData | undefined;
		readonly index: number;
		readonly count: number;
	}>({ loaded, index: 0, count: 0 });
	if (slideState.loaded !== loaded) {
		setSlideState({ loaded, index: 0, count: 0 });
	}
	const slideIndex = slideState.loaded === loaded ? slideState.index : 0;
	const viewerSlideCount = slideState.loaded === loaded ? slideState.count : 0;
	const setSlideIndex = useCallback((updater: number | ((prev: number) => number)) => {
		setSlideState((prev) => ({
			...prev,
			index: typeof updater === "function" ? updater(prev.index) : updater,
		}));
	}, []);

	const [zoom, setZoom] = useState(1);
	const [searchQuery, setSearchQuery] = useState("");
	const canRenderCanvas = useMemo(() => supportsBrowserCanvas2d(), []);

	const totalSlides = Math.max(viewerSlideCount, loaded?.slideTexts.length ?? 0);
	const clampedSlideIndex = totalSlides > 0 ? Math.max(0, Math.min(slideIndex, totalSlides - 1)) : 0;
	const intrinsicSlideW = loaded?.slideWidthPx ?? DEFAULT_PPTX_WIDTH_PX;
	const intrinsicSlideH = loaded?.slideHeightPx ?? DEFAULT_PPTX_HEIGHT_PX;

	const syncCanvasScale = useCallback(
		(currentZoom: number): { readonly width: number; readonly height: number } | undefined => {
			const stage = stageRef.current;
			if (!stage) return undefined;
			const rect = typeof stage.getBoundingClientRect === "function" ? stage.getBoundingClientRect() : undefined;
			const stageW = stage.clientWidth || Math.round(rect?.width ?? 0) || intrinsicSlideW;
			const stageH = stage.clientHeight || Math.round(rect?.height ?? 0) || intrinsicSlideH;
			const fitted = computeFittedSlideSize(stageW, stageH, intrinsicSlideW, intrinsicSlideH, currentZoom);
			stage.dataset.fittedSize = `${fitted.width}x${fitted.height}`;
			const canvas = canvasRef.current;
			if (canvas) {
				canvas.style.aspectRatio = `${intrinsicSlideW} / ${intrinsicSlideH}`;
				canvas.style.width = `${fitted.width}px`;
				canvas.style.height = `${fitted.height}px`;
			}
			return fitted;
		},
		[intrinsicSlideW, intrinsicSlideH],
	);

	const zoomRef = useRef(zoom);
	zoomRef.current = zoom;
	const renderQueueRef = useRef<Promise<void>>(Promise.resolve());

	const scheduleSlideRedraw = useCallback(() => {
		const viewer = viewerRef.current;
		const canvas = canvasRef.current;
		if (!viewer || !canvas || viewer.getSlideCount() === 0) return;
		syncCanvasScale(zoomRef.current);
		renderQueueRef.current = renderQueueRef.current
			.then(async () => {
				if (viewerRef.current !== viewer) return;
				syncCanvasScale(zoomRef.current);
				await viewer.render(canvas, { quality: "high" });
			})
			.catch(() => {});
	}, [syncCanvasScale]);

	useEffect(() => {
		if (!loaded || !canRenderCanvas) return;
		const canvas = canvasRef.current;
		if (!canvas) return;

		let cancelled = false;
		// Pre-size the canvas CSS box to the presentation's exact intrinsic aspect ratio BEFORE first render
		// so PptxViewJS never initializes against the default 300×150 (2:1) HTML canvas box.
		syncCanvasScale(zoomRef.current);
		const viewer = new PPTXViewer({ canvas, enableThumbnails: false });
		viewerRef.current = viewer;

		void viewer
			.loadFile(loaded.bytes)
			.then(async () => {
				if (cancelled) return;
				setSlideState((prev) => ({ ...prev, count: viewer.getSlideCount() }));
				syncCanvasScale(zoomRef.current);
				await viewer.render(canvas, { quality: "high" });
				syncCanvasScale(zoomRef.current);
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				reportStatus({
					kind: "failed",
					text: err instanceof Error ? err.message : t("parseFailed"),
				});
			});

		return () => {
			cancelled = true;
			viewerRef.current = null;
			viewer.destroy();
		};
	}, [loaded, canRenderCanvas, syncCanvasScale, t]);

	useEffect(() => {
		const viewer = viewerRef.current;
		const canvas = canvasRef.current;
		if (!viewer || !canvas || viewer.getSlideCount() === 0) return;
		if (viewer.getCurrentSlideIndex() === clampedSlideIndex) return;
		syncCanvasScale(zoomRef.current);
		renderQueueRef.current = renderQueueRef.current
			.then(async () => {
				if (viewerRef.current !== viewer) return;
				await viewer.goToSlide(clampedSlideIndex, canvas);
				syncCanvasScale(zoomRef.current);
				await viewer.render(canvas, { quality: "high" });
			})
			.catch(() => {});
	}, [clampedSlideIndex, syncCanvasScale]);

	useLayoutEffect(() => {
		syncCanvasScale(zoom);
		const timer = setTimeout(() => {
			scheduleSlideRedraw();
		}, 90);
		return () => clearTimeout(timer);
	}, [zoom, syncCanvasScale, scheduleSlideRedraw]);

	useEffect(() => {
		if (!loaded) return;
		const stage = stageRef.current;
		if (!stage) return;
		let debounceTimer: ReturnType<typeof setTimeout> | undefined;
		const handleResize = () => {
			syncCanvasScale(zoomRef.current);
			if (debounceTimer !== undefined) clearTimeout(debounceTimer);
			debounceTimer = setTimeout(() => {
				scheduleSlideRedraw();
			}, 120);
		};
		handleResize();
		const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(handleResize) : undefined;
		observer?.observe(stage);
		window.addEventListener("resize", handleResize);
		return () => {
			observer?.disconnect();
			window.removeEventListener("resize", handleResize);
			if (debounceTimer !== undefined) clearTimeout(debounceTimer);
		};
	}, [loaded, syncCanvasScale, scheduleSlideRedraw]);

	const slidesWith = (query: string) => {
		const wanted = query.trim().toLowerCase();
		const texts = wanted ? (loaded?.slideTexts ?? []) : [];
		return texts.flatMap((text, index) => (text.toLowerCase().includes(wanted) ? [index] : []));
	};
	const search = (query: string) => {
		setSearchQuery(query);
		const [first, ...others] = slidesWith(query);
		if (first !== undefined && ![first, ...others].includes(clampedSlideIndex)) setSlideIndex(first);
	};
	const boundSlideIndex = (index: number) => Math.max(0, Math.min(totalSlides - 1, index));
	const moveSlide = (step: number) => setSlideIndex((index) => boundSlideIndex(index + step));
	const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if (
			e.defaultPrevented ||
			e.nativeEvent.isComposing ||
			e.altKey ||
			e.ctrlKey ||
			e.metaKey ||
			e.shiftKey ||
			(e.target as HTMLElement | null)?.tagName === "INPUT"
		)
			return;
		if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
			e.preventDefault();
			moveSlide(e.key === "ArrowLeft" ? -1 : 1);
		}
	};

	if (!loaded) return null;

	const outline = loaded.slideTexts[clampedSlideIndex] ?? "";
	return (
		<Frame data-office-viewer="presentation" onKeyDown={handleKeyDown} tabIndex={-1}>
			<Toolbar
				end={
					<Find found={t("searchSlides", slidesWith(searchQuery).length)} onChange={search} value={searchQuery} />
				}
			>
				<Zoom max={3} min={0.4} onChange={setZoom} scale={zoom} />
			</Toolbar>
			{totalSlides === 0 && !canRenderCanvas ? (
				<Nothing text={t("emptyPresentation")} />
			) : (
				<div
					className={cn("min-h-0 flex-1 bg-muted", zoom > 1 ? "overflow-auto" : "overflow-hidden")}
					data-office-pptx-stage=""
					ref={stageRef}
				>
					<div
						className={cn(
							"flex min-h-full items-center justify-center p-4",
							zoom > 1 ? "w-max min-w-full" : "h-full",
						)}
					>
						{canRenderCanvas ? (
							<canvas
								className="block shrink-0 rounded-sm bg-white shadow-float"
								data-office-pptx-canvas=""
								ref={canvasRef}
							/>
						) : (
							<div
								className="w-full max-w-xl rounded-lg bg-popover p-5 shadow-float"
								data-office-pptx-outline=""
							>
								<p className="mb-2 text-xs text-muted-foreground">
									{t("slidePosition", clampedSlideIndex + 1, totalSlides)}
								</p>
								<div
									className="whitespace-pre-wrap select-text"
									ref={(region) => markSelectable(region, outline.trim() !== "")}
								>
									<Highlighted query={searchQuery} text={outline} />
								</div>
							</div>
						)}
					</div>
				</div>
			)}
			{totalSlides > 0 ? (
				<div className="flex shrink-0 items-center justify-center gap-1 border-t p-2">
					<Button
						aria-label={t("slidePrev")}
						disabled={clampedSlideIndex <= 0}
						onClick={() => moveSlide(-1)}
						size="icon-sm"
						title={t("slidePrev")}
						variant="ghost"
					>
						<ChevronLeftIcon />
					</Button>
					<Input
						aria-label={t("slideNumber")}
						className="h-7 w-10 px-1 text-center tabular-nums"
						inputMode="numeric"
						onChange={(event) => {
							const next = Number.parseInt(event.target.value, 10);
							if (Number.isFinite(next)) setSlideIndex(boundSlideIndex(next - 1));
						}}
						onFocus={(event) => event.target.select()}
						value={clampedSlideIndex + 1}
					/>
					<span className="px-1 text-muted-foreground tabular-nums">{t("ofSlides", totalSlides)}</span>
					<Button
						aria-label={t("slideNext")}
						disabled={clampedSlideIndex >= totalSlides - 1}
						onClick={() => moveSlide(1)}
						size="icon-sm"
						title={t("slideNext")}
						variant="ghost"
					>
						<ChevronRightIcon />
					</Button>
				</div>
			) : null}
		</Frame>
	);
}
