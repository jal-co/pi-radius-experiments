// The Mac app of `helper-source.ts`, built once on this Mac with its own Swift compiler, then run and talked to.
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { APP, EXECUTABLE, PLIST, SWIFT } from "./helper-source.ts";

const run = promisify(execFile);
const REGISTER = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
/** Pi Roam's own icon, taken from the app on this Mac. */
const ICON = "/Applications/Pi Roam.app/Contents/Resources/AppIcon.icns";

export type Shown = {
	/** The same id again takes the earlier alert's place. */
	readonly id: string;
	readonly session: string;
	readonly title: string;
	readonly subtitle: string;
	readonly body: string;
	/** The chat is in front of the owner: shown only if they left the Mac. */
	readonly looking: boolean;
	/** What a click opens instead of the Pi Roam app: the chat, on a Mac that runs no Pi. */
	readonly url?: string;
};
export type Line = { readonly show: Shown } | { readonly clear: { readonly id?: string; readonly session?: string } };

/** Where alerts go. */
export type Outlet = { readonly send: (line: Line) => void; readonly close: () => void };

/** The app's program, built in `folder` unless it is there as the source is now. */
export async function built(folder: string): Promise<string> {
	const app = join(folder, `${APP}.app`);
	const contents = join(app, "Contents");
	const program = join(contents, "MacOS", EXECUTABLE);
	const stamp = join(folder, "built");
	const version = createHash("sha256").update(SWIFT).update(PLIST).digest("hex");
	if ((await readFile(stamp, "utf8").catch(() => "")) === version) return registered(app, program);
	await rm(app, { recursive: true, force: true });
	await mkdir(join(contents, "MacOS"), { recursive: true });
	await mkdir(join(contents, "Resources"), { recursive: true });
	const source = join(folder, "main.swift");
	await writeFile(source, SWIFT);
	await writeFile(join(contents, "Info.plist"), PLIST);
	await copyFile(ICON, join(contents, "Resources", "AppIcon.icns")).catch(() => {});
	await run("/usr/bin/swiftc", ["-O", source, "-o", program], { timeout: 180_000 });
	await run("/usr/bin/codesign", ["--force", "--sign", "-", app], { timeout: 30_000 });
	await writeFile(stamp, version);
	return registered(app, program);
}

/** macOS takes notifications only from an app it knows: one run from the command line it may not have seen. */
async function registered(app: string, program: string): Promise<string> {
	await run(REGISTER, ["-f", app], { timeout: 30_000 });
	return program;
}

/** Lines for an outlet that isn't there yet: the newest alerts, without those taken away meanwhile. */
export function queued(waiting: readonly Line[], line: Line): Line[] {
	if ("show" in line) return [...waiting.filter((each) => !("show" in each) || each.show.id !== line.show.id), line].slice(-20);
	const { id, session } = line.clear;
	return waiting.filter((each) => !("show" in each) || (each.show.id !== id && each.show.session !== session));
}

/** Runs the app until `close`, starting it again if it ends; `clicked` hears the session of each alert clicked. */
export function openHelper(folder: string, clicked: (session: string) => void, failed: (what: string, error: unknown) => void): Outlet {
	let child: ChildProcess | undefined;
	let closed = false;
	let again: NodeJS.Timeout | undefined;
	let waiting: Line[] = [];
	const write = (line: Line) => child?.stdin?.write(`${JSON.stringify(line)}\n`);
	const start = (program: string) => {
		if (closed) return;
		const next = spawn(program, [], { stdio: ["pipe", "pipe", "ignore"] });
		child = next;
		next.on("error", (error) => failed("the alerts app didn't start", error));
		// A line written as it ends: the next one gets those after.
		next.stdin.on("error", () => {});
		next.on("close", () => {
			child = undefined;
			if (!closed) again = setTimeout(() => start(program), 5000);
		});
		createInterface({ input: next.stdout }).on("line", (text) => {
			const said = parsed(text);
			if (typeof said?.clicked === "string") clicked(said.clicked);
			if (said?.allowed === false) failed("alerts are off", `turn on ${APP} in System Settings, Notifications`);
		});
		for (const line of waiting) write(line);
		waiting = [];
	};
	// Tests put a program of their own in its place.
	const instead = process.env.JALCO_ALERTS_HELPER;
	(instead ? Promise.resolve(instead) : built(folder)).then(start, (error) => failed("the alerts app wasn't built (it needs Xcode's command line tools)", error));
	return {
		send: (line) => {
			if (child !== undefined) write(line);
			else if (!closed) waiting = queued(waiting, line);
		},
		close: () => {
			closed = true;
			clearTimeout(again);
			child?.kill();
		},
	};
}

function parsed(text: string): { readonly clicked?: unknown; readonly allowed?: unknown } | undefined {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
