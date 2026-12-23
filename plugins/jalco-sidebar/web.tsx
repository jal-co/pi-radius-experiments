// The page's part: the coding app's rail replaced, the sessions' menu items, the texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, RailFootView, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { ACTIONS } from "./actions.ts";
import { ThreadsFoot } from "./foot.tsx";
import "./kit/kit.css";
import { messages } from "./messages.ts";
import { ThreadsRail } from "./rail.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(RailView, ThreadsRail, { replaces: true }),
		componentOf(RailFootView, ThreadsFoot, { replaces: true }),
	]);
	self.contribute(CodingRailActions, ACTIONS);
	self.contribute(Translations, messages.translations);
});
