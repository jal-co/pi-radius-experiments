// The sessions of the owner's Pis on other machines, among this one's. Each opens in its own Pi: the desktop app opens
// that Pi itself, a browser goes to the Pi's address.
import { arr } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo } from "react";
import {
	cn,
	ErrorLine,
	LaptopIcon,
	ServerIcon,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
} from "./kit/kit.js";
import { FarMachine, type FarSession, Machines } from "./machines-contract.ts";
import { addressOf } from "./machines-address.ts";
import { messages } from "./messages.ts";
import { threadsWeb } from "./web-plugin.ts";

const READ = ["others"] as const;
const NONE = [] as const;

/** What was heard last, kept on this device: the rows are there at the first paint, not a moment after the others. */
const Kept = threadsWeb.pageSlot<readonly FarMachine[]>("machines", { initial: [], stored: { version: 1, schema: arr(FarMachine) } });

export type Far = { readonly far: FarSession; readonly on: FarMachine };

/** Every session of the other Pis; none for anyone but the owner. */
export function useFarSessions(): readonly Far[] {
	const hold = useHeld(Machines, {}, READ);
	const [kept, setKept] = usePageSlot(Kept);
	const others = hold.kind === "ready" ? hold.held.data.others : undefined;
	useEffect(() => {
		// A server that just started has heard nothing yet.
		if (others !== undefined && others.length > 0) setKept(others);
	}, [others, setKept]);
	const shown = hold.kind === "unavailable" ? NONE : others !== undefined && others.length > 0 ? others : kept;
	return useMemo(() => shown.flatMap((on) => on.machine.sessions.map((far) => ({ far, on }))), [shown]);
}

/** Whether the page is in the desktop app. It follows no link of another Pi's in a page, so its Mac is asked. */
const inApp = () =>
	(globalThis as { readonly webkit?: { readonly messageHandlers?: object } }).webkit?.messageHandlers !== undefined;

export function FarRow({ far, on, nested }: Far & { readonly nested: boolean }) {
	const { t } = useMessages(messages);
	const { machine, online } = on;
	const href = addressOf(machine, far.session, false);
	const hold = useHeld(Machines, {}, NONE);
	const desk = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(desk);
	const open = () =>
		void action.run(async (ctx) => {
			if (!(await desk?.plain.open({ machine: machine.name, session: far.session }, ctx)))
				throw new Error(t("notOpened", machine.name));
		});
	const Item = nested ? SidebarMenuSubItem : SidebarMenuItem;
	const Line = nested ? SidebarMenuSubButton : SidebarMenuButton;
	const Icon = machine.laptop ? LaptopIcon : ServerIcon;
	const lines = (
		<>
			<span className="truncate">{far.name}</span>
			<Said far={far} online={online} />
			<span className="col-span-2 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
				<Icon aria-hidden className="size-3.5 shrink-0" />
				<span className="truncate">{machine.name}</span>
			</span>
		</>
	);
	const shape = cn(
		"grid h-auto min-h-8 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 py-1",
		online || "opacity-60",
	);
	return (
		<Item data-threads-far={far.session}>
			<Line asChild className={shape}>
				{href === undefined ? (
					<span aria-disabled title={t("notReachable", machine.name)}>
						{lines}
					</span>
				) : (
					// The Radius site shows a Pi inside a page of its own: the whole of it goes to the other Pi.
					<a aria-label={t("onMachine", far.name, machine.name)} href={href}
						onClick={(event) => {
							if (!inApp()) return;
							event.preventDefault();
							open();
						}}
						target="_top"
					>
						{lines}
					</a>
				)}
			</Line>
			<ErrorLine text={action.error} />
		</Item>
	);
}

/** What it is at. A machine out of reach is only known to be that. */
function Said({ far, online }: { readonly far: FarSession; readonly online: boolean }) {
	const { t } = useMessages(messages);
	const word = "text-xs whitespace-nowrap tabular-nums";
	if (!online) return <span className={cn(word, "text-muted-foreground")}>{t("offline")}</span>;
	switch (far.state) {
		case "needs-you":
			return <span className={cn(word, "text-(--semantic-color-text-on-secondary-fill-warning)")}>{t("needsYou")}</span>;
		case "failed":
			return <span className={cn(word, "text-(--semantic-color-text-negative)")}>{t("failed")}</span>;
		case "done":
			return <span className={cn(word, "text-(--semantic-color-text-positive)")}>{t("done")}</span>;
		case "working":
			return (
				<span aria-label={t("working")} role="img" title={t("working")}>
					<WorkingMark working />
				</span>
			);
		case "idle":
			return <TimeAgo at={far.at} className="font-mono text-[11px] text-muted-foreground" />;
	}
}
