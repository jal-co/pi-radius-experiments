import type { ComponentProps } from "react";
import { OfficeIcon } from "./icon.tsx";
import { cn, Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "./kit/kit.js";

/** A viewer fills its pane: the controls stay, the file scrolls. */
export function Frame({ className, ...props }: ComponentProps<"div">) {
	return (
		<div data-ui="office" style={{ display: "contents" }}>
			<div
				className={cn(
					"flex size-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background font-sans text-sm text-foreground outline-none",
					className,
				)}
				{...props}
			/>
		</div>
	);
}

export function Nothing({ text }: { readonly text: string }) {
	return (
		<Empty data-office-empty="">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<OfficeIcon />
				</EmptyMedia>
				<EmptyDescription>{text}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	);
}
