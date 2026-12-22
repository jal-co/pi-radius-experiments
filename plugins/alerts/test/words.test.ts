import assert from "node:assert/strict";
import { it } from "node:test";
import { Looking } from "../looking.ts";
import { plainLine } from "../text.ts";

it("says an answer in one plain line", () => {
	assert.equal(plainLine("## Done\n\n- **Merged** [the fix](https://x.y)\n```ts\ncode\n```\nRun `npm test`."), "Done Merged the fix Run npm test.");
	assert.equal([...plainLine("word ".repeat(100))].length <= 180, true);
	assert.match(plainLine("word ".repeat(100)), /…$/);
});

it("forgets a page that vanished or looked away", () => {
	let now = 0;
	const looking = new Looking(() => now);
	looking.set("a", "s1");
	assert.equal(looking.at("s1"), true);
	assert.equal(looking.at("s2"), false);
	now = 80_000;
	assert.equal(looking.at("s1"), false);
	looking.set("a", "s1");
	looking.set("a", null);
	assert.equal(looking.at("s1"), false);
});
