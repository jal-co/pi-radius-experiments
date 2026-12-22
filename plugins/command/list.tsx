// The dense list Command's tabs share, after rex-linear's: sections with a count, a row a title and a dim line of facts,
// and keys on the selected row. The pointer selects as it moves, a press opens. A finger gets the row's buttons at once,
// a mouse on the selected row.

import { Button, IconButton, Input } from "@earendil-works/elanor-react";
import { ChatBubbleIcon, StopCircleIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./app.module.css";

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
			if (focused !== null && focused !== document.body && !root.current?.contains(focused)) return;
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
		<div ref={root} className={styles.list}>
			{rows.length === 0 && empty && <p className={styles.empty}>{empty}</p>}
			{shown.map((section) => (
				<section key={section.title} aria-label={section.title}>
					<h2 className={styles.section}>
						{section.title} <span>{section.rows.length}</span>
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
			{children && <div className={styles.after}>{children}</div>}
			<div className={styles.legend} aria-hidden>
				{legend.map(([key, label]) => (
					<span key={key}>
						<kbd>{key}</kbd> {label}
					</span>
				))}
			</div>
		</div>
	);
}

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
		<li className={styles.row} data-row={row.key} data-on={on || undefined} onPointerMove={on ? undefined : onSelect} onFocus={onSelect}>
			<span className={styles.dot} data-tone={row.dot} aria-hidden />
			<div className={styles.words}>
				{"href" in row.open ? (
					<a data-open="" className={styles.name} href={row.open.href}>{row.title}</a>
				) : (
					<button data-open="" type="button" className={styles.name} onClick={row.open.run}>{row.title}</button>
				)}
				{facts.length > 0 && <p className={styles.facts}>{facts.join(" · ")}</p>}
			</div>
			<div className={styles.end}>
				{row.end.filter(Boolean).map((each) => <span key={each}>{each}</span>)}
			</div>
			<div className={styles.actions}>
				{"run" in row.open && <Button density="compact" hierarchy="secondary" semantic="neutral" onClick={row.open.run}>Launch</Button>}
				{row.stop && <IconButton density="compact" hierarchy="tertiary" semantic="neutral" aria-label={`Stop ${row.title}`} onClick={row.stop}><StopCircleIcon /></IconButton>}
				{row.reply && <IconButton density="compact" hierarchy="tertiary" semantic="neutral" aria-label={`Message ${row.title}`} onClick={() => onReply(!replying)}><ChatBubbleIcon /></IconButton>}
			</div>
			{replying && row.reply && (
				<form
					className={styles.reply}
					onSubmit={(event) => {
						event.preventDefault();
						if (text.trim() === "") return;
						row.reply?.(text.trim());
						setText("");
						onReply(false);
					}}
				>
					<Input
						autoFocus
						aria-label={`Message ${row.title}`}
						placeholder="Message…"
						value={text}
						onValueChange={setText}
						onKeyDown={(event) => event.key === "Escape" && onReply(false)}
					/>
					<Button type="submit" disabled={text.trim() === ""}>Send</Button>
				</form>
			)}
		</li>
	);
}
