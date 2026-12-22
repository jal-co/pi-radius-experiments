import { guardrailsPlugin } from "./plugin.ts";

export const messages = guardrailsPlugin.messages({
	en: {
		title: "Guardrails",
		command: "Command",
		inFolder: (folder: string) => `in ${folder}`,
		run: "Run it",
		dont: "Don't run",
		failed: "That didn't go through. Try again.",
	},
});
