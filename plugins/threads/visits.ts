// Which folders a tool call worked in, as evidence of the repository a session is about. Plain functions: the worker
// collects, the server asks git (`repos-server.ts`).
import type { Look, Visit } from "./contract.ts";

const PATH = String.raw`(?:"([^"\n]+)"|'([^'\n]+)'|((?:\\.|[^\s;&|()<>"'])+))`;
/** Going somewhere to work: `cd X`, `git -C X`. */
const GOES = new RegExp(String.raw`(?:(?:^|[\n;&|(])\s*cd|\bgit\s+-C)\s+${PATH}`, "g");

const clean = (path: string) => path.replace(/\\(.)/g, "$1");
/** `~` stays: only the machine knows whose home it is. */
const rooted = (path: string) => /^(\/|~\/)/.test(path);
const above = (file: string) => file.replace(/\/[^/]*$/, "") || "/";

/** How much a call says: changing a file is the work, going somewhere likely is, reading a file may be a look around. */
const WEIGHT = { write: 4, edit: 4, bash: 2, powershell: 2, read: 1 } as const;

export function visitsOf(tool: string, args: Readonly<Record<string, unknown>>): readonly Visit[] {
	const weight = Object.hasOwn(WEIGHT, tool) ? WEIGHT[tool as keyof typeof WEIGHT] : undefined;
	if (weight === undefined) return [];
	const { path, command } = args;
	if (typeof path === "string") return rooted(path) ? [{ folder: above(path), weight }] : [];
	if (typeof command !== "string") return [];
	const folders = [...command.matchAll(GOES)].map(([, double, single, bare]) => clean(double ?? single ?? bare ?? ""));
	return [...new Set(folders.filter(rooted))].slice(0, 10).map((folder) => ({ folder, weight }));
}

/** A folder's repository as git tells it: its key and name, and the checkout (`top`) the folder is in. */
export type Found = { readonly key: string; readonly name: string; readonly top: string };

/** What git said of a folder (`WHERE`'s output): `undefined` for no repository. */
export function repoOf(out: string, machine: string): Found | undefined {
	const [common = "", top = "", remote = ""] = out.split("\n").map((line) => line.trim());
	if (common === "") return undefined;
	// `git@github.com:acme/web.git`, `https://github.com/acme/web`, `ssh://git@host/acme/web.git`.
	const slug = /[/:]([^/:]+\/[^/:]+?)(?:\.git)?\/?$/.exec(remote)?.[1];
	if (slug !== undefined) return { key: slug.toLowerCase(), name: slug.split("/")[1]!, top };
	// Its shared git folder: the same for every worktree.
	const home = common.replace(/\/(?:\.git|\.bare)\/?$/, "").replace(/\.git\/?$/, "");
	const name = home.split("/").at(-1);
	return name ? { key: `${machine}:${home}`, name, top } : undefined;
}

/** `LOOK`'s output, a tab-separated line a fact; `undefined` for no checkout. */
export function lookOf(out: string): Look | undefined {
	const facts = out.split("\n").map((line) => line.split("\t"));
	const fact = (name: string) => facts.find(([each]) => each === name)?.[1];
	const folder = fact("top");
	if (!folder) return undefined;
	const ports = facts.flatMap(([kind, port, name]) =>
		kind === "port" && Number(port) > 0 ? [{ port: Number(port), name: name || "?" }] : [],
	);
	return {
		folder,
		branch: fact("branch") ?? "",
		worktree: fact("worktree") !== undefined,
		changes: Number(fact("changes")) || 0,
		ports: ports.sort((a, b) => a.port - b.port),
	};
}
