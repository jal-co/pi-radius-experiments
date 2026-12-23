import assert from "node:assert/strict";
import { it } from "node:test";
import { byRepoName, bySession, waits } from "../order.ts";

it("keeps sessions in the order they were made, those that wait first", () => {
	const at = (id: string, waits = false) => ({ id, waits });
	assert.deepEqual([at("1"), at("3"), at("2", true)].sort(bySession).map(({ id }) => id), ["2", "3", "1"]);
});
it("keeps repositories by name", () => {
	const repo = (name: string, key = name) => ({ key, name });
	assert.deepEqual([repo("platform"), repo("Mastra"), repo("app10"), repo("app2")].sort(byRepoName).map(({ name }) => name), ["app2", "app10", "Mastra", "platform"]);
});
it("leaves the open session where it was once its answer is read", () => {
	assert.deepEqual([...waits(new Set(["a"]), new Set(["a", "b"]), "b")], ["a", "b"]);
	assert.deepEqual([...waits(new Set(["a"]), new Set(["a", "b"]), "c")], ["a"]);
	assert.deepEqual([...waits(new Set(), new Set(), "c")], []);
});
