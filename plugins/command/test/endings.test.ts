// Stash and Clean up of a chat that is no task, by the person themselves, what Clean up refuses, and finding what was
// put away by its name, branch, pull request and words, then bringing it back.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, type SessionId, sessionOf, ThingsList, until, uuidv7, withTicks, Workspace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner as machineOwner, TEST_MODEL_PROVIDER, testModelProvider, testServer, within as soon } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../contract.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

it("stashes, cleans up, finds and brings back", async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "command-endings-")));
	const t = await testServer({ plugins: [at("../"), TEST_MODEL_PROVIDER] }, context);
	const owner = await machineOwner(t, context);
	try {
		const sh = (command: string) => execFileSync("sh", ["-c", command], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] }).toString();
		sh("git init -q -b main repo && cd repo && git -c user.name=a -c user.email=a@b commit -q --allow-empty -m one");
		sh("git init -q --bare origin.git && cd repo && git remote add origin ../origin.git && git push -q origin main && git worktree add -q ../ahead -b jal/ahead && git worktree add -q ../dirty -b jal/dirty && git worktree add -q ../done -b jal/footer && echo mine > ../dirty/new.txt");
		sh("git -C ahead -c user.name=a -c user.email=a@b commit -q --allow-empty -m ahead");
		const there = (path: string) => stat(join(folder, path)).then(() => true, () => false);
		const by = { kind: "person", person: owner.person } as const;
		const client = await t.client(owner, context);
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const home = await t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "shop", input: { folder: ids.folder(folder) }, by }, ctx)).workspace, context);
		const provider = await testModelProvider(t, { workspace: home, by: owner, script: ["The kerning on the invoices is wrong."] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const make = (name: string) =>
			t.host.root(async (ctx) => sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: home, name, input: { model }, by }, ctx)).workspace), context);
		const [chat, tidy, ahead, dirty] = [await make("A chat"), await make("Tidy the footer"), await make("Ahead"), await make("Dirty")];
		await client.root(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			const { rows } = await until(list.list, (each) => each.rows.length > 0, ctx);
			const board = await ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! });
			const write = withTicks(board, "write")!;
			const machines = await ctx.get(ThingsList, { workspace: pi, kind: Machine.name, from: "" });
			const machine = (await until(machines.list, (each) => each.rows.length > 0, ctx)).rows[0]!.thing;
			const task = (session: SessionId, title: string, name: string) => ({ session, title, folder: join(folder, "repo"), branch: `jal/${name}`, worktree: join(folder, name === "footer" ? "done" : name), machine });
			await write.launched(task(tidy, "Tidy the footer", "footer"), ctx);
			await write.launched(task(ahead, "Ahead", "ahead"), ctx);
			await write.launched(task(dirty, "Dirty", "dirty"), ctx);
			const gone = (session: SessionId) => ctx.get(Workspace, { workspace: session as string as WorkspaceId }).then((held) => (held.release(), false), () => true);
			const found = async (query: string) => (await write.past({ query }, ctx)).rows.map((row) => row.session);

			const feed = await ctx.get(AgentConversation, { session: chat, conversation: ROOT_MAIN });
			await withTicks(feed, "send")!.submit({ parts: ["What about the Fonts?"], whenBusy: "steer", requestId: uuidv7() }, ctx);
			await until(withTicks(feed, "read")!.view, (view) => JSON.stringify(view).includes("kerning"), soon("the answer", ctx));

			// Never with work that would be lost, asked by the person too.
			assert.equal((await write.settle({ session: dirty }, ctx)).worktree, "dirty");
			assert.equal((await write.settle({ session: ahead }, ctx)).worktree, "unpushed");
			assert.deepEqual([await gone(dirty), await gone(ahead), await there("dirty/new.txt"), await there("ahead")], [false, false, true, true]);
			assert.deepEqual(await found(""), []);

			// A task: its worktree goes, its branch stays.
			assert.equal((await write.settle({ session: tidy }, ctx)).worktree, "removed");
			assert.equal(await there("done"), false);
			assert.match(sh("git -C repo branch --list jal/footer"), /jal\/footer/);

			// A chat that is no task: only the chat goes.
			assert.equal((await write.settle({ session: chat, title: "A chat" }, ctx)).worktree, "none");
			assert.deepEqual([await gone(chat), await there("repo")], [true, true]);

			assert.deepEqual(await found("jal/footer"), [tidy]);
			assert.deepEqual(await found("tidy"), [tidy]);
			assert.deepEqual(await found("KERNING fonts"), [chat], "what both said");
			assert.deepEqual(await found("chat kerning"), [chat], "a word of its name and one said");
			assert.deepEqual(await found("nothing like it"), []);
			assert.match((await write.past({ query: "kerning" }, ctx)).rows[0]!.snippet ?? "", /kerning on the invoices/);

			// Back: the chat whole, the task's worktree made again.
			await write.reopen({ session: chat, call: uuidv7() }, ctx);
			assert.equal((await write.reopen({ session: tidy, call: uuidv7() }, ctx)).worktree, "made");
			assert.deepEqual([await gone(chat), await gone(tidy), await there("done")], [false, false, true]);
			const again = withTicks(await ctx.get(AgentConversation, { session: chat, conversation: ROOT_MAIN }), "read")!;
			await until(again.view, (view) => JSON.stringify(view).includes("kerning"), soon("the answer", ctx));

			// Stashed with uncommitted work, and resumed as it was.
			assert.deepEqual(await write.stashTask({ session: dirty }, ctx), { worktree: "kept", stopped: true, archived: true });
			assert.equal((await write.past({ query: "dirty" }, ctx)).rows[0]?.stashed, true);
			assert.equal(await there("dirty/new.txt"), true);
			assert.equal((await write.reopen({ session: dirty, call: uuidv7() }, ctx)).worktree, "there");
			assert.deepEqual([await gone(dirty), await there("dirty/new.txt")], [false, true]);
		}, context);
	} finally {
		await t.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
