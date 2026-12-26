import {
	BACKGROUND_CONTEXT,
	type Ctx,
	contribute,
	defineFacet,
	epochOf,
	type PiRoamPrincipal,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import { loadProvider, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { type RelayId, RelayModels } from "./contract.ts";
import { RelayReports } from "./own.ts";
import { relayPlugin } from "./plugin.ts";
import { relayed } from "./requests.ts";

export default defineFacet((host, self) => {
	thingHarness(self, RelayModels);
	let worker: WorkerRuntime | undefined;
	contribute(host, relayPlugin.id("requests"), (part) => {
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
	const report = <T>(
		relay: RelayId,
		send: (reports: Reference<typeof RelayReports>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> => {
		if (worker === undefined) return Promise.reject(new Error("the plugin isn't running on this worker"));
		return worker.host.root(async (ctx) => send(await ctx.get(RelayReports, { relay }), ctx), BACKGROUND_CONTEXT);
	};
	self.contribute(ModelProviderCode, [
		{
			kind: RelayModels.name,
			// pi-ai ships an Anthropic provider.
			load: async () =>
				relayed((await loadProvider("anthropic"))!, {
					limited: (relay, account, until) =>
						report(relay, (reports, ctx) => reports.limited({ account, until: epochOf(until) }, ctx)),
					pays: async (relay, account) => {
						await report(relay, (reports, ctx) => reports.pays({ account }, ctx));
					},
				}),
		},
	]);
});
