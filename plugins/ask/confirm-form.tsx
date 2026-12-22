// A yes or no: stacked on the composer in a conversation, in place in the Inbox and the request's sheet.
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { Confirm } from "./contract.ts";
import { Docked } from "./docked.tsx";
import { Button, cn, ErrorLine, Spinner } from "./kit/kit.js";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof Confirm.input>, Static<typeof Confirm.answer>>;

/** In the transcript it stands stacked on the composer, as the Questions form does (`Docked`), with its question. */
export function ConfirmForm(props: Props) {
	const { t } = useMessages(messages);
	return (
		<Docked
			form={props}
			label={t("confirmTitle")}
			withNote={(answer, note) => ({ ...answer, note })}
			sheet={(form, hint) => (
				<div className="flex flex-col gap-4 font-sans text-sm text-foreground">
					<div className="flex flex-col gap-1">
						<p className="font-medium text-pretty wrap-anywhere">{form.input.title}</p>
						{form.input.message && <p className="whitespace-pre-wrap text-muted-foreground wrap-anywhere">{form.input.message}</p>}
						{form.why && <p className="whitespace-pre-wrap text-muted-foreground wrap-anywhere">{form.why}</p>}
					</div>
					<ConfirmActions {...form} hint={hint} />
				</div>
			)}
		>
			<div className="contents" data-ui="ask">
				{props.mine?.note ? <p className="whitespace-pre-wrap text-sm text-muted-foreground wrap-anywhere">{props.mine.note}</p> : null}
				<ConfirmActions {...props} />
			</div>
		</Docked>
	);
}

function ConfirmActions({ canAnswer, refreshing, pending, failed, answer, decline, hint }: Props & { readonly hint?: ReactNode }) {
	const { t } = useMessages(messages);
	if (!canAnswer && !refreshing) return null;
	const disabled = pending || refreshing;
	return (
		<div className="flex flex-col gap-2 font-sans">
			<ErrorLine text={failed ? t("failed") : undefined} />
			<div className="flex items-center justify-end gap-2">
				<Button className={cn("text-muted-foreground", !hint && "mr-auto")} disabled={disabled} onClick={() => void decline()} title={t("skipHint")} variant="ghost">
					{t("skip")}
				</Button>
				{hint}
				<Button disabled={disabled} onClick={() => void answer({ allow: false })} variant="outline">
					{t("no")}
				</Button>
				<Button disabled={disabled} onClick={() => void answer({ allow: true })}>
					{pending ? <Spinner data-icon="inline-start" /> : null}
					{t("yes")}
				</Button>
			</div>
		</div>
	);
}

/** The question, and its details under it where the agent gave some. */
export function ConfirmDescription({ input }: { readonly input: Static<typeof Confirm.input> }) {
	return (
		<>
			{input.title}
			{input.message ? <span style={{ display: "block", marginBlockStart: 4, color: "var(--semantic-color-text-secondary)", font: "var(--semantic-typography-ui-primary)", fontWeight: 400, whiteSpace: "pre-wrap" }}>{input.message}</span> : null}
		</>
	);
}
