// What this Pi tells the owner's other Pis of its sessions, read as the owner, and what it heard from them.
import { execFile } from "node:child_process";
import { hostname } from "node:os";
import { join } from "node:path";
import {
	allow,
	type Context,
	createHost,
	deny,
	type FacetHost,
	memoryLinkPair,
	type PiRoamPrincipal,
	RequestInbox,
	reportError,
	reportWarning,
	SelectionList,
	type SelectionRow,
	sessionOf,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { PublicAddresses, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AllSessions } from "./contract.ts";
import { groupOf, type Waiting } from "./grouping.ts";
import { addressOf } from "./machines-address.ts";
import { type FarMachine, type FarSession, type Machine, type Opening, Machines, MachinesHere, MOST } from "./machines-contract.ts";
import { callPi, hostsNamed, type Link, waitForPis } from "./machines-link.ts";
import { sidebarPlugin } from "./plugin.ts";
import { threadsPlugin } from "./stored.ts";
import { RepoStore } from "./repos-server.ts";

type Row = SelectionRow<WorkspaceId>;
const SERVER = { kind: "server" } as const;
const PRESENT = allow({});
const NOT_YOURS = deny("threads: the owner's alone");
/** Pi Roam's own read mark, by name: the page's `markOf` reads it, and there is none for a server. */
const READ = "pi.sessions.read-at";
const LAPTOP = process.platform === "darwin";
const NAME = (process.env.THREADS_NAME ?? hostname()).replace(/\.local$/, "").slice(0, 100);
const SETTLE = 300;
const AGAIN = 15_000;

export function stateOf(row: Pick<Row, "attention" | "marks" | "summary">, asks: boolean): FarSession["state"] {
	if (asks || row.attention === "needs-you") return "needs-you";
	if (row.attention === "failed" || row.attention === "working") return row.attention;
	const read = row.marks[READ];
	const answered = row.summary?.answeredAt;
	return typeof read === "number" && typeof answered === "number" && read < answered ? "done" : "idle";
}

export function serveMachines(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(MachinesHere, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const addresses = self.registry(PublicAddresses);
		const things = self.get(Things, {});
		const repos = self.get(RepoStore, {});
		const owner = self.writable<string | null>(null);
		const others = self.writable<FarMachine[]>([]);
		let links: readonly Link[] = [];
		let mine: Machine | undefined;
		/** Opens a session of a Pi known here in this Mac's app; whether it could. */
		const openHere = ({ machine, session }: Opening): boolean => {
			const known = [...(mine ? [mine] : []), ...others.value.map((each) => each.machine)];
			const pi = known.find((each) => each.name === machine && each.sessions.some((has) => has.session === session));
			const link = pi && addressOf(pi, session, true);
			if (!LAPTOP || link === undefined) return false;
			execFile(process.env.THREADS_OPEN ?? "/usr/bin/open", [link], () => {});
			return true;
		};
		const heard = (machine: FarMachine["machine"], online: boolean) =>
			others.set(
				[...others.value.filter((each) => each.machine.name !== machine.name), { machine, online }].sort((a, b) =>
					a.machine.name.localeCompare(b.machine.name),
				),
			);

		self.onLive(async (ctx) => {
			const person = await things.owner({}, ctx);
			owner.set(person);
			const root = await things.pi({}, ctx);
			const failed = (error: unknown) => reportWarning(`threads: no link to other machines: ${String(error)}`, ctx);
			const named = hostsNamed();
			links =
				named.length > 0
					? named.map((each) => callPi(each, heard, openHere))
					: [waitForPis(join(runtime.value.cacheDir, threadsPlugin.name), heard, openHere, failed)];
			const client = createHost<PiRoamPrincipal>({
				onError: (error) => reportError("threads: the owner's link", error, ctx),
			});
			try {
				const [up, down] = memoryLinkPair();
				runtime.value.host.accept(up, { principal: { kind: "person", person, name: "" } }, ctx);
				client.connect(down, { principal: SERVER }, ctx);
				await client.load([], ctx);
				const list = await client.get(
					SelectionList,
					{ selection: AllSessions.name, workspace: root, screen: sidebarPlugin.id("machines") },
					ctx,
				);
				const inbox = await client.get(RequestInbox, {}, ctx);
				let said = "";
				let rows: readonly Row[] = [];
				let revision: string | undefined;
				let waiting: Waiting = new Map();
				for (;;) {
					const seen = await until(list.list, () => true, ctx);
					rows = seen.rows as readonly Row[];
					const now = await until(inbox.revision, () => true, ctx);
					if (now !== revision) {
						revision = now;
						const page = await inbox.actionablePage({ limit: 100 }, ctx);
						waiting = new Map(
							page.rows.map((row) => [(row.conversation?.session ?? row.workspace) as WorkspaceId, row.raisedAt]),
						);
					}
					const sessions = await Promise.all(
						rows
							.filter((row) => groupOf(row, waiting.get(row.row), Date.now()) !== "snoozed")
							.slice(0, MOST)
							.map(async (row): Promise<FarSession> => {
								const repo = await repos.top({ session: sessionOf(row.row) }, ctx);
								return {
									session: row.row,
									name: row.name.slice(0, 300),
									state: stateOf(row, waiting.has(row.row)),
									at: row.touchedAt,
									repo: repo && { key: repo.key.slice(0, 1000), name: repo.name.slice(0, 300) },
								};
							}),
					);
					const [first] = addresses.value;
					const address = first === undefined ? null : first.kind === "relay" ? first.base : first.origin;
					const machine: Machine = { name: NAME, laptop: LAPTOP, address, root, sessions };
					mine = machine;
					const saying = JSON.stringify(machine);
					if (saying !== said) {
						said = saying;
						for (const link of links) link.tell(machine);
					}
					await changed(ctx, [
						(each) => until(list.list, (value) => value !== seen, each),
						(each) => until(inbox.revision, (value) => value !== revision, each),
					]);
				}
			} finally {
				for (const link of links) link.close();
				await client.close(ctx).catch(() => {});
			}
		});

		return {
			others: self.derive([others], ([now]) => now),
			owner: self.derive([owner], ([now]) => now),
			open: async (opening) => {
				if (LAPTOP) return openHere(opening);
				const macs = others.value.filter(({ machine, online }) => online && machine.laptop);
				return macs.some(({ machine }) => links.some((link) => link.ask(machine.name, opening)));
			},
		};
	});

	host.serve(
		Machines,
		(_params, _principal, _admitted, self) => {
			const machines = self.get(MachinesHere, {});
			return { others: machines.others, open: (opening, ctx) => machines.open(opening, ctx) };
		},
		{
			admit: (_params, principal, self) =>
				self.derive([self.get(MachinesHere, {}).owner], ([owner]) =>
					principal.kind === "person" && principal.person === owner ? PRESENT : NOT_YOURS,
				),
		},
	);
}

/** Once one of `changes` is there (a little later, with what comes right after it), or a while has passed. */
async function changed(ctx: Context, changes: readonly ((ctx: Context) => Promise<unknown>)[]): Promise<void> {
	const stop = new AbortController();
	const scoped = withAbortSignal(ctx.abortSignal ? AbortSignal.any([ctx.abortSignal, stop.signal]) : stop.signal, ctx);
	let timer: NodeJS.Timeout | undefined;
	const pause = (ms: number) =>
		new Promise<void>((done) => {
			timer = setTimeout(done, ms);
			ctx.abortSignal?.addEventListener("abort", () => done(), { once: true, signal: stop.signal });
		});
	try {
		await Promise.race([pause(AGAIN), ...changes.map((each) => each(scoped).catch(() => {}))]);
	} finally {
		clearTimeout(timer);
		stop.abort();
	}
	await new Promise((done) => setTimeout(done, SETTLE));
	ctx.abortSignal?.throwIfAborted();
}
