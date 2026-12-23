// "Snooze until": the choices for the session a row's menu asked about, one list at a time, and a time of one's own.
import { MyMarks } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { type Asking, ask, useAsking } from "./asking.ts";
import { snooze } from "./filing.ts";
import {
	ArrowLeftIcon,
	Button,
	ChevronRightIcon,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	ErrorLine,
	Field,
	FieldLabel,
	Input,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { endOf, fieldValue, presetsAt, type Time } from "./presets.ts";
import { type Branch, useSnoozeChoices } from "./snooze-choices.ts";

export function SnoozeSheet() {
	const asking = useAsking();
	return asking === undefined || asking.details ? null : <Sheet asking={asking} key={asking.session} />;
}

const NO_READ = [] as const;

function Sheet({ asking }: { readonly asking: Asking }) {
	const { t } = useMessages(messages);
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(marks);
	const close = () => ask(undefined);
	const choose = async (time: Time) => {
		if (marks === undefined) return;
		const until = endOf(time, Date.now());
		const done = await action.run((ctx) =>
			snooze((args, each) => marks.plain.set(args, each), asking.session, asking.failed, until, ctx),
		);
		if (done.kind === "done") close();
	};
	return (
		<Dialog onOpenChange={(open: boolean) => open || close()} open>
			<DialogContent className="font-sans sm:max-w-sm" data-threads-snooze={asking.session}>
				<DialogHeader>
					<DialogTitle className="truncate pr-8 leading-snug">{asking.name}</DialogTitle>
					<DialogDescription>{t("snoozeUntil")}</DialogDescription>
				</DialogHeader>
				<Steps busy={marks === undefined || action.pending} choose={(time) => void choose(time)} custom={asking.custom === true} />
				<ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />
			</DialogContent>
		</Dialog>
	);
}

type StepProps = { readonly busy: boolean; readonly choose: (time: Time) => void };

function Steps({ custom, ...props }: StepProps & { readonly custom: boolean }) {
	const { t } = useMessages(messages);
	const { quick, drill } = useSnoozeChoices();
	/** The lists drilled into, the shown one last. */
	const [path, setPath] = useState<readonly Branch[]>([]);
	const [own, setOwn] = useState(custom);
	const shown = path.at(-1);
	if (own) return <OwnTime {...props} back={() => setOwn(false)} />;
	return (
		// A list of its own per step, so each starts at its top.
		<div className="-mx-2 flex max-h-[min(24rem,60dvh)] flex-col overflow-y-auto" key={path.map(({ label }) => label).join("/")}>
			{shown === undefined ? null : (
				<Button className={LINE} onClick={() => setPath(path.slice(0, -1))} variant="ghost">
					<ArrowLeftIcon className="text-muted-foreground" />
					{shown.label}
				</Button>
			)}
			{(shown?.choices ?? [...quick, ...drill]).map((choice) => (
				<Button
					className={LINE}
					disabled={props.busy}
					key={choice.label}
					onClick={() => ("choices" in choice ? setPath([...path, choice]) : props.choose(choice.time))}
					variant="ghost"
				>
					<span className="flex-1 truncate text-left">{choice.label}</span>
					<span className="text-muted-foreground tabular-nums">{"choices" in choice ? <ChevronRightIcon /> : choice.detail}</span>
				</Button>
			))}
			{shown === undefined ? (
				<Button className={LINE} onClick={() => setOwn(true)} variant="ghost">
					{t("custom")}
				</Button>
			) : null}
		</div>
	);
}

const LINE = "focus-visible:ring-1 focus-visible:ring-inset w-full shrink-0 justify-start gap-2 px-2 font-normal";

/** Any time ahead, tomorrow morning at first. */
function OwnTime({ busy, choose, back }: StepProps & { readonly back: () => void }) {
	const { t } = useMessages(messages);
	const field = useId();
	const [now] = useState(Date.now);
	const [value, setValue] = useState(() => {
		const tomorrow = presetsAt(now).find(({ id }) => id === "tomorrow");
		return fieldValue(tomorrow === undefined ? now : endOf(tomorrow.time, now));
	});
	// An empty or half-typed field is `NaN`, which is after nothing.
	const at = new Date(value).getTime();
	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (at > Date.now()) choose({ at });
			}}
		>
			<Field>
				<FieldLabel htmlFor={field}>{t("customTime")}</FieldLabel>
				<Input
					autoFocus
					id={field}
					min={fieldValue(now)}
					onChange={(event) => setValue(event.currentTarget.value)}
					required
					type="datetime-local"
					value={value}
				/>
			</Field>
			<DialogFooter>
				<Button onClick={back} type="button" variant="ghost">
					{t("back")}
				</Button>
				<Button disabled={busy || !(at > now)} type="submit">
					{t("snoozeIt")}
				</Button>
			</DialogFooter>
		</form>
	);
}
