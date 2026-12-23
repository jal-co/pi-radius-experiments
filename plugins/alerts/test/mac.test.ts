// The job of a Mac without a Pi, run as macOS runs it, ssh and the Mac app stood in for.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { appLink, plist } from "../mac.ts";
import { openSocket } from "../remote.ts";
import { fakeHelper } from "./fake-helper.ts";

for (const app of [true, false]) it(`opens the chat of a clicked alert in ${app ? "the app" : "the browser when the app can't"}`, async () => {
	const home = await mkdtemp("/tmp/alerts-");
	await fakeHelper(home);
	const ssh = join(home, "ssh");
	await writeFile(ssh, `#!/bin/sh\nfor last; do :; done\nXDG_CACHE_HOME=${home} exec /bin/sh -c "$last"\n`);
	await chmod(ssh, 0o755);
	await mkdir(join(home, ".config/roam"), { recursive: true });
	await writeFile(join(home, ".config/roam/hosts"), "box\n");
	const clicked: string[] = [];
	const there = openSocket(join(home, "pi/pis/default/jalco.alerts"), (session) => clicked.push(session), (_what, error) => assert.fail(String(error)));
	const url = "https://relay.example/pi/org/server/at/w/s1?app=pi.coding.app";
	there.send({ show: { id: "one", session: "s1", title: "T", subtitle: "Finished", body: "CLICK", looking: false, url } });
	const link = "com.earendil.pi-roam://open/server/at/w/s1?app=pi.coding.app";
	const open = join(home, "open");
	await writeFile(open, `#!/bin/sh\necho "$1" >> ${home}/opened\n${app ? "" : 'case "$1" in com.*) exit 1;; esac\n'}`);
	await chmod(open, 0o755);
	const opened = async () => (await readFile(join(home, "opened"), "utf8").catch(() => "")).split("\n").filter(Boolean);
	const opens = app ? [link] : [link, url];
	const job = spawn(process.execPath, [fileURLToPath(new URL("../mac.ts", import.meta.url)), "run"], {
		env: { ...process.env, HOME: home, JALCO_ALERTS_SSH: ssh, JALCO_ALERTS_OPEN: open },
		stdio: "ignore",
	});
	try {
		for (let tries = 0; tries < 100 && (clicked.length === 0 || (await opened()).length < opens.length); tries++) await new Promise((next) => setTimeout(next, 50));
		assert.deepEqual(clicked, ["s1"]);
		const { show } = JSON.parse((await readFile(join(home, "lines"), "utf8")).trim());
		assert.equal(show.session, "box:s1");
		assert.equal(show.url, undefined);
		assert.deepEqual(await opened(), opens);
		job.kill("SIGTERM");
		assert.deepEqual(await once(job, "exit"), [0, null]);
	} finally {
		job.kill("SIGKILL");
		there.close();
		await rm(home, { recursive: true, force: true });
	}
});

it("leaves an address that isn't at Radius to the browser", () => {
	assert.equal(appLink("https://pi.example/at/w/s1?app=pi.coding.app"), undefined);
});

it("writes paths into the job as XML", () => {
	assert.match(plist("/a & b/node", "/c<d/mac.ts", "/log"), /<string>\/a &amp; b\/node<\/string><string>\/c&lt;d\/mac.ts<\/string><string>run<\/string>/);
});
