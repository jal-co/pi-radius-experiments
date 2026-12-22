// A yes or no, in the transcript's card, the Inbox and the sheet alike.
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Confirm } from "./contract.ts";
import { Button, ErrorLine, Spinner } from "./kit/kit.js";
import { messages } from "./messages.ts";

export function ConfirmForm({ canAnswer, refreshing, pending, failed, answer, decline }: RequestFormProps<Static<typeof Confirm.input>, Static<typeof Confirm.answer>>) {
	const { t } = useMessages(messages);
	if (!canAnswer && !refreshing) return null;
	const disabled = pending || refreshing;
	return (
		<div className="contents" data-ui="ask">
			<div className="flex flex-col gap-2 font-sans">
				<ErrorLine text={failed ? t("failed") : undefined} />
				<div className="flex items-center justify-end gap-2">
					<Button className="mr-auto text-muted-foreground" disabled={disabled} onClick={() => void decline()} title={t("skipHint")} variant="ghost">
						{t("skip")}
					</Button>
					<Button disabled={disabled} onClick={() => void answer({ allow: false })} variant="outline">
						{t("no")}
					</Button>
					<Button disabled={disabled} onClick={() => void answer({ allow: true })}>
						{pending ? <Spinner data-icon="inline-start" /> : null}
						{t("yes")}
					</Button>
				</div>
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
