import { arr, editor, type IdOf, method, nul, obj, str } from "@earendil-works/pi-roam/v1";
import { ModelProvider, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { messages } from "./messages.ts";
import { relayPlugin } from "./plugin.ts";
import { Accounts } from "./standing.ts";

export const MAX_ACCOUNTS = 16;

/** Accounts in the order they are used: each an Anthropic provider of this Pi. */
export const Order = arr(ProviderId, { max: MAX_ACCOUNTS });

/**
 * One model provider over several Anthropic sign-ins of this Pi, which keep their credentials. A person makes it, and
 * only an owner sets its accounts: they lend a sign-in to everyone who may use this provider.
 */
export const RelayModels = relayPlugin.thing("models", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	state: { accounts: Accounts },
	methods: { setAccounts: method(obj({ accounts: Order }), nul()), checkAccounts: method(obj({}), nul()) },
	ticks: {
		editAccounts: {
			label: messages.message("tickAccounts"),
			gives: ["accounts", "setAccounts", "checkAccounts"],
			for: "people",
		},
	},
	input: obj({}),
});

export type RelayId = IdOf<typeof RelayModels>;
export const RelayId = str<RelayId>();
