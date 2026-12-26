// Reads a slide deck: the size of its slides and their text, for search. `pptxviewjs` draws them.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { ViewedFile } from "@earendil-works/pi-roam/v1/web/files";
import JSZip from "jszip";
import { fetchViewedBytes } from "./loading.ts";

const PPTX_EMU_PER_PX = 9525;
export const DEFAULT_PPTX_WIDTH_PX = 1280;
export const DEFAULT_PPTX_HEIGHT_PX = 720;

export function computeFittedSlideSize(
	stageWidth: number,
	stageHeight: number,
	slideWidth: number,
	slideHeight: number,
	zoom: number,
): { readonly width: number; readonly height: number } {
	const safeSlideW = Math.max(1, slideWidth);
	const safeSlideH = Math.max(1, slideHeight);
	const availW = Math.max(120, stageWidth - 32);
	const availH = Math.max(90, stageHeight - 32);
	const baseFit = Math.min(availW / safeSlideW, availH / safeSlideH);
	const effectiveScale = Math.max(0.1, Math.min(4, baseFit * zoom));
	const width = Math.max(1, Math.round(safeSlideW * effectiveScale));
	const height = Math.max(1, Math.round((width * safeSlideH) / safeSlideW));
	return { width, height };
}

export interface LoadedPptxData {
	readonly bytes: Uint8Array;
	readonly slideTexts: readonly string[];
	readonly slideWidthPx: number;
	readonly slideHeightPx: number;
}

export async function loadPptxFile(file: ViewedFile, ctx: Context): Promise<LoadedPptxData> {
	const bytes = await fetchViewedBytes(file, ctx);
	const slideTexts: string[] = [];
	let slideWidthPx = DEFAULT_PPTX_WIDTH_PX;
	let slideHeightPx = DEFAULT_PPTX_HEIGHT_PX;
	try {
		const zip = await JSZip.loadAsync(bytes);
		const presEntry = zip.file("ppt/presentation.xml");
		if (presEntry) {
			const presXml = await presEntry.async("string");
			const sldSzTag = presXml.match(/<(?:[a-zA-Z0-9_-]+:)?sldSz\b[^>]*>/)?.[0];
			if (sldSzTag) {
				const cx = Number.parseInt(sldSzTag.match(/\bcx="(\d+)"/)?.[1] ?? "0", 10);
				const cy = Number.parseInt(sldSzTag.match(/\bcy="(\d+)"/)?.[1] ?? "0", 10);
				if (cx > 0 && cy > 0) {
					slideWidthPx = Math.max(160, Math.round(cx / PPTX_EMU_PER_PX));
					slideHeightPx = Math.max(120, Math.round(cy / PPTX_EMU_PER_PX));
				}
			}
		}
		const slidePaths = Object.keys(zip.files)
			.filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
			.sort((a, b) => {
				const na = Number.parseInt(a.match(/slide(\d+)\.xml$/)?.[1] ?? "0", 10);
				const nb = Number.parseInt(b.match(/slide(\d+)\.xml$/)?.[1] ?? "0", 10);
				return na - nb;
			});
		for (const path of slidePaths) {
			const entry = zip.file(path);
			if (!entry) continue;
			const xml = await entry.async("string");
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const lines: string[] = [];
			for (const pNode of Array.from(doc.getElementsByTagName("*"))) {
				if ((pNode.localName || pNode.nodeName) !== "p") continue;
				const runs: string[] = [];
				for (const child of Array.from(pNode.getElementsByTagName("*"))) {
					if ((child.localName || child.nodeName) === "t" && child.textContent) {
						runs.push(child.textContent);
					}
				}
				const line = runs.join("").trim();
				if (line) lines.push(line);
			}
			slideTexts.push(lines.join("\n"));
		}
	} catch {
		// Fall back to PPTXViewer slide count.
	}
	return { bytes, slideTexts, slideWidthPx, slideHeightPx };
}

export function supportsBrowserCanvas2d(): boolean {
	if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) {
		return false;
	}
	if (typeof document === "undefined") return false;
	const probe = document.createElement("canvas");
	return typeof probe.getContext === "function" && probe.getContext("2d") !== null;
}
