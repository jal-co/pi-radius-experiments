// A session's part: how each run of its main conversation ended. A run a person stopped is no news.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { AssistantEntry, chord, defineExtension, GenerationTask, hook, ROOT_CONVERSATION_ID, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { SessionEnds } from "./contract.ts";
import { alertsPlugin } from "./plugin.ts";

/** Ends that aren't failures: the person's own, or the worker's, which goes on by itself. */
const QUIET: ReadonlySet<string> = new Set(["aborted", "reset", "interrupted", "nothing_to_answer"]);

export default defineFacet((host) => {
	contribute(host, alertsPlugin.id("ends"), (part) => {
		const { session } = part.registry(WorkerRuntime).value;
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: alertsPlugin.id("ends"),
				hooks: [
					hook(GenerationTask, {
						onRunEnd: async (end, api, context) => {
							if (api.conversationId !== ROOT_CONVERSATION_ID) return;
							if (end.kind === "unanswered" && QUIET.has(end.reason)) return;
							if (end.kind === "answered" && end.cut === "aborted") return;
							const text =
								end.kind === "unanswered"
									? (end.detail ?? "The run ended without an answer.")
									: textOf((await api.entry(AssistantEntry, end.answer, context))?.model);
							const ended = { kind: end.kind === "answered" ? "done" : "failed", text: [...text].slice(0, 400).join("") } as const;
							await chord(async (ctx) => (await ctx.get(SessionEnds, { session })).ended(ended, ctx), context);
						},
					}),
				],
			}),
		]);
	});
});

/** What an answer says in words. */
function textOf(messages: readonly { readonly content: unknown }[] | undefined): string {
	const content = messages?.[0]?.content;
	if (!Array.isArray(content)) return "";
	return content.map((part: { readonly type: string; readonly text?: string }) => (part.type === "text" ? (part.text ?? "") : "")).join("\n").trim();
}
