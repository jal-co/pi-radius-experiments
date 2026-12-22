// Looks for secrets in the chats already on this machine, and changes nothing: files are opened to read, databases
// read-only. It prints how many it found, where, and under which names. Never a value.
//
//   node scan.ts [file or folder ...]

import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { createGunzip } from "node:zlib";
import { Hider, READ_SHELL } from "./detect.ts";

const HOME = homedir();
const PLACES = ["Library/Application Support/Pi/pis", ".local/share/pi/pis", ".pi/agent/sessions", ".rex/history"].map(
	(path) => join(HOME, path),
);

const inShell = new Hider();
inShell.learnFrom(execFileSync("sh", ["-c", READ_SHELL], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));

type Counts = Map<string, { found: number; files: Set<string> }>;

const count = (counts: Counts, name: string, file: string, found: number): void => {
	// A name is text beside a value: one that looks like a value itself isn't printed.
	const shown = /^[A-Za-z][A-Za-z _-]{0,60}[A-Za-z0-9]{0,3}$/.test(name) ? name : "(other)";
	const row = counts.get(shown) ?? { found: 0, files: new Set() };
	row.found += found;
	row.files.add(file);
	counts.set(shown, row);
};

for (const place of process.argv.length > 2 ? process.argv.slice(2) : PLACES) {
	if (!existsSync(place)) continue;
	const all: Counts = new Map();
	const live: Counts = new Map();
	const hit = new Set<string>();
	let files = 0;
	const unread: string[] = [];
	for (const file of filesIn(place)) {
		files++;
		const hider = new Hider();
		try {
			for await (const text of textsOf(file)) {
				const before = text.split("[hidden: ").length;
				const hidden = hider.text(text, "all");
				if (hidden !== text) {
					hit.add(file);
					const names = [...hidden.matchAll(/\[hidden: ([^\]\n]{1,100})\]/g)].map(([, name]) => name!);
					for (const name of before === 1 ? names : new Set(names)) count(all, name, file, 1);
				}
				for (const name of inShell.knownIn(text)) count(live, name, file, 1);
			}
		} catch {
			unread.push(file);
		}
	}
	console.log(`\n${place.replace(HOME, "~")}: ${files} files, ${hit.size} with something that looks like a secret`);
	if (unread.length > 0) console.log(`  ${unread.length} could not be read`);
	print("  In your shell right now, and found in chats:", live, 50);
	print("  By name or format (made-up ones in tests count too):", all, 25);
}

function print(title: string, counts: Counts, most: number): void {
	if (counts.size === 0) return;
	console.log(title);
	const rows = [...counts].sort(([, a], [, b]) => b.files.size - a.files.size || b.found - a.found);
	for (const [name, { found, files }] of rows.slice(0, most))
		console.log(`    ${name}: ${found} in ${files.size} files`);
	if (rows.length > most) console.log(`    and ${rows.length - most} more names`);
}

function* filesIn(path: string): Iterable<string> {
	if (statSync(path).isFile()) return yield path;
	for (const entry of readdirSync(path, { recursive: true, withFileTypes: true }))
		if (entry.isFile() && /\.(?:jsonl?|sqlite|gz|log|md|html|txt)$/.test(entry.name))
			yield join(entry.parentPath, entry.name);
}

async function* textsOf(file: string): AsyncIterable<string> {
	if (file.endsWith(".sqlite")) return yield* rowsOf(file);
	const raw = createReadStream(file);
	const input = file.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;
	yield* createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
}

function* rowsOf(file: string): Iterable<string> {
	const database = new DatabaseSync(file, { readOnly: true });
	try {
		const quoted = (name: unknown) => `"${String(name).replaceAll('"', '""')}"`;
		for (const { name } of database.prepare("select name from sqlite_master where type = 'table'").all())
			for (const row of database.prepare(`select * from ${quoted(name)}`).iterate())
				for (const value of Object.values(row)) if (typeof value === "string") yield value;
	} finally {
		database.close();
	}
}
