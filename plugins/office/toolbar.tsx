import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useRef } from "react";
import {
	Button,
	cn,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
	InputGroupText,
	MinusIcon,
	MoreHorizontalIcon,
	PlusIcon,
	SearchIcon,
	XIcon,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

/** The one row of controls over a file. `note` gives way first when the pane is narrow. */
export function Toolbar({
	children,
	note,
	end,
}: {
	readonly children: ReactNode;
	readonly note?: string;
	readonly end?: ReactNode;
}) {
	return (
		<div className="@container shrink-0 border-b">
			<div className="flex items-center gap-1 p-2">
				{children}
				<span className="hidden min-w-0 flex-1 truncate px-2 text-end text-xs text-muted-foreground tabular-nums @lg:block">
					{note}
				</span>
				{end}
			</div>
		</div>
	);
}

export function Find({
	value,
	onChange,
	found,
}: {
	readonly value: string;
	readonly onChange: (value: string) => void;
	readonly found?: string | undefined;
}) {
	const { t } = useMessages(messages);
	const input = useRef<HTMLInputElement>(null);
	const clear = () => {
		onChange("");
		input.current?.focus();
	};
	return (
		<InputGroup className="h-7 min-w-24 flex-1 @lg:max-w-56">
			<InputGroupAddon>
				<SearchIcon className="size-3.5" />
			</InputGroupAddon>
			<InputGroupInput
				aria-label={t("searchPlaceholder")}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || !value || event.nativeEvent.isComposing || event.defaultPrevented) return;
					event.preventDefault();
					event.stopPropagation();
					clear();
				}}
				placeholder={t("searchPlaceholder")}
				ref={input}
				role="searchbox"
				value={value}
			/>
			{value ? (
				<InputGroupAddon align="inline-end">
					{found ? (
						<InputGroupText aria-live="polite" className="text-xs whitespace-nowrap tabular-nums" role="status">
							{found}
						</InputGroupText>
					) : null}
					<InputGroupButton aria-label={t("clearSearch")} onClick={clear} size="icon-xs" title={t("clearSearch")}>
						<XIcon />
					</InputGroupButton>
				</InputGroupAddon>
			) : null}
		</InputGroup>
	);
}

const ZOOM_STEP = 1.15;

export function Zoom({
	scale,
	min,
	max,
	onChange,
	children,
}: {
	readonly scale: number;
	readonly min: number;
	readonly max: number;
	readonly onChange: (scale: number) => void;
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const step = (by: number) => onChange(Math.max(min, Math.min(max, Number((scale * by).toFixed(2)))));
	return (
		// biome-ignore lint/a11y/useSemanticElements: a group of viewer actions, not a form's fieldset.
		<div aria-label={t("zoomControls")} className="flex shrink-0 items-center" role="group">
			<Button
				aria-label={t("zoomOut")}
				disabled={scale <= min}
				onClick={() => step(1 / ZOOM_STEP)}
				size="icon-sm"
				title={t("zoomOut")}
				variant="ghost"
			>
				<MinusIcon />
			</Button>
			<Button
				aria-label={t("zoomResetLabel", Math.round(scale * 100))}
				className={cn("w-12 px-0 text-muted-foreground tabular-nums", children && "hidden @xs:inline-flex")}
				onClick={() => onChange(1)}
				size="sm"
				title={t("zoomReset")}
				variant="ghost"
			>
				{Math.round(scale * 100)}%
			</Button>
			<Button
				aria-label={t("zoomIn")}
				disabled={scale >= max}
				onClick={() => step(ZOOM_STEP)}
				size="icon-sm"
				title={t("zoomIn")}
				variant="ghost"
			>
				<PlusIcon />
			</Button>
			{children}
		</div>
	);
}

/** What a viewer can also do, in one menu. */
export function MoreMenu({ children }: { readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button aria-label={t("more")} size="icon-sm" title={t("more")} variant="ghost">
					<MoreHorizontalIcon />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-48 font-sans">
				{children}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
