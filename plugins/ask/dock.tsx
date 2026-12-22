// The conversation's dock with a slot above everything in it (the subagents' line, the composer): where an open
// Questions form stands while it waits for its answer, as pi's and Claude Code's dialogs stand over their input. The
// transcript's own dock, rebuilt from its public pieces (`TranscriptColumn`, the chrome's `data-main-foot`), with the
// slot first. The form finds the slot from its card (`useDockSlot`), so the dock needs to know nothing of requests.

import { type ComposerHandle, type TranscriptDockProps, TranscriptColumn } from "@earendil-works/pi-roam/v1/web/transcript";
import { Children, type ReactElement, type RefObject, useLayoutEffect, useState } from "react";
import { AddToChat } from "./add-to-chat.tsx";
import styles from "./dock.module.css";

/** The slot's attribute. */
const SLOT = "data-jalco-ask-slot";

/**
 * `TranscriptDock`'s implementation: `children` in the conversation's column, the slot right above the last of them
 * (the composer, after the subagents' line), so what stands in it sits on the composer as T3's asks do.
 */
export function AskDock({ children }: TranscriptDockProps) {
	const parts = Children.toArray(children);
	// The composer's own handle, which its view passes it: the dock is given nothing else to write into it with.
	const composer = (parts.at(-1) as ReactElement<{ ref?: RefObject<ComposerHandle | null> }> | undefined)?.props.ref;
	const slot = <div className={styles.slot} key="jalco-ask-slot" {...{ [SLOT]: "" }} />;
	const at = Math.max(parts.length - 1, 0);
	return (
		<TranscriptColumn>
			<div className={styles.dock} data-main-foot="">
				{[...parts.slice(0, at), slot, ...parts.slice(at)]}
				{composer === undefined ? null : <AddToChat to={composer} />}
			</div>
		</TranscriptColumn>
	);
}

/**
 * The dock slot of the conversation that draws `anchor`: the first slot inside its nearest ancestor that has one (the
 * conversation's view holds its transcript and its dock). `undefined` where none is (the Inbox, a sheet).
 */
export function useDockSlot(anchor: RefObject<HTMLElement | null>, wanted: boolean): HTMLElement | undefined {
	const [slot, setSlot] = useState<HTMLElement | undefined>(undefined);
	useLayoutEffect(() => {
		if (!wanted) {
			setSlot(undefined);
			return;
		}
		let found: HTMLElement | undefined;
		for (let el = anchor.current?.parentElement; el; el = el.parentElement) {
			const hit = el.querySelector<HTMLElement>(`[${SLOT}]`);
			if (hit) {
				found = hit;
				break;
			}
		}
		setSlot(found);
	}, [anchor, wanted]);
	return slot;
}
