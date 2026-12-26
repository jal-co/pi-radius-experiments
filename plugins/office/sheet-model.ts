// A workbook's sheet as rows of text, with its formulas, links, comments and merged cells.
import * as XLSX from "@e965/xlsx";
import { sanitizeSafeHref } from "./dom-sanitize.ts";

const MAX_SHEET_COLS = 200;

export interface SheetCellDisplay {
	readonly text: string;
	readonly formula?: string | undefined;
	readonly href?: string | undefined;
	readonly comment?: string | undefined;
}

export interface ParsedSheetModel {
	readonly colLetters: readonly string[];
	readonly rowCount: number;
	readonly startRow: number;
	readonly startCol: number;
	readonly cells: readonly (readonly SheetCellDisplay[])[];
	readonly mergeOrigins: ReadonlyMap<string, { readonly rowSpan: number; readonly colSpan: number }>;
	readonly coveredCells: ReadonlySet<string>;
}

export function buildSheetModel(ws: XLSX.WorkSheet | undefined): ParsedSheetModel {
	if (!ws || !ws["!ref"]) {
		return {
			colLetters: [],
			rowCount: 0,
			startRow: 0,
			startCol: 0,
			cells: [],
			mergeOrigins: new Map(),
			coveredCells: new Set(),
		};
	}
	const range = XLSX.utils.decode_range(ws["!ref"]);
	const startRow = range.s.r;
	const startCol = range.s.c;
	const endCol = Math.min(range.e.c, startCol + MAX_SHEET_COLS - 1);
	const endRow = range.e.r;

	const colLetters: string[] = [];
	for (let c = startCol; c <= endCol; c += 1) {
		colLetters.push(XLSX.utils.encode_col(c));
	}

	const mergeOrigins = new Map<string, { readonly rowSpan: number; readonly colSpan: number }>();
	const coveredCells = new Set<string>();
	for (const merge of ws["!merges"] ?? []) {
		const mrEndCol = Math.min(merge.e.c, endCol);
		if (merge.s.c > endCol) continue;
		const rowSpan = merge.e.r - merge.s.r + 1;
		const colSpan = mrEndCol - merge.s.c + 1;
		if (rowSpan > 1 || colSpan > 1) {
			mergeOrigins.set(`${merge.s.r}:${merge.s.c}`, { rowSpan, colSpan });
			for (let r = merge.s.r; r <= merge.e.r; r += 1) {
				for (let c = merge.s.c; c <= mrEndCol; c += 1) {
					if (r === merge.s.r && c === merge.s.c) continue;
					coveredCells.add(`${r}:${c}`);
				}
			}
		}
	}

	const cells: SheetCellDisplay[][] = [];
	for (let r = startRow; r <= endRow; r += 1) {
		const rowArr: SheetCellDisplay[] = [];
		for (let c = startCol; c <= endCol; c += 1) {
			const addr = XLSX.utils.encode_cell({ r, c });
			const cell = ws[addr] as XLSX.CellObject | undefined;
			if (!cell) {
				rowArr.push({ text: "" });
				continue;
			}
			let text = "";
			try {
				text = XLSX.utils.format_cell(cell);
			} catch {
				text = cell.v !== undefined && cell.v !== null ? String(cell.v) : "";
			}
			const formula = cell.f ? `=${cell.f}` : undefined;
			const href = cell.l?.Target ? sanitizeSafeHref(cell.l.Target) : undefined;
			const comment =
				cell.c && cell.c.length > 0
					? cell.c.map((entry) => (entry.a ? `${entry.a}: ${entry.t ?? ""}` : (entry.t ?? ""))).join("\n")
					: undefined;
			rowArr.push({
				text,
				...(formula !== undefined ? { formula } : {}),
				...(href !== undefined ? { href } : {}),
				...(comment !== undefined ? { comment } : {}),
			});
		}
		cells.push(rowArr);
	}

	return {
		colLetters,
		rowCount: cells.length,
		startRow,
		startCol,
		cells,
		mergeOrigins,
		coveredCells,
	};
}
