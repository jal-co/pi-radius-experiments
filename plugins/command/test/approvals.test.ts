// What a yes covers, and that the first answer stays.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { type Approval, type Board, EMPTY } from "../contract.ts";
import { answeredWith, coveredBy, withApproval, wordsOf } from "../approvals.ts";

const session = "task" as SessionId;
const push: Approval = { id: "a", session, ask: "Push the login fix?", commits: ["abc1234", "def5678"], at: 1 };
const yes = { yes: true, words: "yes", where: "command" as const, at: 2 };
const open = withApproval(EMPTY, push);
const said = answeredWith(open, "a", yes);

it("covers the commits it names, short or whole, and none later", () => {
	const asks = (board: Board, commits?: string[], ask = "push the  login fix?") => coveredBy(board, { session, ask, commits })?.id;
	assert.equal(asks(said, ["abc1234"]), "a");
	assert.equal(asks(said, ["abc1234ffffffffffffffffffffffffffffffffff"]), "a");
	assert.equal(asks(said, ["abc1234", "9999999"]), undefined, "one that came later");
	assert.equal(asks(said, undefined, "Push the login fix?"), undefined, "commits it covers, but none are named");
	assert.equal(asks(open, ["abc1234"]), "a", "asked already");
	assert.equal(coveredBy(said, { session: "other" as SessionId, ask: push.ask, commits: ["abc1234"] }), undefined);
});

it("covers no other action on the same commits, answered or still open", () => {
	const commits = ["abc1234"];
	const asks = ["Load it in the live app?", "Push it to main?", "Push it and open its PR?", "Merge PR #7?", "Install it?", "Release it?"];
	for (const first of asks) {
		const waiting = withApproval(EMPTY, { id: "a", session, ask: first, commits, at: 1 });
		for (const board of [waiting, answeredWith(waiting, "a", yes)])
			for (const next of asks) assert.equal(coveredBy(board, { session, ask: next, commits })?.id, next === first ? "a" : undefined, `${first} then ${next}`);
	}
});

it("covers the same words where no commit is named, and nothing after a no", () => {
	const board = answeredWith(withApproval(EMPTY, { id: "b", session, ask: "Send the  release?", at: 1 }), "b", yes);
	assert.equal(coveredBy(board, { session, ask: "send the release?" })?.id, "b");
	assert.equal(coveredBy(board, { session, ask: "Send the next release?" }), undefined);
	const no = answeredWith(open, "a", { ...yes, yes: false });
	assert.equal(coveredBy(no, { session, ask: push.ask, commits: ["abc1234"] }), undefined);
});

it("keeps the first answer", () => {
	const later = answeredWith(said, "a", { yes: false, where: "card", at: 3 });
	assert.deepEqual(later.approvals?.[0]?.answer, yes);
	assert.match(wordsOf(later.approvals![0]!), /^Yes, to "Push the login fix\?" \(abc1234, def5678\)\. His words: "yes"\. It covers exactly that/);
});
