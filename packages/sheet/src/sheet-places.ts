// Where a Sheet's rows and columns stand in the grid (ADR-0731 section 3): the grid is shown the rows and columns the
// Sheet does not hide, in order, so grid row i is the i-th row not hidden and grid column j the j-th column not
// hidden. Every place ExSheet turns a grid position into a Sheet address, or back, goes through this one mapping. Where
// nothing is hidden it is the identity, and a Sheet reads as it always has.

import type { CellPosition, HeadingGap, SelectionRange } from '@ex-grid/core';
import { CellAddress, CellRange, HiddenPositions, type FillDirection, type Sheet } from '@ex-grid/sheet-engine';

/** The grid's rows and columns of one Sheet as it stands: those it does not hide. */
export class SheetPlaces {
    readonly #rows: HiddenPositions;
    readonly #columns: HiddenPositions;
    readonly #sheetRows: number;
    readonly #sheetColumns: number;

    /** The rows the grid shows. */
    readonly rowCount: number;
    /** The columns the grid shows. */
    readonly columnCount: number;

    private constructor(rows: HiddenPositions, columns: HiddenPositions, sheetRows: number, sheetColumns: number) {
        this.#rows = rows;
        this.#columns = columns;
        this.#sheetRows = sheetRows;
        this.#sheetColumns = sheetColumns;
        this.rowCount = sheetRows - rows.hiddenBefore(sheetRows);
        this.columnCount = sheetColumns - columns.hiddenBefore(sheetColumns);
    }

    /** The places of `sheet` as it stands, inside its Workbook's size (ADR-0460). */
    static of(sheet: Sheet): SheetPlaces {
        const { rows, columns } = sheet.workbook.size;
        return new SheetPlaces(rowsNotShown(sheet), sheet.hiddenColumns, rows, columns);
    }

    /** Whether these are the places of `sheet` as it stands now. */
    isOf(sheet: Sheet): boolean {
        const { rows, columns } = sheet.workbook.size;
        return rows === this.#sheetRows && columns === this.#sheetColumns
            && rowsNotShown(sheet).equals(this.#rows) && sheet.hiddenColumns.equals(this.#columns);
    }

    /** Whether nothing is hidden, so a grid position is the Sheet's own. */
    get showsAll(): boolean {
        return this.#rows.isEmpty && this.#columns.isEmpty;
    }

    /** The rows the grid does not show: those the Sheet hides and those its AutoFilter leaves out (ADR-0733 section 1). */
    get hiddenRows(): HiddenPositions {
        return this.#rows;
    }

    /** The columns the Sheet hides. */
    get hiddenColumns(): HiddenPositions {
        return this.#columns;
    }

    /** The Sheet row the grid shows at `row`. */
    sheetRow(row: number): number {
        return this.#rows.positionOfShown(row);
    }

    /** The Sheet column the grid shows at `column`. */
    sheetColumn(column: number): number {
        return this.#columns.positionOfShown(column);
    }

    /** The Row Heading's label of the grid's `row`: the Sheet's row number, which skips where rows are hidden. */
    readonly rowLabel = (row: number): string => String(this.sheetRow(row) + 1);

    /** The number the grid's words name its `row` by: the Sheet's row number, as its Row Heading shows it. */
    readonly rowNumber = (row: number): number => this.sheetRow(row) + 1;

    /** Which edge of the grid's `row` hidden rows lie beside, which its Row Heading marks (ADR-0731 section 3). */
    readonly rowGap = (row: number): HeadingGap | undefined => {
        const at = this.sheetRow(row);
        return gapOf(at > 0 && this.#rows.has(at - 1), at + 1 < this.#sheetRows && this.#rows.has(at + 1));
    };

    /** Which edge of the Sheet's `column` hidden columns lie beside, which its Column Heading marks. */
    columnGap(column: number): HeadingGap | undefined {
        return gapOf(column > 0 && this.#columns.has(column - 1), column + 1 < this.#sheetColumns && this.#columns.has(column + 1));
    }

    /** The grid row that shows the Sheet's `row`, or `undefined` where it is hidden. */
    gridRow(row: number): number | undefined {
        return this.#rows.has(row) ? undefined : this.#rows.shownIndexOf(row);
    }

    /** The grid column that shows the Sheet's `column`, or `undefined` where it is hidden. */
    gridColumn(column: number): number | undefined {
        return this.#columns.has(column) ? undefined : this.#columns.shownIndexOf(column);
    }

    /** The Sheet address of the grid's cell at `position`. */
    address(position: CellPosition): CellAddress {
        return new CellAddress(this.sheetRow(position.row), this.sheetColumn(position.column));
    }

    /** The grid's cell that shows `address`, or `undefined` where its row or its column is hidden. */
    position(address: CellAddress): CellPosition | undefined {
        const row = this.gridRow(address.row);
        const column = this.gridColumn(address.column);
        return row === undefined || column === undefined ? undefined : { row, column };
    }

    /**
     * The Sheet's range a grid rectangle covers: from the Sheet cell of its top-left to that of its bottom-right, the
     * hidden rows and columns between included, as Excel's selection of rows 4 to 7 over hidden 5 and 6 is 4:7
     * (ADR-0731 section 3).
     */
    range(range: SelectionRange): CellRange {
        return new CellRange(
            new CellAddress(this.sheetRow(range.topRow), this.sheetColumn(range.leftColumn)),
            new CellAddress(this.sheetRow(range.topRow + range.rowCount - 1), this.sheetColumn(range.leftColumn + range.columnCount - 1)));
    }

    /**
     * What a fill from the grid's `source` over its `target` writes: the Sheet's cells from beside the source to the end of
     * the target, the hidden rows and columns between the two included as those inside the target are, which Excel writes
     * where they are hidden by hand (ADR-0731 section 4).
     */
    filled(source: SelectionRange, target: SelectionRange, direction: FillDirection): CellRange {
        const from = this.range(source);
        const { first, last } = this.range(target);
        const top = direction === 'down' ? from.last.row + 1 : first.row;
        const left = direction === 'right' ? from.last.column + 1 : first.column;
        const bottom = direction === 'up' ? from.first.row - 1 : last.row;
        const right = direction === 'left' ? from.first.column - 1 : last.column;
        return new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
    }

    /**
     * The grid rectangle that shows `range`: from its first shown row and column to its last, or `undefined` where every
     * row or every column of it is hidden. A whole row or column runs over Excel's size, and is shown as far as the Sheet
     * Size's own edge (ADR-0460).
     */
    selection(range: CellRange): SelectionRange | undefined {
        const top = this.#rows.shownIndexOf(range.first.row);
        const bottom = Math.min(this.#rows.shownIndexOf(range.last.row + 1), this.rowCount) - 1;
        const left = this.#columns.shownIndexOf(range.first.column);
        const right = Math.min(this.#columns.shownIndexOf(range.last.column + 1), this.columnCount) - 1;
        if (bottom < top || right < left) return undefined;
        return { topRow: top, leftColumn: left, rowCount: bottom - top + 1, columnCount: right - left + 1 };
    }

    /** How many of the Sheet's first `count` rows the grid shows: the grid's count of the Sheet's leading rows. */
    shownRowsOf(count: number): number {
        return count - this.#rows.hiddenBefore(count);
    }

    /** How many of the Sheet's first `count` columns the grid shows. */
    shownColumnsOf(count: number): number {
        return count - this.#columns.hiddenBefore(count);
    }
}

// The rows a Sheet's grid does not show: those it hides and those its AutoFilter leaves out, one set, so the grid is shown
// the rows that are neither through this one mapping (ADR-0733 section 1).
function rowsNotShown(sheet: Sheet): HiddenPositions {
    const filtered = sheet.filteredRows;
    if (filtered.isEmpty) return sheet.hiddenRows;
    // Merged in one pass: a filter over a long Sheet leaves out tens of thousands of runs.
    return HiddenPositions.of([...sheet.hiddenRows.runs, ...filtered.runs]);
}

function gapOf(before: boolean, after: boolean): HeadingGap | undefined {
    if (before) return after ? 'both' : 'before';
    return after ? 'after' : undefined;
}
