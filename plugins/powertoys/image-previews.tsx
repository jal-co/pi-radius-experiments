import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LocalImagesPreference } from "./contract.ts";
import styles from "./image-previews.module.css";
import { LocalFiles, localPaths } from "./local-images.tsx";

// Pi has a replaceable answer footer, but no equivalent for ordinary people's messages.
// Share one read-only row observer without replacing either renderer or its copy actions.
const ROW = '[data-transcript-user="own"], [data-transcript-user="person"], [data-transcript-answer="final"]';

type Target = { row: Element; id: number; files: HTMLButtonElement[]; height?: number };
// Discover only newly mounted rows and rescan changed ones (virtualisation, edited messages and completed answers).
function watchRows(update: (targets: Target[]) => void) {
	const tracked = new Map<Element, Target>();
	const visible = new Set<Element>();
	let serial = 0;
	let changed = false;
	function flush() {
		if (changed) update([...tracked.values()].filter((target) => target.height || target.files.length));
		changed = false;
	}
	function scan(row: Element) {
		const previous = tracked.get(row);
		if (!previous || !visible.has(row)) return;
		const files = localPaths(row);
		if (!previous.height && !files.length && !previous.files.length) return;
		tracked.set(row, { row, id: previous.id, files });
		changed = true;
	}
	const intersection =
		typeof IntersectionObserver === "undefined"
			? undefined
			: new IntersectionObserver((entries) => {
					for (const { target, isIntersecting } of entries) {
						if (!tracked.has(target)) continue;
						if (isIntersecting) {
							visible.add(target);
							scan(target);
						} else {
							visible.delete(target);
							// Retain the measured row height to avoid scroll jumps, not the file bytes or holds.
							const old = tracked.get(target);
							if (old?.files.length) {
								const group = target.querySelector<HTMLElement>(":scope > [data-powertoys-previews]");
								tracked.set(target, {
									row: target,
									id: old.id,
									files: [],
									height: group?.offsetHeight ?? 0,
								});
								changed = true;
							}
						}
					}
					flush();
				});
	function watch(row: Element) {
		if (tracked.has(row) || !row.closest("[data-transcript]")) return;
		tracked.set(row, { row, id: serial++, files: [] });
		if (intersection) intersection.observe(row);
		else {
			visible.add(row);
			scan(row);
		}
	}
	const observer = new MutationObserver((records) => {
		const dirty = new Set<Element>();
		for (const record of records) {
			const target = record.target instanceof Element ? record.target : record.target.parentElement;
			if (target?.closest("[data-powertoys-previews]")) continue;
			if (
				record.type === "childList" &&
				[...record.addedNodes, ...record.removedNodes].every(
					(node) => node instanceof Element && node.matches("[data-powertoys-previews]"),
				)
			)
				continue;
			const row = target?.closest(ROW);
			if (row) {
				watch(row);
				dirty.add(row);
			}
			for (const node of record.addedNodes) {
				if (!(node instanceof Element)) continue;
				if (node.matches(ROW)) watch(node);
				for (const child of node.querySelectorAll(ROW)) watch(child);
			}
		}
		if (records.some((record) => record.removedNodes.length || record.type === "attributes"))
			for (const row of tracked.keys()) {
				if (row.isConnected && row.matches(ROW) && row.closest("[data-transcript]")) continue;
				intersection?.unobserve(row);
				visible.delete(row);
				tracked.delete(row);
				changed = true;
			}
		for (const row of dirty) scan(row);
		flush();
	});
	observer.observe(document.body, {
		subtree: true,
		childList: true,
		characterData: true,
		attributeFilter: ["data-pending", "data-transcript-answer", "data-transcript-user"],
	});
	for (const row of document.querySelectorAll(ROW)) watch(row);
	flush();
	return () => {
		observer.disconnect();
		intersection?.disconnect();
		tracked.clear();
		visible.clear();
	};
}

// Several page roots can briefly share one document. Keep exactly one observer and
// one portal per row, transferring ownership if that root unmounts first.
const roots = new Set<() => void>();
export function ImagePreviews() {
	const [active, setActive] = useState(false);
	const [shown] = usePreference(LocalImagesPreference);
	useEffect(() => {
		const claim = () => setActive(true);
		roots.add(claim);
		setActive(roots.size === 1);
		return () => {
			const first = roots.values().next().value === claim;
			roots.delete(claim);
			if (first) roots.values().next().value?.();
		};
	}, []);
	return active && shown ? <ActivePreviews /> : null;
}

function ActivePreviews() {
	const [targets, setTargets] = useState<Target[]>([]);
	useEffect(() => watchRows(setTargets), []);
	useEffect(() => {
		const root = document.documentElement;
		root.dataset.powertoysLocalImages = "";
		return () => {
			delete root.dataset.powertoysLocalImages;
		};
	}, []);
	return targets.map(({ row, id, files, height }) =>
		createPortal(
			<div
				className={styles.group}
				data-powertoys-previews=""
				style={height ? { height, display: "block" } : undefined}
			>
				{files.length ? <LocalFiles files={files} row={row} /> : null}
			</div>,
			row,
			id,
		),
	);
}
