// Who started what runs on a machine, told by the folder it runs in: a chat's, a worktree's, another's. What is stale,
// and what nobody may stop from here.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ResourceGroup, ResourceProcess } from "./contract.ts";
import { type Look, labelOf, type Process } from "./resources.ts";

/** A chat's folder on the machine. `over`: the chat was cleaned up. */
export type Home = { readonly folder: string; readonly session: SessionId; readonly name: string; readonly over: boolean };

const nameOf = (path: string) => path.split("/").at(-1);
/** pi-env, which runs the agents' commands and keeps the terminals. */
const isPiEnv = ({ program, args }: Process) => nameOf(program) === "pi-env" || nameOf(args.split(" ")[0]!) === "pi-env";
/** Pi Roam's own programs: its supervisor, server and workers, its desktop app and pi-env. A shell that names one isn't. */
const isPiRoam = (each: Process) =>
	isPiEnv(each) || each.program.includes("/Pi Roam.app/") || (!/^-?(ba|z|da)?sh$/.test(nameOf(each.args.split(" ")[0]!)!) && /\/@earendil-works\/pi-(roam|env|durable)\/dist\/[\w.-]+\.js(\s|$)/.test(each.args));

/** An app of the person's, wherever it was opened from; not a browser a tool drives. */
const isApp = ({ program, args }: Process) => /^(\/Users\/[^/]+)?\/Applications\/[^/]+\.app\//.test(program) && !/ --(headless|remote-debugging-(port|pipe)|user-data-dir)\b/.test(args);

const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** The folder that says who `cwd` belongs to; `undefined`: it says nothing, as the home folder and the system's do. */
export function placeOf(cwd: string, home: string): string | undefined {
	const worktree = /^(.*\/worktrees\/[^/]+(?:\/[^/]+)?)/.exec(cwd)?.[1];
	if (worktree !== undefined) return worktree;
	const base = [home, "/private/tmp", "/tmp"].find((each) => within(cwd, each) && cwd !== each);
	if (base === undefined) return undefined;
	const [first = "", second] = cwd.slice(base.length + 1).split("/");
	if (base === home && first !== ".Trash" && (first.startsWith(".") || first === "Library" || first === "Applications")) return undefined;
	return base === home && second !== undefined ? `${base}/${first}/${second}` : `${base}/${first}`;
}

type Owned = { readonly group: string | undefined; readonly pi: boolean };

/** A process and those it started that belong with it: what one Stop stops. */
export type Unit = { readonly root: Process; readonly members: readonly Process[]; readonly group: string; readonly stoppable: boolean };

const UNKNOWN = "?";
const PI_GROUP = "pi";

/** What runs, each with its owner. `own`: the pid of the server that asks, where it runs on this machine. */
export function unitsOf(look: Look, homes: readonly Home[], own?: number): { readonly units: readonly Unit[]; readonly homeOf: ReadonlyMap<string, Home> } {
	const all = new Map(look.processes.map((each) => [each.pid, each]));
	const isPi = (each: Process) => each.pid === own || isPiRoam(each);
	const homeOf = new Map<string, Home>();
	// The longest folder says most; of two chats in one folder, one that is still here.
	const chats = homes.filter(({ folder }) => folder !== "/" && !within(look.home, folder)).sort((a, b) => b.folder.length - a.folder.length || Number(a.over) - Number(b.over));
	const known = new Map<number, Owned>();
	const ownerOf = (each: Process, depth = 0): Owned => {
		const before = known.get(each.pid);
		if (before !== undefined) return before;
		const parent = depth < 64 ? all.get(each.parent) : undefined;
		const above = parent && parent !== each ? ownerOf(parent, depth + 1) : undefined;
		const owned = ((): Owned => {
			if (isPi(each)) return { group: PI_GROUP, pi: true };
			if (isApp(each)) return { group: undefined, pi: false };
			const place = each.cwd === undefined ? undefined : placeOf(each.cwd, look.home);
			// A worker runs its agents' commands beside its own helpers: a command is told by the folder it works in.
			const helps = above?.pi === true && parent !== undefined && !isPiEnv(parent);
			if (helps && (place === undefined || !within(place, look.home)) && !chats.some(({ folder }) => each.cwd !== undefined && within(each.cwd, folder))) return { group: PI_GROUP, pi: true };
			const chat = each.cwd === undefined ? undefined : chats.find(({ folder }) => within(each.cwd!, folder) && (place === undefined || folder.length >= place.length || !place.includes("/worktrees/")));
			if (chat !== undefined) {
				homeOf.set(chat.folder, chat);
				return { group: chat.folder, pi: false };
			}
			return { group: place ?? (above?.pi ? undefined : above?.group), pi: false };
		})();
		known.set(each.pid, owned);
		return owned;
	};
	for (const each of look.processes) ownerOf(each);

	// Nothing Pi Roam runs under is stopped either, nor what this look runs in.
	const kept = new Set<number>();
	for (const each of look.processes) {
		if (!known.get(each.pid)?.pi && each.pid !== look.self) continue;
		for (let at: Process | undefined = each, hops = 0; at !== undefined && hops < 64 && !(kept.has(at.pid) && hops > 0); at = all.get(at.parent), hops++) kept.add(at.pid);
	}
	const looking = (each: Process): boolean => {
		for (let at: Process | undefined = each, hops = 0; at !== undefined && hops < 64; at = all.get(at.parent), hops++) if (at.pid === look.self) return true;
		return false;
	};
	const groupOf = (each: Process) => known.get(each.pid)?.group ?? UNKNOWN;
	const members = new Map<Process, Process[]>();
	const rootOf = (each: Process): Process => {
		let root = each;
		for (let hops = 0; hops < 64; hops++) {
			const parent = all.get(root.parent);
			if (parent === undefined || parent === root || groupOf(parent) !== groupOf(root) || (kept.has(parent.pid) && !kept.has(each.pid))) break;
			root = parent;
		}
		return root;
	};
	for (const each of look.processes) {
		if (looking(each)) continue;
		const root = rootOf(each);
		members.set(root, [...(members.get(root) ?? []), each]);
	}
	const units = [...members].map(([root, own]): Unit => {
		const group = groupOf(root);
		return {
			root,
			members: [root, ...own.filter((each) => each !== root)],
			group,
			stoppable: group !== UNKNOWN && group !== PI_GROUP && own.every((each) => each.uid === look.uid && each.pid > 1 && !kept.has(each.pid)),
		};
	});
	return { units, homeOf };
}

/** Why what runs in `folder` is left over; `undefined`: nothing says it is. A chat still here keeps its own. */
function staleness(folder: string, home: Home | undefined, units: readonly Unit[], look: Look): string | undefined {
	if (home !== undefined && !home.over) return undefined;
	if (folder.startsWith(`${look.home}/.Trash/`)) return "Its folder is in the Trash";
	if (look.gone.has(folder) || units.every(({ root }) => root.cwd !== undefined && look.gone.has(root.cwd))) return "Its folder was removed";
	return home?.over ? "Its chat was cleaned up" : undefined;
}

const MB = 1024 * 1024;

/** What is worth showing of it, by who started it: stale first, then what holds the most memory. */
export function groupsOf(look: Look, homes: readonly Home[], own?: number): ResourceGroup[] {
	const { units, homeOf } = unitsOf(look, homes, own);
	const groups = new Map<string, Unit[]>();
	for (const unit of units) groups.set(unit.group, [...(groups.get(unit.group) ?? []), unit]);
	const sum = (members: readonly Process[], of: (each: Process) => number) => members.reduce((total, each) => total + of(each), 0);
	const told = [...groups].map(([key, its]): ResourceGroup => {
		const home = homeOf.get(key);
		const stale = key === UNKNOWN || key === PI_GROUP ? undefined : staleness(key, home, its, look);
		const processes = its.map(({ root, members, stoppable }): ResourceProcess => {
			const ports = [...new Set(members.flatMap((each) => each.ports))].sort((a, b) => a - b).slice(0, 10);
			const run = look.runs.find((each) => each.ports.some((port) => ports.includes(port)));
			return {
				pid: root.pid, start: root.start, label: labelOf(root), age: root.age, ports, count: members.length, stop: stoppable,
				cores: sum(members, (each) => each.cores), memory: sum(members, (each) => each.memory),
				...(run === undefined ? {} : { idle: run.idle }),
			};
		}).sort((a, b) => b.memory - a.memory);
		const kind = key === UNKNOWN ? "unknown" : key === PI_GROUP ? "pi" : home ? "chat" : key.includes("/worktrees/") ? "worktree" : "folder";
		// Without an owner only what weighs something; Pi Roam as one.
		const shown = processes.filter(({ memory, cores, ports }) => (kind === "unknown" ? memory >= 300 * MB || cores >= 0.2 : stale !== undefined || memory >= 50 * MB || cores >= 0.05 || ports.length > 0));
		const [first] = processes;
		return {
			key,
			kind,
			...(home ? { name: home.name, session: home.session } : {}),
			...(home?.over ? { over: true } : {}),
			...(kind === "unknown" || kind === "pi" ? {} : { folder: within(key, look.home) ? `~${key.slice(look.home.length)}` : key }),
			...(stale === undefined ? {} : { stale }),
			processes:
				kind === "pi" && first !== undefined
					? [{ ...first, label: "Server, workers and pi-env", ports: [], stop: false, count: sum(its.flatMap(({ members }) => members), () => 1), cores: processes.reduce((all, each) => all + each.cores, 0), memory: processes.reduce((all, each) => all + each.memory, 0) }]
					: shown.slice(0, kind === "unknown" ? 8 : 20),
		};
	});
	const rank = ({ kind, stale }: ResourceGroup) => (stale !== undefined ? 0 : kind === "unknown" ? 2 : kind === "pi" ? 3 : 1);
	const weight = ({ processes }: ResourceGroup) => processes.reduce((all, { memory }) => all + memory, 0);
	return told.filter(({ processes }) => processes.length > 0).sort((a, b) => rank(a) - rank(b) || weight(b) - weight(a)).slice(0, 60);
}
