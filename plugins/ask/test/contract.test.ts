import assert from "node:assert/strict";
import { it } from "node:test";
import { Confirm, Questions } from "../contract.ts";

it("reads what was asked and answered before an answer had a note", () => {
	assert.deepEqual(Confirm.inputAt({ title: "Go?" }, 1), { title: "Go?" });
	assert.deepEqual(Confirm.answerAt({ allow: true }, 1), { allow: true });
	const input = { questions: [{ question: "Name?" }] };
	const answer = { answers: [{ selected: [], other: "Atlas", note: "for now" }] };
	assert.deepEqual(Questions.inputAt(input, 1), input);
	assert.deepEqual(Questions.answerAt(answer, 1), answer);
});
