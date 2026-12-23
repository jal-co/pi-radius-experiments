// Alerts from a Pi on another machine, shown on the owner's Mac. There, the server offers its alerts at a socket only
// its user can open; the Mac's server reads it over ssh, for each machine in `~/.config/roam/hosts` (the list
// `bin/roam` updates), and sends back what was clicked.
import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type Line, type Outlet, queued } from "./helper.ts";

const SOCKET = "alerts.sock";
/** Where the default Pi of a Linux machine keeps it. */
const THERE = `\${XDG_CACHE_HOME:-$HOME/.cache}/pi/pis/default/jalco.alerts/${SOCKET}`;

/** On a machine without a screen: the alerts wait at a socket for the Mac to read them. */
export function openSocket(folder: string, clicked: (session: string) => void, failed: (what: string, error: unknown) => void): Outlet {
	const readers = new Set<Socket>();
	let waiting: Line[] = [];
	const path = join(folder, SOCKET);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	chmodSync(folder, 0o700);
	rmSync(path, { force: true });
	const server = createServer((socket) => {
		readers.add(socket);
		for (const line of waiting) socket.write(`${JSON.stringify(line)}\n`);
		waiting = [];
		socket.on("error", () => {});
		socket.on("close", () => readers.delete(socket));
		createInterface({ input: socket }).on("line", (text) => {
			const said = parsed(text);
			if (typeof said?.clicked === "string") clicked(said.clicked);
		});
	});
	server.on("error", (error) => failed("no socket for the Mac to read alerts from", error));
	server.listen(path);
	return {
		send: (line) => {
			if (readers.size === 0) waiting = queued(waiting, line);
			for (const reader of readers) reader.write(`${JSON.stringify(line)}\n`);
		},
		close: () => {
			server.close();
			for (const reader of readers) reader.destroy();
		},
	};
}

export type Remote = { readonly click: (session: string) => void; readonly close: () => void };

/** The machines of `~/.config/roam/hosts`: ssh names, the first word of each line. */
export function hostsNamed(file = join(homedir(), ".config/roam/hosts")): string[] {
	try {
		const names = readFileSync(file, "utf8").split("\n").map((line) => line.trim().split(/\s+/)[0] ?? "");
		return names.filter((name) => /^[A-Za-z0-9][\w.@-]*$/.test(name));
	} catch {
		return [];
	}
}

/** Reads `host`'s alerts into `show`, connecting again whenever the link ends: the Mac slept, or that server restarted. */
export function openRemote(host: string, show: (line: Line) => void): Remote {
	let child: ChildProcess | undefined;
	let again: NodeJS.Timeout | undefined;
	let closed = false;
	let pause = 5000;
	const start = () => {
		const ssh = process.env.JALCO_ALERTS_SSH ?? "/usr/bin/ssh";
		const next = spawn(ssh, ["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=2", host, `exec nc -U "${THERE}"`], {
			stdio: ["pipe", "pipe", "ignore"],
		});
		child = next;
		next.on("error", () => {});
		next.stdin.on("error", () => {});
		next.on("close", () => {
			child = undefined;
			if (closed) return;
			again = setTimeout(start, pause);
			pause = Math.min(pause * 2, 60_000);
		});
		createInterface({ input: next.stdout }).on("line", (text) => {
			const line = parsed(text);
			if (line === undefined) return;
			pause = 5000;
			const named = from(host, line);
			if (named !== undefined) show(named);
		});
	};
	start();
	return {
		click: (session) => child?.stdin?.write(`${JSON.stringify({ clicked: session })}\n`),
		close: () => {
			closed = true;
			clearTimeout(again);
			child?.kill();
		},
	};
}

/** `line` as `host`'s: its ids told from those of other machines, its machine named. */
export function from(host: string, line: Partial<Record<"show" | "clear", unknown>>): Line | undefined {
	const words = (value: unknown) => (typeof value === "string" ? value.slice(0, 500) : "");
	const { show, clear } = line as { show?: Record<string, unknown>; clear?: Record<string, unknown> };
	if (show) {
		return {
			show: {
				id: `${host}:${words(show.id)}`,
				session: `${host}:${words(show.session)}`,
				title: words(show.title),
				subtitle: `${words(show.subtitle)} · ${host}`,
				body: words(show.body),
				looking: show.looking === true,
				...(typeof show.url === "string" ? { url: show.url } : {}),
			},
		};
	}
	if (!clear) return undefined;
	return { clear: { ...(clear.id === undefined ? {} : { id: `${host}:${words(clear.id)}` }), ...(clear.session === undefined ? {} : { session: `${host}:${words(clear.session)}` }) } };
}

function parsed(text: string): { readonly clicked?: unknown; readonly show?: unknown; readonly clear?: unknown } | undefined {
	try {
		const value = JSON.parse(text);
		return typeof value === "object" && value !== null ? value : undefined;
	} catch {
		return undefined;
	}
}
