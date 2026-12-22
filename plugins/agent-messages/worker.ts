// How agents write to each other: one prompt section, for agents that can message another session. The page reads the
// first line it asks for (`parse.ts`); a message without one still shows, as "Message".
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, section } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { agentMessagesPlugin } from "./plugin.ts";
import { FOLLOW_UP, SEND } from "./tools.ts";

export const WRITING =
	"When you message another session's agent, make the first line `Request: `, `Reply: ` or `Update: ` and one plain " +
	"sentence that says it all (at most 120 characters): people see only that line until they open the message. Request " +
	"asks for something, Reply answers their message, Update asks for nothing. Details go below, after a blank line. Put " +
	"tool calls, commands and JSON in fenced code blocks.";

export default defineFacet((host) => {
	contribute(host, agentMessagesPlugin.id("writing"), (part) => {
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: agentMessagesPlugin.id("writing"),
				sections: [
					section("agent-messages", ({ agent }) =>
						agent.callable.some(({ name }) => name === SEND || name === FOLLOW_UP) ? WRITING : undefined,
					),
				],
			}),
		]);
	});
});
