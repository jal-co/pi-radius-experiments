// The command a person is asked about, whole, and the two answers. While it is open it stands above the composer.
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RunCommand } from "./contract.ts";
import { Button, ErrorLine, Spinner } from "./kit/kit.js";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof RunCommand.input>, Static<typeof RunCommand.answer>>;

export function RunForm({ input, canAnswer, refreshing, pending, failed, answer }: Props) {
	const { t } = useMessages(messages);
	if (!canAnswer && !refreshing) return null;
	const disabled = pending || refreshing;
	return (
		<div data-ask-dock="" data-ui="guardrails" style={{ display: "contents" }}>
			<div className="flex w-full min-w-0 flex-col gap-3 font-sans text-sm text-foreground">
				<ErrorLine text={failed ? t("failed") : undefined} />
				<div className="flex min-w-0 flex-col gap-1.5">
					<pre aria-label={t("command")} className="max-h-48 overflow-y-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere" role="region" tabIndex={0}>
						{input.command}
					</pre>
					{input.folder ? <p className="text-xs text-muted-foreground wrap-anywhere">{t("inFolder", input.folder)}</p> : null}
				</div>
				<div className="flex items-center justify-end gap-2">
					<Button disabled={disabled} onClick={() => void answer({ allow: false })} variant="outline">
						{t("dont")}
					</Button>
					<Button disabled={disabled} onClick={() => void answer({ allow: true })}>
						{pending ? <Spinner data-icon="inline-start" /> : null}
						{t("run")}
					</Button>
				</div>
			</div>
		</div>
	);
}
