// A grid pointed at from outside (ADR-0058): a Formula edited elsewhere takes its cells as References. While it is, a press
// on it is handed over and means nothing to the grid itself, its Selection and its Focus stay where they are, and the arrow
// keys pressed elsewhere are answered here.

import { itemAt, unreachable } from '../must';
import { cell as cellPosition, sameCell, type CellPosition, type GridDirection } from '../selection/cell';
import { sameRange as sameSelectionRange, selectionRange, type SelectionRange } from '../selection/range';
import type { GridPointedAt, GridPointedPress, GridPointedStep, PointedAtGrid } from './pointed-at';
import type { GridOutlinedColumn } from './reference-outlines';
import type { GridHost } from './grid-host';

/** What pointing at the grid from outside asks of the grid. */
export type OutsidePointingHost<Row> = Pick<GridHost<Row>,
    'columnNamed' | 'columnWidths' | 'destroyed' | 'editor' | 'header' | 'headerPx' | 'inHand' | 'inputOrder'
    | 'invalidate' | 'options' | 'pointer' | 'presses' | 'reveals' | 'scroll' | 'state' | 'totalRows' | 'viewport'>;

// A press handed over whose button is still down (ADR-0058): where it was, on a header or not, and where the pointer
// stood, to place a header drag by its client delta.
interface PointedDrag {
    readonly from: CellPosition;
    readonly fromHeader: boolean;
    readonly x: number;
    readonly clientX: number;
}

// What the pointed dashes were last found from: the declaration, the columns, the Window and the painted rows.
interface PointDashesAsked {
    readonly dashes: object | undefined;
    readonly columns: readonly unknown[];
    readonly window: readonly unknown[];
    readonly windowStart: number;
    readonly start: number | undefined;
    readonly count: number | undefined;
    readonly totalRows: number;
}

function sameDashesAsked(was: PointDashesAsked, now: PointDashesAsked): boolean {
    return was.dashes === now.dashes && was.columns === now.columns && was.window === now.window && was.windowStart === now.windowStart
        && was.start === now.start && was.count === now.count && was.totalRows === now.totalRows;
}

/** What a grid does while it is pointed at from outside: hands the presses over, answers the arrow keys pressed elsewhere,
 * and says which cells are dashed and which columns outlined. */
export class OutsidePointing<Row> {
    readonly #grid: OutsidePointingHost<Row>;
    // The declaration this grid is pointed at through (ADR-0058), and what stops hearing it.
    #declared: GridPointedAt<Row> | undefined;
    #stop: (() => void) | undefined;
    // Whether the last press on the rows or the header was handed over: the click, the double click and the context
    // menu that follow it are the same gesture, and keep no meaning of their own.
    #pressTaken = false;
    // A press handed over whose button is still down: a move onto another cell or column hands the drag over once.
    #drag: PointedDrag | undefined;
    // The last press handed over: a drag from it is handed over behind it.
    #lastPress: Promise<void> = Promise.resolve();
    // The dashes and the outlined columns as last worked out, held so a pass that changed neither finds them the same.
    #dashesAsked: { readonly asked: PointDashesAsked; readonly range: SelectionRange | undefined } | undefined;
    #outlinedAsked: { readonly own: readonly GridOutlinedColumn[] | undefined; readonly declared: readonly GridOutlinedColumn[] | undefined;
        readonly both: readonly GridOutlinedColumn[] | undefined; } | undefined;
    // What the grid answers a declaration for arrow keys pressed elsewhere (DC-55): the Selection, the Focus and the
    // scroll do not move, except as a reveal asks.
    readonly #answers: PointedAtGrid<Row> = {
        step: async (isRow, column, direction, isColumn) => this.#step(isRow, column, direction, isColumn),
        stepFromColumn: async (column, direction, isColumn) => this.#stepFromColumn(column, direction, isColumn),
        reveal: async (isRow, column) => this.#revealCell(isRow, column),
        revealColumn: async column => this.#revealColumn(column),
    };

    constructor(grid: OutsidePointingHost<Row>) {
        this.#grid = grid;
    }

    /** Whether the grid is pointed at now: declared so, and holding no open edit of its own, which a press goes to. */
    now(): boolean {
        return this.#declared?.isPointedAt === true && this.#grid.editor.open === undefined;
    }

    /** Hears the declaration passed, and answers its steps; stops hearing one no longer passed. */
    bind(declared: GridPointedAt<Row> | undefined): void {
        if (declared === this.#declared) return;
        this.#stop?.();
        this.#stop = undefined;
        this.#declared = declared;
        if (declared === undefined) return;
        const stopHearing = declared.onChanged(() => { if (!this.#grid.destroyed) this.#grid.invalidate(); });
        const detach = declared.attach(this.#answers);
        this.#stop = () => {
            stopHearing();
            detach();
        };
    }

    /** Takes a press on the rows where the grid is pointed at. Whether it did: one it leaves is the grid's own. */
    takesRowsPress(event: MouseEvent): boolean {
        this.#pressTaken = this.now();
        if (this.#pressTaken) this.#handOverOnRows(event);
        return this.#pressTaken;
    }

    /** The same for a press on the header. */
    takesHeaderPress(event: MouseEvent): boolean {
        this.#pressTaken = this.now();
        if (this.#pressTaken) this.#handOverOnHeader(event);
        return this.#pressTaken;
    }

    /** Takes a move made while a press handed over is held. Whether it did: none is held otherwise. */
    takesMove(event: MouseEvent): boolean {
        const drag = this.#drag;
        if (drag === undefined) return false;
        this.#move(drag, event);
        return true;
    }

    /** The press handed over is held no more, or its drag was handed over. */
    endDrag(): void {
        this.#drag = undefined;
    }

    /**
     * A press on the rows while the grid is pointed at (ADR-0058): its default prevented, so DOM focus stays where it
     * is, and handed over as the cell it landed on, or as more than one cell with Shift or on a Row Heading. The
     * Selection and the Focus do not move, and no edit opens or commits. A press on a cell is followed while its
     * button is down, so that a drag onto another cell is handed over too.
     */
    #handOverOnRows(event: MouseEvent): void {
        event.preventDefault();
        this.#grid.inputOrder.answer();
        this.#grid.presses.setDragging(false);
        const pointedAt = this.#declared;
        if (event.button !== 0 || pointedAt === undefined || event.target !== this.#grid.viewport) return;
        const at = this.#grid.pointer.cellUnder(event);
        let press: GridPointedPress<Row>;
        if (this.#grid.pointer.inRowHeadings(event)) {
            if (at === undefined) return;
            press = { kind: 'severalCells' };
        } else if (event.offsetX < 0 || event.offsetX >= this.#grid.columnWidths.styles.geometry.totalWidthPx || at === undefined) {
            // Past the last column the rows are dead space, not the last column again.
            return;
        } else if (event.shiftKey) {
            press = { kind: 'severalCells' };
        } else {
            press = { kind: 'cell', row: this.#grid.inHand.at(at.row)?.row, column: itemAt(this.#grid.options.columns, at.column).column.name };
            this.#handOver(pointedAt, press);
            this.#grid.presses.setDragging(true);
            this.#drag = { from: at, fromHeader: false, x: event.offsetX, clientX: event.clientX };
            return;
        }
        this.#handOver(pointedAt, press);
    }

    /**
     * A press on the header while the grid is pointed at (ADR-0058): handed over as the column whose header it landed
     * on, as several columns with Shift, as a Header Group's rectangle, or as more than one cell on the corner where
     * the Headings meet. Nothing is sorted, selected, grabbed or opened. A press on a column's header is followed
     * while its button is down, so that a drag onto another column is handed over too.
     */
    #handOverOnHeader(event: MouseEvent): void {
        event.preventDefault();
        this.#grid.presses.setDragging(false);
        const pointedAt = this.#declared;
        if (event.button !== 0 || pointedAt === undefined || event.target !== this.#grid.header.element) return;
        let press: GridPointedPress<Row>;
        if (this.#grid.pointer.inRowHeadings(event)) {
            press = { kind: 'severalCells' };
        } else {
            const column = this.#grid.pointer.columnUnderHeader(event);
            if (column === undefined) return;
            const layout = this.#grid.options.headerLayout;
            const tierPx = this.#grid.options.metrics.headerHeightPx;
            if (layout.tierCount > 0 && event.offsetY < this.#grid.headerPx - (layout.leafTierSpanOf(column) * tierPx)) {
                const tier = layout.tierCount - Math.floor(event.offsetY / tierPx);
                const group = layout.groups.find(candidate => column >= candidate.firstColumn && column < candidate.firstColumn + candidate.memberCount
                    && tier >= candidate.bottomTier && tier <= candidate.topTier);
                // An empty tier above a leaf that does not stretch there is no header at all.
                if (group === undefined) return;
                press = { kind: 'headerGroup' };
            } else if (event.shiftKey) {
                press = { kind: 'severalColumns' };
            } else {
                press = { kind: 'columnHeader', column: itemAt(this.#grid.options.columns, column).column.name };
                this.#handOver(pointedAt, press);
                this.#grid.presses.setDragging(true);
                this.#drag = { from: cellPosition(0, column), fromHeader: true, x: event.offsetX, clientX: event.clientX };
                return;
            }
        }
        this.#handOver(pointedAt, press);
    }

    /** Whether a click, a double click or a context menu on the rows or the header means nothing here: its press was
     * handed over, or, a click no press came before, the grid is pointed at now. */
    tookPress(): boolean {
        return this.#pressTaken || this.now();
    }

    // A press handed over: the Consumer's answer is its own, and a failure of it reaches the page as its unhandled
    // rejection, as a source's does (ADR-0025).
    #handOver(pointedAt: GridPointedAt<Row>, press: GridPointedPress<Row>): void {
        this.#lastPress = pointedAt.onPress(press);
    }

    /**
     * A move while a press handed over is held. From a cell, reaching another cell makes it a drag across cells;
     * from a header, reaching another column makes it a drag across columns. Either is handed over once, behind the
     * press it began with, and the drag ends there: nothing it passes over is selected.
     */
    #move(drag: PointedDrag, event: MouseEvent): void {
        const pointedAt = this.#declared;
        let moved: boolean;
        if (drag.fromHeader) {
            // Placed by its client delta from the press, whatever element the event fired on, as a Heading drag is.
            const x = drag.x + (event.clientX - drag.clientX);
            const column = Number.isFinite(x) ? this.#grid.columnWidths.styles.geometry.columnAt(x, this.#grid.scroll.leftPx) : undefined;
            moved = column !== undefined && column !== drag.from.column;
        } else {
            const at = event.target === this.#grid.viewport ? this.#grid.pointer.cellUnder(event) : undefined;
            moved = at !== undefined && !sameCell(at, drag.from);
        }
        if (!moved) return;
        this.#grid.presses.setDragging(false);
        if (pointedAt === undefined) return;
        const dragged: GridPointedPress<Row> = { kind: drag.fromHeader ? 'severalColumns' : 'severalCells', dragged: true };
        const press = this.#lastPress;
        // Behind the press, whatever its answer: its own failure has reached the page as its own rejection.
        void (async () => {
            await Promise.allSettled([press]);
            if (!this.#grid.destroyed) await pointedAt.onPress(dragged);
        })();
    }

    // The first painted row `isRow` names, or none.
    #paintedRowOf(isRow: (row: Row) => boolean): number | undefined {
        const visible = this.#grid.scroll.visible;
        if (visible === undefined) return undefined;
        for (let row = visible.start; row < visible.start + visible.count; row += 1) {
            const held = this.#grid.inHand.at(row);
            if (held !== undefined && isRow(held.row)) return row;
        }
        return undefined;
    }

    // The position, in the whole result, of the row `isRow` names: the painted rows are asked first, since the cell
    // pointed at was pressed or revealed there, and then the rest of the Window. None when the grid holds no such row.
    #rowOf(isRow: (row: Row) => boolean): number | undefined {
        const painted = this.#paintedRowOf(isRow);
        if (painted !== undefined) return painted;
        const { window, windowStart } = this.#grid.state;
        const found = window.findIndex(row => isRow(row));
        return found < 0 ? undefined : windowStart + found;
    }

    // The name of the nearest column left or right of `from` that `isColumn` answers true for, passing over the rest.
    #nearestColumn(from: number, direction: GridDirection, isColumn: (column: string) => boolean): string | undefined {
        const step = direction === 'left' ? -1 : 1;
        for (let c = from + step; c >= 0 && c < this.#grid.options.columns.length; c += step) {
            const { name } = itemAt(this.#grid.options.columns, c).column;
            if (isColumn(name)) return name;
        }
        return undefined;
    }

    // The cell one step from the named one (ADR-0058, "The keyboard"; DC-55): a row up or down in the current order,
    // in the same column, or the nearest column the Consumer names left or right, in the same row.
    #step(isRow: (row: Row) => boolean, column: string, direction: GridDirection, isColumn: (column: string) => boolean): GridPointedStep<Row> {
        const from = this.#grid.columnNamed(column);
        const row = this.#grid.destroyed || !this.now() || from === undefined ? undefined : this.#rowOf(isRow);
        if (from === undefined || row === undefined) return { kind: 'notHeld' };
        if (direction === 'up' || direction === 'down') {
            const next = direction === 'up' ? row - 1 : row + 1;
            if (next < 0 || next >= this.#grid.totalRows) return { kind: 'edge' };
            const held = this.#grid.inHand.at(next);
            return held === undefined ? { kind: 'rowNotArrived', column } : { kind: 'cell', row: held.row, column };
        }
        const reached = this.#nearestColumn(from, direction, isColumn);
        return reached === undefined ? { kind: 'edge' } : { kind: 'cell', row: this.#grid.inHand.at(row)?.row, column: reached };
    }

    // What one step from a whole column reaches (ADR-0058, "The keyboard"; DC-55): down, the column's first row in
    // the current order; left or right, the nearest column the Consumer names, as a column; up, nothing.
    #stepFromColumn(column: string, direction: GridDirection, isColumn: (column: string) => boolean): GridPointedStep<Row> {
        const from = this.#grid.columnNamed(column);
        if (this.#grid.destroyed || !this.now() || from === undefined) return { kind: 'notHeld' };
        switch (direction) {
            case 'up':
                return { kind: 'edge' };
            case 'down': {
                if (this.#grid.totalRows === 0) return { kind: 'edge' };
                const first = this.#grid.inHand.at(0);
                return first === undefined ? { kind: 'rowNotArrived', column } : { kind: 'cell', row: first.row, column };
            }
            case 'left':
            case 'right': {
                const reached = this.#nearestColumn(from, direction, isColumn);
                return reached === undefined ? { kind: 'edge' } : { kind: 'column', column: reached };
            }
            default:
                return unreachable(direction);
        }
    }

    // Scrolls the named cell into view, as Point's outline is kept in view (DC-55): the page turns where one is
    // paged. The Selection and the Focus do not move. Whether the grid holds the cell.
    #revealCell(isRow: (row: Row) => boolean, column: string): boolean {
        const c = this.#grid.columnNamed(column);
        const row = this.#grid.destroyed || c === undefined ? undefined : this.#rowOf(isRow);
        if (c === undefined || row === undefined) return false;
        this.#grid.reveals.show(cellPosition(row, c));
        this.#grid.invalidate();
        return true;
    }

    // Scrolls the named column into view across only (ADR-0058, 2026-10-01; DC-55): its body is what is dashed, and
    // no row of it is the one pointed at, so the rows stay where they are. Whether the grid shows the column.
    #revealColumn(column: string): boolean {
        const c = this.#grid.destroyed ? undefined : this.#grid.columnNamed(column);
        if (c === undefined) return false;
        this.#grid.reveals.showColumns(c, c);
        this.#grid.invalidate();
        return true;
    }

    /** The dashes the declaration asks for, as the range they are drawn over: the named column's body across all its
     * rows, or its cell in the first painted row the declaration names. None for no dashes asked, a column the grid
     * does not show, or a row that is not painted: the grid never scrolls to show one. The same range while it is.
     * Asked again only when what it reads changed, since a row's dashes ask the Consumer about every painted row. */
    dashes(): SelectionRange | undefined {
        const dashes = this.#declared?.dashes;
        const visible = this.#grid.scroll.visible;
        const asked: PointDashesAsked = {
            dashes, columns: this.#grid.options.columns, window: this.#grid.state.window, windowStart: this.#grid.state.windowStart,
            start: visible?.start, count: visible?.count, totalRows: this.#grid.totalRows,
        };
        const was = this.#dashesAsked;
        if (was !== undefined && sameDashesAsked(was.asked, asked)) return was.range;
        const column = dashes === undefined || this.#grid.totalRows <= 0 ? undefined : this.#grid.columnNamed(dashes.column);
        let range: SelectionRange | undefined;
        if (dashes !== undefined && column !== undefined) {
            const isRow = dashes.row;
            if (isRow === undefined) {
                range = selectionRange(0, column, this.#grid.totalRows, 1);
            } else {
                const found = this.#paintedRowOf(isRow);
                if (found !== undefined) range = selectionRange(found, column, 1, 1);
            }
        }
        const painted = range === undefined || was?.range === undefined || !sameSelectionRange(range, was.range) ? range : was.range;
        this.#dashesAsked = { asked, range: painted };
        return painted;
    }

    /** The columns outlined: the Consumer's own, then the declaration's, the same list while neither changed. */
    outlinedColumns(): readonly GridOutlinedColumn[] | undefined {
        const own = this.#grid.options.referenceOutlines.outlinedColumns;
        const declared = this.#declared?.outlinedColumns;
        const was = this.#outlinedAsked;
        if (was !== undefined && was.own === own && was.declared === declared) return was.both;
        const both = own === undefined ? declared : declared === undefined ? own : [...own, ...declared];
        this.#outlinedAsked = { own, declared, both };
        return both;
    }
}
