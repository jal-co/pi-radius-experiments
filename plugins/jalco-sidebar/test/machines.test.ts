// The owner's Pis telling each other of their sessions: two real servers, ssh stood in for by a shell on this machine.
import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type EpochMs, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner as machineOwner, person as somePerson, TEST_MODEL_PROVIDER, type TestServer, testModelProvider, testServer } from "@earendil-works/pi-roam/v1/testing";
import { addressOf } from "../machines-address.ts";
import { type FarMachine, type Machine, Machines, MachinesHere } from "../machines-contract.ts";
import { callPi, hostsNamed, machineOf, openingOf, waitForPis } from "../machines-link.ts";
import { stateOf } from "../machines-server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ID = "00000000-0000-7000-8000-000000000001";
const box = (name: string, sessions: Machine["sessions"] = []): Machine => ({ name, laptop: false, address: null, root: ID, sessions });
const until = async (done: () => boolean | Promise<boolean>, what: string) => {
	for (let tries = 0; tries < 200; tries++) {
		if (await done()) return;
		await new Promise((next) => setTimeout(next, 50));
	}
	assert.fail(what);
};

/** A short folder (a socket's path has a limit), and an `ssh` that runs its command here with that folder as its cache. */
async function there() {
	const home = await mkdtemp("/tmp/threads-");
	const ssh = join(home, "ssh");
	await writeFile(ssh, `#!/bin/sh\nfor last; do :; done\nXDG_CACHE_HOME=${home} exec /bin/sh -c "$last"\n`);
	await chmod(ssh, 0o755);
	process.env.THREADS_SSH = ssh;
	return { home, folder: join(home, "pi/pis/default/dbachelder.threads") };
}

it("tells both ends, says when one is gone, and finds it again", async () => {
	const { home, folder } = await there();
	const atBox: [string, boolean][] = [];
	const atMac: [string, boolean][] = [];
	const wait = () => waitForPis(folder, (machine, online) => atBox.push([machine.name, online]), () => {}, (error) => assert.fail(String(error)));
	let waiting = wait();
	waiting.tell(box("box"));
	const calling = callPi("box", (machine, online) => atMac.push([machine.name, online]), () => {});
	calling.tell(box("mac"));
	try {
		await until(() => atMac.length === 1 && atBox.length === 1, "both told");
		waiting.close();
		await until(() => atMac.at(-1)?.[1] === false, "the end still open knows the other is gone");
		waiting = wait();
		waiting.tell(box("box"));
		await until(() => atMac.at(-1)?.[1] === true && atBox.at(-1)?.[1] === true, "found again");
	} finally {
		calling.close();
		waiting.close();
		await rm(home, { recursive: true, force: true });
	}
});

it("hears nothing more once it is closed, on either end", async () => {
	const { home, folder } = await there();
	const heard: string[] = [];
	const waiting = waitForPis(folder, (_machine, online) => heard.push(`box ${online}`), () => {}, (error) => assert.fail(String(error)));
	waiting.tell(box("box"));
	const calling = callPi("box", (_machine, online) => heard.push(`mac ${online}`), () => {});
	calling.tell(box("mac"));
	try {
		await until(() => heard.length === 2, "both told");
		calling.close();
		waiting.close();
		await new Promise((next) => setTimeout(next, 500));
		assert.deepEqual(heard.toSorted(), ["box true", "mac true"]);
	} finally {
		calling.close();
		waiting.close();
		await rm(home, { recursive: true, force: true });
	}
});

it("stops with the other Pi still there, throwing nothing", async () => {
	const { home, folder } = await there();
	process.env.THREADS_HOSTS = join(home, "hosts");
	await writeFile(process.env.THREADS_HOSTS, "box\n");
	const thrown: unknown[] = [];
	const keep = (error: unknown) => void thrown.push(error);
	process.on("uncaughtException", keep);
	const heard: string[] = [];
	const far = waitForPis(folder, (machine) => heard.push(machine.name), () => {}, (error) => assert.fail(String(error)));
	far.tell(box("box"));
	try {
		const t = await testServer({ plugins: [ROOT] }, context);
		await until(() => heard.length > 0, "linked");
		await t.close(context);
		await new Promise((next) => setTimeout(next, 500));
		assert.deepEqual(thrown.map(String), []);
	} finally {
		process.off("uncaughtException", keep);
		far.close();
		delete process.env.THREADS_HOSTS;
		await rm(home, { recursive: true, force: true });
	}
});

it("hears nothing that isn't a Pi's", async () => {
	const { home, folder } = await there();
	const heard: string[] = [];
	const waiting = waitForPis(folder, (machine) => heard.push(machine.name), () => {}, (error) => assert.fail(String(error)));
	try {
		await new Promise((next) => setTimeout(next, 100));
		const socket = connect(join(folder, "machines.sock"));
		const evil = { ...box("evil"), address: "javascript:alert(1)" };
		socket.write(`not json\n{}\n\n${JSON.stringify(evil)}\n${JSON.stringify(box("good"))}\n`);
		await until(() => heard.length > 0, "the good line");
		assert.deepEqual(heard, ["good"]);
		socket.destroy();
	} finally {
		waiting.close();
		await rm(home, { recursive: true, force: true });
	}
	assert.equal(machineOf(JSON.stringify({ ...box("x"), sessions: [{ session: "../..", name: "", state: "idle", at: 1, repo: null }] })), undefined);
});

it("asks the Mac to open a session, and no other machine", async () => {
	const { home, folder } = await there();
	const asked: unknown[] = [];
	const names: string[] = [];
	const waiting = waitForPis(folder, (machine) => names.push(machine.name), () => assert.fail("not a Mac"), (error) => assert.fail(String(error)));
	const calling = callPi("box", () => {}, (opening) => asked.push(opening));
	calling.tell(box("mac"));
	try {
		await until(() => names.length === 1, "the Mac told");
		assert.equal(waiting.ask("other", { machine: "mac", session: ID }), false);
		assert.equal(waiting.ask("mac", { machine: "mac", session: ID }), true);
		await until(() => asked.length === 1, "asked");
		assert.deepEqual(asked, [{ machine: "mac", session: ID }]);
	} finally {
		calling.close();
		waiting.close();
		await rm(home, { recursive: true, force: true });
	}
	assert.equal(openingOf('{"open":{"machine":"mac","session":"--args /etc"}}'), undefined);
});

it("opens a session in its own Pi", () => {
	const page = `/w/${ID}/${ID}?app=pi.coding.app`;
	const radius = { root: ID, address: "https://radius.example/pi/org_1/0000-1" };
	assert.equal(addressOf(radius, ID, true), `com.earendil.pi-roam://open/0000-1${page}`);
	assert.equal(addressOf(radius, ID, false), `https://radius.example/pi/org_1/0000-1${page}`);
	assert.equal(addressOf({ root: ID, address: "https://box.example:9443" }, ID, true), `https://box.example:9443${page}`);
	assert.equal(addressOf({ root: ID, address: null }, ID, true), undefined);
});

it("says what a session is at", () => {
	const row = (attention: SelectionRow["attention"], read?: number, answeredAt?: number) =>
		({ attention, marks: (read === undefined ? {} : { "pi.sessions.read-at": read }) as SelectionRow["marks"], summary: answeredAt === undefined ? null : { answeredAt } });
	assert.equal(stateOf(row("working"), true), "needs-you");
	assert.equal(stateOf(row("working"), false), "working");
	assert.equal(stateOf(row("failed"), false), "failed");
	assert.equal(stateOf(row("none", 1, 2), false), "done");
	assert.equal(stateOf(row("none", 2, 2), false), "idle");
});

it("reads the machines to call from the list roam keeps", async () => {
	const file = join("/tmp", `threads-hosts-${process.pid}`);
	await writeFile(file, "box dev/elsewhere\n\n-oProxyCommand=x\n# no\nmac.example\n");
	assert.deepEqual(hostsNamed(file), ["box", "mac.example"]);
	assert.deepEqual(hostsNamed("/nonexistent"), []);
	await rm(file);
});

it("shows the owner, and nobody else, the other Pi's sessions as they change", async () => {
	const { home, folder } = await there();
	process.env.THREADS_HOSTS = join(home, "hosts");
	await writeFile(process.env.THREADS_HOSTS, "box\n");
	const heard: Machine[] = [];
	const far = waitForPis(folder, (machine) => heard.push(machine), () => {}, (error) => assert.fail(String(error)));
	let t: TestServer | undefined;
	try {
		far.tell(box("box", [{ session: ID, name: "Far away", state: "working", at: 5 as EpochMs, repo: { key: "github:a/b", name: "b" } }]));
		t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
		const server = t;
		const owner = await machineOwner(t, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["Done."] }, context);
		const make = (name: string) =>
			server.host.root(
				async (ctx) =>
					makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi as WorkspaceId, name, input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } }, by: { kind: "person", person: owner.person } }, ctx),
				context,
			);
		await make("Near one");
		await until(() => heard.at(-1)?.sessions.some(({ name }) => name === "Near one") ?? false, "this Pi told its session");
		await make("Near two");
		await until(() => heard.at(-1)?.sessions.length === 2, "and the next");
		assert.equal(heard.at(-1)?.root, pi);

		const seen = async (who: typeof owner): Promise<readonly FarMachine[]> => {
			const client = await server.client(who, context);
			return client.root(async (ctx) => {
				const machines = await ctx.get(Machines, {});
				const watch = await machines.others.watch(ctx);
				watch.stop();
				return watch.value;
			}, context);
		};
		await until(async () => (await seen(owner)).length === 1, "the owner's page has the far one");
		const [there] = await seen(owner);
		assert.equal(there?.online, true);
		assert.equal(there?.machine.sessions[0]?.name, "Far away");
		await assert.rejects(seen(await somePerson(server, { name: "Guest", in: [pi] }, context)));
		far.close();
		await until(async () => (await seen(owner))[0]?.online === false, "offline, still listed");
		assert.equal((await server.host.root(async (ctx) => (await ctx.get(MachinesHere, {})).owner.value, context)), owner.person);
	} finally {
		await t?.close(context);
		far.close();
		delete process.env.THREADS_HOSTS;
		await rm(home, { recursive: true, force: true });
	}
});
