// Claude (pool)'s requests on a session's worker: each goes through a `claude` process of this worker, with the token of
// the account the server lends it, and on to the next account when that one's limit is reached or its token refused.
import {
	BACKGROUND_CONTEXT,
	type Ctx,
	contribute,
	defineFacet,
	type PiRoamPrincipal,
	type Provider,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import {
	createAssistantMessageEventStream,
	createProvider,
	loadProvider,
	type SimpleStreamOptions,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import type { RateLimitInfo } from "./cli/billing.ts";
import { closeClaudeProcesses, keepProcesses } from "./cli/claude-cli.ts";
import { API_ID, modelFromDiscovery, PROVIDER_ID } from "./cli/model-catalog.ts";
import { streamClaudeCode } from "./cli/stream.ts";
import { PoolModels } from "./contract.ts";
import { sweepRunFolders } from "./folders.ts";
import { knowAnthropic, PoolRequests, rowOf } from "./own.ts";
import { poolPlugin } from "./plugin.ts";
import { type Pool, routed } from "./router.ts";
import { readingOf } from "./usage.ts";

export default defineFacet((host, self) => {
	thingHarness(self, PoolModels);
	/** The worker while the plugin runs on it. */
	let worker: WorkerRuntime | undefined;
	contribute(host, poolPlugin.id("requests"), (part) => {
		const runtime = part.registry(WorkerRuntime);
		part.open(
			async () => {
				worker = runtime.value;
			},
			() => {
				worker = undefined;
			},
		);
	});
	/** Calls `PoolRequests` on the server, as this worker's session's agents. */
	const server = <T>(call: (requests: Reference<typeof PoolRequests>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => {
		if (worker === undefined) return Promise.reject(new Error("the plugin isn't running on this worker"));
		return worker.host.root(async (ctx) => call(await ctx.get(PoolRequests, {}), ctx), BACKGROUND_CONTEXT);
	};
	const pool: Pool = {
		lease: async (session, excluded) => {
			const leased = await server((requests, ctx) => requests.lease({ session, excluded: [...excluded] }, ctx));
			return leased.kind === "lease" ? leased : { none: leased.text };
		},
		blocked: async ({ account, fingerprint }, { reason, until }) => {
			await server((requests, ctx) => requests.blocked({ account, fingerprint, reason, until }, ctx));
		},
		// One that gets lost is made good by the next answer's.
		usage: (account, info: RateLimitInfo) => {
			const reading = readingOf(info);
			if (reading !== undefined)
				server((requests, ctx) => requests.usage({ account, reading }, ctx)).catch(() => {});
		},
	};
	self.contribute(ModelProviderCode, [{ kind: PoolModels.name, load: () => load(pool) }]);
	// The warm processes end with the plugin: at a reload, and at the worker's end.
	contribute(host, poolPlugin.id("processes"), (part) =>
		part.open(
			async () => keepProcesses(true),
			() => {
				keepProcesses(false);
				return closeClaudeProcesses();
			},
		),
	);
});

/** The request code, loaded at this worker's first request. */
async function load(pool: Pool): Promise<Provider> {
	await sweepRunFolders();
	knowAnthropic(await loadProvider("anthropic"));
	const stream: typeof streamClaudeCode = (model, context, options?: SimpleStreamOptions) => {
		modelFromDiscovery(rowOf(model));
		const out = createAssistantMessageEventStream();
		void (async () => {
			try {
				for await (const event of routed(pool, streamClaudeCode, model, context, options)) out.push(event);
			} finally {
				out.end();
			}
		})();
		return out;
	};
	return createProvider({
		id: PROVIDER_ID,
		name: "Claude (pool)",
		auth: { apiKey: { name: "Claude (pool)", resolve: async () => ({ auth: {} }) } },
		models: [],
		api: { [API_ID]: { stream, streamSimple: stream } },
	});
}
