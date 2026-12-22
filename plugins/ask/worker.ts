// The ask plugin on a session's worker: its tools through the tools thing in effect, each while its switch is on, in
// the kind's namespace (`jalco__ask__tools`), with the kind's own make, config and switch.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { mentionExpander } from "@earendil-works/pi-roam/v1/worker/mentions";
import { SelectionMention } from "./selection.ts";
import { ASK_SWITCHES, AskToolsKind } from "./contract.ts";
import { ASK_DESCRIPTION, ASK_INSTRUCTIONS, askTools } from "./tools.ts";

export default defineFacet((_host, self) => {
	switchedTools(self, AskToolsKind, askTools());
	// The selected words travel with the message, so there is nothing to open and no one to ask.
	mentionExpander(self, SelectionMention, {
		ids: () => [],
		available: () => ({ kind: "readable" }),
		expand: async ({ text }) => ({
			kind: "expanded",
			attributes: [["note", "Words the person selected in this conversation and quotes here"]],
			content: [{ type: "text", text }],
		}),
	});
	switchesTools(self, AskToolsKind, {
		description: ASK_DESCRIPTION,
		instructions: ASK_INSTRUCTIONS,
		names: ASK_SWITCHES,
		seed: "Ask",
	});
});
