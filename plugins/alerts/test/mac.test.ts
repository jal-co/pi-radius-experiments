// The job of a Mac without a Pi, run as macOS runs it, ssh and the Mac app stood in for.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { plist } from "../mac.ts";
import { openSocket } from "../remote.ts";
import { fakeHelper } from "./fake-helper.ts";

it("shows another machine's alerts with their address, and sends back clicks", async () => {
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
	const job = spawn(process.execPath, [fileURLToPath(new URL("../mac.ts", import.meta.url)), "run"], {
		env: { ...process.env, HOME: home, JALCO_ALERTS_SSH: ssh },
		stdio: "ignore",
	});
	try {
		for (let tries = 0; tries < 100 && clicked.length === 0; tries++) await new Promise((next) => setTimeout(next, 50));
		assert.deepEqual(clicked, ["s1"]);
		const { show } = JSON.parse((await readFile(join(home, "lines"), "utf8")).trim());
		assert.equal(show.session, "box:s1");
		assert.equal(show.url, url);
		job.kill("SIGTERM");
		assert.deepEqual(await once(job, "exit"), [0, null]);
	} finally {
		job.kill("SIGKILL");
		there.close();
		await rm(home, { recursive: true, force: true });
	}
});

it("writes paths into the job as XML", () => {
	assert.match(plist("/a & b/node", "/c<d/mac.ts", "/log"), /<string>\/a &amp; b\/node<\/string><string>\/c&lt;d\/mac.ts<\/string><string>run<\/string>/);
});
