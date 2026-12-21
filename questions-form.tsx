// The Questions form: one panel per question (tabs when there are several, and a Review tab before Submit), each with
// its options (radios, or checkboxes for a multi-select), a description under each, the preview of the option in focus
// beside them, an Other answer and a note. The same form draws the transcript's card (compact) and the answering sheet.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import {
	Button,
	Checkbox,
	Radio,
	SelectionControlAndLabel,
	Stack,
	Tabs,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDockSlot } from "./dock.tsx";
import type { QuestionAnswerValue, QuestionSpecValue, Questions } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./questions-form.module.css";

type Input = Static<typeof Questions.input>;
type Answer = Static<typeof Questions.answer>;
type Props = RequestFormProps<Input, Answer>;

/** The tab of the review, after the questions'. */
const REVIEW = "review";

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
					<section className={styles.docked} aria-label={t("questionsTitle")}>
						<QuestionsBody {...props} compact={false} />
					</section>,
					slot,
				)}
			</>
		);
	return (
		<>
			<span ref={anchor} hidden />
			<QuestionsBody {...props} />
		</>
	);
}

function QuestionsBody(props: Props) {
	const { input, why, compact, status, mine, canAnswer, refreshing, draft, setDraft, answer, decline, pending, failed } =
		props;
	const { t } = useMessages(messages);
	const questions = input.questions;
	const many = questions.length > 1;
	const [tab, setTab] = useState<string>("0");

	if (status !== "open" && !refreshing) {
		if (status === "resolved" && mine) return <Summary input={input} answer={mine} />;
		return null;
	}
	if (!canAnswer && !refreshing) return null;

	const answers = answersOf(input, draft);
	const change = (i: number, next: QuestionAnswerValue) =>
		setDraft({ answers: answers.map((a, j) => (j === i ? next : a)) });
	const done = questions.every((q, i) => isAnswered(q, answers[i]!));
	const disabled = pending || !canAnswer;
	const submit = () => {
		if (done && !disabled) void answer(cleaned(answers));
	};
	const index = Number(tab);
	const onReview = tab === REVIEW;
	const nextTab = () => setTab(index + 1 < questions.length ? String(index + 1) : REVIEW);

	const footer = (
		<div className={styles.footer}>
			<Button hierarchy="tertiary" density="compact" disabled={disabled} onClick={() => void decline()} title={t("skipHint")}>
				{t("skip")}
			</Button>
			<span className={styles.grow} />
			{failed && <Text className={styles.error}>{t("failed")}</Text>}
			{many && !onReview && (
				<Button hierarchy="secondary" density="compact" disabled={disabled} onClick={nextTab}>
					{index + 1 < questions.length ? t("next") : t("review")}
				</Button>
			)}
			{(!many || onReview) && (
				<Button density="compact" disabled={!done || disabled} pending={pending} onClick={submit}>
					{pending ? t("submitting") : t("submit")}
				</Button>
			)}
		</div>
	);

	return (
		<Stack align="stretch" gap={compact ? "small" : "medium"} className={styles.form}>
			{input.title && <Text className={styles.title}>{input.title}</Text>}
			{why && !compact && <Text className={styles.why}>{why}</Text>}
			{many ? (
				<Tabs.Root value={tab} onValueChange={(value) => setTab(String(value))}>
					<Tabs.List className={styles.tabs}>
						{questions.map((q, i) => (
							<Tabs.Tab key={q.question} value={String(i)} className={styles.tab}>
								<span className={styles.dot} data-answered={isAnswered(q, answers[i]!) || undefined} />
								{q.header ?? `Q${i + 1}`}
							</Tabs.Tab>
						))}
						<Tabs.Tab value={REVIEW} className={styles.tab}>
							{t("review")}
						</Tabs.Tab>
						<Tabs.Indicator />
					</Tabs.List>
					{questions.map((q, i) => (
						<Tabs.Panel key={q.question} value={String(i)} className={styles.panel}>
							<QuestionPanel
								question={q}
								answer={answers[i]!}
								onChange={(next) => change(i, next)}
								disabled={disabled}
								compact={compact}
							/>
						</Tabs.Panel>
					))}
					<Tabs.Panel value={REVIEW} className={styles.panel}>
						<Review input={input} answers={answers} onPick={(i) => setTab(String(i))} />
					</Tabs.Panel>
				</Tabs.Root>
			) : (
				<QuestionPanel
					question={questions[0]!}
					answer={answers[0]!}
					onChange={(next) => change(0, next)}
					disabled={disabled}
					compact={compact}
				/>
			)}
			{footer}
		</Stack>
	);
}

/** One question: its options (or a written answer), the preview of the option in focus, Other and a note. */
function QuestionPanel({
	question: q,
	answer: a,
	onChange,
	disabled,
	compact,
}: {
	readonly question: QuestionSpecValue;
	readonly answer: QuestionAnswerValue;
	readonly onChange: (next: QuestionAnswerValue) => void;
	readonly disabled: boolean;
	readonly compact: boolean;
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

	const optionRow = (label: string, description: string | undefined, control: ReactNode) => (
		<SelectionControlAndLabel
			key={label}
			control={control}
			className={styles.option}
			onMouseEnter={() => setFocus(label)}
			onFocus={() => setFocus(label)}
		>
			<span className={styles.optionText}>
				<span className={styles.optionLabel}>{label}</span>
				{description && <span className={styles.optionDescription}>{description}</span>}
			</span>
		</SelectionControlAndLabel>
	);

	let choices: ReactNode = null;
	if (options !== undefined && q.multiSelect) {
		const value = [...a.selected, ...(otherOn ? [OTHER] : [])];
		choices = (
			<Checkbox.Group
				value={value}
				disabled={disabled}
				onValueChange={(next: string[]) => {
					const on = next.includes(OTHER);
					setOtherOn(on);
					set({ selected: next.filter((v) => v !== OTHER), ...(on ? {} : { other: "" }) });
				}}
				className={styles.options}
			>
				{options.map((o) =>
					optionRow(o.label, o.description, <Checkbox.Root value={o.label}><Checkbox.Indicator /></Checkbox.Root>),
				)}
				{offersOther && optionRow(t("other"), undefined, <Checkbox.Root value={OTHER}><Checkbox.Indicator /></Checkbox.Root>)}
			</Checkbox.Group>
		);
	} else if (options !== undefined) {
		const value = otherOn ? OTHER : (a.selected[0] ?? null);
		choices = (
			<Radio.Group
				value={value}
				disabled={disabled}
				onValueChange={(next: unknown) => {
					if (next === OTHER) {
						setOtherOn(true);
						set({ selected: [] });
					} else {
						setOtherOn(false);
						setFocus(String(next));
						set({ selected: [String(next)], other: "" });
					}
				}}
				className={styles.options}
			>
				{options.map((o) =>
					optionRow(o.label, o.description, <Radio.Root value={o.label}><Radio.Indicator /></Radio.Root>),
				)}
				{offersOther && optionRow(t("other"), undefined, <Radio.Root value={OTHER}><Radio.Indicator /></Radio.Root>)}
			</Radio.Group>
		);
	}

	const written = options === undefined || otherOn;
	return (
		<Stack align="stretch" gap="small">
			<Text className={styles.question}>{q.question}</Text>
			{options !== undefined && <Text className={styles.hint}>{q.multiSelect ? t("pickMany") : t("pickOne")}</Text>}
			<div className={styles.body} data-previews={(hasPreviews && !compact) || undefined}>
				<Stack align="stretch" gap="small">
					{choices}
					{written && (
						<TextArea
							aria-label={q.question}
							placeholder={q.placeholder ?? (options === undefined ? t("writePlaceholder") : t("otherPlaceholder"))}
							disabled={disabled}
							rows={compact ? 2 : 3}
							value={a.other ?? ""}
							onValueChange={(other: string) => set({ other })}
						/>
					)}
				</Stack>
				{hasPreviews && (
					<div className={styles.preview} aria-label={t("preview")}>
						{previewOf ? <Markdown text={previewOf} /> : null}
					</div>
				)}
			</div>
			{noteOn ? (
				<TextArea
					aria-label={t("note")}
					placeholder={t("notePlaceholder")}
					disabled={disabled}
					rows={2}
					value={a.note ?? ""}
					onValueChange={(note: string) => set({ note })}
				/>
			) : (
				<button type="button" className={styles.link} disabled={disabled} onClick={() => setNoteOn(true)}>
					{t("addNote")}
				</button>
			)}
		</Stack>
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
		<Stack align="stretch" gap="small">
			{input.questions.map((q, i) => (
				<button key={q.question} type="button" className={styles.reviewRow} onClick={() => onPick(i)}>
					<span className={styles.reviewQuestion}>{q.question}</span>
					<AnswerText question={q} answer={answers[i]!} />
				</button>
			))}
			{!done && <Text className={styles.hint}>{t("answerAll")}</Text>}
		</Stack>
	);
}

function AnswerText({ question: q, answer: a }: { readonly question: QuestionSpecValue; readonly answer: QuestionAnswerValue }) {
	const { t } = useMessages(messages);
	const parts = [...a.selected, ...(a.other?.trim() ? [a.other.trim()] : [])];
	return (
		<span className={styles.reviewAnswer} data-missing={!isAnswered(q, a) || undefined}>
			{parts.length > 0 ? parts.join(", ") : t("unanswered")}
			{a.note?.trim() ? <span className={styles.reviewNote}> — {a.note.trim()}</span> : null}
		</span>
	);
}

/** A settled form, for the person who answered it: their answers. */
function Summary({ input, answer }: { readonly input: Input; readonly answer: Answer }) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" gap="xxSmall" className={styles.summary}>
			<Text className={styles.hint}>{t("yourAnswers")}</Text>
			{input.questions.map((q, i) => (
				<div key={q.question} className={styles.reviewRow} data-static>
					<span className={styles.reviewQuestion}>{q.header ?? q.question}</span>
					<AnswerText question={q} answer={answer.answers[i] ?? { selected: [] }} />
				</div>
			))}
		</Stack>
	);
}
