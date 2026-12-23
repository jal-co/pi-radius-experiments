// What Threads stored is read under its own name after the rename: marks written as it wrote them, on a real server.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type JsonValue, MyMarks, SelectionList, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner as machineOwner, TEST_MODEL_PROVIDER, testModelProvider, testServer } from "@earendil-works/pi-roam/v1/testing";
import { ReturnedSessions, SnoozedSessions } from "../contract.ts";
import { PullStore } from "../pulls-server.ts";
import { RepoStore } from "../repos-server.ts";

it("keeps snoozes, brings back what was settled, and names its tables as Threads did", async () => {
	const t = await testServer({ plugins: [fileURLToPath(new URL("../", import.meta.url)), TEST_MODEL_PROVIDER] }, context);
	try {
		const owner = await machineOwner(t, context);
		const by = { kind: "person", person: owner.person } as const;
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["ok"] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const make = (name: string) => t.host.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: pi, name, input: { model }, by }, ctx)).workspace, context);
		const [snoozed, settled] = [await make("Later"), await make("Done with")];
		const client = await t.client(owner, context);
		await client.root(async (ctx) => {
			const marks = await ctx.get(MyMarks, {});
			const set = (row: WorkspaceId, mark: string, value: JsonValue) => marks.set({ workspace: row, row, mark: `dbachelder.threads.${mark}`, value }, ctx);
			await set(snoozed, "filed", "snoozed");
			await set(snoozed, "filed-at", Date.now());
			await set(snoozed, "snoozed-until", Date.now() + 86_400_000);
			await set(settled, "filed", "settled");
			await set(settled, "filed-at", Date.now());
			const rows = async (selection: string) => {
				const held = await ctx.get(SelectionList, { selection, workspace: pi, screen: "test" });
				return (await until(held.list, () => true, ctx)).rows.map(({ row }) => row);
			};
			assert.deepEqual(await rows(SnoozedSessions.name), [snoozed]);
			assert.deepEqual(await rows(ReturnedSessions.name), [settled]);
		}, context);
		assert.deepEqual([RepoStore.name, PullStore.name], ["dbachelder.threads.repo-store", "dbachelder.threads.pull-store"]);
	} finally {
		await t.close(context);
	}
});
