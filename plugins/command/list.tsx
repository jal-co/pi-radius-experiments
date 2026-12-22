// The dense list Command's tabs share, after rex-linear's: sections with a count, a row a title and a dim line of facts,
// and keys on the selected row. The pointer selects as it moves, a press opens. A finger gets the row's buttons at once,
// a mouse on the selected row.

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	Button, CircleStopIcon, cn, Empty, EmptyDescription, EmptyHeader, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, Item,
	ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle, Kbd, KbdGroup, MessageSquareIcon,
} from "./kit/kit.js";

export type Row = {
	readonly key: string;
	readonly dot: "red" | "live" | "green" | "blue" | "dim";
	readonly title: string;
	/** At the row's end: its repository, its id. */
	readonly end: readonly (string | undefined)[];
	readonly facts: readonly (string | undefined)[];
	/** Enter, or a press: a link, or something done here. */
	readonly open: { readonly label: string; readonly href: string } | { readonly label: string; readonly run: () => void };
	readonly reply?: (text: string) => void;
	readonly stop?: () => void;
	readonly pr?: string;
	readonly linear?: string;
};

export type Section = { readonly title: string; readonly rows: readonly Row[] };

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
			else if (key === "x" && selected.stop) selected.stop();
			else if (key === "o" && selected.pr) window.open(selected.pr, "_blank", "noopener");
			else if (key === "l" && selected.linear) window.open(selected.linear, "_blank", "noopener");
			else return onKey(key);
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
			if (focused !== null && focused !== document.body && !root.current?.closest("[data-ui]")?.contains(focused)) return;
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
		...(selected ? [["enter", selected.open.label] as const] : []),
		...(selected?.reply ? [["s", "message"] as const] : []),
		...(selected?.stop ? [["x", "stop"] as const] : []),
		...(selected?.pr ? [["o", "PR"] as const] : []),
		...(selected?.linear ? [["l", "Linear"] as const] : []),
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
				<section key={section.title} aria-label={section.title} className="mt-4 first:mt-2">
					<h2 className="flex items-center gap-2 px-2.5 pb-1 text-xs font-medium text-muted-foreground">
						{section.title} <span className="font-normal tabular-nums opacity-70">{section.rows.length}</span>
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
						{"href" in row.open ? (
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
				<ItemActions className={cn("relative z-10 col-start-3 row-span-2 row-start-1 justify-end gap-1 @xl:col-start-4 @xl:row-span-1 @xl:min-w-18", !on && "pointer-fine:opacity-0")}>
					{"run" in row.open && <Button size="sm" variant="outline" onClick={row.open.run}>Launch</Button>}
					{row.stop && <Button size="icon-sm" variant="ghost" aria-label={`Stop ${row.title}`} onClick={row.stop}><CircleStopIcon /></Button>}
					{row.reply && <Button size="icon-sm" variant="ghost" aria-label={`Message ${row.title}`} onClick={() => onReply(!replying)}><MessageSquareIcon /></Button>}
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

const OPEN = "block w-full truncate text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring";
