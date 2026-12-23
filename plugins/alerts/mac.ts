// The alerts of Pis on other machines, for a Mac without this plugin on: what `server.ts` does there, started at login by
// macOS instead. `node plugins/alerts/mac.ts install`, or `uninstall`. Node builtins only: a Pi may not be around.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Line, openHelper } from "./helper.ts";
import { hostsNamed, openRemote, type Remote } from "./remote.ts";

const LABEL = "dev.jalco.pi-alerts";
const FOLDER = join(homedir(), "Library/Application Support/Pi Alerts");
const PLIST = join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
const LOG = join(homedir(), "Library/Logs/Pi Alerts.log");

/** A chat's address at Radius as a link the Pi Roam app opens itself; `undefined`: an address it can't open. */
export function appLink(url: string): string | undefined {
	const at = /^https:\/\/[^/]+\/pi\/[\w-]+\/([\w-]+)(\/.*)$/.exec(url);
	return at === null ? undefined : `com.earendil.pi-roam://open/${at[1]}${at[2]}`;
}

/** Shows the alerts of every machine in `~/.config/roam/hosts` until it is stopped. */
function run(): void {
	const remotes = new Map<string, Remote>();
	const urls = new Map<string, string>();
	const open = (link: string, failed: (error: Error) => void) =>
		execFile(process.env.JALCO_ALERTS_OPEN ?? "/usr/bin/open", [link], (error) => error && failed(error));
	const failed = (what: string, error: unknown) => console.error(`${what}: ${String(error)}`);
	const helper = openHelper(
		FOLDER,
		(session) => {
			const at = session.lastIndexOf(":");
			remotes.get(session.slice(0, at))?.click(session.slice(at + 1));
			const url = urls.get(session);
			const link = url && appLink(url);
			if (link) open(link, () => open(url, (error) => failed("the chat didn't open", error)));
		},
		failed,
	);
	// The alerts app opens web addresses alone, and macOS may ask to allow it again once it changes: links open from here.
	const show = (line: Line) => {
		if (!("show" in line) || line.show.url === undefined || appLink(line.show.url) === undefined) return helper.send(line);
		urls.set(line.show.session, line.show.url);
		helper.send({ show: { ...line.show, url: undefined } });
	};
	for (const name of hostsNamed()) remotes.set(name, openRemote(name, show));
	const stop = () => {
		for (const remote of remotes.values()) remote.close();
		helper.close();
		process.exit(0);
	};
	process.on("SIGTERM", stop);
	process.on("SIGINT", stop);
}

/** The job macOS keeps running while you're logged in. */
export function plist(node: string, script: string, log: string): string {
	const text = (value: string) => `<string>${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</string>`;
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${text(LABEL)}
<key>ProgramArguments</key><array>${[node, script, "run"].map(text).join("")}</array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>30</integer>
<key>StandardErrorPath</key>${text(log)}
</dict></plist>
`;
}

function install(): void {
	const hosts = hostsNamed();
	if (hosts.length === 0) throw new Error("name a machine in ~/.config/roam/hosts first");
	// As PATH has it, not `process.execPath`: a version manager's link outlives the version it points at.
	const node = (process.env.PATH ?? "").split(delimiter).map((folder) => join(folder, "node")).find(existsSync) ?? process.execPath;
	mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
	mkdirSync(join(homedir(), "Library/LaunchAgents"), { recursive: true });
	stopJob();
	writeFileSync(PLIST, plist(node, fileURLToPath(import.meta.url), LOG));
	execFileSync("/bin/launchctl", ["bootstrap", domain(), PLIST]);
	console.log(`Alerts of ${hosts.join(", ")} show on this Mac from now on. Allow "Pi Alerts" if macOS asks.`);
}

function uninstall(): void {
	stopJob();
	rmSync(PLIST, { force: true });
	console.log("Alerts of other machines are off on this Mac.");
}

const domain = () => `gui/${process.getuid?.()}`;

function stopJob(): void {
	try {
		execFileSync("/bin/launchctl", ["bootout", "--wait", `${domain()}/${LABEL}`], { stdio: "ignore", timeout: 15_000 });
	} catch {
		// It wasn't running.
	}
}

if (import.meta.main) {
	const command = { run, install, uninstall }[process.argv[2] ?? ""];
	if (command === undefined || (command !== run && process.platform !== "darwin")) {
		console.error("On a Mac: node mac.ts install | uninstall");
		process.exit(2);
	}
	command();
}
