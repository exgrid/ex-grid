// Presses on the header (ADR-0012, ADR-0016, ADR-0050 item 1). The press selects nothing until the pointer reaches another column; released where it was
// made it is a click, which sorts, or with Shift or Ctrl selects columns. A press on a part of the header is that part's.

import { itemAt } from '../must';
import { rangeContains } from '../selection/range';
import { nextSort } from '../query/sort';
import { columnsResizedWith } from './column-gestures';
import type { GridHost } from './grid-host';

/** What a press on the header asks of the grid. */
export type HeaderPressesHost<Row> = Pick<GridHost<Row>,
    'apply' | 'columnDrag' | 'columnMenu' | 'commits' | 'extent' | 'firstVisibleCell' | 'firstVisibleRow' | 'fittedPx'
    | 'header' | 'headerControls' | 'headings' | 'inputOrder' | 'invalidate' | 'keyboard' | 'markPresses' | 'options'
    | 'pager' | 'pointed' | 'pointer' | 'presses' | 'reconcileSelection' | 'rowMarks' | 'selection' | 'source' | 'state'>;

/** A press on the header, its click and its double click: a sort, a Selection of columns, a menu, a resize or a move. */
export class HeaderPresses<Row> {
    readonly #grid: HeaderPressesHost<Row>;
    // Whether the click to come is the tail of a gesture that has been answered.
    #gestureConsumedClick = false;

    constructor(grid: HeaderPressesHost<Row>) {
        this.#grid = grid;
    }

    // A press on the header. The click sorts on a plain grid, so the press selects nothing until the
    // pointer reaches another column; released where it was pressed, it is a click (ADR-0012, 2026-09-29).
    readonly onPress = (event: MouseEvent): void => {
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        if (this.#grid.pointed.takesHeaderPress(event)) return;
        // A new press is a new story: a release outside the header raises no click, and a flag left
        // standing would eat the next genuine sort.
        this.#gestureConsumedClick = false;
        this.#grid.keyboard.keepTab();
        // A press on the header's checkbox is the checkbox's: it neither sorts, selects nor drags, never takes the
        // keyboard, and notes the order and source it was made under for its click (ADR-0043, MK-9).
        if (event.target === this.#grid.rowMarks.headerBox) {
            event.preventDefault();
            if (event.button === 0) {
                this.#grid.markPresses.headerPressed();
            }
            return;
        }
        if (event.button !== 0) return;
        // A press on a ▾ is the button's: its click opens the menu, and it neither sorts nor drags. It never takes
        // the keyboard itself: an edit the click cannot commit keeps it in the editor (ADR-0034), and a menu the
        // click opens takes it from where it is.
        const part = this.#grid.header.partAt(event.target);
        if (part !== undefined && part.kind !== 'grip') {
            event.preventDefault();
            return;
        }
        // A press on a grip begins a resize (ADR-0016); its click is the gesture's, never the header's.
        if (part !== undefined) {
            this.#grid.columnDrag.beginResize(part.index, event);
            return;
        }
        if (event.target !== this.#grid.header.element) return;
        // A press on a heading commits an open edit first (ED-26); one the edit holds sorts and selects
        // nothing, and the keyboard stays in the editor (ADR-0034).
        if (!this.#grid.commits.commit()) {
            event.preventDefault();
            this.#gestureConsumedClick = true;
            return;
        }
        // Where a reorder is heard, or a Group Panel stands to drop it on (ADR-0862), dragging a header moves it
        // (ADR-0011); elsewhere a press on a heading begins a Heading drag (ADR-0050, item 1).
        if (this.#grid.options.onColumnOrderChanged !== undefined || this.#grid.options.grouping?.shown === true) {
            this.#grid.columnDrag.beginReorder(event);
            return;
        }
        this.#grid.reconcileSelection();
        const column = this.#grid.pointer.headerColumnAt(event);
        if (column === undefined) return;
        this.#grid.headings.pressColumn(event, column);
    };

    // The click that ends a gesture on the header is its tail, which has been answered: it sorts nothing.
    consumeClick(): void {
        this.#gestureConsumedClick = true;
    }

    // Clicking a column header sorts, and never selects the column; Shift+click selects whole columns and
    // Ctrl+click adds or takes one out, and neither sorts (ADR-0012). What the Sort does to the rows is the
    // source's (ADR-0001, ADR-0011).
    readonly onClick = (event: MouseEvent): void => {
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        if (this.#grid.pointed.tookPress()) return;
        if (event.target === this.#grid.rowMarks.headerBox) {
            const press = this.#grid.markPresses.takeHeaderPress();
            if (this.#grid.commits.commit()) this.#grid.markPresses.pressHeader(press);
            return;
        }
        // A Heading drag's click is the gesture's tail, not a sort.
        if (this.#gestureConsumedClick) {
            this.#gestureConsumedClick = false;
            if (this.#grid.headings.along !== undefined) this.#grid.presses.setDragging(false);
            return;
        }
        // A press whose release was not heard ends with its click.
        const dragged = this.#grid.headings.draggedAtClick(event);
        if (dragged !== undefined) {
            this.#gestureConsumedClick = false;
            this.#grid.presses.setDragging(false);
            if (dragged) return;
        }
        // A ▾ carries its column's name, so a click that lands after the columns moved and before the header is
        // painted again acts on the column it showed, or on nothing once that column has gone (principle 6).
        const part = this.#grid.header.partAt(event.target);
        if (part?.kind === 'menu' && event.button === 0) {
            this.#grid.columnMenu.toggle(part.column);
            return;
        }
        // A Header Button carries its header's place (ADR-0911), and an open edit is settled first, as by a press on a header.
        if (part?.kind === 'button') {
            if (event.button === 0 && this.#grid.commits.commit()) this.#grid.headerControls.press(part.place);
            return;
        }
        // A toggle carries its group's id, so a click that lands after the groups changed acts on the group as it
        // shows now, or on nothing once the group draws no toggle (ADR-0400 section 5). An open edit is settled first,
        // as by a press on a header.
        if (part?.kind === 'toggle') {
            if (event.button !== 0 || !this.#grid.commits.commit()) return;
            const group = this.#grid.options.headerGroups.find(candidate => candidate.id === part.group);
            if (group?.expanded !== undefined) this.#grid.headerControls.toggleGroup(group);
            return;
        }
        if (event.button !== 0 || event.target !== this.#grid.header.element) return;
        this.#grid.reconcileSelection();
        // The corner where the two Headings meet selects all (ADR-0050), as Ctrl+A does, and puts the Focus on the
        // top-left cell on screen, as a Heading click puts it on the first row or column on screen (ADR-0052).
        if (this.#grid.pointer.inRowHeadings(event)) {
            this.#selectAllFromCorner();
            return;
        }
        const column = this.#grid.pointer.headerColumnAt(event);
        if (column === undefined) return;
        const extent = this.#grid.extent;
        const current = this.#grid.selection;
        if (event.shiftKey || this.#grid.pointer.toggles(event)) {
            // Selection is positional: a column that cannot be sorted is selected like any other. From
            // nothing selected, the Focus is on the first row on screen (KB-9).
            if (extent.rowCount <= 0) return;
            this.#grid.apply(event.shiftKey
                ? current.extendToColumn(column, extent, this.#grid.firstVisibleRow)
                : current.toggleColumn(column, extent, this.#grid.firstVisibleRow));
            return;
        }
        const { column: declared } = itemAt(this.#grid.options.columns, column);
        if (declared.queryable === false) return;
        this.#grid.source.setSorts(nextSort(this.#grid.state.sorts, declared.name));
    };

    // A double click on a grip is Size to fit (ADR-0016, FN-12a): each column it acts on is fixed at its
    // header's need and every value the grid holds, not only the painted rows, or a column fitted a moment ago
    // shows #### a few rows down; bounded by the declaration.
    readonly onDoubleClick = (event: MouseEvent): void => {
        const part = this.#grid.header.partAt(event.target);
        const heard = this.#grid.options.onColumnWidthChanged;
        if (part?.kind !== 'grip' || heard === undefined || this.#grid.pointed.tookPress()) return;
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        this.#grid.reconcileSelection();
        const changes = columnsResizedWith(this.#grid.selection.wholeColumns(this.#grid.extent), part.index)
            // Only a column that paints its value is fitted to it (ADR-0020).
            .filter(column => itemAt(this.#grid.options.columns, column).paintsValue)
            .map(column => ({ column: itemAt(this.#grid.options.columns, column).column.name, widthPx: this.#grid.fittedPx(column) }));
        // Decided before the first is heard: a Consumer answering it with new columns does not move the rest.
        for (const change of changes) heard(change);
    };

    // Every cell, the Focus on the top-left one on screen.
    #selectAllFromCorner(): void {
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return;
        let all = this.#grid.selection.selectAll(extent, this.#grid.pager.selectAllContext(extent));
        const [whole] = all.ranges;
        const topLeft = this.#grid.firstVisibleCell();
        if (whole !== undefined && topLeft !== undefined && rangeContains(whole, topLeft)) all = all.place(whole, topLeft, extent);
        this.#grid.apply(all);
    }
}
