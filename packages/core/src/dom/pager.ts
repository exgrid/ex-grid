// The pager (ADR-0015): the result shown a page at a time. The page shown is transient view state, as the scroll offset
// is, and the grid's geometry runs over it alone.

import type { GridExtent } from '../selection/cell';
import { rowRange, type RowRange } from '../viewport/row-range';
import type { GridHost } from './grid-host';

/** What the pager asks of the grid. */
export type PagerHost<Row> = Pick<GridHost<Row>,
    'commits' | 'destroyed' | 'invalidate' | 'keyboard' | 'options' | 'root' | 'rootPainter' | 'scroll' | 'totalRows'>;

/** Holds the page shown, and draws the count and the buttons that turn it. */
export class Pager<Row> {
    readonly #grid: PagerHost<Row>;
    /** The band after the rows, ahead of the status line, as the C# core's stands. */
    readonly element: HTMLElement;
    readonly #back: HTMLButtonElement;
    readonly #on: HTMLButtonElement;
    readonly #shown: HTMLElement;
    #index = 0;

    constructor(grid: PagerHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        this.element = doc.createElement('div');
        this.element.className = 'ex-pager';
        this.element.setAttribute('role', 'presentation');
        this.#back = this.#button(doc, '‹', -1);
        this.#shown = doc.createElement('span');
        this.#on = this.#button(doc, '›', 1);
        this.element.append(this.#back, this.#shown, this.#on);
    }

    #button(doc: Document, text: string, delta: number): HTMLButtonElement {
        const button = doc.createElement('button');
        Object.assign(button, { type: 'button', textContent: text });
        button.setAttribute('data-ex-claims', 'click');
        button.addEventListener('click', () => { this.#turnBy(delta); });
        return button;
    }

    /** The count and the buttons, each disabled at its end. */
    paint(): void {
        if (this.#grid.options.pageSize === undefined) return;
        const count = this.#count;
        const said = `${this.#index + 1} / ${count}`;
        if (this.#shown.textContent !== said) this.#shown.textContent = said;
        if (this.#back.disabled !== (this.#index === 0)) this.#back.disabled = this.#index === 0;
        if (this.#on.disabled !== (this.#index >= count - 1)) this.#on.disabled = this.#index >= count - 1;
    }

    get #count(): number {
        const size = this.#grid.options.pageSize;
        return size === undefined ? 1 : Math.max(1, Math.ceil(this.#grid.totalRows / size));
    }

    /** The first row of the page shown, as a position in the whole result: the result's first while no pager stands. */
    get firstRow(): number {
        const size = this.#grid.options.pageSize;
        return size === undefined ? 0 : this.#index * size;
    }

    /** The last row the grid scrolls to: the page's, or the result's while no pager stands. Nothing of the grid lies below it. */
    get lastRow(): number {
        const page = this.rows();
        return (page === undefined ? this.#grid.totalRows : page.start + page.count) - 1;
    }

    /** The rows of the page shown: none while no pager stands or the page is empty. */
    rows(): RowRange | undefined {
        const size = this.#grid.options.pageSize;
        if (size === undefined) return undefined;
        const count = Math.min(size, this.#grid.totalRows - this.firstRow);
        return count > 0 ? rowRange(this.firstRow, count) : undefined;
    }

    /** What Ctrl+A and the corner select under a pager: the page, which reads as the world; with none, every row. */
    selectAllContext(extent: GridExtent): { readonly firstRow: number; readonly rowCount: number } | undefined {
        const size = this.#grid.options.pageSize;
        if (size === undefined) return undefined;
        // The page the next pass shows: a result that shrank since the last keeps its last page.
        const index = Math.min(this.#index, Math.max(0, Math.ceil(extent.rowCount / size) - 1));
        const firstRow = Math.min(index * size, extent.rowCount - 1);
        return { firstRow, rowCount: Math.min(extent.rowCount - firstRow, size) };
    }

    /** A page of another size, or a pager come or gone: the first row shown before (the page's first, or the first painted
     * without a pager) is shown at the top of the page that holds it, kept inside the pages there are as the geometry is
     * made. Nothing painted yet shows no row, and the first page is shown from its top. Answers that row. */
    resized(wasSize: number | undefined): number | undefined {
        const size = this.#grid.options.pageSize;
        const first = wasSize === undefined ? this.#grid.scroll.visible?.start : this.#index * wasSize;
        this.#index = size === undefined || first === undefined ? 0 : Math.floor(first / size);
        if (size === undefined) this.element.remove();
        else this.#grid.rootPainter.standAtFoot(this.element);
        return first;
    }

    /** A result that shrank under the page shown: its new last page is shown from its top, as a turn shows it. */
    keepInResult(): void {
        if (this.#grid.options.pageSize === undefined || this.#index <= this.#count - 1) return;
        this.#index = this.#count - 1;
        this.#grid.scroll.showFromTop();
    }

    /** Shows the page that holds a row, from its top. Whether the page turned. */
    show(row: number): boolean {
        const size = this.#grid.options.pageSize;
        return size !== undefined && this.#turnTo(Math.floor(row / size));
    }

    // A page turned by its button: the same machinery as a scroll, the new page's slice resolved at its top and the Range
    // Request raised if the Window does not cover it. The keyboard comes back to the grid, so an open edit is committed
    // first: left standing, it would hold no keyboard on a page that does not show it, and a Reject keeps the page.
    #turnBy(delta: number): void {
        if (this.#grid.destroyed || this.#grid.options.pageSize === undefined || !this.#grid.commits.commit()) return;
        this.#turnTo(this.#index + delta);
        this.#grid.keyboard.take();
        this.#grid.invalidate();
    }

    #turnTo(index: number): boolean {
        const target = Math.min(Math.max(index, 0), this.#count - 1);
        if (target === this.#index) return false;
        this.#index = target;
        this.#grid.scroll.showFromTop();
        this.#grid.scroll.resolve();
        return true;
    }
}
