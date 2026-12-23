// The texts the base shows for the plugin: its app's and its kind's titles, its ticks.
import { commandPlugin } from "./plugin.ts";

export const messages = commandPlugin.messages({
	en: { dispatch: "Launch a task", teardown: "Clean up a task", approval: "Approve", view: "Command", board: "Board", stash: "Stash", cleanUp: "Clean up", tickRead: "Read", tickWrite: "Update", tickUse: "Report work" },
});
