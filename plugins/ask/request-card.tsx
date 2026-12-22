// What an agent asks, wherever it shows: its card in the chat, its full form in a dialog, and the same form in the Inbox
// (`RequestCard`, `RequestSheet`). The form in it is the asking plugin's; Pi Roam's plain question has one here.
import { checkValue, NO_TIME, Question, type RequestView, type Static } from "@earendil-works/pi-roam/v1";
import { type RequestCard, type RequestFormProps, type RequestSheet, useMessages, useMessageText, useNames, useRequest, useSheet, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { AskElevation, AskRole, ElevationAnswer } from "@earendil-works/pi-roam/v1/web/kit";
import { type ComponentProps, type ReactElement, type ReactNode, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Confirm } from "./contract.ts";
import { useDockSlot } from "./dock.tsx";
import { goDown } from "./docked.tsx";
import styles from "./docked.module.css";
import {
	Badge,
	Button,
	CheckIcon,
	cn,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	ErrorLine,
	Field,
	FieldLabel,
	RadioGroup,
	RadioGroupItem,
	Spinner,
	Textarea,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

type State = ReturnType<typeof useRequest>;
type Status = "open" | "answered" | "declined" | "expired" | "closed" | "settled" | "readOnly";
const WORDS = { open: "statusOpen", answered: "statusAnswered", declined: "statusDeclined", expired: "statusExpired", closed: "statusClosed", settled: "statusSettled", readOnly: "statusReadOnly" } as const;

/** Where a request stands for its reader; while a reread is on its way, as last read. */
function statusOf({ view, shown, canAnswer }: State): Status {
	const outcome = shown?.outcome?.kind;
	if (outcome === "expired" || outcome === "closed" || outcome === "declined") return outcome;
	if (shown?.youDeclined) return "declined";
	if (shown?.youAnswered) return "answered";
	if (outcome === "resolved") return "settled";
	return canAnswer || (view === undefined && shown?.canAnswer === true) ? "open" : "readOnly";
}

/** Where it was asked, without the root every place is below. */
const placeOf = (view: RequestView) => view.place.replace(/^Root › /, "");

function StatusBadge({ status }: { readonly status: Status }) {
	const { t } = useMessages(messages);
	const good = status === "answered" || status === "settled";
	return (
		<Badge className={cn("font-normal text-muted-foreground", status === "open" && "bg-warning/12 text-warning", good && "bg-success/12 text-success")} variant="secondary">
			{good ? <CheckIcon /> : null}
			{t(WORDS[status])}
		</Badge>
	);
}

export function AskRequestCard({ request, at }: ComponentProps<typeof RequestCard>) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const state = useRequest(request, { at });
	const sheet = useSheet();
	const { icon: Icon, title } = state;
	const view = state.shown?.available ? state.shown : undefined;
	const reply = view?.youDeclined ? "declined" : view?.youAnswered ? "answered" : undefined;
	const before = useRef<typeof reply>(undefined);
	const open = () => {
		before.current = reply;
		sheet.open("request");
	};
	// Answered in the dialog: done there. It may stay open for others.
	useLayoutEffect(() => {
		if (sheet.isOpen("request") && reply && reply !== before.current) sheet.close();
	}, [sheet, reply]);
	const label = title === undefined ? t("request") : typeof title === "string" ? title : text(title);
	const elsewhere = view && view.workspace !== at.session ? placeOf(view) : undefined;
	return (
		<div className="contents" data-ui="ask">
			<div className="flex w-full min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 font-sans text-sm text-card-foreground" data-request-card={view ? statusOf(state) : "hidden"} data-reveal-border="">
				<div className="flex min-w-0 items-center gap-2 text-muted-foreground">
					{view && Icon ? <span aria-hidden className="flex [&_svg]:size-4"><Icon /></span> : null}
					<span className="min-w-0 flex-1 truncate">{view ? [label, elsewhere].filter(Boolean).join(" · ") : t("asked")}</span>
					{view ? <StatusBadge status={statusOf(state)} /> : null}
				</div>
				{view ? <Summary state={state} title={(words) => <h3 className={TITLE}>{words}</h3>} view={view} /> : null}
				<Form docks={{ label, title: view ? state.renderDescription(view) : label }} onOpen={open} state={state} />
				<Dialog onOpenChange={(next: boolean) => next || sheet.close()} open={sheet.isOpen("request")}>
					<DialogContent
						className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto font-sans sm:max-w-xl"
						onOpenAutoFocus={(event: Event) => {
							event.preventDefault();
							const dialog = event.currentTarget as HTMLElement;
							(dialog.querySelector<HTMLElement>("[data-request-form] :is(input, textarea):not([type=radio], [type=checkbox])") ?? dialog).focus();
						}}
					>
						<DialogHeader>
							<DialogDescription className="pr-8 text-xs">{[label, view?.asker].filter(Boolean).join(" · ")}</DialogDescription>
							{view ? <Summary state={state} title={(words) => <DialogTitle className={TITLE}>{words}</DialogTitle>} view={view} /> : <DialogTitle>{label}</DialogTitle>}
						</DialogHeader>
						<Form state={state} />
					</DialogContent>
				</Dialog>
			</div>
		</div>
	);
}

const TITLE = "text-base leading-snug font-medium text-pretty wrap-anywhere";

/** The full request, in the Inbox and on Command's board: its words, how it stands, its form. */
export function AskRequestSheet({ state, requester, navigation }: ComponentProps<typeof RequestSheet>) {
	const { t } = useMessages(messages);
	const { shown } = state;
	const status = statusOf(state);
	return (
		<div className="contents" data-ui="ask">
			<div className="flex min-w-0 flex-col gap-4 font-sans text-sm text-foreground">
				{shown === undefined ? (
					state.failed || state.unavailable ? <p className="text-muted-foreground">{t("gone")}</p> : <Spinner className="size-4 text-muted-foreground" />
				) : (
					<header className="flex flex-col gap-3">
						<div data-guest-of="ask">{requester ?? <span className="text-xs text-muted-foreground">{shown.asker}</span>}</div>
						<Summary state={state} title={(words) => <h2 className={TITLE}>{words}</h2>} view={shown} />
						{status === "open" ? null : <div><StatusBadge status={status} /></div>}
						{navigation ? <div data-guest-of="ask">{navigation}</div> : null}
					</header>
				)}
				{shown?.available && !state.supported ? <p>{t("unsupported")}</p> : null}
				<Form state={state} />
			</div>
		</div>
	);
}

/** What is asked and why; whom an access goes to and where, from what the reader may know now; how it was settled. */
function Summary({ state, view, title }: { readonly state: State; readonly view: RequestView; readonly title: (words: ReactNode) => ReactNode }) {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			{title(state.renderDescription(view))}
			{view.why ? <p className="text-pretty whitespace-pre-wrap wrap-anywhere text-muted-foreground">{view.why}</p> : null}
			{view.available && (view.type === AskRole.name || view.type === AskElevation.name) ? <Access view={view} /> : null}
			<Settled state={state} view={view} />
		</div>
	);
}

/** An access asked for: who would get it. The session's agent only by the name the reader may see. */
function Access({ view }: { readonly view: RequestView }) {
	const { t } = useMessages(messages);
	const hidden = view.asker === "Agent";
	const elevation = view.type === AskElevation.name;
	const resolved = view.outcome?.kind === "resolved" ? view.outcome : undefined;
	const by = view.answers?.find(({ answer }) => answer !== null)?.name ?? "";
	return (
		<>
			<p className="wrap-anywhere" data-role-request-beneficiary="">
				{elevation ? t("asksAdmin", hidden ? t("hiddenAgent") : view.asker, placeOf(view)) : t("roleFor", hidden ? t("hiddenAgent") : view.asker)}
			</p>
			{view.outcome === null ? <p className="text-xs text-muted-foreground">{t("whoAnswers")}</p> : null}
			{resolved && elevation && checkValue(ElevationAnswer, resolved.result) === undefined ? <Granted by={by} grant={resolved.result as Static<typeof ElevationAnswer>} role="admin" /> : null}
			{resolved && !elevation && checkValue(AskRole.answer, resolved.result) === undefined ? <Granted by={by} grant={resolved.result as Static<typeof AskRole.answer>} role={(resolved.result as Static<typeof AskRole.answer>).role} /> : null}
		</>
	);
}

const INFO = ["info"] as const;

/** What was given, and where: the server tells only those who may see it. */
function Granted({ grant, role, by }: { readonly grant: { readonly workspace: Static<typeof AskRole.answer>["workspace"]; readonly until?: number }; readonly role: string; readonly by: string }) {
	const { t } = useMessages(messages);
	const names = useNames();
	const hold = useWorkspace(grant.workspace, INFO);
	const info = hold.kind === "ready" ? hold.held.data.info : undefined;
	const place = info?.present ? names.place(info.kind, info.name) : "";
	const until = grant.until === undefined ? undefined : grant.until === NO_TIME ? t("untilTakenBack") : t("until", new Date(grant.until).toLocaleString());
	return <p className="text-muted-foreground">{t("granted", role[0]!.toUpperCase() + role.slice(1), [place, until].filter(Boolean).join(", "), by)}</p>;
}

/** Who settled it and how, where the request's own decision line doesn't say. */
function Settled({ state: { settled }, view }: { readonly state: State; readonly view: RequestView }) {
	const { t } = useMessages(messages);
	const access = settled?.kind === "resolved" && (view.type === AskRole.name || view.type === AskElevation.name);
	if (settled?.by === undefined || access) return null;
	const { answer } = settled;
	const confirmed = view.type === Confirm.name && view.outcome?.kind === "resolved" && checkValue(Confirm.answer, view.outcome.result) === undefined ? (view.outcome.result as Static<typeof Confirm.answer>).allow : undefined;
	const said = confirmed !== undefined ? t(confirmed ? "yes" : "no") : answer === undefined ? undefined : answer.kind === "text" ? answer.text : answer.label === undefined ? t("allow") : typeof answer.label === "boolean" ? t(answer.label ? "yes" : "no") : answer.label;
	const words = settled.kind === "declined" ? t("declinedBy", settled.by.name) : settled.kind === "resolved" ? (said === undefined ? t("answeredBy", settled.by.name) : t("answeredWith", settled.by.name, said)) : undefined;
	return words === undefined ? null : <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground" data-request-settled="">{words}</p>;
}

/**
 * The request's own form, `onOpen` where it is the card's; its plugin draws it, with its own look. In the card, a form
 * that asks to (`data-ask-dock` on an element of it) stands stacked on the composer while it is open (`docks`: the
 * sheet's words).
 */
function Form({ state, onOpen, docks }: { readonly state: State; readonly onOpen?: () => void; readonly docks?: { readonly label: string; readonly title: ReactNode } }) {
	const form = state.renderForm(onOpen);
	if (form === null) return null;
	const question = state.shown?.type === Question.name;
	const drawn = question ? <QuestionForm key={state.shown?.request} {...(form as unknown as ReactElement<QuestionProps>).props} /> : form;
	return docks === undefined ? (
		<div className="empty:hidden" data-guest-of="ask" data-request-form="">
			{drawn}
		</div>
	) : (
		<GuestDocked id={state.shown?.request ?? ""} label={docks.label} status={statusOf(state)} title={docks.title}>
			{drawn}
		</GuestDocked>
	);
}

/**
 * The guests' forms waiting in each slot, the one shown first: one whole form at a time, the others named in its header
 * and shown in turn.
 */
type Waiting = { readonly id: string; readonly title: ReactNode; readonly showNow: () => void };
const QUEUES = new Map<HTMLElement, Waiting[]>();
const HEARD = new Set<() => void>();
let turn = 0;
const changed = () => {
	turn++;
	for (const hear of HEARD) hear();
};
function useQueue(slot: HTMLElement | undefined, id: string, title: ReactNode): { readonly first: boolean; readonly others: readonly Waiting[] } {
	useSyncExternalStore(
		(hear) => {
			HEARD.add(hear);
			return () => HEARD.delete(hear);
		},
		() => turn,
	);
	const titled = useRef(title);
	titled.current = title;
	useLayoutEffect(() => {
		if (slot === undefined) return;
		const showNow = () => {
			const queue = QUEUES.get(slot) ?? [];
			const me = queue.find((each) => each.id === id);
			if (me) QUEUES.set(slot, [me, ...queue.filter((each) => each !== me)]);
			changed();
		};
		const queue = QUEUES.get(slot) ?? [];
		if (!queue.some((each) => each.id === id)) QUEUES.set(slot, [...queue, { id, title: titled.current, showNow }]);
		changed();
		return () => {
			QUEUES.set(slot, (QUEUES.get(slot) ?? []).filter((each) => each.id !== id));
			changed();
		};
	}, [slot, id]);
	const queue = slot === undefined ? [] : (QUEUES.get(slot) ?? []);
	return { first: queue[0]?.id === id || !queue.some((each) => each.id === id), others: queue.filter((each) => each.id !== id) };
}

/** The attribute another plugin's form carries to stand stacked on the composer while it is open. */
const DOCKS = "data-ask-dock";

/**
 * Another plugin's form in the card, or, once it asks to dock and while it is `open`, in the dock's slot as Ask's own
 * stand there (`Docked`): its title above it, the card saying where it is. It goes back down once settled.
 */
function GuestDocked({ id, status, label, title, children }: { readonly id: string; readonly status: Status; readonly label: string; readonly title: ReactNode; readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	const anchor = useRef<HTMLDivElement>(null);
	const section = useRef<HTMLElement>(null);
	const up = useRef<{ readonly sheet: HTMLElement; readonly slot: HTMLElement } | undefined>(undefined);
	const [docks, setDocks] = useState(false);
	// Whether it asks to dock shows once it is drawn.
	useLayoutEffect(() => {
		if (!docks && anchor.current?.querySelector(`[${DOCKS}]`)) setDocks(true);
	});
	// Up while open, and through a reread that leaves it unanswerable for a moment (its launch made a session): down
	// only once settled.
	const [was, setWas] = useState(false);
	const live = docks && (status === "open" || (was && status === "readOnly"));
	if (was !== live) setWas(live);
	const slot = useDockSlot(anchor, live);
	const { first, others } = useQueue(live ? slot : undefined, id, title);
	useLayoutEffect(() => {
		if (live && slot && section.current) up.current = { sheet: section.current, slot };
		else if (!live && up.current) {
			goDown(up.current.sheet, up.current.slot);
			up.current = undefined;
		}
	}, [live, slot, first]);
	useLayoutEffect(
		() => () => {
			if (up.current) goDown(up.current.sheet, up.current.slot);
		},
		[],
	);
	if (!live || !slot)
		return (
			<div className="empty:hidden" data-guest-of="ask" data-request-form="" ref={anchor}>
				{children}
			</div>
		);
	return (
		<>
			<div ref={anchor}>
				<span className={styles.away}>{t("answerBelow")}</span>
			</div>
			{first &&
				createPortal(
					<section aria-label={label} className={styles.sheet} data-ui="ask" ref={section}>
						<div className={cn(styles.scroll, "flex flex-col gap-3 font-sans text-sm text-foreground")}>
							{others.map((other) => (
								<div className="flex min-w-0 items-center gap-2 border-b pb-2 text-muted-foreground" key={other.id}>
									<span className="min-w-0 flex-1 truncate">{t("queued")}{other.title}</span>
									<Button onClick={other.showNow} size="sm" variant="ghost">
										{t("showNow")}
									</Button>
								</div>
							))}
							<h3 className={TITLE}>{title}</h3>
							<div data-guest-of="ask" data-request-form="">
								{children}
							</div>
						</div>
					</section>,
					slot,
				)}
		</>
	);
}

type QuestionProps = RequestFormProps<Static<typeof Question.input>, Static<typeof Question.answer>>;

/** Pi Roam's plain question: one of its answers, or words of one's own. */
function QuestionForm({ input, compact, status, mine, draft, setDraft, canAnswer, answer, decline, refreshing, pending, failed }: QuestionProps) {
	const { t } = useMessages(messages);
	const id = useId();
	const [invalid, setInvalid] = useState(false);
	if (!canAnswer && !refreshing) {
		return !compact && status === "resolved" && mine ? (
			<div data-ui="ask">
				<p className="border-t pt-3 font-sans text-sm whitespace-pre-wrap wrap-anywhere">{mine.text}</p>
			</div>
		) : null;
	}
	const choices = input.choices === undefined ? undefined : [...new Set(input.choices)];
	const text = draft?.text ?? "";
	const valid = choices === undefined ? text.trim() !== "" && checkValue(Question.answer, { text }) === undefined : choices.includes(text);
	const disabled = pending || !canAnswer;
	const change = (next: string) => {
		setInvalid(false);
		setDraft({ text: next });
	};
	return (
		<div className="contents" data-ui="ask">
			<form
				className="flex flex-col gap-3 font-sans text-sm"
				onSubmit={(event) => {
					event.preventDefault();
					if (disabled) return;
					if (!valid) setInvalid(true);
					else void answer({ text });
				}}
			>
				{choices === undefined ? (
					<Textarea
						aria-invalid={invalid || undefined}
						aria-label={t("writePlaceholder")}
						// Kept through a reread, with its caret: only sending waits.
						disabled={pending}
						onChange={(event) => change(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) event.currentTarget.form?.requestSubmit();
						}}
						placeholder={t("writePlaceholder")}
						rows={compact ? 2 : 4}
						value={text}
					/>
				) : (
					<RadioGroup aria-label={t("pickOne")} className="gap-2" disabled={disabled} onValueChange={change} value={text}>
						{choices.map((choice, index) => (
							<FieldLabel className="cursor-pointer" htmlFor={`${id}-${index}`} key={choice}>
								<Field orientation="horizontal">
									<RadioGroupItem data-coding-answer={choice} id={`${id}-${index}`} value={choice} />
									<span className="min-w-0 flex-1 font-normal wrap-anywhere">{choice}</span>
								</Field>
							</FieldLabel>
						))}
					</RadioGroup>
				)}
				<ErrorLine text={canAnswer && invalid ? t("invalidAnswer") : failed ? t("failed") : undefined} />
				<div className="flex items-center justify-between gap-2">
					<Button className="text-muted-foreground" disabled={disabled} onClick={() => void decline()} title={t("skipHint")} type="button" variant="ghost">
						{t("skip")}
					</Button>
					<Button disabled={disabled || !valid} type="submit">
						{pending ? <Spinner data-icon="inline-start" /> : null}
						{t(pending ? "submitting" : "submit")}
					</Button>
				</div>
			</form>
		</div>
	);
}
