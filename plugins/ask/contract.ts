// The ask plugin's contract. Data only: every facet imports it.
//
// - `AskToolsKind` (`jalco.ask.tools`): the agents' asking tools, one switch each, seeded in Pi as "Ask".
// - `Questions` (`jalco.ask.questions`): one to four questions a person answers in one form: each with options to pick
//   (one, or several with `multiSelect`), a description and a preview per option, an "Other" answer and a note; or none,
//   for a written answer. The tools `questions`, `select` and `input` raise it.
// - `Confirm` (`jalco.ask.confirm`): a yes or no. The tool `confirm` raises it.
//
// Both are raised from the tool call that asks, so their card shows under that call, and both are `notice: false`: the
// call parks until a person answers, and its result is the answer (pi's `ctx.ui` prompts, which await theirs).

import {
	arr,
	bool,
	invalid,
	obj,
	opt,
	participant,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The asking tools' switches, in the order Settings shows them. */
export const ASK_SWITCHES = ["questions", "confirm", "select", "input"] as const;

/** The asking tools: one switch per tool; Use gives the agents those switched on. */
export const AskToolsKind = askPlugin.thing("tools", toolSwitches(ASK_SWITCHES, "Ask"));

/** Bounds, shared by the tools' schemas and the form. */
export const LIMITS = {
	questions: 4,
	options: 6,
	question: 500,
	header: 24,
	label: 80,
	description: 600,
	preview: 12_000,
	title: 120,
	text: 4000,
} as const;

/** One option of a question: what it says, what choosing it means, and what to show beside it. */
export const QuestionOption = obj({
	label: str({ min: 1, max: LIMITS.label }),
	description: opt(str({ max: LIMITS.description })),
	preview: opt(str({ max: LIMITS.preview })),
});

/** One question. No options: a written answer. */
export const QuestionSpec = obj({
	question: str({ min: 1, max: LIMITS.question }),
	header: opt(str({ min: 1, max: LIMITS.header })),
	options: opt(arr(QuestionOption, { min: 2, max: LIMITS.options })),
	multiSelect: opt(bool()),
	/** Offer "Other", a written answer beside the options. On unless `false`. */
	allowOther: opt(bool()),
	/** A written answer's placeholder. */
	placeholder: opt(str({ max: LIMITS.label })),
});

/** One question's answer: the options picked (their labels), a written answer, a note. */
export const QuestionAnswer = obj({
	selected: arr(str({ min: 1, max: LIMITS.label }), { max: LIMITS.options }),
	other: opt(str({ max: LIMITS.text })),
	note: opt(str({ max: LIMITS.text })),
});

export type QuestionSpecValue = Static<typeof QuestionSpec>;
export type QuestionAnswerValue = Static<typeof QuestionAnswer>;

/** Labels the form uses itself: an option can't take them. */
const RESERVED = new Set(["other"]);

/** Checks a questionnaire past its schema: unique, unreserved labels. Throws `invalid` with the fix. */
export function checkQuestions(questions: readonly QuestionSpecValue[]): void {
	questions.forEach((q, i) => {
		const labels = (q.options ?? []).map((o) => o.label.trim().toLowerCase());
		if (new Set(labels).size !== labels.length)
			throw invalid("args", `question ${i + 1}: option labels must be unique`);
		const reserved = labels.find((l) => RESERVED.has(l));
		if (reserved !== undefined)
			throw invalid("args", `question ${i + 1}: "Other" is offered by the form itself (allowOther); drop that option`);
	});
}

/** One to four questions in one form. */
export const Questions = askPlugin.request("questions", {
	version: 2,
	// 1 had no `note`.
	migrate: { input: (value) => value as never, answer: (value) => value as never },
	input: obj({
		title: opt(str({ max: LIMITS.title })),
		questions: arr(QuestionSpec, { min: 1, max: LIMITS.questions }),
	}),
	answer: obj({
		answers: arr(QuestionAnswer, { min: 1, max: LIMITS.questions }),
		/** Written in the composer as the form was sent: about all of it. */
		note: opt(str({ max: LIMITS.text })),
	}),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("questionsTitle"),
	describe: ({ title, questions }) => title ?? questions.map((q) => q.question).join(" · "),
	waiting: "Waiting for a person to answer",
	validateAnswer: (input, answer) => {
		if (answer.answers.length !== input.questions.length)
			throw invalid("args", "one answer per question");
		answer.answers.forEach((a, i) => {
			const q = input.questions[i]!;
			const labels = new Set((q.options ?? []).map((o) => o.label));
			for (const picked of a.selected)
				if (!labels.has(picked)) throw invalid("args", `question ${i + 1}: "${picked}" is not one of its options`);
			if (!q.multiSelect && a.selected.length > 1) throw invalid("args", `question ${i + 1}: pick one`);
			const other = a.other?.trim() ?? "";
			if (other !== "" && q.options !== undefined && q.allowOther === false)
				throw invalid("args", `question ${i + 1}: no written answer here`);
			if (a.selected.length === 0 && other === "") throw invalid("args", `question ${i + 1}: unanswered`);
		});
	},
});

/** A yes or no. */
export const Confirm = askPlugin.request("confirm", {
	version: 2,
	// 1 had no `note`.
	migrate: { input: (value) => value as never, answer: (value) => value as never },
	input: obj({
		title: str({ min: 1, max: LIMITS.question }),
		message: opt(str({ max: LIMITS.text })),
	}),
	answer: obj({ allow: bool(), note: opt(str({ max: LIMITS.text })) }),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("confirmTitle"),
	describe: ({ title }) => title,
	waiting: "Waiting for a person to confirm",
});
