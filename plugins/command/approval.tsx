// What a task wants a yes for, on its card: the ask, the commits it covers, and the two answers.
import { type Static } from "@earendil-works/pi-roam/v1";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import type { ApprovalAsk } from "./contract.ts";
import { Button, ErrorLine } from "./kit/kit.js";

type Props = RequestFormProps<Static<typeof ApprovalAsk.input>, Static<typeof ApprovalAsk.answer>>;

export function ApprovalForm({ input, canAnswer, refreshing, pending, failed, answer, decline }: Props) {
	if (!canAnswer && !refreshing) return null;
	const disabled = pending || refreshing;
	return (
		<div data-ask-dock="" data-ui="command" style={{ display: "contents" }}>
			<div className="flex w-full flex-col gap-3 font-sans text-sm text-foreground">
				<ErrorLine text={failed ? "That didn't go through. Try again." : undefined} />
				{input.about && <p className="whitespace-pre-wrap text-muted-foreground wrap-anywhere">{input.about}</p>}
				{input.commits && input.commits.length > 0 && <p className="font-mono text-xs text-muted-foreground wrap-anywhere">{input.commits.join(", ")}</p>}
				<div className="flex items-center justify-end gap-2">
					<Button disabled={disabled} variant="outline" onClick={() => void decline()}>Not now</Button>
					<Button disabled={disabled} onClick={() => void answer({})}>Approve</Button>
				</div>
			</div>
		</div>
	);
}
