import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { Button, ErrorLine, Popover, PopoverContent, PopoverTrigger, Textarea } from "./kit/kit.js";
import { messages } from "./messages.ts";
import type { MapRead } from "./presence.web.tsx";
import { NOTE_MAX, type SendArgs } from "./send.contract.ts";

/** Only the visible, saved selection and an explicit note go to the session. */
export function SendToAgent({
	read,
	selection,
	summary,
}: {
	read: MapRead;
	selection: Omit<SendArgs, "requestId" | "note">;
	summary: string;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const [note, setNote] = useState("");
	const action = useAction(read);
	const opening = useRef(0);
	function show(next: boolean) {
		if (next) opening.current++;
		setOpen(next);
	}
	async function send() {
		const text = note.trim();
		const id = opening.current;
		const result = await action.run((ctx) =>
			read.send({ ...selection, requestId: uuidv7(), ...(text && { note: text }) }, ctx),
		);
		if (result.kind !== "done") return;
		setNote((now) => (now === note ? "" : now));
		if (opening.current === id) setOpen(false);
	}
	return (
		<Popover onOpenChange={show} open={open}>
			<PopoverTrigger asChild>
				<Button data-systemmap-send="" size="sm" variant="outline">
					{t("sendToAgent")}
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label={t("sendToAgent")}
				className="flex max-h-(--radix-popover-content-available-height) w-88 max-w-[calc(100vw-1rem)] flex-col gap-3 overflow-auto font-sans"
				collisionPadding={8}
				side="top"
			>
				<p className="wrap-anywhere text-muted-foreground select-text">{summary}</p>
				<Textarea
					aria-label={t("noteLabel")}
					autoFocus
					className="max-h-60"
					maxLength={NOTE_MAX}
					onChange={(event) => setNote(event.target.value)}
					onKeyDown={(event) => {
						if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !action.pending) {
							event.preventDefault();
							void send();
						}
					}}
					placeholder={t("noteHint")}
					readOnly={action.pending}
					value={note}
				/>
				<ErrorLine text={action.error} />
				<Button className="self-end" data-systemmap-send-go="" disabled={action.pending} onClick={send} size="sm">
					{t("send")}
				</Button>
			</PopoverContent>
		</Popover>
	);
}
