// In the page, for owners: a line for each account above the sidebar's foot (or a gauge in it), a pane beside a chat, a
// preference and three commands.
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import {
	type Command,
	command,
	DockToRightIcon,
	pageHold,
	useAction,
	useCommand,
	useEvents,
	useHeld,
	useMe,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { preferenceSection, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { SessionParts, type SideCommandsProps, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { RailPanelPreference, SubscriptionsPaneClose } from "./contract.ts";
import { SubscriptionsPane } from "./contract.web.ts";
import { SubscriptionsIcon } from "./icon.tsx";
import "./kit/kit.css";
import { messages } from "./messages.ts";
import { closableSidePaneIds } from "./pane-close.ts";
import { subscriptionsPlugin } from "./plugin.ts";
import { SubscriptionsPreferences } from "./preferences.tsx";
import { offerPane } from "./session-opener.ts";
import { SubscriptionsSidePane } from "./side-pane.tsx";
import { Sidebar } from "./sidebar.tsx";

export const OpenSubscriptionsPaneCommand: Command = {
	id: subscriptionsPlugin.id("open-pane"),
	title: messages.message("commandOpenPane"),
	icon: SubscriptionsIcon,
};

export const ToggleSidebarSubscriptionsCommand: Command = {
	id: subscriptionsPlugin.id("toggle-sidebar"),
	title: messages.message("commandToggleSidebar"),
	icon: DockToRightIcon,
};

export const OpenSubscriptionsSettingsCommand: Command = {
	id: subscriptionsPlugin.id("open-settings"),
	title: messages.message("commandOpenSettings"),
	icon: SubscriptionsIcon,
};

const CLOSE_READ = [] as const;

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, PageHold);
	command(self, OpenSubscriptionsPaneCommand);
	command(self, ToggleSidebarSubscriptionsCommand);
	command(self, OpenSubscriptionsSettingsCommand);
	self.contribute(SessionParts, [
		sidePart({
			token: SubscriptionsPane,
			title: messages.message("title"),
			icon: SubscriptionsIcon,
			component: SubscriptionsSidePane,
			tabName: PaneCloseWatcher,
			route: { parse: () => ({ value: undefined, inner: [] }), format: () => [] },
			keepMounted: true,
			commands: SessionCommands,
		}),
	]);
	preferenceSection(self, {
		name: "subscriptions",
		title: messages.message("title"),
		icon: SubscriptionsIcon,
		component: SubscriptionsPreferences,
	});
});

function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

const PageHold = () => (useOwner() ? <OwnerHold /> : null);

function OwnerHold() {
	const [shown, setShown] = usePreference(RailPanelPreference);
	const action = useAction();
	const toggle = () => void action.run((ctx) => setShown(!shown, ctx));
	useCommand(ToggleSidebarSubscriptionsCommand, toggle);
	useCommand(OpenSubscriptionsSettingsCommand, () => openModalRoute(MeModalRoute, ["subscriptions"]));
	return <Sidebar onToggle={toggle} shown={shown} />;
}

function SessionCommands({ open }: SideCommandsProps<undefined>) {
	const owner = useOwner();
	useCommand(OpenSubscriptionsPaneCommand, owner ? () => open() : undefined);
	useEffect(() => (owner ? offerPane(() => open()) : undefined), [owner, open]);
	return null;
}

/** Closes the pane when an agent asks. A tab's name is mounted for background tabs too, unlike what the tab holds. */
function PaneCloseWatcher({ session }: { readonly session: SessionId }) {
	const tabs = useSessionTabs();
	const hold = useHeld(SubscriptionsPaneClose, tabs ? { session } : undefined, CLOSE_READ);
	const read = hold.kind === "ready" ? hold.held.can.read : undefined;
	useEvents(read?.requested, () => {
		if (!tabs) return;
		const ids = closableSidePaneIds(tabs.views, SubscriptionsPane.part);
		if (ids.length > 0) tabs.close(ids);
	});
	return null;
}
