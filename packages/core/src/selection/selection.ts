import { cell, cellText, sameCell, type CellPosition, type CycleOrder, type GridDirection, type GridExtent } from './cell';
import { firstCell, spanWithin, type MergedRanges } from './merged-ranges';
import {
    bottomRow, boundingRange, rangeCellCount, rangeContains, rightColumn, sameRange, selectionRange, spansEveryColumn, spansEveryRow,
    subtractArea, type SelectionRange,
} from './range';
import { elementAt, unreachable } from '../must';

/**
 * The selection as a Consumer reads it: a list of rectangles in position space, one Focus (Excel's
 * active cell, which typing enters and the Name Box names) and the range that holds it (ADR-0011,
 * ADR-0012, ADR-0052). It never changes; each gesture makes a new one.
 *
 * Its positions are positions in the current order, so it is dropped, never remapped, when the order
 * or the visible columns change (ADR-0011).
 * @public
 */
export interface GridSelection {
    /**
     * The rectangles in the order they were made, which is also the order Enter and Tab cycle through
     * them (ADR-0012) and the order they are painted in (ADR-0008). A take-out puts a range's fragments
     * where the range stood, bottom to top, as Excel's `Selection.Address` lists them (ADR-0052).
     */
    readonly ranges: readonly SelectionRange[];
    /** Whether nothing is selected. The Focus, the Extent and the Focus range are then undefined. */
    readonly isEmpty: boolean;
    /**
     * Excel's active cell (ADR-0052): the one cell typing enters, the Cell Editor opens on, the Name Box
     * names and `aria-activedescendant` points at. It stays where it is while a range is extended, and
     * Enter and Tab move it inside the selection without changing the selection. Always inside the
     * Focus range; undefined when nothing is selected. On a Merged Cell it is the merge's first cell (ADR-0877).
     */
    readonly focus: CellPosition | undefined;
    /** The cells the Focus takes: its own, or every cell of the Merged Cell it is on (ADR-0877). Undefined when nothing is
     * selected. */
    readonly focusSpan: SelectionRange | undefined;
    /**
     * The end of the Focus range that moves when it is extended, by Shift+arrow, Shift+click,
     * Ctrl+Shift+arrow or a drag, and that the grid keeps in view while it is (ADR-0052). On each axis it
     * is the edge opposite the Focus; where the Focus is on neither edge of an axis, it is the Focus's
     * own row or column, and an extension along that axis changes nothing. In a range that grew to hold whole
     * Merged Cells it is where the gesture had come to (ADR-0877). Undefined when nothing is selected.
     */
    readonly extent: CellPosition | undefined;
    /** The range holding the Focus, the one an extension, Ctrl+Space, Shift+Space and Ctrl+. act on
     * (ADR-0052). Undefined when nothing is selected. */
    readonly focusRange: SelectionRange | undefined;
    /**
     * The selected-cell count for the status display: the sum of the rectangles' areas, so it needs no
     * data (ADR-0014). Overlapping ranges count twice, as Excel's status bar counts them.
     */
    readonly cellCount: number;
    /** Whether the cell lies in any range. */
    contains(position: CellPosition): boolean;
    /** Whether every cell of the column is selected, whichever ranges hold them: the column is wholly
     * selected, and a Ctrl+click on its Heading takes it out (ADR-0050, item 1). */
    coversColumn(column: number, extent: GridExtent): boolean;
    /** Whether every cell of the row is selected, whichever ranges hold them (ADR-0050, item 1). */
    coversRow(row: number, extent: GridExtent): boolean;
    /**
     * The columns covered by a range that spans every row, ascending, each once: what resizing several
     * whole columns at once acts on (ADR-0016). A range short of any row selects cells, not columns.
     */
    wholeColumns(extent: GridExtent): readonly number[];
    /** Whether the other selection was made by the same gestures: the same ranges in the same order, the
     * same Focus, and the same range holding it (ADR-0003). */
    equals(other: GridSelection): boolean;
}

/**
 * The selection and the transitions that make it (ADR-0011, ADR-0012, ADR-0052). Every gesture is a
 * pure transition returning a new value, and each takes the current extent, because the selection never
 * holds data-dependent bounds.
 *
 * Extending a range moves its Extent, the end opposite the Focus; the Focus stays where it is. Which
 * range holds the Focus is stored, never derived from geometry: ranges can overlap, and inferring
 * membership from coordinates would pick an arbitrary one of them.
 *
 * Dropping the selection is the holder's act: when the Row Sequence Version or the visible columns
 * change, the holder takes `Selection.empty` (ADR-0011). A transition applied to a selection that no
 * longer fits the extent throws: that is a missed drop, and positions would quietly name other cells.
 *
 * A drag is not a transition of its own: the press is a click and each move a Shift+click, and a drag
 * across Headings maps the same way onto the whole-column and whole-row transitions (ADR-0050, item 1).
 *
 * Under Merged Cells (ADR-0877) a range a transition makes of cells grows until it cuts none, while one made of
 * whole columns or whole rows stays what was pressed; and the Focus stands on a merge's first cell and takes all of it.
 */
export class Selection implements GridSelection {
    /** Nothing selected: no range, and no Focus or Extent. */
    static readonly empty = new Selection([], cell(0, 0), 0, []);

    readonly ranges: readonly SelectionRange[];
    readonly #focus: CellPosition;
    /** The index of the range holding the Focus. Meaningless when empty. */
    readonly #focusRangeIndex: number;
    /**
     * For each range, which range the user made it as: a number that rises with the order of making. The
     * fragments a take-out leaves share the number of the range they were cut from, which is what "the
     * range made last" means after a take-out (ADR-0052, "What the third run settled").
     */
    readonly #origins: readonly number[];
    /** The cells the Focus takes (ADR-0877). */
    readonly #span: SelectionRange;
    /** The cell of the span the Focus came by, whose row or column a move goes on along. */
    readonly #cameBy: CellPosition;
    /** The Focus range as the gesture drew it, before it grew to cut no Merged Cell: what the next extension draws on from. */
    readonly #drawn: SelectionRange;

    private constructor(
        ranges: readonly SelectionRange[], focus: CellPosition, focusRangeIndex: number, origins?: readonly number[],
        merged: { readonly span?: SelectionRange; readonly cameBy?: CellPosition; readonly drawn?: SelectionRange } = {}) {
        const { span = selectionRange(focus.row, focus.column, 1, 1), cameBy = focus, drawn = ranges[focusRangeIndex] ?? span } = merged;
        if (ranges.length > 0) {
            const holder = ranges[focusRangeIndex];
            if (holder === undefined || !rangeContains(holder, focus)) {
                throw new Error('Internal: the Focus range index must name a range containing the Focus (ADR-0052).');
            }
        }
        const made = origins ?? (ranges.length === 0 ? [] : ranges.length === 1 ? [0] : undefined);
        if (made === undefined) {
            throw new Error('Internal: several ranges need their origins (ADR-0052).');
        }
        if (made.length !== ranges.length) {
            throw new Error('Internal: every range has one origin (ADR-0052).');
        }
        this.ranges = Object.freeze([...ranges]);
        this.#focus = focus;
        this.#focusRangeIndex = focusRangeIndex;
        this.#origins = Object.freeze([...made]);
        this.#span = span;
        this.#cameBy = cameBy;
        this.#drawn = drawn;
    }

    get isEmpty(): boolean {
        return this.ranges.length === 0;
    }

    get focus(): CellPosition | undefined {
        return this.isEmpty ? undefined : this.#focus;
    }

    get extent(): CellPosition | undefined {
        return this.isEmpty ? undefined : extentOf(this.#drawn, this.#focus, this.#span);
    }

    /** The cell of {@link focusSpan} the Focus came by, which a move goes on from: on a Merged Cell not always its first. Undefined when
     * nothing is selected. */
    get cameBy(): CellPosition | undefined {
        return this.isEmpty ? undefined : this.#cameBy;
    }

    get focusSpan(): SelectionRange | undefined {
        return this.isEmpty ? undefined : this.#span;
    }

    /** Whether what is selected is one cell, a Merged Cell being one (ADR-0877). */
    get isOneCell(): boolean {
        return this.ranges.length === 1 && (sameRange(this.#heldRange, this.#span) || rangeCellCount(this.#heldRange) === 1);
    }

    get focusRange(): SelectionRange | undefined {
        return this.isEmpty ? undefined : this.#heldRange;
    }

    get #heldRange(): SelectionRange {
        return elementAt(this.ranges, this.#focusRangeIndex);
    }

    /**
     * The top-left cell of the range made last: where one value of plain text is pasted alone over a
     * selection of more than one cell (ADR-0014, amended 2026-09-29). When a take-out has cut that range
     * into fragments, it is the first cell, by rows, of the fragments, as a take-out's own Focus is
     * (ADR-0052). Undefined when nothing is selected.
     */
    get topLeftOfRangeMadeLast(): CellPosition | undefined {
        if (this.isEmpty) {
            return undefined;
        }
        // Walked, not spread into one call: a Consumer places as many ranges as rows meet its condition (ADR-0050,
        // item 4), more than a call takes arguments.
        let last = -1;
        for (const origin of this.#origins) last = Math.max(last, origin);
        let first: CellPosition | undefined;
        this.ranges.forEach((range, i) => {
            if (this.#origins[i] !== last) {
                return;
            }
            if (first === undefined || range.topRow < first.row || (range.topRow === first.row && range.leftColumn < first.column)) {
                first = cell(range.topRow, range.leftColumn);
            }
        });
        return first;
    }

    get cellCount(): number {
        let sum = 0;
        for (const range of this.ranges) {
            sum += rangeCellCount(range);
        }
        // A number is exact only up to 2^53; past it the count would be a neighbouring one that looks
        // right. C# counts in a long and reaches it (ADR-0011, SL-2); here it is refused (spine, rule 1).
        if (!Number.isSafeInteger(sum)) {
            throw new RangeError(`The selection holds more cells than a number counts exactly (${sum} is past 2^53).`);
        }
        return sum;
    }

    contains(position: CellPosition): boolean {
        return this.ranges.some(range => rangeContains(range, position));
    }

    coversColumn(column: number, extent: GridExtent): boolean {
        return this.#coversLine(
            extent.rowCount,
            range => range.leftColumn <= column && column <= rightColumn(range),
            range => [range.topRow, bottomRow(range)]);
    }

    coversRow(row: number, extent: GridExtent): boolean {
        return this.#coversLine(
            extent.columnCount,
            range => range.topRow <= row && row <= bottomRow(range),
            range => [range.leftColumn, rightColumn(range)]);
    }

    /** Whether the ranges crossing a line `length` long cover every position of it between them. */
    #coversLine(
        length: number, crossing: (range: SelectionRange) => boolean, span: (range: SelectionRange) => [number, number]): boolean {
        if (this.isEmpty || length <= 0) {
            return false;
        }
        const spans = this.ranges.filter(crossing).map(span).toSorted((a, b) => a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]);
        let covered = 0;
        for (const [first, last] of spans) {
            if (first > covered) {
                return false;
            }
            covered = Math.max(covered, last + 1);
        }
        return covered >= length;
    }

    wholeColumns(extent: GridExtent): readonly number[] {
        if (this.isEmpty || isDegenerate(extent)) {
            return [];
        }
        const columns = new Set<number>();
        for (const range of this.ranges) {
            if (!spansEveryRow(range, extent)) {
                continue;
            }
            for (let c = range.leftColumn; c <= rightColumn(range); c++) {
                columns.add(c);
            }
        }
        return [...columns].toSorted((a, b) => a - b);
    }

    equals(other: GridSelection): boolean {
        if (other === this) {
            return true;
        }
        if (!(other instanceof Selection) || this.ranges.length !== other.ranges.length) {
            return false;
        }
        if (!this.ranges.every((range, i) => sameRange(range, elementAt(other.ranges, i)))) {
            return false;
        }
        if (this.isEmpty) {
            return true;
        }
        return sameCell(this.#focus, other.#focus)
            && this.#focusRangeIndex === other.#focusRangeIndex
            && sameRange(this.#span, other.#span) && sameCell(this.#cameBy, other.#cameBy) && sameRange(this.#drawn, other.#drawn)
            && this.#origins.every((origin, i) => origin === other.#origins[i]);
    }

    /** Click: the Focus is the cell and the selection collapses to it (ADR-0012), or to the Merged Cell it is part of (ADR-0877). */
    click(position: CellPosition, extent: GridExtent): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireInside(position, extent);
        return Selection.#collapse(position, extent);
    }

    /**
     * Shift+click, and each move of a drag: the Focus stays, and the range holding it is redrawn from the
     * Focus to the cell, which becomes its Extent (ADR-0052). The target is the cell the user pointed at,
     * so the range is redrawn even where Enter or Tab had walked the Focus inside it. The other ranges
     * stand. From nothing selected it is a click.
     */
    extendTo(position: CellPosition, extent: GridExtent): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireInside(position, extent);
        if (this.isEmpty) {
            return Selection.#collapse(position, extent);
        }
        this.#requireFits(extent);
        return this.#redrawn(boundingRange(this.#span, selectionRange(position.row, position.column, 1, 1)), extent);
    }

    /**
     * Ctrl+click (ADR-0012, ADR-0052). On a cell not selected: adds a 1×1 range holding the Focus, the
     * range made last. On a selected cell: takes it out of every range containing it, each giving way in
     * place to its fragments, and the Focus goes to the first remaining cell, by rows, of the range made
     * last. The only selected cell cannot be taken out: the selection is returned as it was. A Merged Cell is
     * added and taken out whole (ADR-0877).
     */
    toggleRange(position: CellPosition, extent: GridExtent): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireInside(position, extent);
        if (this.isEmpty) {
            return Selection.#collapse(position, extent);
        }
        this.#requireFits(extent);
        const single = spanOf(position, extent);
        return this.contains(position) ? this.#takeOut(single, extent) : this.#add(single, firstCell(single), extent);
    }

    /**
     * Ctrl+click on a Column Heading, or on a plain grid's column header (ADR-0050, item 1). On a column
     * not wholly selected: adds the whole column as the range made last, with the Focus on `focusRow` of
     * it (the holder passes its first visible row). On a column wholly selected: takes it out of every
     * range, and the Focus follows the take-out rule of a Ctrl+click on a cell. A take-out that would
     * leave nothing selected changes nothing. From nothing selected, the column alone.
     */
    toggleColumn(column: number, extent: GridExtent, focusRow: number): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireColumn(column, extent);
        if (this.isEmpty) {
            return this.selectColumn(column, extent, focusRow);
        }
        this.#requireFits(extent);
        const whole = selectionRange(0, column, extent.rowCount, 1);
        return this.coversColumn(column, extent)
            ? this.#takeOut(whole, extent)
            : this.#add(whole, headingFocus(whole, cell(clamp(wholeNumber(focusRow, 'focusRow'), 0, extent.rowCount - 1), column), extent, 'row'), extent);
    }

    /** Ctrl+click on a Row Heading (ADR-0050, item 1): toggleColumn on the other axis, with the Focus on
     * `focusColumn` of an added row (the holder passes its first visible column). */
    toggleRow(row: number, extent: GridExtent, focusColumn: number): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireRow(row, extent);
        if (this.isEmpty) {
            return this.selectRow(row, extent, focusColumn);
        }
        this.#requireFits(extent);
        const whole = selectionRange(row, 0, 1, extent.columnCount);
        return this.coversRow(row, extent)
            ? this.#takeOut(whole, extent)
            : this.#add(whole, headingFocus(whole, cell(row, clamp(wholeNumber(focusColumn, 'focusColumn'), 0, extent.columnCount - 1)), extent, 'column'), extent);
    }

    /** Arrow: collapses the selection to one cell and moves it from the Focus, clamped at the grid's edge
     * (ADR-0012). Nothing selected stays so: there is no Focus to start from. From a Merged Cell it leaves by the edge it
     * points to, along the row or column the Focus came by (ADR-0877). */
    move(direction: GridDirection, extent: GridExtent): Selection {
        return this.#moveFocusTo(extent, () => step(this.#leaving(direction), direction, extent));
    }

    /**
     * Shift+arrow: the Extent moves one step and the Focus stays, so the range holding the Focus grows or
     * shrinks, and shrinking back through the Focus flips it (ADR-0052). Where the Focus is on neither
     * edge of the axis, the key changes nothing. The other axis keeps its span, so whole columns stay
     * whole under ← and → and whole rows under ↑ and ↓ (ADR-0012). Under Merged Cells the Extent goes on until the
     * range changes (ADR-0877).
     */
    extend(direction: GridDirection, extent: GridExtent): Selection {
        return this.#extendAlong(extent, direction, from => step(from, direction, extent));
    }

    /**
     * Ctrl+arrow: collapses and moves the Focus. With no edge answer, to the last or first row or column:
     * not Excel's block edge, which the grid cannot find without the data (ADR-0011). With one, to the
     * cell the Consumer names for the Focus and the direction, where the data ends (ADR-0050, item 2).
     * An answer off the Focus's line, behind it or outside the grid is refused by name rather than
     * followed.
     */
    moveToEdge(direction: GridDirection, extent: GridExtent, edge?: EdgeAnswer): Selection {
        return this.#moveFocusTo(extent, () => edge === undefined
            ? edgeOf(this.#leaving(direction), direction, extent)
            : answered(edge, this.#leaving(direction), direction, extent));
    }

    /**
     * Ctrl+Shift+arrow: the Extent runs to the grid's edge, or with an edge answer to the cell the
     * Consumer names for the Extent, so a second press goes on from where the first stopped (ADR-0012,
     * ADR-0050, ADR-0052). Whole columns and whole rows stay whole, as under Shift+arrow.
     */
    extendToEdge(direction: GridDirection, extent: GridExtent, edge?: EdgeAnswer): Selection {
        return this.#extendAlong(extent, direction, from => edge === undefined
            ? edgeOf(from, direction, extent)
            : answered(edge, from, direction, extent));
    }

    /** PageUp and PageDown (ADR-0012): collapse and move the Focus by a Viewport of rows. How many rows
     * that is, is view geometry the selection never holds, so the caller passes the signed delta; the
     * grid's edge clamps it. */
    moveByViewport(rowDelta: number, extent: GridExtent): Selection {
        wholeNumber(rowDelta, 'rowDelta');
        return this.#moveFocusTo(extent, () => {
            const moved = stepRows(this.#cameBy, rowDelta, extent);
            // A Merged Cell taller than the Viewport is left all the same.
            return rangeContains(this.#span, moved) ? stepRows(this.#leaving(rowDelta < 0 ? 'up' : 'down'), rowDelta, extent) : moved;
        });
    }

    /** Shift+PageUp and Shift+PageDown (ADR-0012, ADR-0052): the Extent moves by a Viewport of rows and
     * the Focus stays. */
    extendByViewport(rowDelta: number, extent: GridExtent): Selection {
        wholeNumber(rowDelta, 'rowDelta');
        return this.#extendAlong(extent, rowDelta < 0 ? 'up' : 'down', from => stepRows(from, rowDelta, extent));
    }

    /**
     * Ctrl+A: every row after filtering across every visible column, as one rectangle, expressible
     * without holding the data (ADR-0011). The Focus stays where it is (ADR-0052, case 10); from nothing
     * selected it lands on the first cell.
     *
     * Under a pager, `context` names the rows in context, the page (ADR-0015): every cell of them, as one
     * range, with the Focus kept the same way. From nothing selected, or from a Focus outside the
     * context, the Focus lands on the context's first cell, because a range contains its own Focus.
     */
    selectAll(extent: GridExtent, context?: { readonly firstRow: number; readonly rowCount: number }): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        if (context === undefined) {
            const all = selectionRange(0, 0, extent.rowCount, extent.columnCount);
            if (this.isEmpty) {
                return Selection.#withFocus([all], cell(0, 0), 0, undefined, extent);
            }
            this.#requireFits(extent);
            return Selection.#withFocus([all], this.#focus, 0, undefined, extent);
        }
        const start = clamp(wholeNumber(context.firstRow, 'context.firstRow'), 0, extent.rowCount - 1);
        const count = clamp(wholeNumber(context.rowCount, 'context.rowCount'), 1, extent.rowCount - start);
        const page = selectionRange(start, 0, count, extent.columnCount);
        if (this.isEmpty || !rangeContains(page, this.#focus)) {
            return Selection.#withFocus([page], cell(start, 0), 0, undefined, extent);
        }
        this.#requireFits(extent);
        return Selection.#withFocus([page], this.#focus, 0, undefined, extent);
    }

    /** Ctrl+Space: the range holding the Focus grows to every row, keeping its column span (ADR-0012,
     * ADR-0052). The Focus stays. Nothing selected stays so. */
    selectWholeColumns(extent: GridExtent): Selection {
        return this.#growFocusRange(extent, range => selectionRange(0, range.leftColumn, extent.rowCount, range.columnCount));
    }

    /** Shift+Space: the range holding the Focus grows to every visible column, keeping its row span
     * (ADR-0012, ADR-0052). The Focus stays. Nothing selected stays so. */
    selectWholeRows(extent: GridExtent): Selection {
        return this.#growFocusRange(extent, range => selectionRange(range.topRow, 0, range.rowCount, extent.columnCount));
    }

    /**
     * Enter and Tab (ADR-0012). With a range selected, only the Focus moves: Enter column-major, Tab
     * row-major, wrapping past the last cell into the next range in the order they were made, and from
     * the last range back to the first; `backward` (Shift) walks the other way. With a single cell, Enter
     * moves down and Tab right, the selection follows, and the grid's edge clamps. The Extent follows the
     * Focus to its new place in its range (ADR-0052). A Merged Cell is visited once (ADR-0877).
     */
    cycleFocus(order: CycleOrder, backward: boolean, extent: GridExtent): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        if (this.isOneCell) {
            return this.move(order === 'columnMajor' ? (backward ? 'up' : 'down') : (backward ? 'left' : 'right'), extent);
        }
        return this.#stepInside(order, backward, extent);
    }

    /**
     * Ctrl+. (period): the Focus moves to the next corner of the range holding it, clockwise from the
     * top-left, and the selection does not change (ADR-0052, case 8). A corner the range shares with
     * another, in a range one row or one column deep, is passed over, so every press moves. From a cell
     * on an edge but not at a corner, the next corner clockwise along that edge; from inside the range,
     * the top-left. A single cell does not move.
     */
    moveFocusToNextCorner(extent: GridExtent): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        const range = this.#heldRange;
        const corners = [
            cell(range.topRow, range.leftColumn),
            cell(range.topRow, rightColumn(range)),
            cell(bottomRow(range), rightColumn(range)),
            cell(bottomRow(range), range.leftColumn),
        ].map(corner => firstCell(spanWithin(corner, range, extent.mergedCells)));
        const at = corners.findIndex(corner => sameCell(corner, this.#focus));
        if (at < 0) {
            // Not at a corner: the corner that ends the edge the Focus is on, walking clockwise; from
            // inside the range, the first corner.
            const next = elementAt(corners, this.#focus.row === range.topRow ? 1
                : rightColumn(this.#span) === rightColumn(range) ? 2
                    : bottomRow(this.#span) === bottomRow(range) ? 3
                        : 0);
            return Selection.#withFocus(this.ranges, next, this.#focusRangeIndex, this.#origins, extent);
        }
        for (let offset = 1; offset < corners.length; offset++) {
            const candidate = elementAt(corners, (at + offset) % corners.length);
            if (!sameCell(candidate, this.#focus)) {
                return Selection.#withFocus(this.ranges, candidate, this.#focusRangeIndex, this.#origins, extent);
            }
        }
        return this;
    }

    /** Shift+Backspace: the selection collapses to the Focus (ADR-0052, case 7). Nothing selected stays
     * so. */
    collapseToFocus(extent: GridExtent): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        return Selection.#collapse(this.#focus, extent, this.#cameBy);
    }

    /**
     * Moves the Focus onto a cell inside the selection and leaves the ranges where they are: what a Find
     * step does when it searches the selection (ADR-0055). The range holding the cell becomes the Focus
     * range; with the cell in several, the one made latest. Throws a RangeError when the cell is selected
     * nowhere: moving the Focus out of the selection is a click.
     */
    focusOn(position: CellPosition, extent: GridExtent): Selection {
        requireWholeCell(position);
        for (let i = this.ranges.length - 1; i >= 0; i--) {
            if (rangeContains(elementAt(this.ranges, i), position)) {
                return Selection.#withFocus(this.ranges, position, i, this.#origins, extent);
            }
        }
        throw new RangeError(`The cell ${cellText(position)} is not in the selection; moving the Focus out of it is a click (ADR-0055).`);
    }

    /**
     * Shift+click on a column header (ADR-0012, ADR-0052): whole columns from the Focus's column to
     * `column`, which is where the Extent goes. The Focus stays, and its range is replaced; the other
     * ranges stand. From nothing selected, the clicked column alone, with the Focus on `focusRowIfEmpty`
     * (the holder passes its first visible row, so the Viewport does not move, KB-9).
     */
    extendToColumn(column: number, extent: GridExtent, focusRowIfEmpty = 0): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireColumn(column, extent);
        if (this.isEmpty) {
            return this.selectColumn(column, extent, focusRowIfEmpty);
        }
        this.#requireFits(extent);
        const whole = selectionRange(0, Math.min(this.#focus.column, column), extent.rowCount, Math.abs(column - this.#focus.column) + 1);
        return Selection.#withFocus(replaceAt(this.ranges, this.#focusRangeIndex, whole), this.#focus, this.#focusRangeIndex, this.#origins, extent);
    }

    /** Shift+click on a Row Heading (ADR-0050, ADR-0052): extendToColumn on the other axis. */
    extendToRow(row: number, extent: GridExtent, focusColumnIfEmpty = 0): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireRow(row, extent);
        if (this.isEmpty) {
            return this.selectRow(row, extent, focusColumnIfEmpty);
        }
        this.#requireFits(extent);
        const whole = selectionRange(Math.min(this.#focus.row, row), 0, Math.abs(row - this.#focus.row) + 1, extent.columnCount);
        return Selection.#withFocus(replaceAt(this.ranges, this.#focusRangeIndex, whole), this.#focus, this.#focusRangeIndex, this.#origins, extent);
    }

    /**
     * A Consumer's placement (ADR-0050, item 4): the range becomes the one range, with the Focus on
     * `focus`, as a click leaves it, only over a range the Consumer named. A range reaching outside the
     * grid, or a Focus outside the range, is refused with a RangeError rather than clamped: the Consumer
     * named cells that are not there. A range of cells grows to hold whole Merged Cells (ADR-0877).
     */
    place(range: SelectionRange, focus: CellPosition, extent: GridExtent): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        const checked = selectionRange(range.topRow, range.leftColumn, range.rowCount, range.columnCount);
        if (bottomRow(checked) >= extent.rowCount || rightColumn(checked) >= extent.columnCount) {
            throw new RangeError(`The range reaches outside the grid (${extent.rowCount} rows × ${extent.columnCount} columns) (ADR-0050).`);
        }
        requireWholeCell(focus);
        if (!rangeContains(checked, focus)) {
            throw new RangeError('The Focus is placed inside the range it belongs to (ADR-0050, ADR-0052).');
        }
        return Selection.#withFocus([placedRange(checked, extent)], focus, 0, undefined, extent);
    }

    /**
     * A Consumer's placement of several ranges (ADR-0050, item 4's note of 2026-11-12): the ranges become the
     * selection as handed, in their order, each made in its own turn as Ctrl+clicks would have left them, with
     * the Focus on `focus`. Ranges that overlap stay as handed, neither merged nor refused: a Ctrl+drag leaves
     * such ranges too, and what is placed is what is read back. Where several ranges hold the Focus, the one
     * handed last holds it, as `focusOn` picks (ADR-0055). No range, a range reaching outside the grid, or a
     * Focus in none of the ranges is refused with a RangeError rather than clamped.
     */
    placeRanges(ranges: readonly SelectionRange[], focus: CellPosition, extent: GridExtent): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        if (ranges.length === 0) {
            throw new RangeError('A placement names a range at least: nothing selected is not a place (ADR-0050).');
        }
        const checked = ranges.map((range, i) => {
            const whole = selectionRange(range.topRow, range.leftColumn, range.rowCount, range.columnCount);
            if (bottomRow(whole) >= extent.rowCount || rightColumn(whole) >= extent.columnCount) {
                throw new RangeError(
                    `The range at ${i} reaches outside the grid (${extent.rowCount} rows × ${extent.columnCount} columns) (ADR-0050).`);
            }
            return whole;
        });
        requireWholeCell(focus);
        const holder = checked.findLastIndex(range => rangeContains(range, focus));
        if (holder < 0) {
            throw new RangeError('The Focus is placed inside one of the ranges placed (ADR-0050, ADR-0052).');
        }
        return Selection.#withFocus(checked.map(range => placedRange(range, extent)), focus, holder, checked.map((_, i) => i), extent);
    }

    /**
     * A plain click on a column header that selects (ADR-0050, item 1): the whole column, as one range,
     * with the Focus on `focusRow` of it (the holder passes its first visible row, so the Viewport does
     * not move). Every other range goes, as a plain click on a cell collapses.
     */
    selectColumn(column: number, extent: GridExtent, focusRow: number): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireColumn(column, extent);
        const whole = selectionRange(0, column, extent.rowCount, 1);
        const focus = headingFocus(whole, cell(clamp(wholeNumber(focusRow, 'focusRow'), 0, extent.rowCount - 1), column), extent, 'row');
        return Selection.#withFocus([whole], focus, 0, undefined, extent);
    }

    /** A plain click on a Row Heading (ADR-0050, item 1): the whole row as one range, with the Focus on
     * `focusColumn` of it (the holder passes its first visible column). */
    selectRow(row: number, extent: GridExtent, focusColumn: number): Selection {
        if (isDegenerate(extent)) {
            return Selection.empty;
        }
        requireRow(row, extent);
        const whole = selectionRange(row, 0, 1, extent.columnCount);
        const focus = headingFocus(whole, cell(row, clamp(wholeNumber(focusColumn, 'focusColumn'), 0, extent.columnCount - 1)), extent, 'column');
        return Selection.#withFocus([whole], focus, 0, undefined, extent);
    }

    /**
     * The same selection where the cells merged have changed and the order stands (ADR-0877): each range of cells grown to
     * cut none, whole columns and whole rows as they are, and the Focus on the Merged Cell it is now part of. Itself where
     * that changes nothing.
     */
    refitted(extent: GridExtent): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return this;
        }
        this.#requireFits(extent);
        const next = Selection.#withFocus(this.ranges.map(range => placedRange(range, extent)), this.#focus, this.#focusRangeIndex, this.#origins, extent);
        const same = sameRange(next.#span, this.#span) && next.ranges.every((range, i) => sameRange(range, elementAt(this.ranges, i)));
        return same ? this : next;
    }

    /** One cell selected, or the Merged Cell it is part of, holding the Focus; `cameBy` is the cell of it a move arrived at. */
    static #collapse(position: CellPosition, extent: GridExtent, cameBy?: CellPosition): Selection {
        const span = spanOf(position, extent);
        const focus = firstCell(span);
        return new Selection([span], focus, 0, undefined, cameBy === undefined ? { span } : { span, cameBy });
    }

    /** The ranges as they are, with the Focus on `focus`, or on the first cell of the Merged Cell it is part of where its
     * range holds that. */
    static #withFocus(
        ranges: readonly SelectionRange[], focus: CellPosition, index: number, origins: readonly number[] | undefined, extent: GridExtent): Selection {
        const span = spanWithin(focus, elementAt(ranges, index), extent.mergedCells);
        return new Selection(ranges, firstCell(span), index, origins, { span });
    }

    /** The Focus range drawn as `drawn`, grown to cut no Merged Cell (ADR-0877); the Focus stays. */
    #redrawn(drawn: SelectionRange, extent: GridExtent): Selection {
        return new Selection(
            replaceAt(this.ranges, this.#focusRangeIndex, grown(drawn, extent)), this.#focus, this.#focusRangeIndex, this.#origins,
            { span: this.#span, cameBy: this.#cameBy, drawn });
    }

    /** The cell a move in `direction` leaves the Focus from: the edge of its Merged Cell there, on the row or column it came by. */
    #leaving(direction: GridDirection): CellPosition {
        switch (direction) {
            case 'up': return cell(this.#span.topRow, this.#cameBy.column);
            case 'down': return cell(bottomRow(this.#span), this.#cameBy.column);
            case 'left': return cell(this.#cameBy.row, this.#span.leftColumn);
            case 'right': return cell(this.#cameBy.row, rightColumn(this.#span));
            default: return unreachable(direction);
        }
    }

    /** Adds the range as the range made last, holding the Focus (ADR-0012). */
    #add(range: SelectionRange, focus: CellPosition, extent: GridExtent): Selection {
        const origins = [...this.#origins, elementAt(this.#origins, this.#origins.length - 1) + 1];
        return Selection.#withFocus([...this.ranges, range], focus, this.ranges.length, origins, extent);
    }

    /**
     * Takes the area out of every range, each giving way in place to its fragments, and puts the Focus on
     * the first remaining cell, by rows, of the range made last (ADR-0052). Nothing left means nothing
     * changes: the selection is never taken out whole.
     */
    #takeOut(area: SelectionRange, extent: GridExtent): Selection {
        const remaining: SelectionRange[] = [];
        const cameFrom: number[] = [];
        this.ranges.forEach((range, i) => {
            for (const piece of withoutArea(range, area, extent.mergedCells)) {
                remaining.push(piece);
                cameFrom.push(elementAt(this.#origins, i));
            }
        });
        if (remaining.length === 0) {
            return this;
        }
        // The range made last is the one with the highest origin still holding a cell. When the take-out
        // emptied it (a 1×1 range made last, clicked again), the latest range still standing takes its
        // place (not observed in Excel; the nearest reading).
        const last = elementAt(cameFrom, cameFrom.length - 1);
        let focusIndex = -1;
        remaining.forEach((piece, j) => {
            if (cameFrom[j] !== last) {
                return;
            }
            const held = remaining[focusIndex];
            if (held === undefined || piece.topRow < held.topRow || (piece.topRow === held.topRow && piece.leftColumn < held.leftColumn)) {
                focusIndex = j;
            }
        });
        const focusRange = elementAt(remaining, focusIndex);
        return Selection.#withFocus(remaining, firstCell(focusRange), focusIndex, cameFrom, extent);
    }

    #moveFocusTo(extent: GridExtent, destination: () => CellPosition): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        const moved = destination();
        // Stopped by the grid's edge, it keeps the row and the column it came by.
        return Selection.#collapse(moved, extent, rangeContains(this.#span, moved) ? this.#cameBy : moved);
    }

    /**
     * A keyboard extension along one axis (ADR-0052): the Extent moves to the destination of itself, and
     * the range holding the Focus spans from the Focus to it on that axis, keeping its span on the other,
     * which keeps whole columns whole under ← and → (ADR-0012). Where the Focus is on neither edge of the
     * axis, the key changes nothing (case 3). Where the range grows to hold whole Merged Cells, the Extent goes on
     * until it is another range (ADR-0877).
     */
    #extendAlong(extent: GridExtent, direction: GridDirection, destination: (from: CellPosition) => CellPosition): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        const horizontal = isHorizontal(direction);
        const drawn = this.#drawn;
        const [low, high] = horizontal ? [drawn.leftColumn, rightColumn(drawn)] : [drawn.topRow, bottomRow(drawn)];
        // The cells the Focus takes along the axis, of those that are in the range: whole columns may hold a part of a merge.
        const first = Math.max(low, horizontal ? this.#span.leftColumn : this.#span.topRow);
        const last = Math.min(high, horizontal ? rightColumn(this.#span) : bottomRow(this.#span));
        if (first > low && last < high) {
            return this;
        }
        const backward = direction === 'up' || direction === 'left';
        const across = extentOf(drawn, this.#focus, this.#span);
        const on = (at: number): CellPosition => (horizontal ? cell(across.row, at) : cell(at, across.column));
        let from = on(first > low ? low : last < high ? high : backward ? first : last);
        for (;;) {
            const moved = destination(from);
            if (sameCell(moved, from)) {
                return this;
            }
            const to = horizontal ? moved.column : moved.row;
            const start = Math.min(first, to);
            const count = Math.max(last, to) - start + 1;
            const next = horizontal ? selectionRange(drawn.topRow, start, drawn.rowCount, count) : selectionRange(start, drawn.leftColumn, count, drawn.columnCount);
            if (!sameRange(grown(next, extent), this.#heldRange)) {
                return this.#redrawn(next, extent);
            }
            // On past the Merged Cells that hold the range where it is.
            const line = horizontal ? selectionRange(drawn.topRow, to, drawn.rowCount, 1) : selectionRange(to, drawn.leftColumn, 1, drawn.columnCount);
            from = on(farEdge(line, to, direction, extent.mergedCells));
        }
    }

    #growFocusRange(extent: GridExtent, grow: (range: SelectionRange) => SelectionRange): Selection {
        if (isDegenerate(extent) || this.isEmpty) {
            return Selection.empty;
        }
        this.#requireFits(extent);
        return this.#redrawn(grow(this.#heldRange), extent);
    }

    /** One step of Enter or Tab inside the selection: the next cell of the Focus's range in the order, or
     * on into the next range in the order they were made, wrapping (ADR-0012). The covered cells of a Merged Cell are
     * passed over (ADR-0877). */
    #stepInside(order: CycleOrder, backward: boolean, extent: GridExtent): Selection {
        const { length } = this.ranges;
        const by = backward ? -1 : 1;
        let index = this.#focusRangeIndex;
        let range = this.#heldRange;
        let next = ordinalOf(this.#focus, range, order) + by;
        // Every range once more at the most: whole columns may hold nothing but parts of merges that begin elsewhere.
        for (let entered = 0; entered <= length;) {
            if (next < 0 || next >= rangeCellCount(range)) {
                index = (index + by + length) % length;
                range = elementAt(this.ranges, index);
                next = backward ? rangeCellCount(range) - 1 : 0;
                entered += 1;
            }
            const at = cellAt(range, next, order);
            const merged = extent.mergedCells?.at(at);
            if (merged === undefined || sameCell(firstCell(merged), at)) {
                return Selection.#withFocus(this.ranges, at, index, this.#origins, extent);
            }
            next = pastCovered(at, merged, range, order, backward);
        }
        return this;
    }

    #requireFits(extent: GridExtent): void {
        const fits = this.ranges.every(range => bottomRow(range) < extent.rowCount && rightColumn(range) < extent.columnCount)
            && this.#focus.row < extent.rowCount && this.#focus.column < extent.columnCount;
        if (!fits) {
            throw new Error(
                `The selection no longer fits the grid (${extent.rowCount} rows × ${extent.columnCount} columns). `
                + 'Positions name other cells once the order changes: the holder takes the empty selection when the '
                + 'Row Sequence Version or the visible columns change (ADR-0011).');
        }
    }
}

/**
 * The Consumer's answer to Ctrl+arrow (ADR-0050, item 2): for a cell and a direction, the cell where the
 * data ends along that line. It is checked: on the asked cell's own row or column, not behind it, inside
 * the grid.
 */
export type EdgeAnswer = (from: CellPosition, direction: GridDirection) => CellPosition;

function answered(edge: EdgeAnswer, from: CellPosition, direction: GridDirection, extent: GridExtent): CellPosition {
    const answer = edge(from, direction);
    const inside = answer.row >= 0 && answer.row < extent.rowCount && answer.column >= 0 && answer.column < extent.columnCount;
    const onLine = direction === 'up' ? answer.column === from.column && answer.row <= from.row
        : direction === 'down' ? answer.column === from.column && answer.row >= from.row
            : direction === 'left' ? answer.row === from.row && answer.column <= from.column
                : answer.row === from.row && answer.column >= from.column;
    if (!inside || !onLine) {
        throw new Error(
            `The edge answer for ${direction} from ${cellText(from)} was ${cellText(answer)}, which is `
            + (inside ? 'not on that cell\'s line in that direction' : `outside the grid (${extent.rowCount} rows × ${extent.columnCount} columns)`)
            + '. Ctrl+arrow moves along one line only; answer a cell on it, or the cell asked about itself (ADR-0050).');
    }
    return cell(answer.row, answer.column);
}

/**
 * The Extent of a range for a Focus inside it (ADR-0052): on each axis the edge opposite the Focus's
 * edge, and the Focus's own coordinate where the range is one cell deep or the Focus is on neither edge. A Focus on a
 * Merged Cell is on every edge `span` reaches (ADR-0877).
 */
function extentOf(range: SelectionRange, focus: CellPosition, span: SelectionRange): CellPosition {
    return cell(
        span.topRow <= range.topRow ? bottomRow(range) : bottomRow(span) >= bottomRow(range) ? range.topRow : focus.row,
        span.leftColumn <= range.leftColumn ? rightColumn(range) : rightColumn(span) >= rightColumn(range) ? range.leftColumn : focus.column);
}

/** The Merged Cell the cell is part of, or the cell itself. */
export function spanOf(position: CellPosition, extent: GridExtent): SelectionRange {
    return extent.mergedCells?.at(position) ?? selectionRange(position.row, position.column, 1, 1);
}

/** The range, grown until it cuts no Merged Cell (ADR-0877). */
function grown(range: SelectionRange, extent: GridExtent): SelectionRange {
    return extent.mergedCells?.grown(range) ?? range;
}

/** A range as it is placed: of cells, grown until it cuts no Merged Cell; of whole columns or rows, as named, which a press on
 * a Heading leaves too (ADR-0877 section 3). */
function placedRange(range: SelectionRange, extent: GridExtent): SelectionRange {
    return spansEveryRow(range, extent) || spansEveryColumn(range, extent) ? range : grown(range, extent);
}

/**
 * Where the Focus stands in a whole column or row pressed at `at`: there, or, where that cell is covered by a Merged Cell that
 * begins in another column or row, at the next cell along the pressed one that is not, on from it and then back; `at` itself
 * where every cell is covered.
 */
function headingFocus(whole: SelectionRange, at: CellPosition, extent: GridExtent, along: 'row' | 'column'): CellPosition {
    const { mergedCells } = extent;
    if (mergedCells === undefined) {
        return at;
    }
    for (const by of [1, -1]) {
        for (let here = at; rangeContains(whole, here);) {
            const merged = mergedCells.at(here);
            if (merged === undefined || rangeContains(whole, firstCell(merged))) {
                return here;
            }
            here = along === 'row' ? { row: by === 1 ? bottomRow(merged) + 1 : merged.topRow - 1, column: here.column }
                : { row: here.row, column: by === 1 ? rightColumn(merged) + 1 : merged.leftColumn - 1 };
        }
    }
    return at;
}

/** What is left of `range` without `area`, in the order subtractArea gives it, and no Merged Cell the range held whole cut by it
 * (ADR-0877): one that a piece would cut is a piece of its own. */
function withoutArea(range: SelectionRange, area: SelectionRange, merged: MergedRanges | undefined): readonly SelectionRange[] {
    let pieces = subtractArea(range, area);
    if (merged === undefined || pieces.length < 2) {
        return pieces;
    }
    const inside = merged.touching(range).filter(each => holds(range, each) && subtractArea(each, area)[0] === each);
    const apart: SelectionRange[] = [];
    for (;;) {
        const cut = inside.filter(each => !apart.includes(each) && !pieces.some(piece => holds(piece, each)));
        if (cut.length === 0) {
            return [...pieces, ...apart];
        }
        for (const each of cut) {
            apart.push(each);
            pieces = pieces.flatMap(piece => subtractArea(piece, each));
        }
    }
}

function holds(outer: SelectionRange, inner: SelectionRange): boolean {
    return rangeContains(outer, firstCell(inner)) && rangeContains(outer, { row: bottomRow(inner), column: rightColumn(inner) });
}

/** The last row or column on from `at` in `direction` that a Merged Cell crossing `line` reaches; `at` where none does. */
function farEdge(line: SelectionRange, at: number, direction: GridDirection, merged: MergedRanges | undefined): number {
    let far = at;
    for (const each of merged === undefined ? [] : merged.touching(line)) {
        far = direction === 'up' ? Math.min(far, each.topRow) : direction === 'down' ? Math.max(far, bottomRow(each))
            : direction === 'left' ? Math.min(far, each.leftColumn) : Math.max(far, rightColumn(each));
    }
    return far;
}

function replaceAt(ranges: readonly SelectionRange[], index: number, replacement: SelectionRange): SelectionRange[] {
    return ranges.map((range, i) => (i === index ? replacement : range));
}

/** A grid with no rows or no columns has nothing to select: every transition yields nothing selected,
 * which is not an error. */
function isDegenerate(extent: GridExtent): boolean {
    wholeNumber(extent.rowCount, 'extent.rowCount');
    wholeNumber(extent.columnCount, 'extent.columnCount');
    return extent.rowCount <= 0 || extent.columnCount <= 0;
}

/**
 * A count or a position an adapter passes, which C# types as an int: a whole number, or a RangeError
 * naming it. A row computed as scrollTop / rowHeight and not floored would otherwise become a Focus on
 * half a row, and NaN a broken invariant blamed on the core.
 */
function wholeNumber(value: number, name: string): number {
    if (!Number.isSafeInteger(value)) {
        throw new RangeError(`${name} is a whole number, not ${value}.`);
    }
    return value;
}

function requireWholeCell(position: CellPosition): void {
    wholeNumber(position.row, 'row');
    wholeNumber(position.column, 'column');
}

function requireInside(position: CellPosition, extent: GridExtent): void {
    if (!Number.isSafeInteger(position.row) || !Number.isSafeInteger(position.column)
        || position.row < 0 || position.row >= extent.rowCount || position.column < 0 || position.column >= extent.columnCount) {
        throw new RangeError(`The cell ${cellText(position)} is outside the grid (${extent.rowCount} rows × ${extent.columnCount} columns).`);
    }
}

function requireColumn(column: number, extent: GridExtent): void {
    if (!Number.isSafeInteger(column) || column < 0 || column >= extent.columnCount) {
        throw new RangeError(`Column ${column} is outside the grid (${extent.columnCount} columns).`);
    }
}

function requireRow(row: number, extent: GridExtent): void {
    if (!Number.isSafeInteger(row) || row < 0 || row >= extent.rowCount) {
        throw new RangeError(`Row ${row} is outside the grid (${extent.rowCount} rows).`);
    }
}

function clamp(value: number, least: number, most: number): number {
    return Math.min(Math.max(value, least), most);
}

function isHorizontal(direction: GridDirection): boolean {
    return direction === 'left' || direction === 'right';
}

function step(origin: CellPosition, direction: GridDirection, extent: GridExtent): CellPosition {
    switch (direction) {
        case 'up': return cell(Math.max(0, origin.row - 1), origin.column);
        case 'down': return cell(Math.min(extent.rowCount - 1, origin.row + 1), origin.column);
        case 'left': return cell(origin.row, Math.max(0, origin.column - 1));
        case 'right': return cell(origin.row, Math.min(extent.columnCount - 1, origin.column + 1));
        default: return unreachable(direction);
    }
}

function stepRows(origin: CellPosition, rowDelta: number, extent: GridExtent): CellPosition {
    return cell(clamp(origin.row + rowDelta, 0, extent.rowCount - 1), origin.column);
}

function edgeOf(origin: CellPosition, direction: GridDirection, extent: GridExtent): CellPosition {
    switch (direction) {
        case 'up': return cell(0, origin.column);
        case 'down': return cell(extent.rowCount - 1, origin.column);
        case 'left': return cell(origin.row, 0);
        case 'right': return cell(origin.row, extent.columnCount - 1);
        default: return unreachable(direction);
    }
}

/** Column-major counts down the column first (Enter); row-major across the row first (Tab). Ordinal 0
 * is the top-left cell and the last ordinal the bottom-right under either order (ADR-0012). */
function ordinalOf(position: CellPosition, range: SelectionRange, order: CycleOrder): number {
    const row = position.row - range.topRow;
    const column = position.column - range.leftColumn;
    return order === 'columnMajor' ? column * range.rowCount + row : row * range.columnCount + column;
}

/**
 * Past the covered cell `at` of `merged`, met by Enter or Tab inside `range`: the ordinal of the next cell to look at. Going
 * back, a merge is met at its last cell and visited at its first, where that is on the line walked.
 */
function pastCovered(at: CellPosition, merged: SelectionRange, range: SelectionRange, order: CycleOrder, backward: boolean): number {
    const down = order === 'columnMajor';
    const first = firstCell(merged);
    if (!backward) {
        const last = down ? cell(Math.min(bottomRow(merged), bottomRow(range)), at.column) : cell(at.row, Math.min(rightColumn(merged), rightColumn(range)));
        return ordinalOf(last, range, order) + 1;
    }
    if ((down ? first.column === at.column : first.row === at.row) && rangeContains(range, first)) {
        return ordinalOf(first, range, order);
    }
    return ordinalOf(down ? cell(Math.max(first.row, range.topRow), at.column) : cell(at.row, Math.max(first.column, range.leftColumn)), range, order) - 1;
}

function cellAt(range: SelectionRange, ordinal: number, order: CycleOrder): CellPosition {
    return order === 'columnMajor'
        ? cell(range.topRow + (ordinal % range.rowCount), range.leftColumn + Math.floor(ordinal / range.rowCount))
        : cell(range.topRow + Math.floor(ordinal / range.columnCount), range.leftColumn + (ordinal % range.columnCount));
}
