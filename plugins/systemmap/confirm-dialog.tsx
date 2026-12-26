import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

/** Asks once before something that can't be taken back, or that reads from outside. */
export function ConfirmDialog({
	title,
	text,
	act,
	danger = false,
	onConfirm,
	onClose,
}: {
	readonly title: string;
	readonly text: string;
	readonly act: string;
	readonly danger?: boolean;
	readonly onConfirm: () => Promise<void> | void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [busy, setBusy] = useState(false);
	return (
		<Dialog onOpenChange={(open: boolean) => !open && !busy && onClose()} open>
			<DialogContent data-systemmap-confirm="" showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription className="wrap-anywhere">{text}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button disabled={busy} onClick={onClose} variant="outline">
						{t("cancel")}
					</Button>
					<Button
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							try {
								await onConfirm();
							} finally {
								onClose();
							}
						}}
						variant={danger ? "destructive" : "default"}
					>
						{act}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
