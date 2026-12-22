// The worker's part: it tells the server which pull requests and which repositories the session is about, from the
// tools its agents ran (a script's nested ones too) and the links its people sent. It changes nothing the agents see.
import { type Context, contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	chord,
	defineExtension,
	GenerationTask,
	hook,
	ToolTask,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { SessionPulls, SessionRepos, type Visit } from "./contract.ts";
import { threadsPlugin } from "./plugin.ts";
import { pullsNamed, pullsRun } from "./pulls.ts";
import { visitsOf } from "./visits.ts";

const SHELLS: ReadonlySet<string> = new Set(["bash", "powershell"]);

/** How much more a folder told already is worth telling again. */
const BATCH = 12;

export default defineFacet((host) => {
	contribute(host, threadsPlugin.id("agent"), (part) => {
		const { session } = part.registry(WorkerRuntime).value;
		const harness = part.registry(SessionHarness);
		const tell = async (
			conversation: ConversationId,
			{ urls, changed }: { readonly urls: readonly string[]; readonly changed: boolean },
			context: Context,
		) => {
			if (urls.length === 0 && !changed) return;
			const location = await harness.value?.location(conversationKey(conversation), context);
			if (location === undefined) return;
			const args = { urls: urls.slice(0, 50), machine: location.machine, changed };
			await chord(async (ctx) => (await ctx.get(SessionPulls, { session })).found(args, ctx), context);
		};
		// Folders said already and what was seen in them since: a new folder is told at once, more of the same in batches.
		const seen = new Map<string, number>();
		let started = false;
		const visit = async (conversation: ConversationId, visits: readonly Visit[], context: Context) => {
			const due: Visit[] = [];
			for (const { folder, weight } of visits) {
				const before = seen.get(folder);
				const sum = (before ?? 0) + weight;
				const tells = before === undefined || sum >= BATCH;
				seen.set(folder, tells ? 0 : sum);
				if (tells) due.push({ folder, weight: sum });
			}
			if (due.length === 0) return;
			const location = await harness.value?.location(conversationKey(conversation), context);
			if (location === undefined) return;
			const args = { visits: due.slice(0, 20), machine: location.machine };
			await chord(async (ctx) => (await ctx.get(SessionRepos, { session })).visited(args, ctx), context);
		};
		/** Where the session itself works, once a worker: its folder is the best first guess. */
		const start = async (conversation: ConversationId, context: Context) => {
			if (started) return;
			started = true;
			const location = await harness.value?.location(conversationKey(conversation), context);
			if (location !== undefined) await visit(conversation, [{ folder: location.folder, weight: 3 }], context);
		};
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: threadsPlugin.id("pulls"),
				hooks: [
					hook(ToolTask, {
						afterTool: async (call, result, api, context) => {
							const script = call.arguments.command;
							if (SHELLS.has(call.name) && typeof script === "string")
								await tell(api.conversationId, pullsRun(script, outputOf(result)), context);
							await visit(api.conversationId, visitsOf(call.name, call.arguments), context);
							return undefined;
						},
					}),
					hook(GenerationTask, {
						beforeRequest: async ({ messages }, api, context) => {
							await start(api.conversationId, context);
							const last = messages.at(-1);
							if (last?.role === "user")
								await tell(
									api.conversationId,
									{ urls: pullsNamed(personsWords(last.content)), changed: false },
									context,
								);
							return undefined;
						},
					}),
				],
			}),
		]);
	});
});

type Texts = string | readonly { readonly type: string; readonly text?: string }[];

const textOf = (content: Texts): string =>
	typeof content === "string" ? content : content.map(({ text }) => text ?? "").join("\n");

/** A shell call's output: a failed one may have only what the model reads. */
function outputOf({ structuredOutput, output }: { structuredOutput?: unknown; output?: Texts }): string {
	const { output: whole } = (structuredOutput ?? {}) as { readonly output?: unknown };
	return typeof whole === "string" ? whole : textOf(output ?? "");
}

/** An input's text if a person sent it (its sender block comes first), not another agent or a plugin. */
function personsWords(content: Texts): string {
	const text = textOf(content);
	return text.startsWith('<sender kind="person"') ? text : "";
}
