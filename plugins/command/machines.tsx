// The Machines tab: what each machine has in use, and what runs there by the chat or worktree that started it, what is
// left over first. A machine that is offline is asked again only when a person says so: asking could wake a laptop.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { useAction, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { ResourceGroup, ResourceProcess, Resources, StoppedProcess } from "./contract.ts";
import { Button, CircleStopIcon, cn, ErrorLine, Progress, RefreshCwIcon } from "./kit/kit.js";
import { Busy } from "./launch.tsx";
import { type Act, List, type Row, type Section } from "./list.tsx";
import type { Question } from "./prompts.tsx";

type Call = Parameters<Parameters<ReturnType<typeof useAction>["run"]>[0]>[0];
type Write = {
	readonly resources: (args: { machine: string; again?: boolean }, ctx: Call) => Promise<Resources>;
	readonly stopProcess: (args: { machine: string; pid: number; start: string }, ctx: Call) => Promise<StoppedProcess>;
};

const EVERY = 5_000;

type Seen = { readonly now?: Resources; readonly error?: string; readonly asking: boolean };
type On = { readonly id: string; readonly name: string };

/** What each of `machines` has in use, again and again while the page shows, but not one that is offline. */
function useResources(machines: readonly On[], write: Write | undefined): { readonly seen: ReadonlyMap<string, Seen>; readonly look: (machine: string, again: boolean) => void } {
	const { overlap } = useAction();
	const [seen, setSeen] = useState<ReadonlyMap<string, Seen>>(new Map());
	const latest = useRef({ write, overlap });
	latest.current = { write, overlap };
	const looks = useRef(new Map<string, (again: boolean) => void>());
	const ids = machines.map(({ id }) => id).join(" ");
	const can = write !== undefined;
	useEffect(() => {
		if (!can || ids === "") return;
		let live = true;
		const timers = new Map<string, ReturnType<typeof setTimeout>>();
		const asking = new Set<string>();
		const put = (id: string, next: Partial<Seen>) => live && setSeen((before) => new Map(before).set(id, { asking: false, ...before.get(id), ...next }));
		const look = async (id: string, again: boolean) => {
			clearTimeout(timers.get(id));
			if (!live || asking.has(id) || document.visibilityState !== "visible") return;
			asking.add(id);
			put(id, { asking: true });
			const result = await latest.current.overlap((ctx) => latest.current.write!.resources({ machine: id, ...(again ? { again } : {}) }, ctx));
			asking.delete(id);
			if (result.kind === "done") {
				const { error: _over, ...rest } = { error: undefined, now: result.value, asking: false };
				live && setSeen((before) => new Map(before).set(id, rest));
				if (result.value.kind === "offline") return;
			} else put(id, { asking: false, ...(result.kind === "failed" ? { error: result.error } : {}) });
			if (live) timers.set(id, setTimeout(() => void look(id, false), EVERY));
		};
		const each = ids.split(" ");
		for (const id of each) {
			looks.current.set(id, (again) => void look(id, again));
			void look(id, false);
		}
		const back = () => document.visibilityState === "visible" && each.forEach((id) => void look(id, false));
		document.addEventListener("visibilitychange", back);
		return () => {
			live = false;
			document.removeEventListener("visibilitychange", back);
			for (const timer of timers.values()) clearTimeout(timer);
		};
	}, [ids, can]);
	return { seen, look: (machine, again) => looks.current.get(machine)?.(again) };
}

export function Machines({
	rootId,
	write,
	chatHref,
	ask,
	run,
	busy,
	onKey,
}: {
	readonly rootId: WorkspaceId;
	readonly write: Write | undefined;
	readonly chatHref: (session: string) => string;
	readonly ask: (question: Question) => void;
	/** Does `work`, saying `label` meanwhile and what it answers after. */
	readonly run: (label: string, work: (ctx: Call) => Promise<string | undefined>) => void;
	readonly busy: boolean;
	readonly onKey: (key: string) => boolean;
}) {
	const things = useThings(rootId, { kind: Machine });
	const machines: On[] = things.kind === "ready" ? things.rows.map((row) => ({ id: row.thing, name: row.name })) : [];
	const { seen, look } = useResources(machines, write);

	const askStop = (machine: On, group: ResourceGroup, process: ResourceProcess) => {
		const others = process.count - 1;
		ask({
			title: `Stop ${process.label}?`,
			body: (
				<>
					<p className="wrap-anywhere">
						Process {process.pid} on {machine.name}{others > 0 ? `, and the ${others === 1 ? "one it" : `${others} it`} started` : ""}, in {group.folder}.
					</p>
					<p>{group.stale ? `${group.stale}.` : group.kind === "chat" ? `The chat ${group.name} is still here and may be using it.` : "No chat here is known to have started it."} What it hasn't saved is lost.</p>
				</>
			),
			verb: "Stop",
			danger: true,
			run: () =>
				run(`Stopping ${process.label}…`, async (ctx) => {
					if (write === undefined) throw new Error("You need Editor at Global.");
					const { kind } = await write.stopProcess({ machine: machine.id, pid: process.pid, start: process.start }, ctx);
					look(machine.id, false);
					return {
						stopped: `${process.label} is stopped.`,
						gone: `${process.label} had ended already.`,
						changed: `Nothing was stopped: ${process.label} had ended, and its number belongs to another process now.`,
						running: `${process.label} is still running: it didn't stop when told to.`,
						offline: `${machine.name} didn't answer, so ${process.label} may still be running.`,
					}[kind];
				}),
		});
	};

	const rowOf = (machine: On, group: ResourceGroup, process: ResourceProcess): Row => {
		const stop: Act = { key: "x", label: "Stop", danger: true, quick: <CircleStopIcon />, run: () => busy || askStop(machine, group, process) };
		return {
			key: `${machine.id} ${process.pid} ${process.start}`,
			dot: group.stale ? "red" : process.cores >= 0.5 ? "live" : "dim",
			title: process.label,
			end: [coresOf(process.cores), bytesOf(process.memory)],
			facts: [
				process.ports.length > 0 ? `port ${process.ports.join(", ")}` : undefined,
				`up ${lasting(process.age)}`,
				process.idle !== undefined && process.idle >= 5 ? `last used ${lasting(process.idle * 60)} ago` : undefined,
				process.count > 1 ? `${process.count} processes` : undefined,
			],
			...(group.session && !group.over ? { open: { label: "open chat", href: chatHref(group.session as SessionId) } } : {}),
			acts: process.stop && write ? [stop] : [],
		};
	};
	const found = machines.flatMap((machine) => {
		const now = seen.get(machine.id)?.now;
		return now?.kind === "live" ? now.groups.map((group) => ({ machine, group })) : [];
	});
	const rank = ({ stale, kind }: ResourceGroup) => (stale ? 0 : kind === "unknown" ? 2 : kind === "pi" ? 3 : 1);
	const sections: Section[] = found
		.toSorted((a, b) => rank(a.group) - rank(b.group))
		.map(({ machine, group }) => ({
			key: `${machine.id} ${group.key}`,
			title: titleOf(group),
			note: `${group.stale ? `Stale: ${group.stale[0]!.toLowerCase()}${group.stale.slice(1)}` : (WHOSE[group.kind] ?? "Chat")}, on ${machine.name}`,
			rows: group.processes.map((process) => rowOf(machine, group, process)),
		}));
	const waiting = things.kind === "loading" || machines.some(({ id }) => seen.get(id)?.now === undefined && seen.get(id)?.error === undefined);

	return (
		<>
			<ErrorLine text={things.kind === "failed" ? things.error : undefined} />
			<ul className="grid grid-cols-1 gap-2 py-2 @xl:grid-cols-2">
				{machines.map((machine) => <MachineCard key={machine.id} name={machine.name} seen={seen.get(machine.id)} onLook={() => look(machine.id, true)} />)}
			</ul>
			<List
				sections={sections}
				empty={write === undefined && things.kind === "ready" ? "You need Editor at Global to see what runs." : waiting ? "Looking…" : "Nothing heavy is running."}
				onKey={(key) => {
					if (key !== "r") return onKey(key);
					for (const { id } of machines) look(id, true);
					return true;
				}}
				keys={[["r", "look again"], ["?", "all keys"]]}
			/>
		</>
	);
}

const WHOSE: Record<ResourceGroup["kind"], string | undefined> = { chat: undefined, worktree: "No chat known", folder: "No chat known", unknown: "Can't be stopped here", pi: "Can't be stopped here" };
const titleOf = ({ kind, name, folder }: ResourceGroup) => (kind === "unknown" ? "Unknown starter" : kind === "pi" ? "Pi Roam" : (name ?? (kind === "worktree" ? folder?.split("/").at(-1) : folder) ?? "Unknown starter"));

function MachineCard({ name, seen, onLook }: { readonly name: string; readonly seen: Seen | undefined; readonly onLook: () => void }) {
	const now = seen?.now;
	return (
		<li data-machine={name} className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
			<div className="flex min-h-7 items-center gap-2">
				<span className="min-w-0 truncate font-medium">{name}</span>
				<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{now?.kind === "live" ? `${now.host}, ${now.system}` : now?.kind === "offline" ? "Offline" : undefined}</span>
				{now !== undefined && now.kind !== "live" && (
					<Button size="xs" variant="outline" disabled={seen?.asking} onClick={onLook}>{seen?.asking ? <Busy /> : <RefreshCwIcon data-icon="inline-start" />}Check again</Button>
				)}
			</div>
			{now?.kind === "live" ? (
				<div className="grid grid-cols-3 gap-3">
					<Meter label="CPU" used={now.cpu.used} total={now.cpu.total} words={`${tenth(now.cpu.used)} of ${now.cpu.total} cores`} />
					<Meter label="Memory" used={now.memory.used} total={now.memory.total} words={`${gigabytes(now.memory.used)} of ${gigabytes(now.memory.total)} GB`} />
					<Meter label="Disk" used={now.disk.used} total={now.disk.total} words={`${gigabytes(now.disk.used)} of ${gigabytes(now.disk.total)} GB`} />
				</div>
			) : (
				<p className="text-xs text-pretty text-muted-foreground" role="status">
					{now?.kind === "offline" ? "It is asleep or out of reach. It isn't asked again until you check, so it can sleep." : now?.kind === "failed" ? now.detail : seen?.error ? undefined : "Looking…"}
				</p>
			)}
			<ErrorLine text={seen?.error} />
		</li>
	);
}

function Meter({ label, used, total, words }: { readonly label: string; readonly used: number; readonly total: number; readonly words: string }) {
	const share = Math.min(100, Math.round((used / total) * 100));
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<span className="flex items-baseline justify-between gap-1 text-xs text-muted-foreground">{label}<span className="font-medium text-foreground tabular-nums">{share}%</span></span>
			<Progress value={share} aria-label={`${label}: ${words}`} className={cn(share >= 90 && "[&>*]:bg-destructive")} />
			<span className="text-xs text-pretty text-muted-foreground tabular-nums">{words}</span>
		</div>
	);
}

const tenth = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
const gigabytes = (bytes: number) => tenth(bytes / 1024 ** 3);
const bytesOf = (bytes: number) => (bytes >= 1024 ** 3 ? `${gigabytes(bytes)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);
const coresOf = (cores: number) => (cores < 0.05 ? undefined : `${cores.toFixed(1)} cores`);
const lasting = (seconds: number) => (seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m` : seconds < 86_400 ? `${Math.floor(seconds / 3600)}h` : `${Math.floor(seconds / 86_400)}d`);
