// A task's teardown, for a person to confirm: what happens, and the report Command gets.
import { type Static } from "@earendil-works/pi-roam/v1";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import type { Teardown } from "./contract.ts";
import { Button, ErrorLine } from "./kit/kit.js";

type Props = RequestFormProps<Static<typeof Teardown.input>, Static<typeof Teardown.answer>>;

export function TeardownForm({ input, canAnswer, refreshing, pending, failed, answer, decline }: Props) {
	if (!canAnswer && !refreshing) return null;
	const disabled = pending || refreshing;
	return (
		<div data-ask-dock="" data-ui="command" style={{ display: "contents" }}>
			<div className="flex w-full flex-col gap-3 font-sans text-sm text-foreground">
				<ErrorLine text={failed ? "That didn't go through. Try again." : undefined} />
				<p className="text-pretty">Stops this task, removes its worktree and takes its chat out of the list. The branch stays, and Find past chats brings it back. If any work isn't committed and pushed, the worktree and chat stay too.</p>
				<div aria-label="Final report" className="max-h-48 overflow-y-auto rounded-md border p-3 text-xs whitespace-pre-wrap text-muted-foreground wrap-anywhere" role="region" tabIndex={0}>{input.report}</div>
				<div className="flex items-center justify-end gap-2">
					<Button disabled={disabled} variant="outline" onClick={() => void decline()}>Keep it</Button>
					<Button disabled={disabled} variant="destructive" onClick={() => void answer({})}>Clean up</Button>
				</div>
			</div>
		</div>
	);
}
