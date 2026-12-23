// The link between the owner's Pis. The one whose machine has `~/.config/roam/hosts` calls each machine named there over
// ssh; the others wait at a socket only their user can open. Both ends say the same thing, a JSON line each time what
// they tell of themselves changes, and an empty one to show they are still there: a machine asleep closes nothing.
import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { Machine, Opening } from "./machines-contract.ts";

const SOCKET = "machines.sock";
/** Where the default Pi of a Linux machine keeps it. */
const THERE = `\${XDG_CACHE_HOME:-$HOME/.cache}/pi/pis/default/dbachelder.threads/${SOCKET}`;
const BEAT = 15_000;
const SILENT = 40_000;
const LINE_MAX = 512 * 1024;

export type Heard = (machine: Machine, online: boolean) => void;
export type Asked = (opening: Opening) => void;
/** `ask` has the machine named `name` open a session in its desktop app; whether it is there to be asked. */
export type Link = {
	readonly tell: (machine: Machine) => void;
	readonly ask: (name: string, opening: Opening) => boolean;
	readonly close: () => void;
};

/** The machines of `~/.config/roam/hosts`: ssh names, the first word of each line. */
export function hostsNamed(file = process.env.THREADS_HOSTS ?? join(homedir(), ".config/roam/hosts")): string[] {
	try {
		const names = readFileSync(file, "utf8")
			.split("\n")
			.map((line) => line.trim().split(/\s+/)[0] ?? "");
		return names.filter((name) => /^[A-Za-z0-9][\w.@-]*$/.test(name));
	} catch {
		return [];
	}
}

/** What a line says; `undefined`: nothing, or not what a Pi says. */
export function machineOf(line: string): Machine | undefined {
	if (line === "" || line.length > LINE_MAX) return undefined;
	try {
		const said: unknown = JSON.parse(line);
		return checkValue(Machine, said) === undefined ? (said as Machine) : undefined;
	} catch {
		return undefined;
	}
}

/** What the other end asks to have opened; `undefined`: the line asks nothing. */
export function openingOf(line: string): Opening | undefined {
	if (!line.startsWith('{"open":') || line.length > 1000) return undefined;
	try {
		const { open } = JSON.parse(line) as { readonly open?: unknown };
		return checkValue(Opening, open) === undefined ? (open as Opening) : undefined;
	} catch {
		return undefined;
	}
}

/** One end of a connection: tells `now()` at once and at each `tell`, and hears the other end until it ends. */
function talk(
	from: Readable,
	to: Writable,
	now: () => Machine | undefined,
	heard: Heard,
	asked: Asked,
	end: () => void,
) {
	let last: Machine | undefined;
	let at = Date.now();
	const write = (line: string) => void (to.writable && to.write(`${line}\n`));
	const tell = (machine: Machine | undefined) => machine && write(JSON.stringify(machine));
	const beat = setInterval(() => {
		if (Date.now() - at > SILENT) end();
		else write("");
	}, BEAT);
	to.on("error", () => {});
	from.on("error", () => {});
	const lines = createInterface({ input: from });
	lines.on("line", (line) => {
		at = Date.now();
		const opening = openingOf(line);
		if (opening !== undefined) return asked(opening);
		const machine = machineOf(line);
		if (machine === undefined) return;
		last = machine;
		heard(machine, true);
	});
	tell(now());
	return {
		tell,
		ask: (name: string, opening: Opening) => {
			if (last?.name !== name) return false;
			write(JSON.stringify({ open: opening }));
			return true;
		},
		/** `quiet`: this end closed it. Who listened may be gone, and a throw here would end the whole server. */
		over: (quiet: boolean) => {
			clearInterval(beat);
			lines.close();
			if (last !== undefined && !quiet) heard(last, false);
		},
	};
}

/** Waits for other Pis at a socket in `folder`. */
export function waitForPis(folder: string, heard: Heard, asked: Asked, failed: (error: unknown) => void): Link {
	const ends = new Map<Socket, ReturnType<typeof talk>>();
	let latest: Machine | undefined;
	let closed = false;
	const path = join(folder, SOCKET);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	chmodSync(folder, 0o700);
	rmSync(path, { force: true });
	const server = createServer((socket) => {
		const end = talk(socket, socket, () => latest, heard, asked, () => socket.destroy());
		ends.set(socket, end);
		socket.on("close", () => {
			ends.delete(socket);
			end.over(closed);
		});
	});
	server.on("error", failed);
	server.listen(path);
	return {
		tell: (machine) => {
			latest = machine;
			for (const end of ends.values()) end.tell(machine);
		},
		ask: (name, opening) => [...ends.values()].some((end) => end.ask(name, opening)),
		close: () => {
			closed = true;
			server.close();
			for (const [socket, end] of ends) {
				end.over(true);
				socket.destroy();
			}
		},
	};
}

/** Calls the Pi on `host`, again whenever the link ends: a machine slept, or a server restarted. */
export function callPi(host: string, heard: Heard, asked: Asked): Link {
	let child: ChildProcess | undefined;
	let end: ReturnType<typeof talk> | undefined;
	let again: NodeJS.Timeout | undefined;
	let latest: Machine | undefined;
	let closed = false;
	let pause = 2000;
	const start = () => {
		const next = spawn(
			process.env.THREADS_SSH ?? "/usr/bin/ssh",
			["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host, `exec nc -U "${THERE}"`],
			{ stdio: ["pipe", "pipe", "ignore"] },
		);
		child = next;
		const talking = talk(
			next.stdout,
			next.stdin,
			() => latest,
			(machine, online) => {
				if (online) pause = 2000;
				heard(machine, online);
			},
			asked,
			() => next.kill(),
		);
		end = talking;
		next.on("error", () => {});
		next.on("close", () => {
			talking.over(closed);
			end = undefined;
			if (closed) return;
			again = setTimeout(start, pause);
			pause = Math.min(pause * 2, 30_000);
		});
	};
	start();
	return {
		tell: (machine) => {
			latest = machine;
			end?.tell(machine);
		},
		ask: (name, opening) => end?.ask(name, opening) ?? false,
		close: () => {
			closed = true;
			clearTimeout(again);
			end?.over(true);
			child?.kill();
		},
	};
}
