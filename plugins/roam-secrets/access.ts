// The roam-secrets writer on the server (`SecretAccess`): stores a person's secret in Pi's vault when they answer
// a request (staged, then promoted once the request's checked answer is accepted), keeps only metadata in the
// plugin's keyed document, and resolves a session's reachable secrets for its worker. Scope reaches conversation
// (this session), project (the nearest project ancestor, else this session), or Global (Pi); expiration and once-use
// delete the value from the vault, and removing a secret's thing retires its entry.

import { randomBytes } from "node:crypto";
import {
	type Context,
	type Ctx,
	checkValue,
	type EpochMs,
	epochNow,
	epochPlus,
	type FacetHost,
	invalid,
	isChordError,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	type SavedSecret,
	type SecretId,
	SecretKind,
	type SecretLifetime,
	SecretName,
	type SecretScope,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { Entries, entryKey, SecretAccess, type StoredEntry } from "./own.server.ts";
import { roamSecretsPlugin } from "./plugin.ts";

/** The workspace kind of a coding project, the nearest of which `project` scope means. */
const PROJECT_KIND = "pi.coding.project";

/** How long each lifetime keeps a secret, in milliseconds (`once` and `forever`: none). */
const LIFETIME_MS: Readonly<Record<Exclude<SecretLifetime, "once" | "forever">, number>> = {
	"10m": 10 * 60_000,
	"1d": 24 * 60 * 60_000,
	"1mo": 30 * 24 * 60 * 60_000,
};

/** How long a staged answer may wait for its request answer before the next sweep drops it. */
const PENDING_MS = 10 * 60_000;

/** Stage keys are prefixed so lookups for named secrets never see a staged one. */
const PENDING_PREFIX = "pending|";

/** The expiry a lifetime gives from `now` (`null`: no time expiry). */
function expiryOf(lifetime: SecretLifetime, now: EpochMs): EpochMs | null {
	return lifetime === "once" || lifetime === "forever" ? null : epochPlus(now, LIFETIME_MS[lifetime]);
}

/** Whether `entry` has expired by `now`. */
function expired(entry: StoredEntry, now: EpochMs): boolean {
	return entry.expiresAt !== null && now >= entry.expiresAt;
}

/** A workspace's display name for the saved-secrets page; its id when it cannot be read. */
async function workspaceLabel(server: Ctx<PiRoamPrincipal>, workspace: WorkspaceId): Promise<string> {
	try {
		const place = await server.get(Workspace, { workspace });
		try {
			return place.info.value?.name ?? String(workspace);
		} finally {
			place.release();
		}
	} catch {
		return String(workspace);
	}
}

/** The workspace a secret of `scope` asked from `sessionWorkspace` belongs to, read inside a server root. */
async function targetIn(
	server: Ctx<PiRoamPrincipal>,
	scope: SecretScope,
	sessionWorkspace: WorkspaceId,
): Promise<WorkspaceId> {
	const things = await server.get(Things, {});
	if (scope === "conversation") return sessionWorkspace;
	const pi = await things.pi({}, server);
	if (scope === "global") return pi;
	let current = sessionWorkspace;
	for (let step = 0; step < 64 && current !== pi; step++) {
		let place: Reference<typeof Workspace>;
		try {
			place = await server.get(Workspace, { workspace: current });
		} catch (error) {
			if (isChordError(error, "forbidden")) break;
			throw error;
		}
		try {
			const info = place.info.value;
			if (info?.kind === PROJECT_KIND) return info.workspace;
			const parent = info?.parent;
			if (parent === null || parent === undefined || parent === current) break;
			current = parent;
		} finally {
			place.release();
		}
	}
	// No project above this conversation: keep the value in this conversation's workspace.
	return sessionWorkspace;
}

/** Serves `SecretAccess` on `host`. */
export function serveAccess(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		SecretAccess,
		(_params, self) => {
			const entries = self.document(Entries);
			const runtime = self.registry(ServerRuntime);

			const dropVaulted = async (
				things: Reference<typeof Things>,
				secrets: Reference<typeof Secrets>,
				entry: StoredEntry,
				ctx: Ctx<PiRoamPrincipal>,
			): Promise<void> => {
				await secrets.remove({ thing: entry.thing, token: entry.token }, ctx).catch(() => {});
				await things.remove({ thing: entry.thing }, ctx).catch(() => {});
			};

			const liveEntry = async (
				things: Reference<typeof Things>,
				secrets: Reference<typeof Secrets>,
				key: string,
				now: EpochMs,
				ctx: Ctx<PiRoamPrincipal>,
			): Promise<StoredEntry | undefined> => {
				const found = (await entries.get(key, ctx))?.entry;
				if (found === undefined || found === null) return undefined;
				if (!expired(found, now)) return found;
				await entries.retire(key, ctx).catch(() => {});
				await dropVaulted(things, secrets, found, ctx);
				return undefined;
			};

			const reachable = async (
				server: Ctx<PiRoamPrincipal>,
				session: WorkspaceId,
			): Promise<{ scope: SecretScope; workspace: WorkspaceId }[]> => [
				{ scope: "conversation", workspace: session },
				{ scope: "project", workspace: await targetIn(server, "project", session) },
				{ scope: "global", workspace: await targetIn(server, "global", session) },
			];

			return {
				stage: (
					{
						session,
						name,
						person,
						value,
						scope,
						lifetime,
					}: {
						session: WorkspaceId;
						name: string;
						person: PersonId;
						value: string;
						scope: SecretScope;
						lifetime: SecretLifetime;
					},
					ctx: Ctx<PiRoamPrincipal>,
				) =>
					runtime.value.host.root(async (server) => {
						ctx.abortSignal?.throwIfAborted();
						if (checkValue(SecretName, name) !== undefined) {
							throw invalid("args", "roam-secrets: malformed secret name", {
								message: messages.message("badRequest"),
							});
						}
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const now = epochNow();
						const target = await targetIn(server, scope, session);
						const expiresAt = expiryOf(lifetime, now);
						const { thing } = await makeThing(
							things,
							SecretKind,
							{
								workspace: target,
								name,
								input: {},
								by: { kind: "plugin", plugin: roamSecretsPlugin.name },
							},
							server,
						);
						const bytes = new TextEncoder().encode(value);
						let token: string;
						try {
							token = await secrets.put({ thing, value: bytes }, server);
						} finally {
							bytes.fill(0);
						}
						const pending = randomBytes(16).toString("hex");
						const entry: StoredEntry = {
							name,
							scope,
							workspace: target,
							thing: thing as SecretId,
							token,
							lifetime,
							expiresAt,
							createdAt: now,
							person,
						};
						try {
							await entries.change(
								`${PENDING_PREFIX}${pending}`,
								(draft) => {
									draft.entry = entry;
								},
								server,
							);
						} catch (error) {
							await secrets.remove({ thing, token }, server).catch(() => {});
							await things.remove({ thing }, server).catch(() => {});
							throw error;
						}
						return { pending, scope, lifetime, expiresAt };
					}, ctx),
				commit: ({ pending }: { pending: string }, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						const pendingKey = `${PENDING_PREFIX}${pending}`;
						const entry = (await entries.get(pendingKey, server))?.entry;
						if (entry === undefined || entry === null) {
							throw invalid("args", "roam-secrets: no staged secret to commit", {
								message: messages.message("answerFailed"),
							});
						}
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const key = entryKey(entry.scope, entry.workspace, entry.name);
						const previous = (await entries.get(key, server))?.entry ?? null;
						await entries.change(
							key,
							(draft) => {
								draft.entry = entry;
							},
							server,
						);
						await entries.retire(pendingKey, server).catch(() => {});
						if (previous !== null && previous.thing !== entry.thing) {
							await dropVaulted(things, secrets, previous, server);
						}
						return null;
					}, ctx),
				cancel: ({ pending }: { pending: string }, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						const pendingKey = `${PENDING_PREFIX}${pending}`;
						const entry = (await entries.get(pendingKey, server))?.entry;
						if (entry !== undefined && entry !== null) {
							await entries.retire(pendingKey, server).catch(() => {});
							const things = await server.get(Things, {});
							const secrets = await server.get(Secrets, {});
							await dropVaulted(things, secrets, entry, server);
						}
						return null;
					}, ctx),
				use: ({ session, name }: { session: SessionId; name: string }, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const now = epochNow();
						const scopes = await reachable(server, session);
						for (const { scope, workspace } of scopes) {
							const key = entryKey(scope, workspace, name);
							const entry = await liveEntry(things, secrets, key, now, server);
							if (entry === undefined) continue;
							const value = await withSecret(
								secrets,
								{ thing: entry.thing, token: entry.token },
								(bytes) => new TextDecoder().decode(bytes),
								server,
							);
							if (entry.lifetime === "once") {
								await secrets.remove({ thing: entry.thing, token: entry.token }, server);
								await entries.retire(key, server).catch(() => {});
								await things.remove({ thing: entry.thing }, server).catch(() => {});
							}
							return {
								value,
								scope: entry.scope,
								lifetime: entry.lifetime,
								expiresAt: entry.expiresAt,
							};
						}
						throw invalid("args", `roam-secrets: no secret named ${name} here`, {
							message: messages.message("noSecret"),
						});
					}, ctx),
				list: ({ session }: { session: SessionId }, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const now = epochNow();
						const scopes = await reachable(server, session);
						const rows: {
							name: string;
							scope: SecretScope;
							lifetime: SecretLifetime;
							expiresAt: EpochMs | null;
						}[] = [];
						for (const key of await keysOf(entries, server)) {
							const found = (await entries.get(key, server))?.entry;
							if (found === undefined || found === null) continue;
							if (key.startsWith(PENDING_PREFIX)) {
								// A staged answer left behind by an interrupted submit is dropped after its short wait.
								if (now - found.createdAt >= PENDING_MS) {
									await entries.retire(key, server).catch(() => {});
									await dropVaulted(things, secrets, found, server);
								}
								continue;
							}
							if (expired(found, now)) {
								await entries.retire(key, server).catch(() => {});
								await dropVaulted(things, secrets, found, server);
								continue;
							}
							const match = scopes.find(
								({ scope, workspace }) => found.scope === scope && found.workspace === workspace,
							);
							if (match === undefined) continue;
							rows.push({
								name: found.name,
								scope: found.scope,
								lifetime: found.lifetime,
								expiresAt: found.expiresAt,
							});
						}
						const order: Record<SecretScope, number> = { conversation: 0, project: 1, global: 2 };
						rows.sort(
							(a, b) =>
								order[a.scope] - order[b.scope] ||
								a.name.localeCompare(b.name) ||
								Number(a.expiresAt ?? Number.MAX_SAFE_INTEGER) - Number(b.expiresAt ?? Number.MAX_SAFE_INTEGER),
						);
						return rows;
					}, ctx),
				forget: (
					{ session, name, scope }: { session: SessionId; name: string; scope?: SecretScope },
					ctx: Ctx<PiRoamPrincipal>,
				) =>
					runtime.value.host.root(async (server) => {
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const scopes = await reachable(server, session);
						let removed = 0;
						for (const candidate of scopes) {
							if (scope !== undefined && candidate.scope !== scope) continue;
							const key = entryKey(candidate.scope, candidate.workspace, name);
							const entry = (await entries.get(key, server))?.entry ?? null;
							if (entry === null) continue;
							await entries.retire(key, server);
							await dropVaulted(things, secrets, entry, server);
							removed += 1;
						}
						return removed;
					}, ctx),
				saved: (_args: Record<string, never>, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						const now = epochNow();
						const locations = new Map<string, string>();
						const rows: SavedSecret[] = [];
						for (const key of await keysOf(entries, server)) {
							const found = (await entries.get(key, server))?.entry;
							if (found === undefined || found === null) continue;
							if (key.startsWith(PENDING_PREFIX)) {
								if (now - found.createdAt >= PENDING_MS) {
									await entries.retire(key, server).catch(() => {});
									await dropVaulted(things, secrets, found, server);
								}
								continue;
							}
							if (expired(found, now)) {
								await entries.retire(key, server).catch(() => {});
								await dropVaulted(things, secrets, found, server);
								continue;
							}
							let location = "";
							if (found.scope !== "global") {
								location = locations.get(found.workspace) ?? "";
								if (location === "") {
									location = await workspaceLabel(server, found.workspace);
									locations.set(found.workspace, location);
								}
							}
							rows.push({
								name: found.name,
								scope: found.scope,
								workspace: found.workspace,
								location,
								lifetime: found.lifetime,
								expiresAt: found.expiresAt,
								createdAt: found.createdAt,
							});
						}
						const order: Record<SecretScope, number> = { conversation: 0, project: 1, global: 2 };
						rows.sort(
							(a, b) =>
								order[a.scope] - order[b.scope] ||
								a.location.localeCompare(b.location) ||
								a.name.localeCompare(b.name) ||
								Number(a.createdAt) - Number(b.createdAt),
						);
						return rows;
					}, ctx),
				removeSaved: (
					{
						scope,
						workspace,
						name,
					}: {
						scope: SecretScope;
						workspace: WorkspaceId;
						name: string;
					},
					ctx: Ctx<PiRoamPrincipal>,
				) =>
					runtime.value.host.root(async (server) => {
						const key = entryKey(scope, workspace, name);
						const entry = (await entries.get(key, server))?.entry;
						if (entry === undefined || entry === null) return false;
						const things = await server.get(Things, {});
						const secrets = await server.get(Secrets, {});
						await entries.retire(key, server);
						await dropVaulted(things, secrets, entry, server);
						return true;
					}, ctx),
				forgetThing: ({ thing }: { thing: SecretId }, ctx: Ctx<PiRoamPrincipal>) =>
					runtime.value.host.root(async (server) => {
						for (const key of await keysOf(entries, server)) {
							const entry = (await entries.get(key, server))?.entry;
							if (entry?.thing === thing) await entries.retire(key, server).catch(() => {});
						}
						return null;
					}, ctx),
			};
		},
		{ untraced: true },
	);
}

/** The keys of a keyed document, as an array (small: the Pi's remembered secrets). */
async function keysOf(
	entries: { keys(ctx: Context): AsyncIterable<string> },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string[]> {
	const keys: string[] = [];
	for await (const key of entries.keys(ctx)) keys.push(key);
	return keys;
}
