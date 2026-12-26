import { bool, EpochMs, method, obj, Server } from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { RelayId } from "./contract.ts";
import { relayPlugin } from "./plugin.ts";

/** What a request's auth carries to the worker beside the account's own: never sent on. */
export const RELAY_ENV = "JALCO_CLAUDE_RELAY";
export const ACCOUNT_ENV = "JALCO_CLAUDE_RELAY_ACCOUNT";
/** Why no account can answer, for the chat: Pi replaces the words of an `authorize` that throws. */
export const REFUSAL_ENV = "JALCO_CLAUDE_RELAY_REFUSAL";

/** Where a session's worker tells what Anthropic said of the account behind a request. */
export const RelayReports = relayPlugin.remote("reports", {
	version: 1,
	params: { relay: RelayId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** The account is at its plan's limit. Answers whether another may take the next try. */
		limited: method(obj({ account: ProviderId, until: EpochMs }), bool()),
		/** The account goes on for money at its limit. */
		pays: method(obj({ account: ProviderId })),
	},
});
