// The texts the base shows for the plugin: its app's and its kind's titles, its ticks.
import { commandPlugin } from "./plugin.ts";

export const messages = commandPlugin.messages({
	en: { dispatch: "Launch a task", teardown: "Clean up a task", view: "Command", board: "Board", tickRead: "Read", tickWrite: "Update", tickUse: "Report work" },
});
