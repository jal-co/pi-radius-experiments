// The dense list Command's tabs share, after rex-linear's: sections with a count, a row a title and a dim line of facts,
// and keys on the selected row. The pointer selects as it moves, a press opens. A finger gets the row's buttons at once,
// a mouse on the selected row.

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	Button, cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger, Empty, EmptyDescription, EmptyHeader, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, Item,
	ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle, Kbd, KbdGroup, MessageSquareIcon, MoreHorizontalIcon,
} from "./kit/kit.js";

export type Row = {
	readonly key: string;
	readonly dot: "red" | "live" | "green" | "blue" | "dim";
	readonly title: string;
	/** At the row's end: its repository, its id. */
	readonly end: readonly (string | undefined)[];
	readonly facts: readonly (string | undefined)[];
	/** Enter, or a press: a link, or something done here. */
	readonly open?: { readonly label: string; readonly href: string } | { readonly label: string; readonly run: () => void; /** Its button's word, where that isn't Launch. */ readonly button?: string };
	readonly reply?: (text: string) => void;
	/** What else can be done with it, each by its key; the row's menu lists them all. */
	readonly acts: readonly Act[];
};

/** Something a row can do: on its key, in its menu, and at its end where `quick`. */
export type Act = {
	readonly key: string;
	readonly label: string;
	readonly danger?: true;
	/** A button of its own on the row. */
	readonly quick?: ReactNode;
} & ({ readonly run: () => void } | { readonly href: string });

const doAct = (act: Act) => ("href" in act ? window.open(act.href, "_blank", "noopener") : act.run());

export type Section = {
	readonly title: string;
	/** Tells it from another of the same title. */
	readonly key?: string;
	/** Said in place of how many rows it has. */
	readonly count?: string;
	/** As `count`, but a few words, which go under a title that needs the room. */
	readonly note?: string;
	readonly rows: readonly Row[];
};

/** How long ago, as rex-linear says it. */
export function ago(at: number, now = Date.now()): string {
	const minutes = Math.max(0, Math.floor((now - at) / 60_000));
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes}m ago`;
	if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
	if (minutes < 30 * 1440) return `${Math.floor(minutes / 1440)}d ago`;
	return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function List({
	sections,
	empty,
	keys,
	onKey,
	children,
}: {
	readonly sections: readonly Section[];
	readonly empty: string | undefined;
	/** The tab's own keys, for the legend; `onKey` takes them and says whether it did. */
	readonly keys: readonly (readonly [string, string])[];
	readonly onKey: (key: string) => boolean;
	readonly children?: ReactNode;
}) {
	const shown = sections.filter((section) => section.rows.length > 0);
	const rows = shown.flatMap((section) => section.rows);
	const [at, setAt] = useState<string>();
	const [replying, setReplying] = useState<string>();
	const root = useRef<HTMLDivElement>(null);
	const selected = rows.find((row) => row.key === at) ?? rows[0];

	const press = (key: string): boolean => {
		const move = key === "ArrowDown" || key === "j" ? 1 : key === "ArrowUp" || key === "k" ? -1 : 0;
		if (move !== 0) {
			const index = selected ? rows.indexOf(selected) : -1;
			const next = rows[Math.min(rows.length - 1, Math.max(0, index + move))];
			if (next === undefined) return false;
			setAt(next.key);
			root.current?.querySelector(`[data-row="${CSS.escape(next.key)}"]`)?.scrollIntoView({ block: "nearest" });
			return true;
		}
		if (selected) {
			if (key === "Enter") root.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(selected.key)}"] [data-open]`)?.click();
			else if (key === "s" && selected.reply) setReplying(selected.key);
			else {
				const act = selected.acts.find((each) => each.key === key);
				if (act === undefined) return onKey(key);
				doAct(act);
			}
			return true;
		}
		return onKey(key);
	};
	const latest = useRef(press);
	latest.current = press;
	useEffect(() => {
		// The page's keys while nothing else has them: a field, a dialog, another part of the page.
		const down = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
			const focused = document.activeElement;
			const page = root.current?.closest("[data-ui]");
			// The page itself, or what is around it (where a link's press leaves the focus), counts as nothing focused.
			if (focused !== null && !page?.contains(focused) && !focused.contains(root.current)) return;
			if (focused?.matches("input, textarea, [contenteditable]")) return;
			// A focused button or link takes its own Enter.
			if (event.key === "Enter" && focused?.matches("a, button")) return;
			if (latest.current(event.key)) event.preventDefault();
		};
		window.addEventListener("keydown", down);
		return () => window.removeEventListener("keydown", down);
	}, []);

	const legend: (readonly [string, string])[] = [
		...(rows.length > 1 ? [["j k", "move"] as const] : []),
		...(selected?.open ? [["enter", selected.open.label] as const] : []),
		...(selected?.reply ? [["s", "message"] as const] : []),
		...(selected?.acts ?? []).map(({ key, label }) => [key, label.replace(/…$/, "").toLowerCase()] as const),
		...keys,
	];
	return (
		<div ref={root} className="flex flex-1 flex-col">
			{rows.length === 0 && empty && (
				<Empty>
					<EmptyHeader>
						<EmptyDescription>{empty}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
			{shown.map((section) => (
				<section key={section.key ?? section.title} aria-label={section.title} className="mt-4 first:mt-2">
					<h2 className={cn("flex items-center gap-x-2 px-2.5 pb-1 text-xs font-medium text-muted-foreground", section.note && "flex-wrap")}>
						<span className="min-w-0 truncate">{section.title}</span> <span className={cn("font-normal tabular-nums opacity-70", !section.note && "shrink-0")}>{section.note ?? section.count ?? section.rows.length}</span>
					</h2>
					<ul>
						{section.rows.map((row) => (
							<ListRow
								key={row.key}
								row={row}
								on={row === selected}
								replying={replying === row.key}
								onSelect={() => setAt(row.key)}
								onReply={(open) => setReplying(open ? row.key : undefined)}
							/>
						))}
					</ul>
				</section>
			))}
			{children && <div className="py-2">{children}</div>}
			<div className="sticky bottom-0 mt-auto hidden flex-wrap items-center gap-x-4 gap-y-2 bg-background px-2.5 py-3 text-xs text-muted-foreground md:pointer-fine:flex" aria-hidden>
				{legend.map(([key, label]) => (
					<span key={key} className="inline-flex items-center gap-1.5">
						<KbdGroup>
							{key.split(" ").map((each) => <Kbd key={each}>{each}</Kbd>)}
						</KbdGroup>
						{label}
					</span>
				))}
			</div>
		</div>
	);
}

/** Each state's dot; `dim` is a ring. */
const DOTS: Record<Row["dot"], string> = {
	red: "bg-destructive",
	live: "animate-pulse bg-warning",
	green: "bg-success",
	blue: "bg-info",
	dim: "border-[1.5px] border-muted-foreground/60",
};

function ListRow({
	row,
	on,
	replying,
	onSelect,
	onReply,
}: {
	readonly row: Row;
	readonly on: boolean;
	readonly replying: boolean;
	readonly onSelect: () => void;
	readonly onReply: (open: boolean) => void;
}) {
	const [text, setText] = useState("");
	const facts = row.facts.filter(Boolean);
	return (
		<Item
			asChild
			size="xs"
			className={cn("relative grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-0 @xl:grid-cols-[auto_minmax(0,1fr)_auto_auto]", on && "pointer-fine:bg-muted/60")}
			data-row={row.key}
			onPointerMove={on ? undefined : onSelect}
			onFocus={onSelect}
		>
			<li>
				<ItemMedia>
					<span aria-hidden className={cn("mt-1 size-2 rounded-full", DOTS[row.dot])} />
				</ItemMedia>
				<ItemContent className="min-w-0">
					{/* The title's press covers the row. */}
					<ItemTitle className="block w-full truncate">
						{row.open === undefined ? (
							row.title
						) : "href" in row.open ? (
							<a data-open="" className={OPEN} href={row.open.href}>{row.title}</a>
						) : (
							<button data-open="" type="button" className={OPEN} onClick={row.open.run}>{row.title}</button>
						)}
					</ItemTitle>
					{facts.length > 0 && <ItemDescription className="line-clamp-1 tabular-nums">{facts.join(" · ")}</ItemDescription>}
				</ItemContent>
				<div className="col-start-2 row-start-2 flex min-w-0 gap-3 text-xs text-muted-foreground tabular-nums @xl:col-start-3 @xl:row-start-1 @xl:max-w-64">
					{row.end.filter(Boolean).map((each) => <span key={each} className="truncate last:shrink-0">{each}</span>)}
				</div>
				{/* One width, so what stands before it lines up from row to row. */}
				<ItemActions className={cn("relative z-10 col-start-3 row-span-2 row-start-1 justify-end gap-1 @xl:col-start-4 @xl:row-span-1 @xl:min-w-26", !on && "pointer-fine:opacity-0 focus-within:opacity-100 has-aria-expanded:opacity-100")}>
					{row.open && "run" in row.open && <Button size="sm" variant="outline" onClick={row.open.run}>{row.open.button ?? "Launch"}</Button>}
					{row.acts.map((act) =>
						act.quick ? (
							<Button key={act.key} size="icon-sm" variant="ghost" aria-label={`${act.label} ${row.title}`} onClick={() => doAct(act)}>
								{act.quick}
							</Button>
						) : null,
					)}
					{row.reply && <Button size="icon-sm" variant="ghost" aria-label={`Message ${row.title}`} onClick={() => onReply(!replying)}><MessageSquareIcon /></Button>}
					{(row.open || row.reply || row.acts.length > 0) && <RowMenu row={row} onReply={() => onReply(true)} />}
				</ItemActions>
				{replying && row.reply && (
					<form
						className="relative z-10 col-span-full col-start-2 pt-2 pb-1"
						onSubmit={(event) => {
							event.preventDefault();
							if (text.trim() === "") return;
							row.reply?.(text.trim());
							setText("");
							onReply(false);
						}}
					>
						<InputGroup>
							<InputGroupInput
								autoFocus
								aria-label={`Message ${row.title}`}
								placeholder="Message…"
								value={text}
								onChange={(event) => setText(event.target.value)}
								onKeyDown={(event) => event.key === "Escape" && onReply(false)}
							/>
							<InputGroupAddon align="inline-end">
								<InputGroupButton type="submit" variant="default" disabled={text.trim() === ""}>Send</InputGroupButton>
							</InputGroupAddon>
						</InputGroup>
					</form>
				)}
			</li>
		</Item>
	);
}

/** Everything the row can do, with its keys: the way there without a keyboard. */
function RowMenu({ row, onReply }: { readonly row: Row; readonly onReply: () => void }) {
	const { open } = row;
	const plain = row.acts.filter((act) => !act.danger);
	const danger = row.acts.filter((act) => act.danger);
	const item = (act: Act) => (
		<DropdownMenuItem key={act.key} variant={act.danger ? "destructive" : "default"} onSelect={() => doAct(act)}>
			{act.label}
			<DropdownMenuShortcut className="pointer-coarse:hidden">{act.key}</DropdownMenuShortcut>
		</DropdownMenuItem>
	);
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<Button size="icon-sm" variant="ghost" aria-label={`More for ${row.title}`}><MoreHorizontalIcon /></Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-52 font-sans">
				{open && (
					<DropdownMenuItem onSelect={() => ("href" in open ? window.location.assign(open.href) : open.run())}>
						{open.label[0]!.toUpperCase() + open.label.slice(1)}
						<DropdownMenuShortcut className="pointer-coarse:hidden">enter</DropdownMenuShortcut>
					</DropdownMenuItem>
				)}
				{row.reply && (
					<DropdownMenuItem onSelect={onReply}>
						Message…
						<DropdownMenuShortcut className="pointer-coarse:hidden">s</DropdownMenuShortcut>
					</DropdownMenuItem>
				)}
				{plain.map(item)}
				{danger.length > 0 && (open || row.reply || plain.length > 0) && <DropdownMenuSeparator />}
				{danger.map(item)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const OPEN = "block w-full truncate text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring";
