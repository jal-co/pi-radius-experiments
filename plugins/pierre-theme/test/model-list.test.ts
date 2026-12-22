import assert from "node:assert/strict";
import { it } from "node:test";
import { groupsOf, searched } from "../model-list.ts";

const model = (name: string, id = name.toLowerCase().replaceAll(" ", "-")) => ({ model: id, name, reasoning: true });
const rows = [
	{ provider: "a", name: "OpenAI", models: [model("GPT-5.2"), model("GPT-5.2 Codex")] },
	{ provider: "b", name: "Anthropic", models: [model("Claude Opus 4.6"), model("Claude Haiku 4.5")] },
	{ provider: "c", name: "Empty", models: [] },
] as unknown as Parameters<typeof groupsOf>[0];
const names = (query: string) => searched(groupsOf(rows, "a", {}), query).map((each) => each.model.name);

it("leads with the provider in use, then the last used, and leaves out empty ones", () => {
	assert.deepEqual(groupsOf(rows, "a", { b: 5 }).map((group) => group.name), ["OpenAI", "Anthropic"]);
	assert.deepEqual(groupsOf(rows, undefined, { b: 5 }).map((group) => group.name), ["Anthropic", "OpenAI"]);
});

it("finds a model by any words of its name, id or provider", () => {
	assert.deepEqual(names("opus46"), ["Claude Opus 4.6"]);
	assert.deepEqual(names("anthropic haiku"), ["Claude Haiku 4.5"]);
	assert.deepEqual(names("gpt 5.2"), ["GPT-5.2", "GPT-5.2 Codex"]);
	assert.deepEqual(names("llama"), []);
});
