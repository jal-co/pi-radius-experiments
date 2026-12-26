// Usage in a session's side pane, its commands and its one preference.

import { contribute, defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import {
	CheckRow,
	type Command,
	command,
	pageHold,
	RowList,
	SettingsIcon,
	useAction,
	useCommand,
	useEvents,
	useHeld,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { preferenceSection, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import {
	type SessionPart,
	SessionParts,
	type SideCommandsProps,
	sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect } from "react";
import { messages, UsagePaneClose, UsagePanePreference } from "./contract.ts";
import { UsagePane } from "./contract.web.ts";
import { UsageIcon } from "./icon.tsx";
import "./kit/kit.css";
import { ErrorLine } from "./kit/kit.js";
import { closableSidePaneIds } from "./pane-close.ts";
import { usagePlugin } from "./plugin.ts";
import { UsageSidePane } from "./usage-pane.tsx";

const CURRENT_PREFS = ["current"] as const;
// The tab-name reporter is mounted for background tabs too; the pane content need not stay mounted.
const CLOSE_READ = [] as const;

function PaneCloseWatcher({ session }: { readonly session: SessionId }) {
	const tabs = useSessionTabs();
	const hold = useHeld(UsagePaneClose, tabs ? { session } : undefined, CLOSE_READ);
	const read = hold.kind === "ready" ? hold.held.can.read : undefined;
	useEvents(read?.requested, () => {
		if (!tabs) return;
		const ids = closableSidePaneIds(tabs.views, UsagePane.part);
		if (ids.length > 0) tabs.close(ids);
	});
	return null;
}

export const OpenUsagePaneCommand: Command = {
	id: usagePlugin.id("open-pane"),
	title: messages.message("commandOpenPane"),
	icon: UsageIcon,
};

export const OpenUsageSettingsCommand: Command = {
	id: usagePlugin.id("open-settings"),
	title: messages.message("commandOpenSettings"),
	icon: SettingsIcon,
};

function UsageSessionCommands({ open }: SideCommandsProps<undefined>) {
	useCommand(OpenUsagePaneCommand, () => open());
	return null;
}

function makeUsageSidePart(inMenu: boolean): SessionPart {
	return sidePart({
		token: UsagePane,
		title: messages.message("paneTitle"),
		icon: UsageIcon,
		component: UsageSidePane,
		tabName: PaneCloseWatcher,
		route: { parse: () => ({ value: undefined, inner: [] }), format: () => [] },
		opens: inMenu ? "menu" : "open",
		...(inMenu ? { commands: UsageSessionCommands } : {}),
	});
}

const USAGE_MENU_PARTS: readonly SessionPart[] = [makeUsageSidePart(true)];
const USAGE_HIDDEN_PARTS: readonly SessionPart[] = [makeUsageSidePart(false)];

export default defineFacet((host, self) => {
	self.contribute(Translations, messages.translations);

	let setMenuInParts: ((inMenu: boolean) => void) | undefined;
	contribute(host, usagePlugin.id("session-parts"), (contribSelf) => {
		let currentInMenu = true;
		const partsCell = contribSelf.writable<readonly SessionPart[]>(USAGE_MENU_PARTS);
		setMenuInParts = (inMenu) => {
			if (currentInMenu === inMenu) return;
			currentInMenu = inMenu;
			partsCell.set(inMenu ? USAGE_MENU_PARTS : USAGE_HIDDEN_PARTS);
		};
		contribSelf.contribute(SessionParts, partsCell);
	});

	const handleMenuChange = (on: boolean) => setMenuInParts?.(on);
	const UsagePageHold = () => <UsagePreferenceFollower onChange={handleMenuChange} />;
	pageHold(self, UsagePageHold);

	command(self, OpenUsagePaneCommand);
	command(self, OpenUsageSettingsCommand);

	preferenceSection(self, {
		name: "usage",
		title: messages.message("paneTitle"),
		icon: UsageIcon,
		component: UsagePreferenceSection,
	});
});

function UsagePreferenceFollower({ onChange }: { readonly onChange: (enabled: boolean) => void }) {
	const me = useMe();
	const hold = useHeld(MyPreferences, { key: UsagePanePreference.name }, CURRENT_PREFS);
	const stored = hold.kind === "ready" ? hold.held.data.current : undefined;
	const enabled = stored ? readPreferenceValue(UsagePanePreference, stored) : UsagePanePreference.default;
	useLayoutEffect(() => onChange(enabled), [enabled, onChange]);
	useCommand(
		OpenUsageSettingsCommand,
		me?.kind === "person" ? () => openModalRoute(MeModalRoute, ["usage"]) : undefined,
	);
	return null;
}

function UsagePreferenceSection() {
	const { t } = useMessages(messages);
	const [enabled, setEnabled] = usePreference(UsagePanePreference);
	const action = useAction();
	return (
		<div data-usage-settings="">
			<div data-ui="usage">
				<p className="px-1.5 pb-4 text-muted-foreground text-sm">{t("sectionLead")}</p>
			</div>
			<RowList>
				<CheckRow
					checked={enabled}
					data={{ "data-usage-pane-checkbox": "" }}
					description={t("usagePaneDescription")}
					disabled={action.pending}
					label={t("usagePaneLabel")}
					onChange={(next) => void action.run((ctx) => setEnabled(next, ctx))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}
