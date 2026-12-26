import type { Context } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewerProps, ViewedFile } from "@earendil-works/pi-roam/v1/web/files";
import { renderAsync } from "docx-preview";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { highlightShadowTextNodes } from "./document-search.ts";
import { sanitizeCssForShadowSheet, sanitizeRenderedSubtree } from "./dom-sanitize.ts";
import { Frame } from "./frame.tsx";
import { Button, DropdownMenuCheckboxItem } from "./kit/kit.js";
import { fetchViewedBytes, type PackageCounts, readPackageCounts, useOfficeLoader } from "./loading.ts";
import { messages } from "./messages.ts";
import { Find, MoreMenu, Toolbar, Zoom } from "./toolbar.tsx";

interface LoadedDocument extends PackageCounts {
	readonly bytes: Uint8Array;
}

async function loadDocument(file: ViewedFile, ctx: Context): Promise<LoadedDocument> {
	const bytes = await fetchViewedBytes(file, ctx);
	return { bytes, ...(await readPackageCounts(bytes)) };
}

const MIN_SCALE = 0.35;
const MIN_FIT = 0.2;
const MAX_SCALE = 3;
const STAGE_PADDING = 16;

// The paper keeps its own colours in both themes: they are the document's.
const STAGE_CSS = `
:host { display: block; min-height: 100%; }
.office-docx-stage {
  box-sizing: border-box;
  display: flex;
  justify-content: center;
  width: max-content;
  min-width: 100%;
  min-height: 100%;
  padding: ${STAGE_PADDING}px;
}
.office-docx-zoom { -webkit-user-select: text; user-select: text; }
.docx-wrapper {
  background: transparent !important;
  padding: 0 !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.docx-wrapper > section.docx {
  background: #ffffff;
  color: #111827;
  box-shadow: var(--float);
  border-radius: 4px;
  margin-bottom: 0 !important;
}
mark.docx-search-hit {
  background: color-mix(in srgb, var(--warning) 45%, transparent);
  color: inherit;
  border-radius: 2px;
}
`;

/** `.docx`: its pages in a shadow root, so no style of the document reaches Pi or the other way round. */
export function OfficeDocumentViewer({ file, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const loaded = useOfficeLoader(file, loadDocument, onStatus);
	const reportStatus = useEffectEvent(onStatus);
	const host = useRef<HTMLDivElement>(null);
	const pages = useRef<HTMLDivElement>(null);

	const [chosen, setChosen] = useState<number>();
	const [fitted, setFitted] = useState(1);
	const [continuous, setContinuous] = useState(false);
	const [showChanges, setShowChanges] = useState(false);
	const [showComments, setShowComments] = useState(false);
	const [query, setQuery] = useState("");
	const [matches, setMatches] = useState(0);
	const scale = chosen ?? fitted;

	const fit = useEffectEvent(() => {
		const paper = pages.current?.querySelector<HTMLElement>("section.docx")?.offsetWidth;
		const room = (host.current?.clientWidth ?? 0) - 2 * STAGE_PADDING;
		if (paper && room > 0) setFitted(Math.max(MIN_FIT, Math.min(1, Math.floor((room / paper) * 100) / 100)));
	});
	const search = useEffectEvent(() => {
		if (pages.current) setMatches(highlightShadowTextNodes(pages.current, query));
	});
	const zoom = useEffectEvent(() => {
		if (pages.current) pages.current.style.zoom = String(scale);
	});

	useEffect(() => {
		const hostElement = host.current;
		if (!loaded || !hostElement) return;
		let cancelled = false;
		const body = hostElement.ownerDocument.createElement("div");
		const style = hostElement.ownerDocument.createElement("div");
		const { bytes } = loaded;
		void renderAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), body, style, {
			className: "docx",
			inWrapper: true,
			ignoreWidth: continuous,
			ignoreHeight: continuous,
			ignoreFonts: false,
			breakPages: !continuous,
			ignoreLastRenderedPageBreak: true,
			experimental: false,
			renderHeaders: true,
			renderFooters: true,
			renderFootnotes: true,
			renderEndnotes: true,
			renderChanges: showChanges,
			renderComments: showComments,
			renderAltChunks: false,
			useBase64URL: true,
		})
			.then(() => {
				if (cancelled) return;
				sanitizeRenderedSubtree(body);
				const rawCss = Array.from(style.querySelectorAll("style"), (each) => each.textContent ?? "").join("\n");
				const shadow = hostElement.shadowRoot ?? hostElement.attachShadow({ mode: "open" });
				if (typeof CSSStyleSheet !== "undefined" && "adoptedStyleSheets" in shadow) {
					try {
						const sheet = new CSSStyleSheet();
						sheet.replaceSync(`${STAGE_CSS}\n${sanitizeCssForShadowSheet(rawCss)}`);
						shadow.adoptedStyleSheets = [sheet];
					} catch {
						// The page still reads without its own styles.
					}
				}
				const stage = hostElement.ownerDocument.createElement("div");
				stage.className = "office-docx-stage";
				const zoomed = hostElement.ownerDocument.createElement("div");
				zoomed.className = "office-docx-zoom";
				zoomed.append(...body.childNodes);
				stage.append(zoomed);
				shadow.replaceChildren(stage);
				pages.current = zoomed;
				zoom();
				fit();
				search();
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				reportStatus({ kind: "failed", text: error instanceof Error ? error.message : t("parseFailed") });
			});
		return () => {
			cancelled = true;
		};
	}, [loaded, continuous, showChanges, showComments, t]);

	useEffect(() => {
		const hostElement = host.current;
		if (!loaded || !hostElement || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(() => fit());
		observer.observe(hostElement);
		return () => observer.disconnect();
	}, [loaded]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the effect event reads the scale.
	useLayoutEffect(() => zoom(), [scale]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the effect event reads the query.
	useEffect(() => search(), [query]);

	if (!loaded) return null;
	const note = [loaded.pages && t("pages", loaded.pages), loaded.words && t("words", loaded.words)]
		.filter(Boolean)
		.join(", ");
	return (
		<Frame data-office-viewer="document">
			<Toolbar
				end={
					<>
						<Find found={t("searchMatches", matches)} onChange={setQuery} value={query} />
						<MoreMenu>
							<DropdownMenuCheckboxItem checked={continuous} onCheckedChange={setContinuous}>
								{t("toggleContinuous")}
							</DropdownMenuCheckboxItem>
							<DropdownMenuCheckboxItem checked={showChanges} onCheckedChange={setShowChanges}>
								{t("toggleChanges")}
							</DropdownMenuCheckboxItem>
							<DropdownMenuCheckboxItem checked={showComments} onCheckedChange={setShowComments}>
								{t("toggleComments")}
							</DropdownMenuCheckboxItem>
						</MoreMenu>
					</>
				}
				note={note}
			>
				<Zoom max={MAX_SCALE} min={MIN_SCALE} onChange={setChosen} scale={scale}>
					<Button
						aria-pressed={chosen === undefined}
						onClick={() => setChosen(undefined)}
						size="sm"
						title={t("zoomFitLabel")}
						variant={chosen === undefined ? "secondary" : "ghost"}
					>
						{t("zoomFit")}
					</Button>
				</Zoom>
			</Toolbar>
			<div className="min-h-0 flex-1 overflow-auto bg-muted">
				{/* The pane's Select All can't reach the text inside the shadow root. */}
				<div className="min-h-full" data-office-docx-host="" ref={host} />
			</div>
		</Frame>
	);
}
