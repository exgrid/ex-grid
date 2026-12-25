// The bands rows are held in while the others scroll (ADR-0600, ADR-0711): the Pinned Rows at the top and the bottom, and a group row
// under the header for as long as its rows are in sight.

import { itemAt } from '../must';
import { rowRange, type RowRange } from '../viewport/row-range';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';

/** What the bands of held rows ask of the grid. */
export type RowBandsHost<Row> = Pick<GridHost<Row>,
    'attributes' | 'bandHeightPx' | 'ids' | 'listenOnBand' | 'root' | 'scroll' | 'spacer' | 'viewport'>;

/** The layers a set of rows is painted under (ADR-0008, ADR-0206), and what they hold as last painted, so an unchanged pass writes
 * nothing. */
export interface RowLayers {
    /** The tint over the Pinned Columns, in the DOM only while there is one. */
    readonly shadeLayer: HTMLElement;
    readonly pinnedLayer: HTMLElement;
    readonly selectionLayer: HTMLElement;
    /** The Heading Mark over the Row Headings (ADR-0008, 2026-10-13): a zero-size sticky layer at the left edge, as the Row
     * Headings are, and above them. It stands only while it holds a mark. */
    readonly rowMarkLayer: HTMLElement;
    painted: string | undefined;
    shadeHolds: boolean;
    paintedRowMarks: readonly string[];
}

/** One band of held rows (ADR-0600): a sticky element in the scroll content, outside the rows' translated layer
 * (a sticky element inside a transformed one is held as if it were not moved, measured 2026-12-14), holding the rows
 * it pins and the selection layers over them, as the Viewport holds the scrolling rows and theirs. */
export interface RowBand extends RowLayers {
    /** The edge it stands at; `held` for a group row's, under the top one (ADR-0711). */
    readonly edge: 'top' | 'bottom' | 'held';
    readonly element: HTMLElement;
    /** The rows the band holds, apart from its layers and editor: the box the grid owns them by (ADR-0610). */
    readonly rows: HTMLElement;
    readonly editorPinned: HTMLElement;
}

/** The layers of a set of rows, empty (ADR-0008, ADR-0206): paint, not content, so hidden from the accessibility tree. */
export function rowLayersOf(doc: Document): RowLayers {
    const made = (className: string): HTMLElement => {
        const element = doc.createElement('div');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        return element;
    };
    return {
        shadeLayer: made('ex-shade-pinned'), pinnedLayer: made('ex-selection-pinned'), selectionLayer: made('ex-selection'),
        rowMarkLayer: made('ex-heading-marks-rows'), painted: undefined, shadeHolds: false, paintedRowMarks: [],
    };
}

/** The box a set of rows stands in (ADR-0610): a `rowgroup` holding the rows and nothing else, which the grid element
 * owns by reference. Laid out as a plain block, so the rows flow, paint and stack as they did as the container's own
 * children. */
export function rowsBoxOf(doc: Document, id: string): HTMLElement {
    const box = doc.createElement('div');
    box.className = 'ex-rows';
    box.id = id;
    box.setAttribute('role', 'rowgroup');
    return box;
}

function rowBandOf(doc: Document, edge: RowBand['edge'], id: string): RowBand {
    const element = doc.createElement('div');
    element.className = `ex-pinned-rows ex-pinned-rows-${edge}`;
    const editorPinned = doc.createElement('div');
    editorPinned.className = 'ex-editor-pinned';
    return { ...rowLayersOf(doc), edge, element, rows: rowsBoxOf(doc, id), editorPinned };
}

/** The bands that hold rows while the others scroll: which rows each holds, and where it stands in the scroll content. */
export class RowBands<Row> {
    readonly #grid: RowBandsHost<Row>;
    /** The bands of Pinned Rows (ADR-0600). */
    readonly top: RowBand;
    readonly bottom: RowBand;
    // Stands for the rows between them in the scroll content's flow, so the bottom band's place in the flow is the end of
    // the rows, where its sticky offset holds it.
    readonly #filler: HTMLElement;
    // The bands of the group rows held under the header, outermost first, made as they are needed (ADR-0711): each holds
    // one row, since the rows held are not next to each other in the result.
    readonly #held: RowBand[] = [];
    // The rows of the result they hold now.
    #rows: readonly number[] = [];

    constructor(grid: RowBandsHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        this.top = rowBandOf(doc, 'top', `${grid.ids}rows-top`);
        this.bottom = rowBandOf(doc, 'bottom', `${grid.ids}rows-bottom`);
        this.#filler = doc.createElement('div');
        this.#filler.className = 'ex-pinned-rows-filler';
        this.#filler.setAttribute('aria-hidden', 'true');
    }

    /** The group rows held under the header now, the outermost first (ADR-0711). */
    get heldRows(): readonly number[] {
        return this.#rows;
    }

    hold(rows: readonly number[]): void {
        this.#rows = rows;
    }

    /** The place of a group row's band among those held, counted from the outermost, or -1 for a band of Pinned Rows. */
    placeOf(band: RowBand): number {
        return this.#held.indexOf(band);
    }

    /** The row at `px` down from the top of a band holding `band`, or none past its rows (ADR-0600). */
    rowAt(band: RowRange, px: number): number | undefined {
        if (px < 0) return undefined;
        const placement = this.#grid.scroll.placement;
        // A band holds a handful of rows, each at a height that may be its own (ADR-0870).
        for (let row = band.start; row < band.start + band.count; row++) if (px < placement.spanPx(band.start, row + 1)) return row;
        return undefined;
    }

    /** The rows a band holds now, or none (ADR-0600). */
    rowsOf(band: RowBand): RowRange | undefined {
        const geometry = this.#grid.scroll.geometry;
        if (geometry === undefined) return undefined;
        if (band.edge === 'held') {
            const row = this.#rows[this.placeOf(band)];
            return row === undefined ? undefined : rowRange(row, 1);
        }
        if (band.edge === 'top') return geometry.leadingPinnedCount === 0 ? undefined : rowRange(0, geometry.leadingPinnedCount);
        return geometry.trailingPinnedCount === 0 ? undefined : rowRange(geometry.firstTrailingRow, geometry.trailingPinnedCount);
    }

    /** The band a row is held in, or none for a row that scrolls (ADR-0600). */
    bandOf(row: number): RowBand | undefined {
        const geometry = this.#grid.scroll.geometry;
        const place = this.#rows.indexOf(row);
        if (place !== -1) return this.#heldAt(place);
        if (geometry === undefined || !geometry.isPinnedRow(row)) return undefined;
        return row < geometry.leadingPinnedCount ? this.top : this.bottom;
    }

    // The band of the group row held in a place, counted from the outermost (ADR-0711).
    #heldAt(place: number): RowBand {
        for (let at = this.#held.length; at <= place; at++) {
            const band = rowBandOf(this.#grid.root.ownerDocument, 'held', `${this.#grid.ids}rows-held-${at}`);
            this.#held.push(band);
            this.#grid.listenOnBand(band.element);
        }
        return itemAt(this.#held, place);
    }

    /** Every band there is, a group row's no longer held among them. */
    get all(): readonly RowBand[] {
        return [this.top, this.bottom, ...this.#held];
    }

    /** The bands that hold a row now, the group rows' among them. */
    get heldNow(): readonly RowBand[] {
        return this.#rows.map((_, place) => this.#heldAt(place));
    }

    /** The bands in the scroll content's flow (ADR-0600): the top one after the header, where its sticky offset holds it
     * under the header; the bottom one after a filler as tall as the rows between, so its place in the flow is the
     * rows' end and its sticky offset holds it at the Viewport's bottom edge until the end is reached. Neither adds to
     * the content's height, which the spacer states. */
    place(top: RowRange | undefined, bottom: RowRange | undefined): void {
        const spacer = this.#grid.spacer;
        const viewport = this.#grid.viewport;
        const placement = this.#grid.scroll.placement;
        const heightOf = (rows: RowRange): number => placement.spanPx(rows.start, rows.start + rows.count);
        const topPx = top === undefined ? 0 : heightOf(top);
        const topBand = this.top.element;
        if (top === undefined) {
            topBand.remove();
        } else {
            if (topBand.parentNode !== spacer || topBand.nextSibling !== viewport) spacer.insertBefore(topBand, viewport);
            this.#grid.attributes.write(topBand, 'bandTop', 'style', `top: ${this.#grid.bandHeightPx}px; height: ${topPx}px`);
        }
        // The group rows held stand each in its place under it, and scroll with nothing: which rows they are is the pass's
        // to say, from the offset it paints at (ADR-0711).
        const heldNow = this.heldNow;
        let heldPx = 0;
        for (const [place, { element: held }] of heldNow.entries()) {
            const row = itemAt(this.#rows, place);
            const rowPx = placement.throughPx(row, row);
            const after = place === 0 ? (top === undefined ? undefined : topBand) : itemAt(heldNow, place - 1).element;
            if (held.parentNode !== spacer || (after !== undefined && after.nextSibling !== held)) spacer.insertBefore(held, viewport);
            writeAttribute(held, 'class', place === heldNow.length - 1 ? 'ex-pinned-rows ex-group-row-held ex-pinned-rows-top' : 'ex-pinned-rows ex-group-row-held');
            writeAttribute(held, 'style', `top: ${this.#grid.bandHeightPx + topPx + heldPx}px; height: ${rowPx}px`);
            heldPx += rowPx;
        }
        for (const band of this.#held.slice(heldNow.length)) band.element.remove();
        const filler = this.#filler;
        const bottomBand = this.bottom.element;
        if (bottom === undefined) {
            filler.remove();
            bottomBand.remove();
            return;
        }
        if (viewport.nextSibling !== filler) viewport.after(filler);
        if (filler.nextSibling !== bottomBand) filler.after(bottomBand);
        const scrollHeightPx = this.#grid.scroll.geometry?.scrollHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- a bottom band stands only with a geometry
        const between = Math.max(0, scrollHeightPx - topPx - heldPx - heightOf(bottom));
        this.#grid.attributes.write(filler, 'bandFiller', 'style', `height: ${between}px`);
        this.#grid.attributes.write(bottomBand, 'bandBottom', 'style', `height: ${heightOf(bottom)}px`);
    }
}
