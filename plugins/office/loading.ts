// Reads an opened file once and tells Files when it is shown or why it can't be.
import type { Context } from "@earendil-works/pi-roam/v1";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import type { ViewedFile, ViewerStatus } from "@earendil-works/pi-roam/v1/web/files";
import JSZip from "jszip";
import { useEffect, useEffectEvent, useState } from "react";
import { readPackage } from "./archive.ts";

export function markSelectable(region: HTMLElement | null, hasContent: boolean) {
	// Files keeps previously opened viewers mounted in hidden wrappers. The pane command looks for a marker, not visibility.
	region?.toggleAttribute("data-selectable", hasContent && region.closest("[hidden]") === null);
}

export function useOfficeLoader<T>(
	file: ViewedFile,
	load: (file: ViewedFile, ctx: Context) => Promise<T>,
	onStatus: (status: ViewerStatus) => void,
): T | undefined {
	const action = useAction();
	const [loaded, setLoaded] = useState<{ readonly file: ViewedFile; readonly value: T }>();
	const runOverlap = useEffectEvent(action.overlap);
	const reportStatus = useEffectEvent(onStatus);

	useEffect(() => {
		const controller = new AbortController();
		void runOverlap((ctx) => load(file, withAbortSignal(controller.signal, ctx))).then((res) => {
			if (controller.signal.aborted) return;
			if (res.kind === "failed") {
				reportStatus({ kind: "failed", text: res.error });
				return;
			}
			setLoaded({ file, value: res.value });
		});
		return () => {
			controller.abort();
		};
	}, [file, load]);

	const currentValue = loaded?.file === file ? loaded.value : undefined;
	const readyFile = currentValue !== undefined ? file : undefined;
	useEffect(() => {
		if (readyFile !== undefined) {
			reportStatus({ kind: "shown" });
		}
	}, [readyFile]);

	return currentValue;
}

/** Says a damaged package in words. Its limits are said by `readPackage` itself. */
function checkPackage(bytes: Uint8Array): void {
	try {
		readPackage(bytes, "check");
	} catch (error) {
		if (error instanceof Error && "code" in error) throw new Error("This file is damaged, so it can't be shown.");
		throw error;
	}
}

export async function fetchViewedBytes(file: ViewedFile, ctx: Context): Promise<Uint8Array> {
	const url = await file.url("once", ctx);
	if (!url) {
		throw new Error("Could not obtain download URL for Office document.");
	}
	const response = await fetch(url, { signal: ctx.abortSignal });
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes[0] === 0x50 && bytes[1] === 0x4b && !/\.(?:csv|tsv)$/i.test(file.name)) checkPackage(bytes);
	return bytes;
}

export interface PackageCounts {
	readonly pages: number;
	readonly words: number;
}

/** What Word wrote about the document; many other programs leave these at 0. */
export async function readPackageCounts(bytes: Uint8Array): Promise<PackageCounts> {
	try {
		const zip = await JSZip.loadAsync(bytes);
		const xml = (await zip.file("docProps/app.xml")?.async("string")) ?? "";
		const count = (tag: string) => Number(new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>(\\d+)<`, "i").exec(xml)?.[1] ?? 0);
		return { pages: count("Pages"), words: count("Words") };
	} catch {
		return { pages: 0, words: 0 };
	}
}

export function triggerClientDownload(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	document.body.appendChild(anchor);
	anchor.click();
	setTimeout(() => {
		URL.revokeObjectURL(url);
		anchor.remove();
	}, 200);
}
