// What a machine (Linux or macOS) has in use, read by one `sh` script, and the script that stops a process. Command
// lines can hold secrets: they stay in here, and only `labelOf`'s words leave.

export const LOOK = `export LC_ALL=C
PATH="$PATH:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:$HOME/.local/bin"
echo "@me"; echo "$$ $(id -u) $(uname -s) $(getconf _NPROCESSORS_ONLN) $(getconf CLK_TCK) $(uname -n | cut -d. -f1)"; echo "$HOME"
echo "@disk"; df -Pk "$HOME" | tail -1
if [ -r /proc/stat ]; then
	echo "@memory"; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
	echo "@uptime"; cat /proc/uptime
	echo "@before"; head -1 /proc/stat; cat /proc/[0-9]*/stat 2>/dev/null
	sleep 0.5
	echo "@after"; head -1 /proc/stat; cat /proc/[0-9]*/stat 2>/dev/null
	echo "@ps"; ps -ww -eo pid=,uid=,rss=,args= | cut -c1-1000
	cwds=$(find /proc/[0-9]*/cwd -maxdepth 0 -printf '%h %l\\n' 2>/dev/null | sed 's/^.proc.//; s/ (deleted)$//')
	echo "@ports"; ss -ltnpH 2>/dev/null
else
	echo "@memory"; sysctl -n hw.memsize; vm_stat
	echo "@ps"; ps -axww -o pid=,ppid=,uid=,rss=,%cpu=,etime=,stat=,lstart=,args= | cut -c1-1000
	echo "@names"; ps -axww -o pid=,comm=
	cwds=$(lsof -w -a -d cwd -u "$(id -u)" -Fpn 2>/dev/null | awk '/^p/{p=substr($0,2)} /^n/{print p " " substr($0,2)}')
	echo "@listen"; lsof -w -nP -a -u "$(id -u)" -iTCP -sTCP:LISTEN -Fpn 2>/dev/null
fi
echo "@cwds"; printf '%s\\n' "$cwds"
echo "@gone"
# macOS asks the person before a look into these folders of theirs, so they are left alone.
printf '%s\\n' "$cwds" | cut -d' ' -f2- | sed -E 's#^(.*/worktrees/[^/]+/[^/]+).*#\\1#' | sort -u | while IFS= read -r at; do
	case "$at" in ""|*/Library/*|*/Documents*|*/Desktop*|*/Downloads*|*/.Trash*) ;; *) [ -d "$at" ] || printf '%s\\n' "$at";; esac
done
echo "@runs"; command -v roam-run >/dev/null 2>&1 && roam-run ls 2>/dev/null
exit 0`;

/** `$1 $2` the process and its start, then those it started: each is stopped only while its start is still the same. */
export const STOP = `export LC_ALL=C
PATH="$PATH:/usr/bin:/bin"
began() {
	if [ -r /proc/stat ]; then { tr '\\n' ' ' < "/proc/$1/stat"; } 2>/dev/null | sed 's/.*) //' | awk '$1 != "Z" {print $20}'
	else ps -o stat=,lstart= -p "$1" 2>/dev/null | awk '$1 !~ /^Z/ {print $2, $3, $4, $5, $6}'; fi
}
now=$(began "$1")
[ -n "$now" ] || { echo gone; exit 0; }
[ "$now" = "$2" ] || { echo changed; exit 0; }
each() {
	signal=$1; shift; left=0
	while [ $# -gt 1 ]; do
		if [ "$(began "$1")" = "$2" ]; then left=1; [ "$signal" = none ] || kill -s "$signal" "$1" 2>/dev/null; fi
		shift 2
	done
}
each TERM "$@"
tries=0
while each none "$@"; [ $left = 1 ] && [ $tries -lt 25 ]; do sleep 0.2; tries=$((tries + 1)); done
[ $left = 0 ] && { echo stopped; exit 0; }
each KILL "$@"
sleep 0.5
each none "$@"
[ $left = 0 ] && echo stopped || echo running`;

export type Process = {
	readonly pid: number;
	readonly parent: number;
	readonly uid: number;
	/** When it began, as the machine writes it: with the pid it names this process and no later one. */
	readonly start: string;
	/** Seconds. */
	readonly age: number;
	/** Bytes. */
	readonly memory: number;
	/** How many cores it keeps busy. */
	readonly cores: number;
	/** The program's path or name. */
	readonly program: string;
	/** Never leaves the server. */
	readonly args: string;
	readonly cwd?: string;
	readonly ports: readonly number[];
};

export type Look = {
	readonly host: string;
	readonly system: "Linux" | "macOS";
	readonly home: string;
	/** This look's own shell, and the account it runs as. */
	readonly self: number;
	readonly uid: number;
	readonly cores: number;
	readonly busy: number;
	readonly memory: { readonly used: number; readonly total: number };
	readonly disk: { readonly used: number; readonly total: number };
	readonly processes: readonly Process[];
	/** The folders processes run in that aren't there any more. */
	readonly gone: ReadonlySet<string>;
	/** roam-run's servers that are up: their ports, and the minutes since each was used. */
	readonly runs: readonly { readonly ports: readonly number[]; readonly idle: number }[];
};

type Stat = { readonly pid: number; readonly program: string; readonly dead: boolean; readonly parent: number; readonly ticks: number; readonly start: string };

function statOf(line: string): Stat | undefined {
	const found = /^(\d+) \((.*)\) (.*)$/.exec(line);
	if (found === null) return undefined;
	const rest = found[3]!.split(" ");
	return { pid: Number(found[1]), program: found[2]!, dead: rest[0] === "Z", parent: Number(rest[1]), ticks: Number(rest[11]) + Number(rest[12]), start: rest[19] ?? "" };
}

/** `[[dd-]hh:]mm:ss` in seconds. */
const secondsOf = (time: string) => {
	const [clock = "", days = "0"] = time.split("-").reverse();
	return clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) + Number(days) * 86_400;
};

/** The script's output as a look; `undefined`: it is none, or was cut short. */
export function lookOf(out: string): Look | undefined {
	const sections = new Map<string, string[]>();
	let into: string[] = [];
	for (const line of out.split("\n")) {
		if (/^@[a-z]+$/.test(line)) sections.set(line.slice(1), (into = []));
		else if (line !== "") into.push(line);
	}
	const of = (name: string) => sections.get(name) ?? [];
	const [me = "", home = ""] = of("me");
	const [self, uid, kernel, cores, tick, host = ""] = me.split(" ");
	if (!sections.has("runs") || !(Number(cores) > 0) || !home.startsWith("/")) return undefined;
	const linux = kernel === "Linux";
	const cwds = new Map(of("cwds").map((line) => [Number(line.slice(0, line.indexOf(" "))), line.slice(line.indexOf(" ") + 1)] as const));
	const ports = new Map<number, Set<number>>();
	const listens = (pid: number, port: number) => port > 0 && ports.set(pid, (ports.get(pid) ?? new Set()).add(port));
	for (const line of of("ports")) for (const [, pid] of line.matchAll(/pid=(\d+)/g)) listens(Number(pid), Number(/:(\d+)$/.exec(line.trim().split(/\s+/)[3] ?? "")?.[1]));
	let owner = 0;
	for (const line of of("listen")) {
		if (line.startsWith("p")) owner = Number(line.slice(1));
		else if (line.startsWith("n")) listens(owner, Number(/:(\d+)$/.exec(line)?.[1]));
	}
	const placed = (pid: number) => ({ ...(cwds.has(pid) ? { cwd: cwds.get(pid)! } : {}), ports: [...(ports.get(pid) ?? [])].sort((a, b) => a - b) });
	const processes: Process[] = [];
	let busy = 0;
	const memory = { used: 0, total: 0 };
	if (linux) {
		const [first = "", ...before] = of("before");
		const [second = "", ...after] = of("after");
		const jiffies = (line: string) => line.trim().split(/\s+/).slice(1, 9).map(Number);
		const [was, is] = [jiffies(first), jiffies(second)];
		const spent = is.map((each, index) => each - (was[index] ?? 0));
		const all = spent.reduce((sum, each) => sum + each, 0) || 1;
		busy = Number(cores) * Math.max(0, 1 - ((spent[3] ?? 0) + (spent[4] ?? 0)) / all);
		const elapsed = all / Number(cores);
		const earlier = new Map(before.map(statOf).filter((each) => each !== undefined).map((each) => [each.pid, each]));
		const stats = new Map(after.map(statOf).filter((each) => each !== undefined).map((each) => [each.pid, each]));
		const uptime = Number(of("uptime")[0]?.split(" ")[0]);
		for (const line of of("ps")) {
			const [, pid, user, rss, args = ""] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s(.*)$/.exec(line) ?? [];
			const stat = stats.get(Number(pid));
			if (stat === undefined || stat.dead) continue;
			const past = earlier.get(stat.pid);
			processes.push({
				pid: stat.pid, parent: stat.parent, uid: Number(user), start: stat.start, program: stat.program, args,
				age: Math.max(0, Math.round(uptime - Number(stat.start) / Number(tick))),
				memory: Number(rss) * 1024,
				cores: past?.start === stat.start ? Math.max(0, (stat.ticks - past.ticks) / elapsed) : 0,
				...placed(stat.pid),
			});
		}
		const kilobytes = (name: string) => Number(of("memory").find((line) => line.startsWith(name))?.split(/\s+/)[1]) * 1024;
		memory.total = kilobytes("MemTotal:");
		memory.used = memory.total - kilobytes("MemAvailable:");
	} else {
		const names = new Map(of("names").map((line) => /^\s*(\d+)\s+(.*)$/.exec(line)).filter((each) => each !== null).map((each) => [Number(each[1]), each[2]!.trim()]));
		for (const line of of("ps")) {
			const found = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(\S+)\s+(\S+)\s+(\S+\s+\S+\s+\S+\s+\S+\s+\d{4})\s+(.*)$/.exec(line);
			if (found === null) continue;
			busy += Number(found[5]) / 100;
			if (found[7]!.startsWith("Z")) continue;
			const pid = Number(found[1]);
			processes.push({
				pid, parent: Number(found[2]), uid: Number(found[3]), memory: Number(found[4]) * 1024, cores: Number(found[5]) / 100, age: secondsOf(found[6]!),
				start: found[8]!.replace(/\s+/g, " "), args: found[9]!, program: names.get(pid) ?? found[9]!.split(" ")[0]!, ...placed(pid),
			});
		}
		busy = Math.min(busy, Number(cores));
		const [total, sized = "", ...rest] = of("memory");
		const pages = (name: string) => Number(rest.find((line) => line.startsWith(name))?.match(/(\d+)\.$/)?.[1] ?? 0);
		memory.total = Number(total);
		// As Activity Monitor counts: what apps hold, wired and compressed; not the files kept in case.
		memory.used = Number(/page size of (\d+)/.exec(sized)?.[1]) * (pages("Anonymous pages") - pages("Pages purgeable") + pages("Pages wired down") + pages("Pages occupied by compressor"));
	}
	const [, size, , free] = of("disk")[0]?.match(/\s(\d+)\s+(\d+)\s+(\d+)\s+\d+%/) ?? [];
	const disk = { total: Number(size) * 1024, used: (Number(size) - Number(free)) * 1024 };
	if (![busy, memory.used, memory.total, disk.used, disk.total].every((each) => Number.isFinite(each) && each >= 0)) return undefined;
	const runs = of("runs").flatMap((line) => {
		const [, state, open = "", since = ""] = line.split("\t");
		return state === "up" ? [{ ports: open.split(",").map(Number), idle: Number.parseInt(since, 10) || 0 }] : [];
	});
	return { host, system: linux ? "Linux" : "macOS", home, self: Number(self), uid: Number(uid), cores: Number(cores), busy, memory, disk, processes, gone: new Set(of("gone")), runs };
}

const RUNNERS = /^(node|bun|deno|python[\d.]*|ruby|sh|bash|zsh|dash|npm|npx|pnpm|yarn)$/;

/**
 * What to call a process: its program, and for one that runs others the script or package script it runs. Nothing else
 * of its command line is told, as any other word of it may be a secret.
 */
export function labelOf({ program, args }: Pick<Process, "program" | "args">): string {
	const words = args.split(" ");
	const last = (path: string) => path.replace(/\/+$/, "").split("/").at(-1) ?? "";
	const app = /\/([^/]+)\.app\/Contents\//.exec(program)?.[1];
	const first = last(words[0] ?? "").replace(/^-/, "").replace(/:$/, "");
	// Linux cuts a program's own name at 15 letters: the command's says the rest of it.
	const own = last(program);
	const name = app ?? (RUNNERS.test(first) || (/^[\w.@-]+$/.test(first) && (first.startsWith(own) || own.startsWith(first))) ? first : own).slice(0, 60);
	if (!RUNNERS.test(name)) return name || "Unnamed";
	const script = words.slice(1).find((word) => /^[^=]*\/bin\/[\w.-]+$|^[^=\s]+\.(m?[jt]s|cjs|py|rb|sh)$|\/\.bin\/[\w.-]+$/.test(word) && !word.startsWith("-"));
	const at = script === undefined ? -1 : words.indexOf(script);
	// A flag's value isn't what is run: `node --token a/bin/b`.
	const ran = script !== undefined && !words[at - 1]?.startsWith("-") ? last(script) : undefined;
	if (ran !== undefined && /^[\w.@-]{1,60}$/.test(ran)) {
		const task = /^(npm|pnpm|yarn)(-cli)?(\.[cm]?js)?$/.test(ran) ? taskOf(words.slice(at + 1)) : undefined;
		return task === undefined ? `${name} ${ran}` : `${ran.replace(/(-cli)?(\.[cm]?js)?$/, "")} ${task}`;
	}
	const task = /^(npm|pnpm|yarn)$/.test(name) ? taskOf(words.slice(1)) : undefined;
	return task === undefined ? name : `${name} ${task}`;
}

/** A package script by its usual names, or the one after `run`. */
const taskOf = ([first = "", second = ""]: readonly string[]) =>
	first === "run" && /^[a-z][a-z:-]{0,30}$/.test(second) ? `run ${second}` : /^(dev|start|build|test|preview|serve|storybook)$/.test(first) ? first : undefined;
