import { allow, callerKeyOf, constant, defineFacet, deny, invalid, type JsonValue } from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_PROMPT_CACHE,
	type ModelProviderInfo,
	PromptCache,
	type ProviderTypeId,
} from "@earendil-works/pi-roam/v1/providers";
import { callerOfPrincipal, givesTo, OwnerAccess, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions, setPromptCache } from "@earendil-works/pi-roam/v1/server/providers";
import { type RelayId, RelayModels } from "./contract.ts";
import { serveLedger } from "./ledger.ts";
import { messages } from "./messages.ts";
import { RelayReports } from "./own.ts";
import { relayPlugin } from "./plugin.ts";
import { OrderValue, Relay, serveRelay } from "./relay.ts";

const PromptCacheValue = relayPlugin.thingValue(RelayModels, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});

const NOT_USING = deny("claude-relay: not an agent that may use it");

export default defineFacet((host, self) => {
	serveLedger(host);
	serveRelay(host);
	host.serve(
		RelayReports,
		({ relay }, _principal, _admitted, self) => {
			const own = self.get(Relay, { relay });
			return {
				limited: (args, ctx) => own.limited(args, ctx),
				pays: (args, ctx) => own.pays(args, ctx),
			};
		},
		{
			admit: ({ relay }, principal, self) => {
				const caller = callerOfPrincipal(principal);
				if (caller.kind !== "agent") return constant(NOT_USING);
				return self.derive([givesTo(self, caller.session, caller)], ([answers]) => {
					const answer = answers[relay];
					return answer?.kind === RelayModels.name && answer.ticks.includes("use") ? allow({}) : NOT_USING;
				});
			},
		},
	);
	thingServer(host, RelayModels, {
		policy: { restrict: {} },
		values: [OrderValue, PromptCacheValue],
		implement: ({ thing, caller, self }) => {
			const relay = self.get(Relay, { relay: thing });
			const promptCache = PromptCacheValue.at(self, thing);
			return {
				accounts: () => relay.accounts,
				setAccounts: async (args, ctx) => {
					const owner =
						caller.kind === "person" &&
						(await ctx.get(OwnerAccess, { callerKey: callerKeyOf(caller) })).owner.value;
					if (!owner)
						throw invalid("args", "claude-relay: only an owner sets its accounts", {
							message: messages.message("ownersOnly"),
						});
					return relay.setAccounts(args, ctx);
				},
				checkAccounts: (_args, ctx) => relay.checkAccounts({}, ctx),
				info: self.derive(
					[relay.order],
					([accounts]): ModelProviderInfo => ({
						providerType: "claude-relay" as ProviderTypeId,
						providerName: "Claude relay",
						method: "oauth",
						status: accounts.length === 0 ? "signInAgain" : "signedIn",
						catalog: { kind: "listed" },
					}),
				),
				models: self.list("models", relay.rows).value,
				modelsRefreshedAt: self.derive([relay.refreshedAt], ([at]) => at),
				authorize: (_args, ctx) => relay.authorize({}, ctx),
				signInAgain: async () => {
					throw invalid("args", "claude-relay: no sign-in here", { message: messages.message("noSignIn") });
				},
				refreshModels: (_args, ctx) => relay.refreshModels({}, ctx),
				promptCache: promptCache.value,
				setPromptCache: (change, ctx) => setPromptCache(promptCache, change, ctx),
			};
		},
	});
	self.contribute(ModelDefinitions, [
		{
			kind: RelayModels.name,
			definition: async (relay, model, ctx) =>
				// The registry asks this entry for things of its kind only.
				((await (await ctx.get(Relay, { relay: relay as RelayId })).definition({ model }, ctx)) ?? undefined) as
					| JsonValue
					| undefined,
		},
	]);
});
