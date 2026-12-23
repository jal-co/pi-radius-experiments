// The rail's foot, as the coding app's own (the way home, Collapse, Inbox, Settings) from the kit. It leaves out the
// things switch: this rail lists no things.
import { Sidebar as AppSidebar } from "@earendil-works/elanor-react";
import { homePath, PiMark, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailFootModel } from "@earendil-works/pi-roam/v1/web/coding";
import type { ComponentProps } from "react";
import {
	Button,
	cn,
	InboxIcon,
	PanelLeftIcon,
	SettingsIcon,
	SidebarFooter,
	TooltipProvider,
} from "./kit/kit.js";
import { useInboxElsewhere } from "./shown-elsewhere.ts";
import { messages } from "./messages.ts";
import { Tip } from "./tip.tsx";

export function ThreadsFoot({ model }: { readonly model: RailFootModel }) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const { frame, settings } = model;
	const elsewhere = useInboxElsewhere();
	const compact = frame.kind === "sidebar" && frame.collapsed;
	// The board is the Inbox where the rail has it; its page keeps the button while open, the way back out of it,
	// and so does the collapsed rail, which has no board row.
	const inbox = elsewhere && !compact && !model.inbox?.pressed ? undefined : model.inbox;
	const side = compact ? "right" : "top";
	const home = (
		<Tip label={t("home")} side={side}>
			<Button aria-label={t("home")} asChild size="icon-sm" variant="ghost">
				<a data-coding-pi-mark="" href={href(homePath([]))}>
					<PiMark size={18} />
				</a>
			</Button>
		</Tip>
	);
	const inboxButton = inbox && (
		<Tip label={inbox.tip} side={side}>
			<FootButton aria-label={inbox.label} data-coding-inbox-entry="" onClick={inbox.toggle} pressed={inbox.pressed}>
				<InboxIcon />
				{inbox.waiting && (
					<span
						aria-hidden
						className="absolute top-1 right-1 size-1.5 rounded-full bg-info"
						data-coding-inbox-badge=""
					/>
				)}
			</FootButton>
		</Tip>
	);
	const gear = settings && (
		<Tip label={t("settings")} side={side}>
			<FootButton
				aria-label={t("settings")}
				data-coding-pi-settings={settings.pressed ? "on" : "off"}
				onClick={settings.toggle}
				pressed={settings.pressed}
			>
				<SettingsIcon />
			</FootButton>
		</Tip>
	);
	// Its slot stays the same in both states, so the button keeps its focus through a press.
	return (
		<div data-ui="threads">
			<TooltipProvider>
				<SidebarFooter
					className={cn("items-center gap-1 font-sans", compact ? "flex-col" : "flex-row")}
					data-coding-rail-foot=""
				>
					{compact ? null : home}
					{compact ? inboxButton : null}
					{compact ? gear : null}
					{frame.kind === "sidebar" ? (
						<Button asChild className="m-0 bg-transparent! text-sidebar-foreground hover:bg-muted!" size="icon-sm" variant="ghost">
							<AppSidebar.Trigger
								aria-expanded={!compact}
								aria-label={t(compact ? "expandRail" : "collapseRail")}
								aria-pressed={undefined}
								data-coding-rail-collapse=""
							>
								<PanelLeftIcon />
							</AppSidebar.Trigger>
						</Button>
					) : null}
					{compact ? home : <span className="flex-1" />}
					{compact ? null : inboxButton}
					{compact ? null : gear}
				</SidebarFooter>
			</TooltipProvider>
		</div>
	);
}

function FootButton({ pressed, className, ...props }: ComponentProps<"button"> & { readonly pressed?: boolean }) {
	return (
		<Button
			aria-pressed={pressed}
			className={cn("relative text-sidebar-foreground", pressed && "bg-sidebar-accent text-sidebar-accent-foreground", className)}
			size="icon-sm"
			variant="ghost"
			{...props}
		/>
	);
}
