// Messages between agents on the page: the received ones in place of their bubbles, the sent ones as rows of their own.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { SenderLine } from "@earendil-works/pi-roam/v1/web/transcript";
import "./kit/kit.css";
import "./messages.css";
import { AgentSenderLine } from "./received.tsx";
import { messages, sentCards } from "./sent.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(SenderLine, AgentSenderLine, { replaces: true })]);
	sentCards(self);
});
