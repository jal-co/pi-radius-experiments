// The coding app's rail as one list: the sessions by repository (`threads.tsx`), then what other plugins add to the rail.
// It has no New: a thread starts from Command (or the command menu).
import { useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuItem,
	TooltipProvider,
} from "./kit/kit.js";
import { useOwnEndings } from "./endings.ts";
import { useMarksForMenus } from "./marks-held.ts";
import { messages } from "./messages.ts";
import { SnoozeSheet } from "./snooze-sheet.tsx";
import styles from "./threads.module.css";
import { Threads } from "./threads.tsx";

/** The coding app's own body sections (its pins, its project tree): this list stands for both. */
const REPLACED: ReadonlySet<string> = new Set(["pi.coding.pinned-section", "pi.coding.places"]);

/** The pins' place among the body's sections: what orders itself before them stands above the sessions. */
const PINS = 10;

export function ThreadsRail({ model: given }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const model = useOwnEndings(given);
	const { root, sections } = model;
	useMarksForMenus();
	return (
		<nav aria-label={t("rail")} className={styles.rail} data-coding-rail={root} data-ui="threads">
			<TooltipProvider>
			<Sidebar className="h-auto min-h-full w-full flex-1 font-sans" collapsible="none">
				<SidebarHeader>
					<SidebarMenu>
						{sections.map(({ slot, part, component: Section }) =>
							slot === "header" ? (
								<SidebarMenuItem className={styles.header} key={part}>
									<Section model={model} root={root} />
								</SidebarMenuItem>
							) : null,
						)}
					</SidebarMenu>
				</SidebarHeader>
				<SidebarContent className="overflow-visible" data-coding-browse="">
					{sections.map((section) =>
						section.slot === "body" && section.order < PINS ? <Body key={section.part} model={model} section={section} /> : null,
					)}
					<Threads model={model}>
						{sections.map((section) =>
							section.slot === "body" && section.order >= PINS && !REPLACED.has(section.part) ? (
								<Body key={section.part} model={model} section={section} />
							) : null,
						)}
					</Threads>
				</SidebarContent>
			</Sidebar>
			</TooltipProvider>
			<SnoozeSheet />
		</nav>
	);
}

/** Another plugin's body section. */
function Body({ section, model }: { readonly section: CodingRailSection; readonly model: RailModel }) {
	const text = useMessageText();
	const { part, title, component: Section } = section;
	return (
		<SidebarGroup className="empty:hidden" data-coding-section={part}>
			{title === undefined ? null : <SidebarGroupLabel>{text(title)}</SidebarGroupLabel>}
			<SidebarGroupContent>
				<Section model={model} root={model.root} />
			</SidebarGroupContent>
		</SidebarGroup>
	);
}
