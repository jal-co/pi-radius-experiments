// The plugin's contract: one kind, a model provider over several Claude subscriptions, each a token in 1Password.
import { arr, bool, EpochMs, editor, method, nul, num, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { messages } from "./messages.ts";
import { poolPlugin } from "./plugin.ts";

/**
 * Where the pool stands. `checking`: not asked yet; `ready`: the command answers with an account's token; `missing`: no
 * `claude` command; `noAccounts`: none set up; `unreadable`: no account's token could be read; `unknown`: the command
 * gave no answer; `conflict`: the Pi was started with `variables`, which would have the command log in or be paid another
 * way. Never an account's token or what the command printed.
 */
export const PoolStatus = obj({
	state: oneOf("checking", "ready", "missing", "noAccounts", "unreadable", "unknown", "conflict"),
	variables: arr(str()),
});
export type PoolStatus = Static<typeof PoolStatus>;

/**
 * One limit of a plan as the command names it (`five_hour`, `seven_day`): the share used (1: all of it), whether it is
 * reached, and when it starts over (`NO_TIME`: not told).
 */
export const UsageWindow = obj({ name: str(), used: num(), reached: bool(), resetsAt: EpochMs });
export type UsageWindow = Static<typeof UsageWindow>;

/** A plan's limits as the newest answer reported them, and when (`NO_TIME`: none did yet). */
export const UsageReading = obj({ at: EpochMs, windows: arr(UsageWindow) });
export type UsageReading = Static<typeof UsageReading>;

/** An account's name in the pool: lowercase letters, digits, `-` and `_`. */
export const AccountName = str({ min: 1, max: 48, pattern: "^[a-z0-9][a-z0-9_-]*$" });

/** A 1Password reference to an item's field: `op://vault/item/field` (or `op://vault/item/section/field`). */
export const TokenRef = str({ min: 1, max: 400, pattern: "^op://[^/\\r\\n]+/[^/\\r\\n]+/([^/\\r\\n]+/)?[^/\\r\\n]+$" });

/** One account: its name, and where its token (`claude setup-token`'s) is kept. Never the token. */
export const AccountSource = obj({ id: AccountName, tokenRef: TokenRef });
export type AccountSource = Static<typeof AccountSource>;

/** Why an account's token couldn't be read: no `op` command, it took too long, `op` refused, or the field is empty. */
export const ReadProblem = oneOf("noOp", "timeout", "failed", "empty", "duplicate");
export type ReadProblem = Static<typeof ReadProblem>;

/**
 * How an account stands, for everyone who sees the provider. `unknown`: its token wasn't read yet; `ready`;
 * `cooling`: its plan's limit was reached, until `until`; `refused`: Anthropic refused its token, until it changes in
 * 1Password; `unreadable`: its token can't be read (`problem`). With the plan's limits as its newest answer reported
 * them and when it last answered (`NO_TIME`: never). Never the token or its fingerprint.
 */
export const AccountView = obj({
	id: str(),
	state: oneOf("unknown", "ready", "cooling", "refused", "unreadable"),
	until: EpochMs,
	problem: oneOf("none", "noOp", "timeout", "failed", "empty", "duplicate"),
	usage: UsageReading,
	lastUsed: EpochMs,
});
export type AccountView = Static<typeof AccountView>;

/**
 * The command itself: its version (empty: unknown), when it was last asked (`NO_TIME`: never), and whether this Pi was
 * started to allow answers paid from usage credits.
 */
export const About = obj({ version: str(), checkedAt: EpochMs, credits: bool() });

/**
 * Claude (pool)'s models. There is nothing to sign in to here: a person makes one with a name, and its Admins set the
 * accounts (`sources`, `setAccounts`, which take effect for every Claude (pool) provider of this Pi: there is one pool).
 */
export const PoolModels = poolPlugin.thing("models", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	state: { pool: PoolStatus, accounts: arr(AccountView), about: About, sources: arr(AccountSource) },
	methods: { setAccounts: method(obj({ accounts: arr(AccountSource, { max: 16 }) }), nul()) },
	ticks: {
		editAccounts: { label: messages.message("tickAccounts"), gives: ["sources", "setAccounts"], for: "people" },
	},
	input: obj({}),
});
