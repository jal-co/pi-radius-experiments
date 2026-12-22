// What the server and a session's worker share.
import {
	type Api,
	arr,
	bool,
	EpochMs,
	lit,
	type Model,
	method,
	num,
	obj,
	oneOf,
	type Provider,
	Server,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { type DiscoveredClaudeModel, setAnthropicModels } from "./cli/model-catalog.ts";
import { poolPlugin } from "./plugin.ts";

/** Gives the copied code pi-ai's Anthropic models, for their names, limits and prices. */
export function knowAnthropic(provider: Provider | undefined): void {
	setAnthropicModels((provider?.getModels() ?? []) as Parameters<typeof setAnthropicModels>[0]);
}

/**
 * A model as the server hands it to a worker, with the command's own row of it: the worker, which never asked the command
 * for its models, reads there how to name the model to it.
 */
export const withRow = (model: Model<Api>, discovered: DiscoveredClaudeModel) =>
	({ ...model, compat: { discovered } }) as unknown as Model<Api>;

export const rowOf = (model: Model<Api>) =>
	(model as unknown as { readonly compat: { readonly discovered: DiscoveredClaudeModel } }).compat.discovered;

/** A reading of a plan's limits as it goes over the wire, bounded. */
const Reported = obj({
	at: EpochMs,
	windows: arr(obj({ name: str({ min: 1, max: 64 }), used: num({ min: 0 }), reached: bool(), resetsAt: EpochMs }), {
		min: 1,
		max: 20,
	}),
});

const Name = str({ min: 1, max: 48 });
const Fingerprint = str({ min: 64, max: 64 });

/**
 * An account lent to one request: its name, its token and the token's fingerprint, or why none can answer (`none`, a
 * sentence for the session). The token goes to the worker in memory, as Pi Roam's own keys do, and nowhere else.
 */
export const Leased = union([
	obj({ kind: lit("lease"), account: Name, token: str({ min: 1, max: 4096 }), fingerprint: Fingerprint }),
	obj({ kind: lit("none"), text: str({ max: 2000 }) }),
]);

/**
 * Where a session's worker gets an account for each request and tells what came of it: for agents that may use a
 * provider of this kind. There is one pool for the Pi, so it names none.
 */
export const PoolRequests = poolPlugin.remote("pool-requests", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** An account for `session`, none of `excluded`. */
		lease: method(obj({ session: str({ min: 1, max: 200 }), excluded: arr(Name, { max: 32 }) }), Leased),
		/** The account met its plan's limit (`quota`) or had its token refused (`auth`); `until` in ms. */
		blocked: method(obj({ account: Name, fingerprint: Fingerprint, reason: oneOf("quota", "auth"), until: num() })),
		/** A reading of the account's plan limits. */
		usage: method(obj({ account: Name, reading: Reported })),
	},
});
