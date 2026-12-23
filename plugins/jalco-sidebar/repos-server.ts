// The repositories sessions work in: what each session's agents did where, added up a repository. A folder is told to
// be one by git on the session's machine, so a worktree and its main checkout are one, and so are two clones.
import {
	arr,
	type Context,
	eq,
	type FacetHost,
	int,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type ExecutionEnv, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { Repo, SessionRepos } from "./contract.ts";
import { LOOK } from "./look-script.ts";
import { threadsPlugin } from "./stored.ts";
import { admitPresent } from "./pulls-server.ts";
import { type Found, lookOf, repoOf } from "./visits.ts";

/** Where in its home repository a session last worked. */
const Place = obj({ machine: MachineId, folder: str() });

/** How much work in one repository settles a session there: three changed files, or going there six times. */
const SETTLED = 12;

/** Every session's repositories. It checks no caller: `SessionRepos` does. */
export const RepoStore = threadsPlugin.local("repo-store", {
	version: 1,
	params: {},
	members: {
		repos: queries(Repo, { ofSession: obj({ session: SessionId }) }),
		home: queries(Repo, { ofSession: obj({ session: SessionId }) }),
		/** Adds what was seen; the first repository to reach `SETTLED` becomes the session's home, for good. */
		add: method(obj({ session: SessionId, machine: MachineId, repos: arr(obj({ repo: Repo, top: str() })) })),
		place: method(obj({ session: SessionId }), nullable(Place)),
		/** The repository its row is under: its home, else the likeliest. */
		top: method(obj({ session: SessionId }), nullable(obj({ key: str(), name: str() }))),
		forget: method(obj({ session: SessionId })),
	},
});

const Repos = threadsPlugin.table("repos", {
	version: 1,
	columns: { session: SessionId, key: str(), name: str(), score: int() },
	key: ["session", "key"],
	indexes: { by_score: ["session", "score"] },
});

const Homes = threadsPlugin.table("homes", {
	version: 1,
	columns: { session: SessionId, key: str(), name: str(), machine: str<MachineId>(), folder: str() },
	key: ["session"],
});

/**
 * The folder's shared git folder, its checkout, then its origin. The folder comes as an argument, never in the script's text; one
 * that is gone (a removed worktree) is told by the nearest folder above it.
 */
const WHERE = `d=$1
case "$d" in "~/"*) d="$HOME/\${d#??}";; esac
while [ ! -d "$d" ] && [ "$d" != / ] && [ "$d" != . ]; do d=$(dirname -- "$d"); done
c=$(git -C "$d" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0
printf '%s\\n' "$c"
git -C "$d" rev-parse --show-toplevel 2>/dev/null || echo
git -C "$d" remote get-url origin 2>/dev/null || true`;

/** What `script` prints about `folder` on `env`'s machine; nothing where it fails. */
async function ask(env: ExecutionEnv, script: string, folder: string, context: Context): Promise<string> {
	let out = "";
	const ran = await env.exec(
		["sh", "-c", script, "sh", folder],
		{
			timeout: 8000,
			onOutput: (text, _context, info) => {
				if (info.stream !== "stderr") out += text;
			},
		},
		context,
	);
	return ran.ok && ran.value.exitCode === 0 ? out : "";
}

export function serveRepos(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(RepoStore, (_params, self) => {
		const repos = self.table(Repos);
		const homes = self.table(Homes);
		const ofSession = ({ session }: { session: SessionId }) =>
			query(Repos)
				.where((c) => eq(c.session, session))
				.orderBy((c) => c.score, "desc");
		return {
			repos: self.queries(repos, { map: ({ session: _session, ...row }) => row }, { ofSession }),
			home: self.queries(
				homes,
				{ map: ({ key, name }) => ({ key, name, score: SETTLED }) },
				{ ofSession: ({ session }) => query(Homes).where((c) => eq(c.session, session)) },
			),
			add: ({ session, machine, repos: more }, ctx) =>
				self.tx(async (tx) => {
					let home = (await tx.get(homes, { session }))?.key;
					const scored = [];
					for (const { repo, top } of more) {
						const { key, name } = repo;
						const score = ((await tx.get(repos, { session, key }))?.score ?? 0) + repo.score;
						tx.put(repos, { session, key, name, score });
						scored.push({ key, name, score, top });
					}
					const settled = scored.sort((a, b) => b.score - a.score).find(({ score }) => score >= SETTLED);
					if (home === undefined && settled !== undefined) home = settled.key;
					// The checkout it is in now: a session may move on to a worktree of its repository.
					const there = scored.find(({ key }) => key === home);
					if (there !== undefined)
						tx.put(homes, { session, key: there.key, name: there.name, machine, folder: there.top });
					return null;
				}, ctx),
			place: async ({ session }, ctx) =>
				self.tx(async (tx) => {
					const home = await tx.get(homes, { session });
					return home === undefined ? null : { machine: home.machine, folder: home.folder };
				}, ctx),
			top: async ({ session }, ctx) =>
				self.tx(async (tx) => {
					const home = await tx.get(homes, { session });
					if (home !== undefined) return { key: home.key, name: home.name };
					const [likeliest] = (await tx.page(repos, ofSession({ session }), 1)).items;
					return likeliest === undefined ? null : { key: likeliest.key, name: likeliest.name };
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(repos, (c) => eq(c.session, session));
					tx.deleteWhere(homes, (c) => eq(c.session, session));
					return null;
				}, ctx),
		};
	});
	host.serve(
		SessionRepos,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(RepoStore, {});
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			/** What git said already, by machine and folder; a folder that is no repository is asked again. */
			const known = new Map<string, Found>();
			const find = async (env: ExecutionEnv, folder: string, machine: MachineId, ctx: Context) => {
				const at = `${machine} ${folder}`;
				const before = known.get(at);
				if (before !== undefined) return before;
				const found = repoOf(await ask(env, WHERE, folder, ctx), machine);
				if (found !== undefined) known.set(at, found);
				return found;
			};
			return {
				repos: self.list("repos", [[store.repos.ofSession, { session }]]).value,
				home: self.list("home", [[store.home.ofSession, { session }]]).value,
				visited: async ({ visits, machine }, ctx) => {
					const on = await reachMachine(things, keep.value, session, machine, ctx);
					if (on === undefined) return null;
					const seen = new Map<string, { repo: Static<typeof Repo>; top: string }>();
					for (const { folder, weight } of visits) {
						const found = await find(on.env, folder, machine, ctx);
						if (found === undefined) continue;
						const { key, name, top } = found;
						seen.set(key, { repo: { key, name, score: (seen.get(key)?.repo.score ?? 0) + weight }, top });
					}
					if (seen.size > 0) await store.add({ session, machine, repos: [...seen.values()] }, ctx);
					return null;
				},
				look: async (_args, ctx) => {
					const place = await store.place({ session }, ctx);
					if (place === null) return null;
					const on = await reachMachine(things, keep.value, session, place.machine, ctx);
					return on === undefined ? null : (lookOf(await ask(on.env, LOOK, place.folder, ctx)) ?? null);
				},
			};
		},
		{ admit: admitPresent },
	);
}
