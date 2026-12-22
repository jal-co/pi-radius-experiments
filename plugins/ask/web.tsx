// The ask plugin on the page: its tools kind's Settings (a switch per tool), the Questions form, the Confirm form (a yes
// or no), and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, command, Components, componentOf, ForumIcon, RequestCard, requestForm, RequestSheet, TaskAltIcon } from "@earendil-works/pi-roam/v1/web";
import { TranscriptDock } from "@earendil-works/pi-roam/v1/web/transcript";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { ASK_SWITCHES, AskToolsKind, Confirm, Questions } from "./contract.ts";
import "./kit/kit.css";
import { messages } from "./messages.ts";
import { AddSelection } from "./add-to-chat.tsx";
import { ConfirmDescription, ConfirmForm } from "./confirm-form.tsx";
import { AskDock } from "./dock.tsx";
import { selectionMention } from "./selection-web.tsx";
import { AskRequestCard, AskRequestSheet } from "./request-card.tsx";
import { QuestionsForm } from "./questions-form.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, AddSelection);
	selectionMention(self);
	// The dock with a slot above the composer, where an open Questions form stands.
	self.contribute(Components, [
		componentOf(TranscriptDock, AskDock, { replaces: true }),
		componentOf(RequestCard, AskRequestCard, { replaces: true }),
		componentOf(RequestSheet, AskRequestSheet, { replaces: true }),
	]);
	switchesPage(self, AskToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: ForumIcon,
		switches: ASK_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			questions: { label: messages.message("toolQuestions") },
			confirm: { label: messages.message("toolConfirm") },
			select: { label: messages.message("toolSelect") },
			input: { label: messages.message("toolInput") },
		},
	});
	requestForm(self, Questions, QuestionsForm, {
		title: messages.message("questionsTitle"),
		icon: ForumIcon,
		keepDraft: true,
	});
	requestForm(self, Confirm, ConfirmForm, {
		title: messages.message("confirmTitle"),
		icon: TaskAltIcon,
		// Its sheet stays up while another request's change has it read again.
		keepDraft: true,
		description: ConfirmDescription,
	});
});

