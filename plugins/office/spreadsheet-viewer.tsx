import * as XLSX from "@e965/xlsx";
import type { Context } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewerProps, ViewedFile } from "@earendil-works/pi-roam/v1/web/files";
import { useMemo, useState } from "react";
import { filterAndSortGridRows } from "./csv-grid.ts";
import { Cell, DataTable, Highlighted, RowNumber, useTableControls } from "./data-table.tsx";
import { Frame, Nothing } from "./frame.tsx";
import {
	cn,
	DropdownMenuCheckboxItem,
	DropdownMenuItem,
	DropdownMenuSeparator,
	Popover,
	PopoverContent,
	PopoverTrigger,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "./kit/kit.js";
import { fetchViewedBytes, triggerClientDownload, useOfficeLoader } from "./loading.ts";
import { messages } from "./messages.ts";
import { buildSheetModel, type SheetCellDisplay } from "./sheet-model.ts";
import { Find, MoreMenu, Toolbar } from "./toolbar.tsx";

async function loadWorkbook(file: ViewedFile, ctx: Context): Promise<XLSX.WorkBook> {
	return XLSX.read(await fetchViewedBytes(file, ctx), {
		type: "array",
		cellFormula: true,
		cellNF: true,
		cellDates: true,
	});
}

/** `.xlsx`, `.ods` and `.xls`: a tab for each sheet under a table to sort and filter. */
export function OfficeSpreadsheetViewer({ file, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const workbook = useOfficeLoader(file, loadWorkbook, onStatus);
	const [selected, setSelected] = useState("");
	const [showFormulae, setShowFormulae] = useState(false);
	const [showComments, setShowComments] = useState(true);
	const { query, changeQuery, sort, toggleSort, rowLimit, showMore, startOver } = useTableControls();

	const names = workbook?.SheetNames ?? [];
	const active = names.includes(selected) ? selected : (names[0] ?? "");
	const model = useMemo(() => (workbook ? buildSheetModel(workbook.Sheets[active]) : undefined), [workbook, active]);
	const rows = useMemo(() => {
		const texts = (model?.cells ?? []).map((row) =>
			row.map((cell) => (showFormulae && cell.formula ? cell.formula : cell.text)),
		);
		return filterAndSortGridRows(texts, query, sort);
	}, [model, showFormulae, query, sort]);
	if (!workbook || !model) return null;

	const sheet = workbook.Sheets[active];
	const save = (kind: "csv" | "json") => {
		if (!sheet) return;
		const [text, type] =
			kind === "csv"
				? [XLSX.utils.sheet_to_csv(sheet), "text/csv"]
				: [JSON.stringify(XLSX.utils.sheet_to_json(sheet, { defval: null }), null, 2), "application/json"];
		triggerClientDownload(new Blob([text], { type: `${type};charset=utf-8` }), `${active || "sheet"}.${kind}`);
	};
	// Merged cells only make sense while every row stands in its place.
	const inPlace = !query.trim() && sort === undefined;

	return (
		<Frame data-office-viewer="spreadsheet">
			<Toolbar
				end={
					<>
						<Find found={t("rows", rows.length)} onChange={changeQuery} value={query} />
						<MoreMenu>
							<DropdownMenuCheckboxItem checked={showFormulae} onCheckedChange={setShowFormulae}>
								{t("toggleFormulae")}
							</DropdownMenuCheckboxItem>
							<DropdownMenuCheckboxItem checked={showComments} onCheckedChange={setShowComments}>
								{t("toggleComments")}
							</DropdownMenuCheckboxItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem onSelect={() => save("csv")}>{t("exportCsv")}</DropdownMenuItem>
							<DropdownMenuItem onSelect={() => save("json")}>{t("exportJson")}</DropdownMenuItem>
						</MoreMenu>
					</>
				}
				note={t("size", model.rowCount, model.colLetters.length)}
			>
				{null}
			</Toolbar>
			<Tabs
				className="min-h-0 flex-1 gap-0"
				onValueChange={(name: string) => {
					setSelected(name);
					startOver();
				}}
				value={active}
			>
				<div className="order-1 shrink-0 overflow-x-auto border-t p-2">
					<TabsList aria-label={t("workbookSheets")}>
						{names.map((name, index) => {
							const hidden = Boolean(workbook.Workbook?.Sheets?.[index]?.Hidden);
							return (
								<TabsTrigger
									aria-label={hidden ? t("hiddenSheet", name) : undefined}
									className={cn("px-2.5", hidden && "italic")}
									key={name}
									value={name}
								>
									{name}
								</TabsTrigger>
							);
						})}
					</TabsList>
				</div>
				<TabsContent className="flex min-h-0 flex-1 flex-col" value={active}>
					{model.rowCount === 0 ? (
						<Nothing text={t("emptySheet")} />
					) : (
						<DataTable
							columns={model.colLetters}
							onShowMore={showMore}
							onSort={toggleSort}
							remaining={rows.length - rowLimit}
							sort={sort}
						>
							{rows.slice(0, rowLimit).map(({ sourceRowNumber }) => {
								const row = model.startRow + sourceRowNumber - 1;
								const cells = model.cells[sourceRowNumber - 1] ?? [];
								return (
									<tr key={sourceRowNumber}>
										<RowNumber>{row + 1}</RowNumber>
										{model.colLetters.map((letter, index) => {
											const at = `${row}:${model.startCol + index}`;
											if (inPlace && model.coveredCells.has(at)) return null;
											const merged = inPlace ? model.mergeOrigins.get(at) : undefined;
											const cell = cells[index] ?? { text: "" };
											return (
												<Cell
													className={cn(showFormulae && cell.formula && "font-mono text-muted-foreground")}
													colSpan={merged?.colSpan}
													key={letter}
													rowSpan={merged?.rowSpan}
												>
													<CellText cell={cell} formulae={showFormulae} query={query} />
													{showComments && cell.comment ? <CellComment text={cell.comment} /> : null}
												</Cell>
											);
										})}
									</tr>
								);
							})}
						</DataTable>
					)}
				</TabsContent>
			</Tabs>
		</Frame>
	);
}

function CellText({
	cell,
	formulae,
	query,
}: {
	readonly cell: SheetCellDisplay;
	readonly formulae: boolean;
	readonly query: string;
}) {
	if (formulae && cell.formula) return <Highlighted query={query} text={cell.formula} />;
	if (!cell.href) return <Highlighted query={query} text={cell.text} />;
	return (
		<a
			className="text-primary underline underline-offset-2"
			href={cell.href}
			rel="noopener noreferrer"
			target="_blank"
		>
			<Highlighted query={query} text={cell.text || cell.href} />
		</a>
	);
}

function CellComment({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	return (
		<Popover>
			<PopoverTrigger
				aria-label={t("cellComment")}
				className="relative ms-1.5 inline-block size-2 rounded-full bg-warning align-super outline-none after:absolute after:-inset-2 focus-visible:ring-3 focus-visible:ring-ring/50"
			/>
			<PopoverContent align="start" className="max-h-64 w-64 overflow-y-auto font-sans whitespace-pre-wrap">
				{text}
			</PopoverContent>
		</Popover>
	);
}
