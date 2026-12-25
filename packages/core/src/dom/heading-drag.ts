// Whole columns and rows selected by their Headings (ADR-0050 item 1, ADR-0052). A press on a Column Heading selects nothing until
// the pointer reaches another column, because a click there sorts; one on a Row Heading selects at once. The drag then runs along
// that axis alone, whatever is under the pointer.

import { isA } from './any-window';
import { nameBoxWords } from './formula-bar';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';

/** What a drag across the Headings asks of the grid. */
export type HeadingDragHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'barPx' | 'columnWidths' | 'commits' | 'edgeScroll' | 'extent' | 'header' | 'headerPresses'
    | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'options' | 'places' | 'pointer' | 'presses' | 'root'
    | 'scroll' | 'scroller'>;

/** Follows a press on a Column or a Row Heading: the whole columns or rows it selects as it is dragged, and the tip that says how many. */
export class HeadingDrag<Row> {
    readonly #grid: HeadingDragHost<Row>;
    // The Size Tip (ADR-0052, 2026-09-29), painted while a drag across Headings covers more than one column or row.
    #tip: HTMLElement | undefined;
    // Whether a Heading drag runs (ADR-0050, item 1), a press on a Column Heading that is not yet a click or a drag
    // (ADR-0012, 2026-09-29), and where the press was.
    #dragging = false;
    #pressed: { readonly column: number; readonly extends: boolean; readonly toggles: boolean } | undefined;
    #origin = { x: 0, y: 0, clientX: 0, clientY: 0 };
    // Which Headings a Heading drag runs along (ADR-0050, item 1).
    #axis: 'columns' | 'rows' = 'columns';

    constructor(grid: HeadingDragHost<Row>) {
        this.#grid = grid;
    }

    /** Whether a Heading drag takes this move or release: the Column Headings are what one over the header band is
     * over, so a Row Heading drag learns nothing there, as the C# core refuses it (ADR-0050, item 1). */
    hears(event: MouseEvent): boolean {
        return this.#axis !== 'rows' || !(isA(event.target, 'Node') && this.#grid.header.element.contains(event.target));
    }

    /** Nothing of a Heading gesture stands: it ended, or another began. */
    forget(): void {
        this.#dragging = false;
        this.#pressed = undefined;
        // Back to the columns' axis, which a press on the header takes without saying so: a drag left on the
        // rows' would extend the next column's gesture by row (ADR-0050, item 1).
        this.#axis = 'columns';
        this.#grid.edgeScroll.stop();
    }

    /** A press on a Column Heading: a new gesture on its own axis, as a press on a Row Heading is, so nothing of the last
     * Heading drag stands. */
    pressColumn(event: MouseEvent, column: number): void {
        this.forget();
        this.#origin = {
            x: event.offsetX - this.#grid.scroll.leftPx, y: event.offsetY - this.#grid.bandHeightPx, clientX: event.clientX, clientY: event.clientY,
        };
        this.#grid.presses.setDragging(true);
        // Where a click selects (ADR-0050, item 1), the press selects at once and its click is the gesture's tail,
        // never a sort.
        if (this.#grid.options.headerClickSelects) {
            this.#grid.headerPresses.consumeClick();
            this.#beginColumns(column, event.shiftKey, this.#grid.pointer.toggles(event));
            return;
        }
        this.#pressed = { column, extends: event.shiftKey, toggles: this.#grid.pointer.toggles(event) };
        this.#dragging = true;
    }

    /** The axis a Heading drag runs along, or none while none does. */
    get along(): 'columns' | 'rows' | undefined {
        return this.#dragging ? this.#axis : undefined;
    }

    /** A click on the header while a press on it still stands, its release unheard: whether the pointer reached another
     * column, which makes the click a drag's tail (ADR-0012, 2026-09-29). None where no press stands. */
    draggedAtClick(event: MouseEvent): boolean | undefined {
        if (this.#pressed === undefined) return undefined;
        this.move(event);
        return !this.#pending;
    }

    /** The Extent on the Heading at this row or column, along the drag's axis: the page scrolls under a pointer that rests at
     * the grid's edge. Whether the Selection changed. */
    extendTo(row: number, column: number): boolean {
        const current = this.#grid.kept.selection;
        return this.#grid.kept.apply(this.#axis === 'rows' ? current.extendToRow(row, this.#grid.extent, this.#grid.places.firstColumn)
            : current.extendToColumn(column, this.#grid.extent, this.#grid.places.firstRow));
    }

    // Whether a press on a Column Heading has not become a drag yet. Read through a getter: after move, which
    // may clear the press, the narrowing at the call would still hold it set.
    get #pending(): boolean {
        return this.#pressed !== undefined;
    }

    /** A press on a Row Heading (ADR-0050, item 1): the whole row, with Shift whole rows from the Focus's, with Ctrl
     * the row added or taken out, and then a Heading drag whose moves extend by row; a cell drag's would extend by
     * cell and collapse the whole rows. The band stands outside the column index space, so the Focus lands in the
     * first column on screen, where the Viewport already is. An open edit commits first (ED-26), and one the edit
     * holds selects nothing (ADR-0034). */
    pressRow(event: MouseEvent, row: number): void {
        this.#grid.inputOrder.answer();
        if (!this.#grid.commits.commit()) {
            event.preventDefault();
            return;
        }
        this.forget();
        this.#grid.keyboard.keepTab();
        const y = this.#grid.pointer.viewportYOf(event);
        if (y === undefined) return;
        this.#origin = { x: event.offsetX - this.#grid.scroll.leftPx, y, clientX: event.clientX, clientY: event.clientY };
        this.#grid.presses.setDragging(true);
        this.#beginRows(row, event.shiftKey, this.#grid.pointer.toggles(event));
    }

    // What a press on a Row Heading selects, as #beginColumns does for a column (ADR-0050, item 1; ADR-0052).
    #beginRows(row: number, extendsSelection: boolean, toggles: boolean): void {
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) {
            this.#grid.presses.setDragging(false);
            return;
        }
        const current = this.#grid.kept.selection;
        const first = this.#grid.places.firstColumn;
        if (toggles && current.coversRow(row, extent)) {
            this.#grid.kept.apply(current.toggleRow(row, extent, first));
            this.#grid.presses.setDragging(false);
            return;
        }
        this.#grid.kept.apply(extendsSelection ? current.extendToRow(row, extent, first)
            : toggles ? current.toggleRow(row, extent, first)
                : current.selectRow(row, extent, first));
        this.#pressed = undefined;
        this.#axis = 'rows';
        this.#dragging = true;
    }

    // What a press on a Column Heading selects (ADR-0050, item 1; ADR-0052): the whole column, or with
    // Shift whole columns from the Focus's to this one, and then the drag. With Ctrl the column is added as
    // a new range; or, wholly selected, taken out, and no drag begins.
    #beginColumns(column: number, extendsSelection: boolean, toggles: boolean): void {
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) {
            this.#grid.presses.setDragging(false);
            return;
        }
        const current = this.#grid.kept.selection;
        const first = this.#grid.places.firstRow;
        if (toggles && current.coversColumn(column, extent)) {
            this.#grid.kept.apply(current.toggleColumn(column, extent, first));
            this.#grid.presses.setDragging(false);
            return;
        }
        this.#grid.kept.apply(extendsSelection ? current.extendToColumn(column, extent, first)
            : toggles ? current.toggleColumn(column, extent, first)
                : current.selectColumn(column, extent, first));
        this.#pressed = undefined;
        this.#axis = 'columns';
        this.#dragging = true;
    }

    /** The pointer moved during a Heading gesture, over the header or the cells: the Extent goes to its
     * column, whatever row it is over. A press becomes a drag when the pointer reaches another column, and
     * from then on never sorts, even released back over the column it started on (ADR-0012). Every event is
     * placed by its client delta from the press, whatever element it fired on: nothing is measured
     * (ADR-0021). */
    move(event: MouseEvent): void {
        const press = this.#origin;
        const x = press.x + (event.clientX - press.clientX);
        const y = press.y + (event.clientY - press.clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        // Along the Row Headings only the pointer's row counts, whatever column it is over (ADR-0050, item 1).
        if (this.#axis === 'rows') {
            const geometry = this.#grid.scroll.geometry;
            const row = geometry?.rowAt(geometry.contentOffsetAt(this.#grid.scroll.topPx) + y);
            if (row === undefined) return;
            if (this.#grid.kept.apply(this.#grid.kept.selection.extendToRow(row, this.#grid.extent, this.#grid.places.firstColumn))) this.#grid.invalidate();
            this.#grid.edgeScroll.pointerAt(x, y);
            return;
        }
        const column = this.#grid.columnWidths.styles.geometry.columnAt(x + this.#grid.scroll.leftPx, this.#grid.scroll.leftPx);
        if (column === undefined) return;
        const pending = this.#pressed;
        if (pending !== undefined) {
            if (column === pending.column) return;
            this.#grid.headerPresses.consumeClick();
            this.#beginColumns(pending.column, pending.extends, pending.toggles);
            this.#grid.invalidate();
            if (!this.#dragging) return;
        }
        if (this.#grid.kept.apply(this.#grid.kept.selection.extendToColumn(column, this.#grid.extent, this.#grid.places.firstRow))) this.#grid.invalidate();
        this.#grid.edgeScroll.pointerAt(x, y);
    }

    /** The Size Tip's text (ADR-0052, 2026-09-29): the Consumer's size label for the range, while a Heading drag covers
     * more than one column or row. None otherwise, over one, without a label or with no answer: then nothing is
     * painted and the Name Box names the Focus. */
    tipText(): string | undefined {
        const label = this.#grid.options.formulaBar.nameBoxSizeLabel;
        const range = this.#grid.kept.selection.focusRange;
        if (!this.#grid.presses.dragging || !this.#dragging || this.#pressed !== undefined || label === undefined || range === undefined) return undefined;
        const covered = this.#axis === 'columns' ? range.columnCount : range.rowCount;
        if (covered <= 1) return undefined;
        const size: unknown = label(range);
        return size === undefined ? undefined : nameBoxWords(size, 'nameBoxSizeLabel');
    }

    /** The Size Tip (ADR-0052, 2026-09-29), at the Heading the Extent is on: beneath its Column Heading, or beside its
     * Row Heading, inside the grid's box. It follows the Extent's Heading, not the pointer, so it is written only when
     * the Extent moves to another; its width is the Cell Metrics' estimate of its text, so nothing is measured
     * (ADR-0021). Under the root and outside the scroll container, as a popover is (ADR-0040); paint only, taking no
     * pointer and saying nothing to assistive technology, to which the live region describes the range (ADR-0033). */
    paintTip(): void {
        const text = this.tipText();
        const extent = this.#grid.kept.selection.extent;
        const geometry = this.#grid.scroll.geometry;
        if (text === undefined || extent === undefined || geometry === undefined) {
            this.#tip?.remove();
            this.#tip = undefined;
            return;
        }
        let tip = this.#tip;
        if (tip === undefined) {
            tip = this.#grid.root.ownerDocument.createElement('div');
            tip.className = 'ex-size-tip';
            tip.setAttribute('aria-hidden', 'true');
            this.#tip = tip;
        }
        const band = this.#grid.bandHeightPx;
        const width = Math.min(this.#grid.options.metrics.cellMetrics.for('text').estimatePx(text), Math.max(0, this.#grid.scroll.visibleWidthPx));
        let left: number;
        let top: number;
        if (this.#axis === 'columns') {
            left = this.#grid.places.leftPxOf(extent.column);
            top = band;
        } else {
            left = this.#grid.columnWidths.styles.geometry.leadWidthPx;
            top = Math.min(Math.max(band + geometry.viewportTopPxOf(extent.row, this.#grid.scroll.topPx), band),
                Math.max(band, this.#grid.scroll.visibleHeightPx - this.#grid.options.metrics.rowHeightPx));
        }
        left = Math.min(Math.max(left, 0), Math.max(0, this.#grid.scroll.visibleWidthPx - width));
        writeAttribute(tip, 'style', `left: ${left}px; top: ${this.#grid.barPx + top}px; width: ${width}px`);
        if (tip.textContent !== text) tip.textContent = text;
        if (tip.parentNode !== this.#grid.root) this.#grid.scroller.after(tip);
    }
}
