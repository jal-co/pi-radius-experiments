// A session's Share at the end of its tab row, in place of the coding app's chip above the composer: who else is here,
// a lock while it is private, and the invitation; its press opens Pi Roam's own Share sheet. Where the page is narrow the
// row has no end to spare, and it stays above the composer.
import { Button, Tooltip } from "@earendil-works/elanor-react";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { SessionHere as Here, SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	LockIcon,
	PersonAddIcon,
	Share,
	SheetFrame,
	useHeld,
	useMe,
	useNarrowViewport,
	usePeople,
	useSheet,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./share.module.css";

const PRESENCE = ["count", "first"] as const;
const LIST = ["list"] as const;
const INFO = ["info"] as const;
const SHEET = "share";

export function SessionShare({ session }: { readonly session: SessionId }) {
	const me = useMe();
	const reader = me?.kind === "person" ? me.person : undefined;
	const presence = useHeld(SessionPresence, { session }, PRESENCE);
	const place = useWorkspace(session, INFO);
	const people = usePeople(session);
	const sheet = useSheet();
	const anchor = useRef<HTMLSpanElement>(null);
	const spot = useSpot(anchor, !useNarrowViewport());
	const here = presence.kind === "ready" ? presence.held.data : undefined;
	const others = Math.max((here?.count ?? 1) - 1, 0);
	const names = (here?.first ?? []).filter((row) => row.person !== reader).map((row) => row.name);
	const info = place.kind === "ready" ? place.held.data.info : undefined;
	const isPrivate = info?.present === true && info.private;
	const shares = place.kind === "ready" && place.held.can.share !== undefined;
	const granted =
		people.kind === "ready"
			? people.rows.filter(({ from, owner, party }) => from === null && !owner && (party.kind === "group" || (party.kind === "person" && party.person !== reader))).length
			: 0;
	if (others === 0 && granted === 0 && !shares) return null;
	const label = [
		others > 0 ? `${names.slice(0, 2).join(", ")}${others > 2 ? ` and ${others - 2} more` : ""} here` : undefined,
		granted > 0 ? `Shared with ${granted}` : undefined,
		isPrivate ? "Private" : undefined,
		shares ? "Share session" : undefined,
	]
		.filter(Boolean)
		.join(" · ");
	const button = (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					<Button aria-label={label} className={styles.share} data-coding-here={String(others)} density="compact" hierarchy="tertiary" onClick={() => sheet.open(SHEET)}>
						{isPrivate ? <LockIcon /> : null}
						{others > 0 ? <span className={styles.names}>{others > 2 ? `${names[0]} +${others - 1}` : names.slice(0, 2).join(", ")}</span> : granted > 0 ? <span>{granted}</span> : null}
						<PersonAddIcon />
					</Button>
				}
			/>
			<Tooltip.Portal>
				<Tooltip.Positioner side="bottom">
					<Tooltip.Popup>{label}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
	return (
		<>
			<span hidden ref={anchor} />
			{spot === undefined
				? button
				: createPortal(
						<div className={styles.spot} data-pierre-share="" style={{ insetInlineEnd: spot.end }}>
							{button}
						</div>,
						spot.area,
					)}
			{sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title="Share">
					<ShareWithHere reader={reader} session={session} />
				</SheetFrame>
			) : null}
		</>
	);
}

/** Share, marking who has the session open now. */
function ShareWithHere({ session, reader }: { readonly session: SessionId; readonly reader: PersonId | undefined }) {
	const hold = useHeld(Here, { session }, LIST);
	const rows = hold.kind === "ready" ? hold.held.data.list.rows : undefined;
	const here = useMemo(() => new Set<PersonId>([...(reader === undefined ? [] : [reader]), ...(rows ?? []).map((row) => row.person)]), [rows, reader]);
	return (
		<>
			<ErrorLine text={hold.kind === "failed" ? hold.error : undefined} />
			<Share here={here} inSheet workspace={session} />
		</>
	);
}

type Spot = { readonly area: Element; readonly end: number };

/** The session's area, and how far from its end the tab row is free: a browser's page has the account's name there. */
function useSpot(anchor: { readonly current: Element | null }, wide: boolean): Spot | undefined {
	const [spot, setSpot] = useState<Spot>();
	useLayoutEffect(() => {
		const area = wide ? anchor.current?.closest("[data-coding-area]") : undefined;
		if (!area) return setSpot(undefined);
		const place = () => {
			const box = area.getBoundingClientRect();
			const account = document.querySelector("[data-account]")?.getBoundingClientRect();
			const covered = account !== undefined && account.bottom > box.top + 4 && account.left < box.right;
			const end = covered ? Math.round(box.right - account.left) + 6 : 8;
			setSpot((before) => (before?.area === area && before.end === end ? before : { area, end }));
		};
		place();
		const watch = new ResizeObserver(place);
		watch.observe(area);
		return () => watch.disconnect();
	}, [anchor, wide]);
	return spot;
}
