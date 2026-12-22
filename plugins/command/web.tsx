// The command center on the page: the app, and the board's title (it has no view of its own).
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, InboxIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { CommandAppView } from "./app.tsx";
import { BoardKind, CommandApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { COMMAND_SECTION } from "./rail.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, { id: CommandApp, title: messages.message("app"), icon: InboxIcon, component: CommandAppView });
	self.contribute(CodingRailSections, [COMMAND_SECTION]);
	thingPage(self, BoardKind, { title: messages.message("board"), icon: InboxIcon, views: [] });
});
