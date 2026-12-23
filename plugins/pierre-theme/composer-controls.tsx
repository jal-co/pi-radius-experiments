// The composer's +, chat mode, Send and Stop, drawn with the kit. Pi Roam draws its own in the same row, with nothing to
// replace them by: these stand in the row's slot for plugins and press Pi's, which the theme hides while these are there
// (`composer.ts`). So files, queueing, chat mode and refusals stay Pi's, and Pi's own buttons show if this doesn't load.
import { Composer } from "@earendil-works/elanor-react";
import { type Command, useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type PointerEvent, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
	ArrowUpIcon,
	Button,
	cn,
	CornerDownLeftIcon,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
	MessagesSquareIcon,
	PlusIcon,
	SquareIcon,
} from "./kit/kit.js";
import { onScreenKeyboard, returnSends, watchKeyboard } from "./return-key.ts";

/** Pi's own controls, by their marks. */
const PI = {
	attach: "[data-composer-attach]",
	chat: "[data-composer-chat-mode]",
	send: "[data-composer-send]",
	stop: "[data-composer-stop]",
} as const;

/** Pi's commands for the keys the field listens for: only the id counts (Pi registers them, and the person's keys). */
const QUEUE = { id: "pi.transcript.queue" } as unknown as Command;
const SEND_OTHER = { id: "pi.transcript.send-other" } as unknown as Command;

const rowOf = (root: RefObject<HTMLElement | null>) => root.current?.closest("[data-composer-field]")?.lastElementChild ?? undefined;
const fieldOf = (root: RefObject<HTMLElement | null>) => root.current?.closest("[data-composer]")?.querySelector<HTMLElement>("[data-message]") ?? undefined;

/** Which controls the row has now, and how they stand: Pi's, and `line` while an on-screen keyboard writes in `field`. */
function readOf(row: Element | undefined, field: HTMLElement | undefined): string {
	const find = (mark: string) => row?.querySelector<HTMLButtonElement>(mark);
	const send = find(PI.send);
	return [
		find(PI.attach) ? "attach" : "",
		find(PI.stop) ? "stop" : "",
		send && !send.disabled && send.getAttribute("aria-disabled") !== "true" ? "send" : "",
		field && field === document.activeElement && onScreenKeyboard(field) ? "line" : "",
		find(PI.chat) ? `chat-${find(PI.chat)?.dataset.composerChatMode}` : "",
	]
		.filter(Boolean)
		.join(" ");
}

export function ComposerControls({ insert }: Pick<ComposerButtonProps, "insert">) {
	const root = useRef<HTMLSpanElement>(null);
	const { submit } = Composer.useActions();
	useEffect(() => {
		const field = fieldOf(root);
		return field && returnSends(field, () => submit());
	}, [submit]);
	const subscribe = useCallback((changed: () => void) => {
		const row = rowOf(root);
		if (row === undefined) return () => {};
		const watch = new MutationObserver(changed);
		watch.observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-disabled", "data-composer-chat-mode"] });
		const field = fieldOf(root);
		const unwatch = field && watchKeyboard(field, changed);
		changed();
		return () => {
			watch.disconnect();
			unwatch?.();
		};
	}, []);
	const has = useSyncExternalStore(subscribe, () => readOf(rowOf(root), fieldOf(root))).split(" ");
	const press = (mark: string) => rowOf(root)?.querySelector<HTMLButtonElement>(mark)?.click();
	const chat = has.find((each) => each.startsWith("chat-"));
	const chatOn = chat === "chat-on";
	return (
		<span className="contents" data-ui="pierre" ref={root}>
			<span className="flex items-center gap-1 font-sans" data-jalco-controls="">
				{has.includes("line") ? (
					<Round label="New line" onClick={() => insert("\n")}>
						<CornerDownLeftIcon />
					</Round>
				) : null}
				{chat === undefined ? null : (
					<Round active={chatOn} label={chatOn ? "Talking to people" : "Talk to people"} onClick={() => press(PI.chat)} pressed={chatOn}>
						<MessagesSquareIcon />
					</Round>
				)}
				{has.includes("attach") ? (
					<Round label="Attach files" onClick={() => press(PI.attach)}>
						<PlusIcon className="size-4.5" />
					</Round>
				) : null}
				<SendOrStop
					chat={chat === undefined ? undefined : chatOn}
					field={() => fieldOf(root)}
					ready={has.includes("send")}
					send={() => press(PI.send)}
					stop={has.includes("stop") ? () => press(PI.stop) : undefined}
				/>
			</span>
		</span>
	);
}

/** A round button of the row, a line high, with a finger's reach around it. */
const ROUND = "relative size-8 min-h-8! min-w-8! rounded-full after:absolute after:-inset-1.5";

function Round({ label, pressed, active = false, onClick, children }: { readonly label: string; readonly pressed?: boolean; readonly active?: boolean; readonly onClick: () => void; readonly children: ReactNode }) {
	return (
		<Button aria-label={label} aria-pressed={pressed} className={cn(ROUND, active && "bg-muted")} onClick={onClick} size="icon" title={label} variant="ghost">
			{children}
		</Button>
	);
}

/** How long a finger rests on Send for its menu. */
const HOLD = 450;

function SendOrStop({
	ready,
	send,
	stop,
	chat,
	field,
}: {
	/** Something is written, and may be sent. */
	readonly ready: boolean;
	readonly send: () => void;
	/** Given while the agent works and nothing is written. */
	readonly stop: (() => void) | undefined;
	/** Chat mode, where the conversation has one. */
	readonly chat: boolean | undefined;
	readonly field: () => HTMLElement | undefined;
}) {
	const [menu, setMenu] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const held = useRef(false);
	const queue = useKeyPress(QUEUE, field);
	const other = useKeyPress(SEND_OTHER, field);
	const open = () => ready && stop === undefined && (queue !== undefined || chat !== undefined) && setMenu(true);
	const label = stop ? "Stop" : "Send";
	return (
		<DropdownMenu modal={false} onOpenChange={setMenu} open={menu}>
			<span className="relative flex">
				{/* Where the menu stands: Send opens it by a right click or a long press alone. */}
				<DropdownMenuTrigger asChild>
					<span aria-hidden className="pointer-events-none absolute inset-0" tabIndex={-1} />
				</DropdownMenuTrigger>
				<Button
					aria-label={label}
					className={cn(ROUND, "disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100", stop && "bg-foreground text-background hover:bg-foreground/85")}
					data-jalco-send={stop ? "stop" : "send"}
					disabled={!ready && stop === undefined}
					onClick={() => {
						if (held.current) held.current = false;
						else if (stop) stop();
						else send();
					}}
					onContextMenu={(event) => {
						event.preventDefault();
						open();
					}}
					onPointerCancel={() => clearTimeout(timer.current)}
					onPointerDown={(event: PointerEvent) => {
						held.current = false;
						if (event.pointerType !== "touch" || stop) return;
						timer.current = setTimeout(() => {
							held.current = true;
							open();
						}, HOLD);
					}}
					onPointerUp={() => clearTimeout(timer.current)}
					size="icon"
					title={label}
				>
					{stop ? <SquareIcon className="size-3 fill-current" /> : <ArrowUpIcon className="size-4.5" />}
				</Button>
			</span>
			<DropdownMenuContent
				align="end"
				className="w-52 font-sans"
				onCloseAutoFocus={(event: Event) => {
					event.preventDefault();
					if (!matchMedia("(pointer: coarse)").matches) field()?.focus();
				}}
				side="top"
				sideOffset={8}
			>
				<DropdownMenuItem onSelect={send}>Send now</DropdownMenuItem>
				{queue ? <DropdownMenuItem onSelect={queue.press}>Send when it's done<Keys of={queue.label} /></DropdownMenuItem> : null}
				{chat !== undefined && other ? <DropdownMenuItem onSelect={other.press}>{chat ? "Send to Pi" : "Send to people"}<Keys of={other.label} /></DropdownMenuItem> : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const Keys = ({ of }: { readonly of: string }) => <DropdownMenuShortcut className="tracking-normal pointer-coarse:hidden">{of}</DropdownMenuShortcut>;

const MODIFIERS = [
	["altKey", "⌥"],
	["ctrlKey", "⌃"],
	["metaKey", "⌘"],
	["shiftKey", "⇧"],
] as const;

/** Presses the key the person has for `command`, in the field, which is what listens for it; `undefined`: none on Enter. */
function useKeyPress(command: Command, field: () => HTMLElement | undefined) {
	const is = useKeyMatch(command);
	for (let held = 0; held < 16; held++) {
		const on = MODIFIERS.filter((_, index) => held & (1 << index));
		const event = () => new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true, ...Object.fromEntries(on.map(([name]) => [name, true])) });
		if (is(event())) return { label: `${on.map(([, sign]) => sign).join("")}↵`, press: () => void field()?.dispatchEvent(event()) };
	}
	return undefined;
}
