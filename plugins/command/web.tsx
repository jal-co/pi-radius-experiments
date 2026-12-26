// The command center on the page: the board's view and its row in the coding app's sidebar.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, InboxIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Command } from "./app.tsx";
import { BoardKind, ApprovalAsk, CommandView, Dispatch, Teardown } from "./contract.ts";
import { ENDINGS } from "./endings.tsx";
import { ApprovalForm } from "./approval.tsx";
import { FromCommand } from "./for-home.ts";
import { DispatchForm } from "./launch.tsx";
import { Says } from "./board-says.tsx";
import { TeardownForm } from "./teardown.tsx";
import "./kit/kit.css";
import { messages } from "./messages.ts";
import { BOARD_ROW, COMMAND_SECTION, ENDINGS_SECTION } from "./rail.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(FromCommand, Says)]);
	requestForm(self, Dispatch, DispatchForm, { title: messages.message("dispatch"), icon: InboxIcon, keepDraft: true });
	requestForm(self, ApprovalAsk, ApprovalForm, { title: messages.message("approval"), icon: InboxIcon, keepDraft: true });
	requestForm(self, Teardown, TeardownForm, { title: messages.message("teardown"), icon: InboxIcon, keepDraft: true });
	self.contribute(CodingRailSections, [COMMAND_SECTION, ENDINGS_SECTION]);
	self.contribute(CodingRailActions, ENDINGS);
	self.contribute(CodingRailRows, [BOARD_ROW]);
	thingPage(self, BoardKind, { title: messages.message("board"), icon: InboxIcon, views: [{ id: CommandView, title: messages.message("view"), area: "main", component: Command, read: [] }] });
});
