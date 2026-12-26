// The table that spreadsheets and CSV files share.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComponentProps, type ReactNode, useState } from "react";
import { type GridSortState, splitSearchHighlights } from "./csv-grid.ts";
import { ArrowDownIcon, ArrowUpIcon, Button, cn } from "./kit/kit.js";
import { markSelectable } from "./loading.ts";
import { messages } from "./messages.ts";

const ROWS_AT_ONCE = 500;

export function useTableControls() {
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<GridSortState>();
	const [rowLimit, setRowLimit] = useState(ROWS_AT_ONCE);
	return {
		query,
		sort,
		rowLimit,
		changeQuery(next: string) {
			setQuery(next);
			setRowLimit(ROWS_AT_ONCE);
		},
		toggleSort(column: number) {
			setSort((previous) => {
				if (previous?.column !== column) return { column, direction: "asc" };
				return previous.direction === "asc" ? { column, direction: "desc" } : undefined;
			});
		},
		showMore() {
			setRowLimit((limit) => limit + ROWS_AT_ONCE);
		},
		startOver() {
			setRowLimit(ROWS_AT_ONCE);
			setSort(undefined);
		},
	};
}

export function DataTable({
	columns,
	sort,
	onSort,
	remaining,
	onShowMore,
	children,
}: {
	readonly columns: readonly string[];
	readonly sort: GridSortState | undefined;
	readonly onSort: (column: number) => void;
	readonly remaining: number;
	readonly onShowMore: () => void;
	readonly children: readonly ReactNode[];
}) {
	const { t } = useMessages(messages);
	return (
		<div className="min-h-0 flex-1 overflow-auto">
			<table className="w-max min-w-full border-separate border-spacing-0 text-xs tabular-nums">
				<thead>
					<tr>
						<th className={cn(HEAD, "start-0 z-3 w-11 min-w-11")} scope="col">
							<span className="sr-only">{t("row")}</span>
						</th>
						{columns.map((label, index) => (
							<ColumnHead
								direction={sort?.column === index ? sort.direction : undefined}
								// biome-ignore lint/suspicious/noArrayIndexKey: two columns may share a name.
								key={index}
								label={label}
								onSort={() => onSort(index)}
							/>
						))}
					</tr>
				</thead>
				<tbody className="select-text" ref={(region) => markSelectable(region, children.length > 0)}>
					{children}
				</tbody>
			</table>
			{children.length === 0 ? <p className="p-6 text-center text-muted-foreground">{t("noMatches")}</p> : null}
			{remaining > 0 ? (
				<div className="sticky start-0 flex justify-center p-3">
					<Button onClick={onShowMore} size="sm" variant="outline">
						{t("loadMoreRows", remaining)}
					</Button>
				</div>
			) : null}
		</div>
	);
}

const HEAD =
	"sticky top-0 z-2 border-e border-b bg-[color-mix(in_srgb,var(--foreground)_4%,var(--background))] p-1 text-start font-medium whitespace-nowrap";

function ColumnHead({
	label,
	direction,
	onSort,
}: {
	readonly label: string;
	readonly direction: "asc" | "desc" | undefined;
	readonly onSort: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<th aria-sort={direction && (direction === "asc" ? "ascending" : "descending")} className={HEAD} scope="col">
			<Button
				aria-label={t("sortColumn", label)}
				className="w-full justify-start px-1.5 text-muted-foreground hover:text-foreground"
				onClick={onSort}
				size="xs"
				variant="ghost"
			>
				{label}
				{direction === "asc" ? <ArrowUpIcon /> : direction === "desc" ? <ArrowDownIcon /> : null}
			</Button>
		</th>
	);
}

export function RowNumber({ children }: { readonly children: number }) {
	return (
		<td className="sticky start-0 z-1 w-11 min-w-11 border-e border-b bg-[color-mix(in_srgb,var(--foreground)_4%,var(--background))] px-2 py-1.5 text-end text-muted-foreground select-none">
			{children}
		</td>
	);
}

export function Cell({ className, ...props }: ComponentProps<"td">) {
	return (
		<td
			className={cn(
				"max-w-105 border-e border-b px-2.5 py-1.5 align-top wrap-anywhere whitespace-pre-wrap",
				className,
			)}
			{...props}
		/>
	);
}

export function Highlighted({ text, query }: { readonly text: string; readonly query: string }) {
	if (!query.trim()) return text;
	return splitSearchHighlights(text, query).map((part, index) =>
		part.match ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text, in its order.
			<mark className="rounded-xs bg-warning/35 text-inherit" key={index}>
				{part.text}
			</mark>
		) : (
			part.text
		),
	);
}
