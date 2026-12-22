// The texts the base shows for the plugin: its app's and its kind's titles, its ticks.
import { commandPlugin } from "./plugin.ts";

export const messages = commandPlugin.messages({
	en: { app: "Command", board: "Command board", tickRead: "Read", tickWrite: "Update", tickUse: "Report work" },
});
