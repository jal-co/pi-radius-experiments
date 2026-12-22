import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { requestForm, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { RunCommand } from "./contract.ts";
import "./kit/kit.css";
import { messages } from "./messages.ts";
import { RunForm } from "./run-form.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(self, RunCommand, RunForm, { title: messages.message("title"), icon: TerminalIcon, keepDraft: true });
});
