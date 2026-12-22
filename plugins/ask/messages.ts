// The ask plugin's texts people read: the tools kind's Settings, the request cards, the questions form.

import { askPlugin } from "./plugin.ts";

export const messages = askPlugin.messages({
	en: {
		kindTitle: "Ask",
		toolsNote: "Agents can stop and ask you things: a few questions at once, a yes or no, a pick from a list, or a written answer.",
		toolsHidden: "Disabled here: agents here and below can't ask with these tools.",
		toolQuestions: "Ask several questions in one form",
		toolConfirm: "Ask for a yes or no",
		toolSelect: "Ask to pick from a list",
		toolInput: "Ask for a written answer",
		questionsTitle: "Questions",
		confirmTitle: "Confirm",
		other: "Other",
		otherPlaceholder: "Type your own answer",
		writePlaceholder: "Type your answer",
		addNote: "Add a note",
		note: "Note",
		notePlaceholder: "Anything the agent should know about this answer",
		next: "Next",
		back: "Back",
		review: "Review",
		submit: "Submit",
		submitting: "Submitting…",
		skip: "Skip",
		skipHint: "Skip and reply in the chat instead",
		unanswered: "Not answered yet",
		answerAll: "Answer every question to submit",
		failed: "Couldn't send your answer. Try again.",
		yourAnswers: "Your answers",
		pickMany: "Pick any",
		pickOne: "Pick one",
		preview: "Preview",
		addToChat: "Add to chat",
		answerBelow: "Waiting for your answer, above the composer ↓",
	},
});
