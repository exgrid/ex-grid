// A Sheet's Merged Cells across a file (ADR-0877 section 7), as ExSheet.Xlsx's MergedCellsFile carries them: every merge
// that hides nothing, both ways. A merge over cells that hold values opens as those cells, and the Open Report says so.

import type { XlsxMergedCell } from '@ex-grid/data-xlsx';
import { CellAddress, CellRange, MergedCells, type AnnotatedCell, type SheetDocumentCell } from '@ex-grid/sheet-engine';

/** The Merged Cells read from a file, and what of them the Open Report says: a `mergedCells` entry's details. */
export interface FileMergedCells {
    readonly merged: MergedCells;
    readonly notCarried: readonly string[];
}

/**
 * The Merged Cells a Sheet opens with: the file's, but for one a covered cell of which holds something or has a Note or a Comment
 * Thread, which Excel hides and counts and a Sheet never holds, or one over a table's cells (its range is the detail), and none at all where two share a cell (`shared`), as Excel drops
 * them all from such a file. A reference the file layer could not read is `unread`.
 */
export function mergedCellsFromFile(read: readonly XlsxMergedCell[], notRead: readonly string[], cells: readonly SheetDocumentCell[], annotations: readonly AnnotatedCell[], tables: readonly CellRange[]): FileMergedCells {
    const unread = notRead.length > 0 ? ['unread'] : [];
    if (read.length === 0) return { merged: MergedCells.none, notCarried: unread };
    const ranges = read.map(cell => new CellRange(new CellAddress(cell.firstRow, cell.firstColumn), new CellAddress(cell.lastRow, cell.lastColumn)));
    if (MergedCells.sharing(ranges) !== undefined) return { merged: MergedCells.none, notCarried: ['shared', ...unread] };
    const all = MergedCells.of(ranges);
    const hiding = new Set<CellRange>();
    for (const { address } of [...cells.filter(({ entry }) => entry !== undefined), ...annotations]) {
        const over = all.at(address);
        if (over !== undefined && !over.first.equals(address)) hiding.add(over);
    }
    for (const table of tables) for (const over of all.touching(table)) hiding.add(over);
    if (hiding.size === 0) return { merged: all, notCarried: unread };
    // The first in reading order stands for them all, as a Sheet's first cell of a kind does.
    const first = all.ranges.filter(range => hiding.has(range)).slice(0, 1).map(range => range.toString());
    return { merged: MergedCells.of(all.ranges.filter(range => !hiding.has(range))), notCarried: [...first, ...unread] };
}

/** The Merged Cells as the file layer writes them. */
export function mergedCellsToFile(merged: MergedCells): readonly XlsxMergedCell[] {
    return merged.ranges.map(({ first, last }) => ({ firstRow: first.row, firstColumn: first.column, lastRow: last.row, lastColumn: last.column }));
}
