// The Row Headings (ADR-0050): a label for each painted position, held at the left edge. What marks one for the Selection is not in its
// row but in a hidden marker after it (ADR-0008, 2026-10-13).

import { ColumnGeometry } from '../columns/column-geometry';
import { runsHold } from '../selection/heading-marks';
import type { HeadingGap } from './grid-column';
import { writeStyle } from './own-styles';
import type { GridHost } from './grid-host';
import { headingGapClasses } from './header-band';
import type { RowHeadingMarks } from './selection-painter';

/** What the Row Headings ask of the grid. */
export type RowHeadingsHost<Row> = Pick<GridHost<Row>,
    'columnWidths' | 'options' | 'root' | 'scroll' | 'totalRows'>;

/** Paints a row's heading, and the hidden marker the stylesheet marks it from. */
export class RowHeadings<Row> {
    readonly #grid: RowHeadingsHost<Row>;
    // The style of the band's width, or none while no headings stand.
    #style: string | undefined;
    // The hidden markers after the painted rows, by position, and every marker ever made, which the pass tells from
    // a row (ADR-0008).
    #markers: ReadonlyMap<number, HTMLElement> = new Map();
    readonly #made = new WeakSet<ChildNode>();

    constructor(grid: RowHeadingsHost<Row>) {
        this.#grid = grid;
    }

    get style(): string | undefined {
        return this.#style;
    }

    /** The Row Headings are as wide as their band: whether that changed, so a Placeholder's heading is painted again too. */
    restyle(leadPx: number): boolean {
        const style = leadPx === 0 ? undefined : `width: ${this.#grid.columnWidths.styles.geometry.leadWidthPx}px`;
        if (style === this.#style) return false;
        this.#style = style;
        return true;
    }

    /** The Row Headings' width (ADR-0050, ADR-0028): the Consumer's number where it gave one, otherwise the wider of
     * the first and the last row's labels as the Cell Metrics estimate a cell's text and padding; none without the
     * band. Resolved with the column geometry, so a result that grows a digit widens the band. On a Device Pixel, so
     * every column edge is counted from where the band is painted, as the C# grid counts it (ADR-0090). */
    widthPx(): number {
        if (this.#grid.options.rowHeadings === undefined) return 0;
        if (this.#grid.options.rowHeadingWidth !== undefined) return ColumnGeometry.onDevicePixel(this.#grid.options.rowHeadingWidth, this.#grid.scroll.devicePixelRatio);
        const asText = this.#grid.options.metrics.cellMetrics.for('text');
        const width = Math.max(asText.estimatePx(this.labelAt(0)), asText.estimatePx(this.labelAt(Math.max(0, this.#grid.totalRows - 1))));
        return ColumnGeometry.onDevicePixel(width, this.#grid.scroll.devicePixelRatio);
    }

    /** What the Row Heading at a position says; none where no headings stand. */
    labelOf(index: number): string | undefined {
        return this.#style === undefined ? undefined : this.labelAt(index);
    }

    /** A painted position's Row Heading label (ADR-0050, item 1), refused where the Consumer answers no text: a
     * heading that read "undefined" would be the band lying about its row. */
    labelAt(index: number): string {
        const label = this.#grid.options.rowHeadings;
        if (label === undefined) throw new Error('Internal: a Row Heading was asked for with no band.');
        const text: unknown = label(index);
        if (typeof text !== 'string') throw new TypeError(`rowHeadings answers a row's label as text, not ${String(text)} (ADR-0050).`);
        return text;
    }

    /** The number the grid's words name the row at `index` by (ADR-0731): the Consumer's where it numbers its rows, refused
     * where it is none, else its place in the order, from 1. */
    numberOf(index: number): number {
        const number: unknown = this.#grid.options.rowNumber === undefined ? index + 1 : this.#grid.options.rowNumber(index);
        if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1) {
            throw new TypeError(`rowNumber answers a row's number, a whole number from 1, not ${String(number)} (ADR-0731).`);
        }
        return number;
    }

    /** That number as the words hold it. */
    numbered(index: number): string {
        return String(this.numberOf(index));
    }

    /** A painted position's Heading Gap (ADR-0731), refused where the Consumer answers anything but one of the three. */
    gapAt(index: number): HeadingGap | undefined {
        const gaps = this.#grid.options.rowHeadingGaps;
        if (gaps === undefined) return undefined;
        const gap: unknown = gaps(index);
        if (gap !== undefined && gap !== 'before' && gap !== 'after' && gap !== 'both') {
            throw new TypeError(`rowHeadingGaps answers 'before', 'after', 'both' or nothing, not ${typeof gap === 'string' ? gap : typeof gap} (ADR-0731).`);
        }
        return gap;
    }

    /** The Row Heading (ADR-0050): first in its row's flow and held at the left edge by the stylesheet. Paint only,
     * and hidden from assistive technology: the row's aria-rowindex already says where it is. Rows left out beside it
     * are marked on its edge (ADR-0731). */
    elementOf(label: string, style: string, gap: HeadingGap | undefined): HTMLElement {
        const heading = this.#grid.root.ownerDocument.createElement('div');
        heading.className = gap === undefined ? 'ex-row-heading' : `ex-row-heading${headingGapClasses[gap]}`;
        writeStyle(heading, style);
        heading.setAttribute('aria-hidden', 'true');
        heading.textContent = label;
        return heading;
    }

    isMarker(node: ChildNode): boolean {
        return this.#made.has(node);
    }

    /** The hidden marker after a painted row, which the stylesheet paints that row's heading from (ADR-0008, 2026-10-13): no row
     * learns the Selection, and the markers' count never moves with its size (ADR-0003). */
    markerAt(index: number, marks: RowHeadingMarks): HTMLElement {
        const marker = this.#markers.get(index) ?? this.#newMarker();
        const className = runsHold(marks.whole, index) ? 'ex-heading-state ex-heading-marked ex-heading-whole'
            : runsHold(marks.rows, index) ? 'ex-heading-state ex-heading-marked' : 'ex-heading-state';
        if (marker.className !== className) marker.className = className;
        return marker;
    }

    markersPainted(markers: ReadonlyMap<number, HTMLElement>): void {
        this.#markers = markers;
    }

    #newMarker(): HTMLElement {
        const marker = this.#grid.root.ownerDocument.createElement('div');
        marker.setAttribute('aria-hidden', 'true');
        this.#made.add(marker);
        return marker;
    }
}
