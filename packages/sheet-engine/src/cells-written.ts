// How many cells an edit given ranges, not the cells themselves, may write (ADR-0050 item 10's note of 2026-12-26; C#'s
// CellsWritten.cs). Such an edit is as easily asked for over a whole Sheet as over two cells, and costs an Entry a cell.
import { rowCount } from './cell-address';
import type { CellRange } from './cell-range';
import { elementAt } from './must';
import { distinctNumbers, SheetRefusal } from './sheet-change';

/** The most cells one such edit writes: as many as one whole column holds. @internal */
export const mostCellsWritten = rowCount;

/** Whether `ranges` hold more cells than one edit writes, a cell several of them hold counted once. @internal */
export function areTooManyCells(ranges: readonly CellRange[]): boolean {
    if (ranges.reduce((count, range) => count + range.cellCount, 0) <= mostCellsWritten) return false;
    // Some may be the same cells: counted band by band, a band being rows between which no range begins or ends.
    const edges = distinctNumbers(ranges.flatMap(range => [range.first.row, range.last.row + 1]));
    const entering = ranges.toSorted((a, b) => a.first.row - b.first.row);
    let entered = 0;
    let across: CellRange[] = [];
    let count = 0;
    for (let i = 0; i + 1 < edges.length; i++) {
        const row = elementAt(edges, i);
        across = across.filter(range => range.last.row >= row);
        while (entered < entering.length && elementAt(entering, entered).first.row === row) across.push(elementAt(entering, entered++));
        count += columnsOf(across) * (elementAt(edges, i + 1) - row);
        if (count > mostCellsWritten) return true;
    }
    return false;
}

/** The refusal of `doing` it, such as `Pasting over`, to `ranges`, where they hold more cells than one edit writes. @internal */
export function tooManyCells(doing: string, ranges: readonly CellRange[]): SheetRefusal | undefined {
    if (!areTooManyCells(ranges)) return undefined;
    return tooManyCellsRefusal(`${doing} ${ranges.length === 1 ? elementAt(ranges, 0).toString() : `${String(ranges.length)} ranges`}`);
}

/** The refusal of an edit that would write more cells than one writes, `what` saying which. @internal */
export function tooManyCellsRefusal(what: string): SheetRefusal {
    return new SheetRefusal('tooManyCells', `${what} would write more than ${String(mostCellsWritten)} cells, the most one edit writes.`);
}

// How many columns any of `ranges` holds.
function columnsOf(ranges: readonly CellRange[]): number {
    let count = 0;
    let last = -1;
    for (const range of ranges.toSorted((a, b) => a.first.column - b.first.column)) {
        if (range.last.column <= last) continue;
        count += range.last.column - Math.max(range.first.column - 1, last);
        last = range.last.column;
    }
    return count;
}
