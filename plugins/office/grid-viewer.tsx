import type { Context } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewerProps, ViewedFile } from "@earendil-works/pi-roam/v1/web/files";
import { useMemo } from "react";
import { filterAndSortGridRows, parseCsvGrid } from "./csv-grid.ts";
import { Cell, DataTable, Highlighted, RowNumber, useTableControls } from "./data-table.tsx";
import { Frame, Nothing } from "./frame.tsx";
import { cn } from "./kit/kit.js";
import { fetchViewedBytes, useOfficeLoader } from "./loading.ts";
import { messages } from "./messages.ts";
import { Find, Toolbar } from "./toolbar.tsx";

async function loadDelimitedText(file: ViewedFile, ctx: Context): Promise<string> {
	const direct = await file.text(ctx);
	return direct ?? new TextDecoder("utf-8").decode(await fetchViewedBytes(file, ctx));
}

/** `.csv` and `.tsv`: a table to sort and filter. */
export function OfficeGridViewer({ file, line, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const text = useOfficeLoader(file, loadDelimitedText, onStatus);
	const { query, changeQuery, sort, toggleSort, rowLimit, showMore } = useTableControls();
	const parsed = useMemo(() => (text === undefined ? undefined : parseCsvGrid(text, file.name)), [text, file.name]);
	const rows = useMemo(() => (parsed ? filterAndSortGridRows(parsed.rows, query, sort) : []), [parsed, query, sort]);
	if (!parsed) return null;
	const marked = line !== undefined && line >= 2 ? line - 1 : undefined;
	return (
		<Frame data-office-viewer="grid">
			<Toolbar
				end={<Find found={t("rows", rows.length)} onChange={changeQuery} value={query} />}
				note={t("size", parsed.rows.length, parsed.headers.length)}
			>
				{null}
			</Toolbar>
			{parsed.headers.length === 0 ? (
				<Nothing text={t("emptyGrid")} />
			) : (
				<DataTable
					columns={parsed.headers}
					onShowMore={showMore}
					onSort={toggleSort}
					remaining={rows.length - rowLimit}
					sort={sort}
				>
					{rows.slice(0, rowLimit).map((row) => (
						<tr
							{...(row.sourceRowNumber === marked ? { "data-files-line-mark": "" } : {})}
							key={row.sourceRowNumber}
						>
							<RowNumber>{row.sourceRowNumber}</RowNumber>
							{parsed.headers.map((_, column) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: two columns may share a name.
								<Cell className={cn(row.sourceRowNumber === marked && "bg-info/15")} key={column}>
									<Highlighted query={query} text={row.cells[column] ?? ""} />
								</Cell>
							))}
						</tr>
					))}
				</DataTable>
			)}
		</Frame>
	);
}
