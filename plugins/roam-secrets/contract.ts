// The roam-secrets public contract: the secret request type, the secret kind, the page's and worker's requests to the
// server, and the values they exchange. The secret itself never comes through the request's answer or its result.

import {
	arr,
	bool,
	EpochMs,
	first,
	type IdOf,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	type RequestId,
	Server,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { roamSecretsPlugin } from "./plugin.ts";

/** The plugin's message catalog, for translations and messages. */
export { messages } from "./messages.ts";

/** A request's id, as the answer endpoint takes it. */
export const RequestRef = str<RequestId>();

/** A secret's name: how the agent refers to it later. */
export const SecretName = str({ pattern: "^[A-Za-z][A-Za-z0-9_-]{0,63}$" });

/** The app id of the saved-secrets page. */
export const SecretsApp = roamSecretsPlugin.app("app");

/** A secret's value: plain text handed from the person to the server once, never stored in state. */
export const SecretValue = str({ min: 1, max: 16_000 });

/** Where a secret is remembered. */
export const SecretScope = oneOf("conversation", "project", "global");

/** Where a secret is remembered (see `SecretScope`). */
export type SecretScope = Static<typeof SecretScope>;

/** How long a secret is remembered. */
export const SecretLifetime = oneOf("once", "10m", "1d", "1mo", "forever");

/** How long a secret is remembered (see `SecretLifetime`). */
export type SecretLifetime = Static<typeof SecretLifetime>;

/** The default time an agent waits for a person to answer, in seconds. */
export const DEFAULT_TIMEOUT_SECONDS = 300;

/** The longest a single request waits, in seconds. */
export const MAX_TIMEOUT_SECONDS = 86_400;

/**
 * A secret thing (kind `roam.secrets.secret`): made by the server only, one per stored value, so the value in Pi's
 * vault follows the thing and goes with it. It has no ticks and no page: people and agents never see it.
 */
export const SecretKind = roamSecretsPlugin.thing("secret", {
	version: 1,
	ticks: {},
	input: obj({}),
});

/** A secret thing's id. */
export type SecretId = IdOf<typeof SecretKind>;
export const SecretId = str<SecretId>();

/**
 * The agents' ask for a secret: the person enters the value in a dialog, chooses where it is remembered and for how
 * long. The request's checked answer carries only that metadata (`scope`, `lifetime`, `expiresAt`), never the value;
 * the value is stored in Pi's vault by the server before the request is answered. The request is raised with
 * `notice: false`, so its settlement wakes the parked tool call instead of starting another turn.
 */
export const SecretAsk = roamSecretsPlugin.request("ask", {
	version: 1,
	input: obj({
		name: SecretName,
		reason: str({ min: 1, max: 1000 }),
		timeoutSeconds: int({ min: 5, max: MAX_TIMEOUT_SECONDS }),
	}),
	answer: obj({
		scope: SecretScope,
		lifetime: SecretLifetime,
		expiresAt: union([EpochMs, nul()]),
	}),
	resolve: first(),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	lasts: MAX_TIMEOUT_SECONDS * 1000,
	title: messages.message("requestTitle"),
	// The reason is the request's `why`, shown under this.
	describe: ({ name }) => name,
	waiting: "Waiting for a person to enter the secret",
});

/** A remembered secret's metadata, without its value. */
export const SecretRow = obj({
	name: SecretName,
	scope: SecretScope,
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
});

/** A remembered secret's metadata (see `SecretRow`). */
export type SecretRow = Static<typeof SecretRow>;

/** A secret taken for use: its value, for this worker call only. */
export const UsedSecret = obj({
	value: SecretValue,
	scope: SecretScope,
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
});

/** A secret taken for use (see `UsedSecret`). */
export type UsedSecret = Static<typeof UsedSecret>;

/** What the session's worker asks of the server about its reachable secrets. */
export const SecretUse = roamSecretsPlugin.remote("use", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Takes the nearest secret named `name`; a once-used secret is gone after this call. */
		use: method(obj({ name: SecretName }), UsedSecret),
		/** Lists the secrets reachable from this session, without values. */
		list: method(obj({}), arr(SecretRow)),
		/** Removes matching secrets reachable from this session; answers how many were removed. */
		forget: method(obj({ name: SecretName, scope: opt(SecretScope) }), int()),
	},
});

/** What a person's page submits for a secret request: the value once, and where and how long to keep it. */
export const SecretAnswer = roamSecretsPlugin.remote("answer", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Stores the value in Pi's vault and answers the request, with only the metadata checked by the request. */
		submit: method(obj({ request: RequestRef, value: SecretValue, scope: SecretScope, lifetime: SecretLifetime })),
	},
});

/** One remembered secret as the owner's saved-secrets page lists it: metadata only, never its value. */
export const SavedSecret = obj({
	name: SecretName,
	scope: SecretScope,
	workspace: WorkspaceId,
	location: str(),
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
	createdAt: EpochMs,
});

/** One remembered secret as the saved-secrets page lists it (see `SavedSecret`). */
export type SavedSecret = Static<typeof SavedSecret>;

/** The owner's view of every remembered secret: names, places and lifetimes only; values stay in the vault. */
export const SecretsBoard = roamSecretsPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Every live remembered secret, never a value. */
		list: method(obj({}), arr(SavedSecret)),
		/** Removes the remembered secret at `scope`/`workspace`/`name`; answers whether one was removed. */
		remove: method(obj({ scope: SecretScope, workspace: WorkspaceId, name: SecretName }), bool()),
	},
});

/** The names of the tools the agents use, as installed under the secret kind's agent form. */
export const REQUEST_TOOL = "roam__secrets__secret__request";
export const RUN_TOOL = "roam__secrets__secret__run";
export const LIST_TOOL = "roam__secrets__secret__list";
export const FORGET_TOOL = "roam__secrets__secret__forget";

/** The kind's agent namespace (for the prompt and tests). */
export const SECRET_NAMESPACE = "roam__secrets__secret";
