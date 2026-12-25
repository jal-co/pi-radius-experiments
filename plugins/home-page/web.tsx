import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, HomeIcon } from "@earendil-works/pi-roam/v1/web";
import { HomePageApp } from "./contract.ts";
import { HomePage } from "./home-page.tsx";
import "./kit/kit.css";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, { id: HomePageApp, title: messages.message("app"), icon: HomeIcon, component: HomePage });
});
