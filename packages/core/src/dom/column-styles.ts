import type { ColumnGeometry, ColumnRange } from '../columns/column-geometry';
import { writeStyle } from './own-styles';

/** What the trailing block's first cell names, and the stylesheet draws: the rule on the edge the scrolling
 * columns pass beneath, so a figure cut there is seen to be cut (ADR-0857). */
export const trailingEdge = '--ex-edge-rule: var(--ex-trailing-edge)';

/**
 * The inline styles a column's cells are placed with, made once per column geometry (ADR-0027 P5): every
 * row reads the same strings, so a scroll frame composes none. A new geometry is a new instance, and a
 * row painted under another instance is painted again (ADR-0003).
 */
export class ColumnStyles {
    /** The geometry the styles are made from. */
    readonly geometry: ColumnGeometry;
    readonly #cells: (string | undefined)[] = [];
    readonly #pinnedCells: (string | undefined)[] = [];
    readonly #gaps: (string | undefined)[] = [];

    constructor(geometry: ColumnGeometry) {
        this.geometry = geometry;
    }

    /** A scrollable cell's width. */
    cell(column: number): string {
        return this.#cells[column] ??= `width: ${this.geometry.widthPxOf(column)}px`;
    }

    /** A pinned cell's width and its own offset: a sticky cell still occupies its place in the flow, so it
     * sticks exactly where it would otherwise have been. A trailing one is held from the right edge, as far
     * from it as the content's right edge is from the cell's (ADR-0857). */
    pinnedCell(column: number): string {
        return this.#pinnedCells[column] ??= `width: ${this.geometry.widthPxOf(column)}px; ${this.geometry.bandOf(column) === 'trailing'
            ? `right: ${this.geometry.totalWidthPx - this.geometry.offsetPxOf(column + 1)}px${column === this.geometry.firstTrailing ? `; ${trailingEdge}` : ''}`
            : `left: ${this.geometry.offsetPxOf(column)}px`}`;
    }

    /** The spacer standing for the scrollable columns virtualised away to the right, ahead of the trailing Pinned
     * Columns, so each of those has its own place in the flow to stick from (ADR-0857); `undefined` where nothing
     * is left out. `painted` is the slice painted, or `undefined` where none is. */
    gapBeforeTrailing(painted: ColumnRange | undefined): string | undefined {
        const { geometry } = this;
        if (geometry.pinnedTrailingCount === 0) return undefined;
        const endPx = geometry.offsetPxOf(painted === undefined ? geometry.pinnedCount : painted.start + painted.count);
        const widthPx = geometry.offsetPxOf(geometry.firstTrailing) - endPx;
        return widthPx > 0 ? `width: ${widthPx}px` : undefined;
    }

    /** The spacer standing for the scrollable columns virtualised away to the left (ADR-0004). The pinned
     * block is already in the flow ahead of it, so its width comes off. */
    gap(firstScrollable: number): string {
        return this.#gaps[firstScrollable] ??=
            `width: ${Math.max(0, this.geometry.offsetPxOf(firstScrollable) - this.geometry.pinnedWidthPx)}px`;
    }

    /** Whether any scrollable column lies to the left of `firstScrollable`, so a gap stands for it. */
    hasGap(firstScrollable: number): boolean {
        return this.geometry.offsetPxOf(firstScrollable) > this.geometry.pinnedWidthPx;
    }
}

/**
 * Lays out a line of the grid, the header's or a row's: hands `place` each of its elements in the order they stand
 * (ADR-0004, ADR-0857). The Pinned Columns held at the left come first, then a gap for what is virtualised away to the
 * left, the scrollable columns on screen, a gap for those to the right, and the Pinned Columns held at the right.
 */
export function layLine(doc: Document, styles: ColumnStyles, scrollable: ColumnRange | undefined,
    cell: (column: number, pinned: boolean) => HTMLElement, place: (element: HTMLElement) => void): void {
    const { geometry } = styles;
    for (let c = 0; c < geometry.pinnedCount; c++) place(cell(c, true));
    if (scrollable !== undefined) {
        if (styles.hasGap(scrollable.start)) place(gapElement(doc, styles.gap(scrollable.start)));
        for (let c = scrollable.start; c < scrollable.start + scrollable.count; c++) place(cell(c, false));
    }
    const trailingGap = styles.gapBeforeTrailing(scrollable);
    if (trailingGap !== undefined) place(gapElement(doc, trailingGap));
    for (let c = geometry.firstTrailing; c < geometry.count; c++) place(cell(c, true));
}

// The element standing for scrollable columns that are not painted: in the flow, and nothing to assistive technology,
// which counts the columns by their index (ADR-0033).
function gapElement(doc: Document, style: string): HTMLElement {
    const gap = doc.createElement('div');
    gap.className = 'ex-gap';
    writeStyle(gap, style);
    gap.setAttribute('aria-hidden', 'true');
    return gap;
}
