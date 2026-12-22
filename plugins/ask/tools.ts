// The agents' asking tools. Each raises a request from its own call (so its card shows under that call) and parks the
// call until a person settles it (`RequestSettled`): the call's result is the answer, as pi's `ctx.ui` prompts and
// rpiv's `ask_user_question` await theirs. A park keeps the request in its checkpoint, so a wake (the answer, a
// restart) reads it again instead of asking twice.

import {
	agentTool,
	type Context,
	arr,
	bool,
	described,
	type JsonValue,
	lit,
	obj,
	opt,
	PersonId,
	type RequestId,
	type RequestType,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { RequestSettled, type RequestSettledValue, raiseAsAgents } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	AskToolsKind,
	Confirm,
	checkQuestions,
	LIMITS,
	type QuestionAnswerValue,
	QuestionOption,
	QuestionSpec,
	type QuestionSpecValue,
	Questions,
} from "./contract.ts";

/** The namespace's one line in every request's `codemode` section. */
export const ASK_DESCRIPTION =
	"Ask the person things and wait for the answer: several questions in one form, a yes or no, a pick, a written answer.";

/** What every asking tool needs, on demand (`api("jalco__ask__tools")`). Under 400 characters. */
export const ASK_INSTRUCTIONS =
	"Each call waits until a person answers, then returns it; `skipped` means they chose to reply in the chat instead: " +
	"end your turn and read their message. Ask when a decision is theirs (taste, scope, trade-offs) rather than guess; " +
	"batch related questions into one `questions` call.";

const Why = opt(
	described(str({ max: 4000 }), "Context shown with the questions: why you are asking, what depends on the answer."),
);
const To = opt(described(arr(PersonId), "People in this session to ask. Omit to ask the session's people."));

/** How a request ended without an answer. */
const Unanswered = union([lit("skipped"), lit("expired"), lit("closed")]);

/** What the call last parked with: the request it raised. */
type Asked = { readonly request: RequestId };

/** The tools. */
export function askTools() {
	return [questionsTool(), confirmTool(), selectTool(), inputTool()];
}

// ---------------------------------------------------------------------------------------------------------------------

const QuestionsResult = union([
	obj({
		status: lit("answered"),
		answers: arr(
			obj({
				question: str(),
				header: opt(str()),
				selected: arr(str()),
				other: opt(str()),
				note: opt(str()),
			}),
		),
		note: opt(str()),
	}),
	obj({ status: Unanswered }),
]);

function questionsTool() {
	return defineTool({
		name: agentTool(AskToolsKind.name, "questions"),
		description:
			"Asks the person one to four questions in one form and waits for their answers. Each question has 2-6 " +
			"`options` (a short `label`, a `description` of what choosing it means, an optional markdown `preview` " +
			"shown beside it: code, a diagram, a mock) or none for a written answer; `multiSelect` for several picks. " +
			"The form adds an Other answer (unless `allowOther: false`) and a note per question. `header` is a short " +
			"tab label. Answers come back in question order: `selected` labels, `other` text, `note`; a `note` beside them is " +
			"about the whole form.",
		parameters: obj({
			title: opt(described(str({ max: LIMITS.title }), "A heading over the form.")),
			questions: described(arr(QuestionSpec, { min: 1, max: LIMITS.questions }), "The questions, in order."),
			why: Why,
			to: To,
		}),
		structuredOutputSchema: QuestionsResult,
		execute: async ({ title, questions, why, to }, api, context) => {
			checkQuestions(questions);
			const input = { ...(title === undefined ? {} : { title }), questions };
			return ask(Questions, input, why, to, api, context, (result) => ({
				status: "answered" as const,
				answers: readAnswers(questions, result),
				...noteOf(result),
			}));
		},
	});
}

// ---------------------------------------------------------------------------------------------------------------------

const ConfirmResult = union([obj({ status: lit("answered"), confirmed: bool(), note: opt(str()) }), obj({ status: Unanswered })]);

function confirmTool() {
	return defineTool({
		name: agentTool(AskToolsKind.name, "confirm"),
		description:
			"Asks the person a yes or no question and waits: `title` is the question (\"Delete the staging database?\"), " +
			"`message` the details. Answers `{ status: \"answered\", confirmed, note? }`: heed the note, it may qualify the yes or no.",
		parameters: obj({
			title: described(str({ min: 1, max: LIMITS.question }), "The question, answerable with yes or no."),
			message: opt(described(str({ max: LIMITS.text }), "What happens on yes, and anything else to weigh.")),
			why: Why,
			to: To,
		}),
		structuredOutputSchema: ConfirmResult,
		execute: async ({ title, message, why, to }, api, context) =>
			ask(Confirm, { title, ...(message === undefined ? {} : { message }) }, why, to, api, context, (result) => ({
				status: "answered" as const,
				confirmed: isAllow(result),
				...noteOf(result),
			})),
	});
}

// ---------------------------------------------------------------------------------------------------------------------

const SelectResult = union([
	obj({ status: lit("answered"), selected: arr(str()), other: opt(str()), note: opt(str()) }),
	obj({ status: Unanswered }),
]);

function selectTool() {
	return defineTool({
		name: agentTool(AskToolsKind.name, "select"),
		description:
			"Asks the person to pick from `options` (2-6: plain labels, or `{ label, description, preview }`) and waits. " +
			"`multiSelect` for several picks; `allowOther` to also offer a written answer (off by default). Answers " +
			"`{ status: \"answered\", selected, other?, note? }`. For several questions at once use `questions`.",
		parameters: obj({
			question: str({ min: 1, max: LIMITS.question }),
			options: arr(union([str({ min: 1, max: LIMITS.label }), QuestionOption]), {
				min: 2,
				max: LIMITS.options,
			}),
			multiSelect: opt(bool()),
			allowOther: opt(bool()),
			why: Why,
			to: To,
		}),
		structuredOutputSchema: SelectResult,
		execute: async ({ question, options, multiSelect, allowOther, why, to }, api, context) => {
			const spec: QuestionSpecValue = {
				question,
				options: options.map((o) => (typeof o === "string" ? { label: o } : o)),
				...(multiSelect === undefined ? {} : { multiSelect }),
				allowOther: allowOther ?? false,
			};
			checkQuestions([spec]);
			return ask(Questions, { questions: [spec] }, why, to, api, context, (result) => {
				const [a] = readAnswers([spec], result);
				return { status: "answered" as const, selected: a?.selected ?? [], ...extras(a), ...noteOf(result, a?.note) };
			});
		},
	});
}

// ---------------------------------------------------------------------------------------------------------------------

const InputResult = union([obj({ status: lit("answered"), text: str(), note: opt(str()) }), obj({ status: Unanswered })]);

function inputTool() {
	return defineTool({
		name: agentTool(AskToolsKind.name, "input"),
		description:
			"Asks the person for a written answer and waits (a name, a URL, a sentence of direction). Answers " +
			"`{ status: \"answered\", text, note? }`.",
		parameters: obj({
			question: str({ min: 1, max: LIMITS.question }),
			placeholder: opt(str({ max: LIMITS.label })),
			why: Why,
			to: To,
		}),
		structuredOutputSchema: InputResult,
		execute: async ({ question, placeholder, why, to }, api, context) => {
			const spec: QuestionSpecValue = { question, ...(placeholder === undefined ? {} : { placeholder }) };
			return ask(Questions, { questions: [spec] }, why, to, api, context, (result) => {
				const [a] = readAnswers([spec], result);
				return { status: "answered" as const, text: a?.other ?? "", ...noteOf(result, a?.note) };
			});
		},
	});
}

// ---------------------------------------------------------------------------------------------------------------------

/** What `ask` uses of the call's api: its checkpoint and its signals. */
type ParkApi = {
	readonly checkpoint: JsonValue | undefined;
	readSignal(
		token: typeof RequestSettled,
		key: string,
		context: Context,
	): Promise<{ readonly kind: "value"; readonly value: RequestSettledValue } | { readonly kind: "expired" } | undefined>;
};

/**
 * Raises `Type` with `input` from this call and parks until it settles; then answers `done(result)` for a resolved
 * request, or how it ended.
 */
async function ask<I, A, R extends JsonValue>(
	Type: RequestType<I, A>,
	input: I & JsonValue,
	why: string | undefined,
	to: readonly string[] | undefined,
	api: ParkApi,
	context: Context,
	done: (result: JsonValue | undefined) => R,
) {
	const asked = readAsked(api.checkpoint);
	if (asked !== undefined) {
		const settled = await api.readSignal(RequestSettled, asked.request, context);
		if (settled?.kind === "value") return finish(settled.value, done);
		return park(asked);
	}
	const receipt = await raiseAsAgents(
		Type,
		{ input, why: why ?? "", ...(to === undefined ? {} : { to: [...to] as never }) },
		context,
	);
	const raised: Asked = { request: receipt.request };
	if (receipt.status === "open" || receipt.status === "resolved") return park(raised);
	return answered({ status: unanswered(receipt.status) });
}

function park(asked: Asked) {
	return { kind: "sleep" as const, checkpoint: asked, signals: [RequestSettled.key(asked.request)] };
}

function finish<R extends JsonValue>({ status, result }: RequestSettledValue, done: (result: JsonValue | undefined) => R) {
	if (status === "resolved") return answered(done(result));
	return answered({ status: unanswered(status) });
}

function unanswered(status: string): "skipped" | "expired" | "closed" {
	if (status === "declined") return "skipped";
	if (status === "expired") return "expired";
	return "closed";
}

function readAsked(checkpoint: JsonValue | undefined): Asked | undefined {
	if (typeof checkpoint !== "object" || checkpoint === null || Array.isArray(checkpoint)) return undefined;
	const request = checkpoint.request;
	return typeof request === "string" ? { request: request as RequestId } : undefined;
}

/** The answers of a resolved `Questions` (its result is the answer), each with its question, in order. */
function readAnswers(questions: readonly QuestionSpecValue[], result: JsonValue | undefined) {
	const answers = answersOf(result);
	return questions.map((q, i) => {
		const a = answers[i];
		return {
			question: q.question,
			...(q.header === undefined ? {} : { header: q.header }),
			selected: a?.selected ?? [],
			...extras(a),
		};
	});
}

function extras(a: QuestionAnswerValue | undefined) {
	const other = a?.other?.trim();
	const note = a?.note?.trim();
	return { ...(other ? { other } : {}), ...(note ? { note } : {}) };
}

/** The note on the whole form, after `own`, its only question's, where both were written. */
function noteOf(result: JsonValue | undefined, own?: string) {
	const whole = typeof result === "object" && result !== null && !Array.isArray(result) ? result.note : undefined;
	const note = [own, typeof whole === "string" ? whole : undefined].flatMap((each) => each?.trim() || []).join("\n\n");
	return { ...(note ? { note } : {}) };
}

function answersOf(result: JsonValue | undefined): QuestionAnswerValue[] {
	if (typeof result !== "object" || result === null || Array.isArray(result)) return [];
	const answers = result.answers;
	return Array.isArray(answers) ? (answers as QuestionAnswerValue[]) : [];
}

/** Whether a resolved `Confirm`'s result is a yes. */
function isAllow(result: JsonValue | undefined): boolean {
	return typeof result === "object" && result !== null && !Array.isArray(result) && result.allow === true;
}
