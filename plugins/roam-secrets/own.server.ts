// The roam-secrets server-only contracts and its keyed documents: the `SecretAccess` local object every server part
// calls, and one stored entry per remembered secret, keyed by scope, workspace and name. The value itself is never in
// an entry: it stays in Pi's vault under `thing`, selected by `token`.

import {
	arr,
	bool,
	EpochMs,
	int,
	method,
	nul,
	obj,
	opt,
	PersonId,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	SavedSecret,
	SecretId,
	SecretLifetime,
	SecretName,
	SecretRow,
	SecretScope,
	SecretValue,
	UsedSecret,
} from "./contract.ts";
import { roamSecretsPlugin } from "./plugin.ts";

/** A remembered secret's server-side metadata. */
export const StoredEntry = obj({
	name: SecretName,
	scope: SecretScope,
	workspace: WorkspaceId,
	thing: SecretId,
	token: str({ min: 1, max: 200 }),
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
	createdAt: EpochMs,
	person: opt(PersonId),
});

/** A remembered secret's server-side metadata (see `StoredEntry`). */
export type StoredEntry = Static<typeof StoredEntry>;

/** One keyed document value: the entry, or none for an absent key (the keyed document's initial value). */
export const EntryValue = obj({ entry: union([StoredEntry, nul()]) });

/** Every remembered secret's metadata, keyed by `entryKey(scope, workspace, name)`. */
export const Entries = roamSecretsPlugin.document("entries", {
	schema: EntryValue,
	version: 1,
	keyed: true,
	persist: true,
	initial: () => ({ entry: null }),
	checkpointWhen: () => true,
});

/** The key of an entry in `Entries`. */
export function entryKey(scope: SecretScope, workspace: WorkspaceId, name: string): string {
	return `${scope}|${workspace}|${name}`;
}

/** What a successful answer grants the agent (never the secret). */
export const SecretGrant = obj({
	scope: SecretScope,
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
});

/** What a successful answer grants (see `SecretGrant`). */
export type SecretGrant = Static<typeof SecretGrant>;

/** A staged answer waiting for the person's request answer to commit it. */
export const StagedGrant = obj({
	pending: str({ min: 1, max: 200 }),
	scope: SecretScope,
	lifetime: SecretLifetime,
	expiresAt: union([EpochMs, nul()]),
});

/** A staged answer (see `StagedGrant`). */
export type StagedGrant = Static<typeof StagedGrant>;

/**
 * The server's one writer for the plugin's secrets, values and entries: answering a request (putting the value in
 * Pi's vault, then answering with metadata only), taking a secret for a worker call, listing reachable secrets,
 * removing them, and clearing an entry whose thing went. Server code only.
 */
export const SecretAccess = roamSecretsPlugin.local("access", {
	version: 1,
	params: {},
	members: {
		/** Stages a value in the vault and a pending entry; commit once the request's answer is accepted. */
		stage: method(
			obj({
				session: WorkspaceId,
				name: SecretName,
				person: PersonId,
				value: SecretValue,
				scope: SecretScope,
				lifetime: SecretLifetime,
			}),
			StagedGrant,
		),
		/** Promotes a staged entry to the active one for its scope, workspace and name. */
		commit: method(obj({ pending: str({ min: 1, max: 200 }) }), nul()),
		/** Drops a staged entry and its vaulted value (answer refused or failed). */
		cancel: method(obj({ pending: str({ min: 1, max: 200 }) }), nul()),
		use: method(obj({ session: SessionId, name: SecretName }), UsedSecret),
		list: method(obj({ session: SessionId }), arr(SecretRow)),
		forget: method(obj({ session: SessionId, name: SecretName, scope: opt(SecretScope) }), int()),
		forgetThing: method(obj({ thing: SecretId }), nul()),
		/** Every live remembered secret for the owner's page, never a value. */
		saved: method(obj({}), arr(SavedSecret)),
		/** Removes one remembered secret by its scope, workspace and name. */
		removeSaved: method(obj({ scope: SecretScope, workspace: WorkspaceId, name: SecretName }), bool()),
	},
});
