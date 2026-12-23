// A session's row, two lines as T3 Code draws a thread: its name and status, then its machine and pull
// requests. Under a pointer Snooze, Stash and Clean up take the status's place.
//
// The first line is Pi Roam's own `RailRowView`, so opening, renaming, dragging, the right-click menu and the focus
// after a move stay the coding app's; `session-row.module.css` stretches its link over the whole row and hides the
// end it draws (its time and, with a pointer, its ⋯).
import { type Context, type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	TaskAltIcon,
	useAction,
	useLinks,
	useMessages,
	useMessageText,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { type RailModel, type RailRow, RailRowView } from "@earendil-works/pi-roam/v1/web/coding";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { markOf, reasonOf, TimeAgo, useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { memo, useMemo } from "react";
import { askAfterMenu } from "./asking.ts";
import { useEndings } from "./endings.ts";
import { giveBack, snooze } from "./filing.ts";
import { filingOf, type Group } from "./grouping.ts";
import { ClockIcon, ServerIcon } from "./icons.tsx";
import {
	Button,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	Undo2Icon,
	ErrorLine,
} from "./kit/kit.js";
import { leadingEmoji } from "./leading-emoji.ts";
import { heldMarks } from "./marks-held.ts";
import { messages } from "./messages.ts";
import { endOf, wakeLabel } from "./presets.ts";
import { PullLinks } from "./pull-links.tsx";
import { railRowOf } from "./rail-rows.ts";
import { SessionCard } from "./session-card.tsx";
import styles from "./session-row.module.css";
import { Tip } from "./tip.tsx";
import { language } from "./snooze-choices.ts";
import { SnoozeMenu } from "./snooze-menu.tsx";

type Row = SelectionRow<WorkspaceId>;

/** The machines' names, and which of them Pi Roam itself runs on. */
export type Machines = { readonly names: ReadonlyMap<string, string>; readonly here: ReadonlySet<string> };

export function useMachineNames(root: WorkspaceId): Machines {
	const machines = useMachines(root);
	const devices = useThings(root, { kind: ThisDevice });
	const named = machines.kind === "ready" ? machines.rows : undefined;
	const here = devices.kind === "ready" ? devices.rows : undefined;
	return useMemo(
		() => ({
			names: new Map(named?.map(({ machine, name }) => [machine, name])),
			here: new Set(here?.map(({ thing }) => thing)),
		}),
		[named, here],
	);
}

/** One row, made again only when what it shows changes. */
export const SessionRow = memo(function SessionRow({
	model,
	machines,
	row,
	group,
	asks,
	nested,
}: {
	readonly model: RailModel;
	readonly machines: Machines;
	readonly row: Row;
	readonly group: Group;
	readonly asks: boolean;
	readonly nested: boolean;
}) {
	const railRow = useMemo(() => railRowOf(row), [row]);
	const action = useAction();
	const run = (work: (ctx: Context) => Promise<void>) => void action.run(work);
	const selected = model.state.useSelected(railRow);
	const line = (
		<div className={styles.row} data-threads-row={row.row}>
			<div className={styles.main}>
				<RailRowView model={model} row={railRow} />
			</div>
			<span className={styles.status}>
				<Status asks={asks} group={group} row={row} />
			</span>
			<span className={styles.quick}>
				<Quick busy={action.pending} group={group} railRow={railRow} row={row} run={run} />
			</span>
			<div className={styles.about}>
				<Place machines={machines} row={row} />
				<PullLinks session={sessionOf(row.row)} />
			</div>
		</div>
	);
	const shape = "grid h-auto grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5";
	const Item = nested ? SidebarMenuSubItem : SidebarMenuItem;
	const Line = nested ? SidebarMenuSubButton : SidebarMenuButton;
	return (
		<Item>
			<SessionCard machines={machines} name={row.name} session={row.row}>
				<Line asChild className={`${shape} min-h-8 py-1`} isActive={selected}>
					{line}
				</Line>
			</SessionCard>
			<ErrorLine text={action.error} />
		</Item>
	);
});

/** What the session is at, or how long ago it last was at something. */
function Status({ row, group, asks }: { readonly row: Row; readonly group: Group; readonly asks: boolean }) {
	const { t } = useMessages(messages);
	if (group === "snoozed") {
		const at = wakeLabel(filingOf(row).until, Date.now(), language());
		return (
			<span className={styles.word} title={at === undefined ? t("wakesNever") : t("wakesAt", at)}>
				<ClockIcon />
				{at}
			</span>
		);
	}
	if (asks)
		return (
			<span className={styles.word} data-tone="warning">
				{t("needsYou")}
			</span>
		);
	switch (markOf(row)) {
		case "failed":
			return (
				<span className={styles.word} data-tone="negative" title={reasonOf(row)}>
					{t("failed")}
				</span>
			);
		case "working":
			return (
				<span aria-label={t("working")} className={styles.word} role="img" title={t("working")}>
					<WorkingMark working />
				</span>
			);
		case "unread":
			return (
				<span className={styles.word} data-tone="positive">
					<TaskAltIcon />
					{t("done")}
				</span>
			);
		case "idle":
			return <TimeAgo at={row.touchedAt} className={`${styles.word} ${styles.time}`} />;
	}
}

type QuickProps = {
	readonly row: Row;
	readonly railRow: RailRow;
	readonly group: Group;
	readonly busy: boolean;
	readonly run: (work: (ctx: Context) => Promise<void>) => void;
};

/** The buttons under a pointer: Snooze and the two endings, or the way back from a snooze. A run under way is never ended here. */
function Quick({ row, railRow, group, busy, run }: QuickProps) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const links = useLinks();
	const endings = useEndings();
	const session = row.row;
	const failed = row.attention === "failed";
	if (group === "snoozed")
		return (
			<Button
				disabled={busy}
				onClick={() => run((ctx) => giveBack(heldMarks(), session, Date.now(), ctx))}
				size="xs"
				variant="ghost"
			>
				<Undo2Icon data-icon="inline-start" />
				{t("wake")}
			</Button>
		);
	return (
		<>
			<SnoozeMenu
				busy={busy}
				choose={(time) => run((ctx) => snooze(heldMarks(), session, failed, endOf(time, Date.now()), ctx))}
				custom={() => askAfterMenu({ session, name: row.name, failed, custom: true })}
				name={row.name}
			/>
			{row.attention === "working"
				? null
				: endings.map(({ id, title, icon: Icon, run: end }) => (
						<Tip key={id} label={text(title)}>
							<Button
								aria-label={t("endNow", text(title), row.name)}
								disabled={busy}
								onClick={() => run((ctx) => end(railRow, ctx, links))}
								size="icon-xs"
								variant="ghost"
							>
								{Icon ? <Icon /> : null}
							</Button>
						</Tip>
					))}
		</>
	);
}

/** The machine the session works on, where it isn't this one. */
function Place({ row, machines }: { readonly row: Row; readonly machines: Machines }) {
	const { t } = useMessages(messages);
	const where = useConversationLocation(sessionOf(row.row), undefined);
	const location = where.kind === "ready" ? where.chosen : null;
	if (location === null || machines.here.has(location.machine)) return null;
	const machine = machines.names.get(location.machine) ?? t("otherMachine");
	return (
		<>
			<span aria-hidden className={styles.machine}>
				{leadingEmoji(machine)?.emoji ?? <ServerIcon />}
			</span>
			<span className={styles.place} title={location.folder}>
				{leadingEmoji(machine)?.rest ?? machine}
			</span>
		</>
	);
}
