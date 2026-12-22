// The model that checks. Pi Roam gives a session's code only the models its chats run on, so the reviewer's is asked of
// its provider here, as Pi Roam's own requests are: the kind's request code, the model's definition, the provider's auth.
// That works for providers other plugins bring (the Claude pool). Where none has it or it fails, the chat's own model
// checks.

import type { Context, contribute, Provider } from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ModelId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { type Api, type AssistantMessage, chord, createModels, type HookApi, type Model, type ModelsSimpleStreamOptions, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { type InterfaceHeld, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode, type ModelProviderRequests } from "@earendil-works/pi-roam/v1/worker/providers";
import { REVIEWER_PROMPT } from "./prompt.ts";
import { type Evidence, readVerdict, requestText, type Verdict } from "./review.ts";
import type { Config } from "./rules.ts";

type Self = Parameters<Parameters<typeof contribute>[2]>[0];
type Ask = (messages: Parameters<HookApi["models"]["completeSimple"]>[1], options: ModelsSimpleStreamOptions) => Promise<AssistantMessage>;
export type Review = (config: Config, evidence: readonly Evidence[], request: Parameters<typeof requestText>[1], api: HookApi, context: Context) => Promise<Verdict>;

export function reviewerOf(self: Self): Review {
	const session = self.registry(WorkerRuntime).value.session;
	const code = self.registry(ModelProviderCode);
	/** Each kind's request code, loaded once. */
	const loaded = new WeakMap<ModelProviderRequests, Promise<Provider>>();
	const load = (requests: ModelProviderRequests) => {
		const known = loaded.get(requests) ?? requests.load();
		loaded.set(requests, known);
		known.catch(() => loaded.delete(requests));
		return known;
	};
	let held: readonly InterfaceHeld<typeof ModelProvider>[] = [];
	thingHarness(self, ModelProvider, (things) => {
		held = things;
		return {};
	});

	/** The ways to ask, best first; each is only made when the one before it failed. */
	async function* asks(config: Config, api: HookApi, context: Context): AsyncGenerator<Ask> {
		for (const { thing, kind, ref } of held.toReversed()) {
			const requests = code.value.get(kind)?.value;
			// Pi Roam's own kinds bind a request to a definition only they can read.
			if (requests === undefined || ref.authorize === undefined || kind.startsWith("pi.providers.")) continue;
			const model = await chord(async (ctx) => (await ctx.get(SessionModels, { workspace: session, agents: "own" })).definition!({ provider: thing, model: config.model as ModelId }, ctx), context).catch(() => undefined);
			if (model === undefined) continue;
			const provider = await load(requests);
			const auth = await ref.authorize({}, context);
			const models = createModels();
			models.setProvider({ ...provider, auth: { apiKey: { name: provider.name, resolve: async () => auth } } });
			// The definition is pi-ai's `Model`, which the wire's schema can't say.
			const asked = { ...(model as Model<Api>), provider: provider.id };
			yield (messages, options) => models.completeSimple(asked, messages, options);
		}
		const own = (await api.agent(context)).model;
		const model = own === undefined ? undefined : api.models.getModel(own.provider, own.modelId);
		if (model !== undefined) yield (messages, options) => api.models.completeSimple(model, messages, options);
	}

	return async (config, evidence, request, api, context) => {
		let failed: unknown = new Error("no model to ask");
		const content = requestText(evidence, request);
		for await (const ask of asks(config, api, context)) {
			const timeout = AbortSignal.timeout(config.timeoutMs);
			const signal = context.abortSignal === undefined ? timeout : AbortSignal.any([context.abortSignal, timeout]);
			try {
				const answer = await ask(
					{ systemPrompt: config.prompt ?? REVIEWER_PROMPT, messages: [{ role: "user", content, timestamp: Date.now() }] },
					{ signal, reasoning: config.effort, cacheRetention: "none" },
				);
				if (timeout.aborted) throw new Error("it took too long");
				if (answer.stopReason === "error" || answer.stopReason === "aborted") throw new Error(answer.errorMessage ?? "it was stopped");
				return readVerdict(answer.content.map((part) => (part.type === "text" ? part.text : "")).join(""));
			} catch (error) {
				context.abortSignal?.throwIfAborted();
				failed = error;
			}
		}
		throw failed;
	};
}
