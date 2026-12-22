// The request the gate raises from the call it parks: run this command, yes or no. Its card shows under that call.
import { bool, obj, participant, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { guardrailsPlugin } from "./plugin.ts";

/** The longest command a person is asked about: a longer one can't be shown whole, so it is refused. */
export const COMMAND_MAX = 20_000;

export const RunCommand = guardrailsPlugin.request("run", {
	version: 1,
	input: obj({ command: str({ max: COMMAND_MAX }), gate: str({ max: 200 }), folder: str({ max: 4000 }) }),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	// The parked call learns the answer itself (`RequestSettled`), so it starts no turn of its own.
	notice: false,
	title: messages.message("title"),
	describe: ({ gate }) => `${gate}: run this command?`,
	waiting: "Waiting for a person to allow the command",
});
