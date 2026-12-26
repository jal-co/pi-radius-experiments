import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { KeyboardEvent, ReactNode } from "react";
import { Button, XIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";

/** Beside the map, or below it where the pane is narrow. */
export function SidePanel({
	title,
	busy = false,
	focusClose = false,
	foot,
	children,
	onClose,
	onKeyDown,
}: {
	readonly title: string;
	readonly busy?: boolean;
	readonly focusClose?: boolean;
	readonly foot: ReactNode;
	readonly children: ReactNode;
	readonly onClose: () => void;
	readonly onKeyDown?: (event: KeyboardEvent) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<aside
			aria-label={title}
			className="flex min-h-0 min-w-0 flex-[1.6_1_0px] flex-col overflow-hidden border-t @min-[50rem]/map:max-w-lg @min-[50rem]/map:min-w-64 @min-[50rem]/map:flex-[0_0_38%] @min-[50rem]/map:border-s @min-[50rem]/map:border-t-0"
			onKeyDown={onKeyDown}
		>
			<header className="flex shrink-0 items-center justify-between gap-2 py-2 ps-3 pe-2">
				<h2 className="truncate text-sm font-medium">{title}</h2>
				<Button
					aria-label={t("close")}
					autoFocus={focusClose}
					disabled={busy}
					onClick={onClose}
					size="icon-sm"
					title={t("close")}
					variant="ghost"
				>
					<XIcon />
				</Button>
			</header>
			{children}
			<footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t p-2" inert={busy}>
				{foot}
			</footer>
		</aside>
	);
}
