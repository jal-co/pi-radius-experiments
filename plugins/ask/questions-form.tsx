// The Questions form: one panel per question (tabs when there are several, and a Review tab before Submit), each with
// its options (radios, or checkboxes for a multi-select), a description under each, the preview of the option in focus
// beside them, an Other answer and a note. The same form draws the transcript's card (compact) and the answering sheet.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDockSlot } from "./dock.tsx";
import type { QuestionAnswerValue, QuestionSpecValue, Questions } from "./contract.ts";
import { messages } from "./messages.ts";
import {
	Button, Checkbox, cn, Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle, RadioGroup, RadioGroupItem, Spinner, Tabs,
	TabsContent, TabsList, TabsTrigger, Textarea,
} from "./kit/kit.js";
import styles from "./questions-form.module.css";

type Input = Static<typeof Questions.input>;
type Answer = Static<typeof Questions.answer>;
type Props = RequestFormProps<Input, Answer>;

/** The tab of the review, after the questions'. */
const REVIEW = "review";

/** An open form's answers and tab, by request, until it is sent: the page draws the form anew when its layout changes (a
 * foldable opened, a window narrowed), and the request's own draft doesn't come along. */
const KEPT = new Map<string, { readonly draft?: Answer; readonly tab?: string }>();

/** Every question's answer: the draft's, or none yet. */
function answersOf(input: Input, draft: Answer | undefined): QuestionAnswerValue[] {
	return input.questions.map((_, i) => draft?.answers[i] ?? { selected: [] });
}

/** Whether question `q` has an answer in `a`. */
function isAnswered(q: QuestionSpecValue, a: QuestionAnswerValue): boolean {
	void q;
	return a.selected.length > 0 || (a.other?.trim() ?? "") !== "";
}

/** The answer as it is sent: blank texts dropped. */
function cleaned(answers: readonly QuestionAnswerValue[]): Answer {
	return {
		answers: answers.map((a) => ({
			selected: a.selected,
			...(a.other?.trim() ? { other: a.other.trim() } : {}),
			...(a.note?.trim() ? { note: a.note.trim() } : {}),
		})),
	};
}

/**
 * The form. As the transcript's card while it waits for this person's answer, it stands in the conversation's dock,
 * above the composer (`AskDock`), and the card says so; elsewhere (the Inbox, the sheet, once settled) in place.
 */
export function QuestionsForm(props: Props) {
	const { t } = useMessages(messages);
	const anchor = useRef<HTMLSpanElement>(null);
	const live = props.compact && props.status === "open" && props.canAnswer;
	const slot = useDockSlot(anchor, live);
	if (live && slot)
		return (
			<>
				<span ref={anchor} className={styles.away}>
					{t("answerBelow")}
				</span>
				{createPortal(
					<section className={styles.docked} aria-label={t("questionsTitle")} data-ui="ask">
						<QuestionsBody {...props} compact={false} docked />
					</section>,
					slot,
				)}
			</>
		);
	return (
		<>
			<span ref={anchor} hidden />
			<div data-ui="ask">
				<QuestionsBody {...props} />
			</div>
		</>
	);
}

/** `docked`: with no request's words above it, which elsewhere say its title, its reason or its only question. */
function QuestionsBody(props: Props & { readonly docked?: true }) {
	const { request, input, why, compact, status, mine, canAnswer, refreshing, setDraft, answer, decline, pending, failed } =
		props;
	const draft = props.draft ?? KEPT.get(request)?.draft;
	const { t } = useMessages(messages);
	const questions = input.questions;
	const many = questions.length > 1;
	const [tab, showTab] = useState<string>(() => KEPT.get(request)?.tab ?? "0");
	const setTab = (next: string) => {
		KEPT.set(request, { ...KEPT.get(request), tab: next });
		showTab(next);
	};

	if (status !== "open" && !refreshing) {
		KEPT.delete(request);
		if (status === "resolved" && mine) return <Summary input={input} answer={mine} />;
		return null;
	}
	if (!canAnswer && !refreshing) return null;

	const answers = answersOf(input, draft);
	const change = (i: number, next: QuestionAnswerValue) => {
		const all: Answer = { answers: answers.map((a, j) => (j === i ? next : a)) };
		KEPT.set(request, { ...KEPT.get(request), draft: all });
		setDraft(all);
	};
	const done = questions.every((q, i) => isAnswered(q, answers[i]!));
	const disabled = pending || !canAnswer;
	const submit = () => {
		if (done && !disabled) void answer(cleaned(answers));
	};
	const index = Number(tab);
	const onReview = tab === REVIEW;
	const nextTab = () => setTab(index + 1 < questions.length ? String(index + 1) : REVIEW);

	return (
		<div className={cn("flex min-w-0 flex-col font-sans text-sm text-foreground", compact ? "gap-3" : "gap-4")}>
			{props.docked && (input.title || why) && (
				<div className="flex flex-col gap-1">
					{input.title && <p className="font-medium">{input.title}</p>}
					{why && <p className="whitespace-pre-wrap text-muted-foreground">{why}</p>}
				</div>
			)}
			{many ? (
				<Tabs value={tab} onValueChange={(value: string) => setTab(value)} className="gap-4">
					<div className="overflow-x-auto [scrollbar-width:none]">
						<TabsList>
							{questions.map((q, i) => (
								<TabsTrigger key={q.question} value={String(i)} className="px-3">
									<span aria-hidden className={cn("size-1.5 rounded-full transition-colors", isAnswered(q, answers[i]!) ? "bg-info" : "bg-muted-foreground/40")} />
									{q.header ?? `Q${i + 1}`}
								</TabsTrigger>
							))}
							<TabsTrigger value={REVIEW} className="px-3">{t("review")}</TabsTrigger>
						</TabsList>
					</div>
					{questions.map((q, i) => (
						<TabsContent key={q.question} value={String(i)}>
							<QuestionPanel
								question={q}
								answer={answers[i]!}
								onChange={(next) => change(i, next)}
								disabled={disabled}
								compact={compact}
							/>
						</TabsContent>
					))}
					<TabsContent value={REVIEW}>
						<Review input={input} answers={answers} onPick={(i) => setTab(String(i))} />
					</TabsContent>
				</Tabs>
			) : (
				<QuestionPanel
					question={questions[0]!}
					answer={answers[0]!}
					onChange={(next) => change(0, next)}
					disabled={disabled}
					compact={compact}
					asked={props.docked !== true && input.title === undefined}
				/>
			)}
			{failed && <FieldError>{t("failed")}</FieldError>}
			<div className="flex items-center justify-between gap-2">
				<Button variant="ghost" className="text-muted-foreground" disabled={disabled} onClick={() => void decline()} title={t("skipHint")}>
					{t("skip")}
				</Button>
				{many && !onReview ? (
					<Button variant="secondary" disabled={disabled} onClick={nextTab}>
						{index + 1 < questions.length ? t("next") : t("review")}
					</Button>
				) : (
					<Button disabled={!done || disabled} onClick={submit}>
						{pending && <Spinner data-icon="inline-start" />}
						{pending ? t("submitting") : t("submit")}
					</Button>
				)}
			</div>
		</div>
	);
}

/** One question: its options (or a written answer), the preview of the option in focus, Other and a note. */
function QuestionPanel({
	question: q,
	answer: a,
	onChange,
	disabled,
	compact,
	asked = false,
}: {
	readonly question: QuestionSpecValue;
	readonly answer: QuestionAnswerValue;
	readonly onChange: (next: QuestionAnswerValue) => void;
	readonly disabled: boolean;
	readonly compact: boolean;
	/** Its words are said above the form already. */
	readonly asked?: boolean;
}) {
	const { t } = useMessages(messages);
	const options = q.options;
	const offersOther = options !== undefined && q.allowOther !== false;
	const [otherOn, setOtherOn] = useState(() => (a.other?.trim() ?? "") !== "");
	const [noteOn, setNoteOn] = useState(() => (a.note?.trim() ?? "") !== "");
	const [focus, setFocus] = useState<string | undefined>(() => a.selected[0] ?? options?.[0]?.label);
	const previewOf = options?.find((o) => o.label === focus)?.preview;
	const hasPreviews = options?.some((o) => o.preview) ?? false;

	const set = (next: Partial<QuestionAnswerValue>) => onChange({ ...a, ...next });
	const OTHER = "\u0000other";

	const id = useId();

	const optionRow = (value: string, at: number, description: string | undefined, control: ReactNode) => (
		<FieldLabel
			key={value}
			htmlFor={`${id}-${at}`}
			onMouseEnter={() => setFocus(value)}
			onFocus={() => setFocus(value)}
			className="cursor-pointer has-disabled:cursor-default"
		>
			<Field orientation="horizontal">
				{control}
				<FieldContent className="min-w-0">
					<FieldTitle className="wrap-anywhere">{value === OTHER ? t("other") : value}</FieldTitle>
					{description && <FieldDescription className="wrap-anywhere">{description}</FieldDescription>}
				</FieldContent>
			</Field>
		</FieldLabel>
	);
	const all = [...(options ?? []), ...(offersOther ? [{ label: OTHER, description: undefined }] : [])];

	let choices: ReactNode = null;
	if (options !== undefined && q.multiSelect) {
		choices = (
			<div role="group" aria-labelledby={`${id}-question`} className="grid gap-2">
				{all.map((o, at) =>
					optionRow(
						o.label,
						at,
						o.description,
						<Checkbox
							id={`${id}-${at}`}
							disabled={disabled}
							checked={o.label === OTHER ? otherOn : a.selected.includes(o.label)}
							onCheckedChange={(on: boolean | "indeterminate") => {
								if (o.label === OTHER) {
									setOtherOn(on === true);
									if (on !== true) set({ other: "" });
								} else set({ selected: options.map((each) => each.label).filter((each) => (each === o.label ? on === true : a.selected.includes(each))) });
							}}
						/>,
					),
				)}
			</div>
		);
	} else if (options !== undefined) {
		choices = (
			<RadioGroup
				aria-labelledby={`${id}-question`}
				value={otherOn ? OTHER : (a.selected[0] ?? "")}
				disabled={disabled}
				onValueChange={(next: string) => {
					if (next === OTHER) {
						setOtherOn(true);
						set({ selected: [] });
					} else {
						setOtherOn(false);
						setFocus(next);
						set({ selected: [next], other: "" });
					}
				}}
			>
				{all.map((o, at) => optionRow(o.label, at, o.description, <RadioGroupItem id={`${id}-${at}`} value={o.label} />))}
			</RadioGroup>
		);
	}

	const written = options === undefined || otherOn;
	return (
		<div className="@container flex flex-col gap-3">
			<div className="flex flex-col gap-1">
				<p id={`${id}-question`} className={cn("font-medium text-pretty wrap-anywhere", asked && "sr-only")}>{q.question}</p>
				{options !== undefined && <p className="text-xs text-muted-foreground">{q.multiSelect ? t("pickMany") : t("pickOne")}</p>}
			</div>
			<div className={cn("grid items-start gap-3", hasPreviews && !compact && "@xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
				<div className="flex min-w-0 flex-col gap-2">
					{choices}
					{written && (
						<Textarea
							aria-label={q.question}
							placeholder={q.placeholder ?? (options === undefined ? t("writePlaceholder") : t("otherPlaceholder"))}
							disabled={disabled}
							value={a.other ?? ""}
							onChange={(event) => set({ other: event.target.value })}
						/>
					)}
				</div>
				{hasPreviews && (
					<div className={cn(styles.preview, "min-w-0 overflow-auto rounded-lg border bg-background p-3 text-xs")} aria-label={t("preview")}>
						{previewOf ? <Markdown text={previewOf} /> : null}
					</div>
				)}
			</div>
			{noteOn ? (
				<Textarea
					aria-label={t("note")}
					placeholder={t("notePlaceholder")}
					disabled={disabled}
					value={a.note ?? ""}
					onChange={(event) => set({ note: event.target.value })}
				/>
			) : (
				<Button variant="ghost" size="sm" className="self-start text-muted-foreground" disabled={disabled} onClick={() => setNoteOn(true)}>
					{t("addNote")}
				</Button>
			)}
		</div>
	);
}

/** The Review tab: every question with its answer so far; a press goes back to it. */
function Review({
	input,
	answers,
	onPick,
}: {
	readonly input: Input;
	readonly answers: readonly QuestionAnswerValue[];
	readonly onPick: (i: number) => void;
}) {
	const { t } = useMessages(messages);
	const done = input.questions.every((q, i) => isAnswered(q, answers[i]!));
	return (
		<div className="flex flex-col gap-1">
			{input.questions.map((q, i) => (
				<Button key={q.question} variant="ghost" className="h-auto w-full flex-col items-start gap-0.5 px-2.5 py-2 text-left font-normal whitespace-normal" onClick={() => onPick(i)}>
					<span className="text-xs text-muted-foreground wrap-anywhere">{q.question}</span>
					<AnswerText question={q} answer={answers[i]!} />
				</Button>
			))}
			{!done && <p className="px-2.5 text-xs text-muted-foreground">{t("answerAll")}</p>}
		</div>
	);
}

function AnswerText({ question: q, answer: a }: { readonly question: QuestionSpecValue; readonly answer: QuestionAnswerValue }) {
	const { t } = useMessages(messages);
	const parts = [...a.selected, ...(a.other?.trim() ? [a.other.trim()] : [])];
	return (
		<span className={cn("wrap-anywhere", !isAnswered(q, a) && "text-warning")}>
			{parts.length > 0 ? parts.join(", ") : t("unanswered")}
			{a.note?.trim() ? <span className="text-muted-foreground"> · {a.note.trim()}</span> : null}
		</span>
	);
}

/** A settled form, for the person who answered it: their answers. */
function Summary({ input, answer }: { readonly input: Input; readonly answer: Answer }) {
	const { t } = useMessages(messages);
	return (
		<div className="flex flex-col gap-2 pt-1 font-sans text-sm text-foreground">
			<p className="text-xs text-muted-foreground">{t("yourAnswers")}</p>
			{input.questions.map((q, i) => (
				<div key={q.question} className="flex flex-col gap-0.5">
					<span className="text-xs text-muted-foreground wrap-anywhere">{q.header ?? q.question}</span>
					<AnswerText question={q} answer={answer.answers[i] ?? { selected: [] }} />
				</div>
			))}
		</div>
	);
}
