// Two ends of the link, ssh stood in for by a shell on this machine.
import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { type Line, queued } from "../helper.ts";
import { hostsNamed, openRemote, openSocket } from "../remote.ts";

const show = (id: string, session = "s1"): Line => ({ show: { id, session, title: "T", subtitle: "Finished", body: "b", looking: false } });
const until = async (done: () => boolean) => {
	for (let tries = 0; tries < 100 && !done(); tries++) await new Promise((next) => setTimeout(next, 50));
	assert.ok(done());
};

it("keeps alerts for a Mac that is away, then sends them, and hears clicks", async () => {
	// Short: a socket's path has a limit.
	const home = await mkdtemp("/tmp/alerts-");
	const ssh = join(home, "ssh");
	await writeFile(ssh, `#!/bin/sh\nfor last; do :; done\nXDG_CACHE_HOME=${home} exec /bin/sh -c "$last"\n`);
	await chmod(ssh, 0o755);
	process.env.JALCO_ALERTS_SSH = ssh;
	const folder = join(home, "pi/pis/default/jalco.alerts");
	const clicked: string[] = [];
	const got: Line[] = [];
	const there = openSocket(folder, (session) => clicked.push(session), (_what, error) => assert.fail(String(error)));
	there.send(show("one"));
	there.send(show("two", "s2"));
	there.send({ clear: { session: "s2" } });
	await until(() => true);
	const here = openRemote("box", (line) => got.push(line));
	try {
		await until(() => got.length === 1);
		assert.deepEqual(got[0], { show: { id: "box:one", session: "box:s1", title: "T", subtitle: "Finished · box", body: "b", looking: false } });
		there.send({ clear: { session: "s1" } });
		await until(() => got.length === 2);
		assert.deepEqual(got[1], { clear: { session: "box:s1" } });
		here.click("s1");
		await until(() => clicked[0] === "s1");
		assert.equal((await stat(folder)).mode & 0o777, 0o700);
	} finally {
		here.close();
		there.close();
		await rm(home, { recursive: true, force: true });
	}
});

it("queues the newest of each alert", () => {
	assert.deepEqual(queued([show("a"), show("b")], show("a")), [show("b"), show("a")]);
	assert.deepEqual(queued([show("a")], { clear: { id: "a" } }), []);
});

it("reads the machines, and no options for ssh", async () => {
	const folder = await mkdtemp("/tmp/alerts-");
	await writeFile(join(folder, "hosts"), "# mine\nbox dev/x\n-oProxyCommand=evil\n\nme@other.net\n");
	assert.deepEqual(hostsNamed(join(folder, "hosts")), ["box", "me@other.net"]);
	assert.deepEqual(hostsNamed(join(folder, "none")), []);
	await rm(folder, { recursive: true, force: true });
});
