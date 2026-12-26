// A row's height (ADR-0871): by its heading's lower edge, where a press on the grip begins the drag, as a header's grip begins
// a column's, and a double click asks for the height the row needs; or typed, in the Row height… form of the Context Menu.

import { isA } from './any-window';
import { ColumnGeometry } from '../columns/column-geometry';
import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { dragThresholdPx } from './column-gestures';
import { draggedRowHeightPx, leastRowHeightPx, rowsResizedWith, type RowResizeGesture } from './row-gestures';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import { rowHeightLabelIds } from '../chrome/row-height-words';
import type { OrderTaken } from './order-taken';
import { SizeForm } from './size-form';
import { wholeRowRuns } from '../selection/heading-marks';

// The tallest a typed height may be (ADR-0871): as wide as a typed width goes. Excel's own Row Height stops at 409.5
// points, 546 px, which a Consumer that wants it holds to itself.
const typedHeightCeilingPx = 4096;

// What the Row height… form counts in, and the heights it takes (ADR-0871, ADR-0873). Points are Excel's, 72 to the inch
// of 96 CSS pixels: any part of one, up to Excel's 409.5, and at least one pixel, so a row typed low is still a row.
const pixelHeights = Object.freeze({ labels: rowHeightLabelIds, pxPerUnit: 1, min: leastRowHeightPx, max: typedHeightCeilingPx, fractional: false });
const pointHeights = Object.freeze({
    labels: Object.freeze({ ...rowHeightLabelIds, field: rowHeightLabelIds.fieldInPoints, outOfRange: rowHeightLabelIds.outOfRangeInPoints }),
    pxPerUnit: 4 / 3, min: 0.75, max: 409.5, fractional: true,
});

/** What a row's height asks of the grid. */
export type RowResizeHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'extent' | 'handedVersion' | 'ids' | 'inputOrder' | 'invalidate' | 'kept' | 'labelOf' | 'live'
    | 'options' | 'places' | 'popovers' | 'pressedRows' | 'root' | 'rowHeadings' | 'scroll' | 'scroller' | 'stillUnder'
    | 'underBar'>;

/** Makes the grips of the Row Headings, follows the drag of one, stands the form, and asks for the height either ends at. */
export class RowResize<Row> {
    readonly #grid: RowResizeHost<Row>;
    // What the drag under way holds, how far it has gone, and the line it paints.
    #gesture: RowResizeGesture | undefined;
    #heightPx = 0;
    #guide: HTMLElement | undefined;
    readonly #grips = new WeakSet<Element>();

    constructor(grid: RowResizeHost<Row>) {
        this.#grid = grid;
    }

    /** A press on the grip of a Row Heading begins a resize, as a header's does (ADR-0016): applied on release, and never
     * the heading's own press. Whether the press was a grip's. */
    begin(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#grips.has(grip)) return false;
        this.#grid.inputOrder.answer();
        const pressed = this.#grid.pressedRows.of(grip);
        const geometry = this.#grid.scroll.geometry;
        if (pressed === undefined || geometry === undefined) return true;
        this.end();
        const heightPx = geometry.heightPxOf(pressed.index);
        this.#gesture = {
            row: pressed.index, startClientY: event.clientY, startHeightPx: heightPx, against: pressed,
        };
        this.#heightPx = heightPx;
        this.#grid.root.addEventListener('mousemove', this.#onMove);
        this.#grid.root.addEventListener('mouseup', this.#onEnd);
        return true;
    }

    /** Where a press on a Row Heading's grip is, as the Viewport reads one beside it: its row, in the first column on
     * screen, as a press on the heading itself. None where the press is not a grip's. */
    gripPoint(event: MouseEvent): { readonly at: CellPosition; readonly leftPx: number; readonly topPx: number } | undefined {
        const grip = event.target;
        const geometry = this.#grid.scroll.geometry;
        if (!isA(grip, 'Element') || !this.#grips.has(grip) || geometry === undefined) return undefined;
        const pressed = this.#grid.pressedRows.of(grip);
        if (pressed === undefined) return undefined;
        const endPx = geometry.viewportTopPxOf(pressed.index, this.#grid.scroll.topPx) + geometry.heightPxOf(pressed.index);
        return { at: cellPosition(pressed.index, this.#grid.places.firstColumn), leftPx: event.offsetX, topPx: endPx - this.#grid.options.metrics.resizeGripWidthPx + event.offsetY };
    }

    /** The drag goes, and nothing is asked for. */
    end(): void {
        this.#gesture = undefined;
        this.#guide?.remove();
        this.#guide = undefined;
        this.#grid.root.removeEventListener('mousemove', this.#onMove);
        this.#grid.root.removeEventListener('mouseup', this.#onEnd);
    }

    readonly #onMove = (event: MouseEvent): void => {
        const gesture = this.#gesture;
        if (gesture === undefined) return;
        // Released outside the grid, nothing is applied.
        if ((event.buttons & 1) === 0) this.end();
        else this.#heightPx = draggedRowHeightPx(gesture, event.clientY);
        this.#grid.invalidate();
    };

    readonly #onEnd = (event: MouseEvent): void => {
        const gesture = this.#gesture;
        // Another button let go mid-drag ends nothing: the drag is the left button's.
        if (gesture === undefined || event.button !== 0) return;
        this.#grid.inputOrder.answer();
        this.end();
        // A press that barely moved is a click, or half of a double click (ADR-0016).
        if (Math.abs(event.clientY - gesture.startClientY) <= dragThresholdPx) return;
        this.hear(gesture.row, draggedRowHeightPx(gesture, event.clientY), gesture.against);
    };

    /** A double click on a grip asks for the height the row needs (ADR-0871). Whether it was a grip's. */
    fit(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#grips.has(grip)) return false;
        this.#grid.inputOrder.answer();
        const pressed = this.#grid.pressedRows.of(grip);
        if (pressed !== undefined) this.hear(pressed.index, undefined, pressed);
        return true;
    }

    /** The line where the dragged row would end, across the grid's box: painted beside the scroller as a message is, so
     * it adds nothing to what scrolls, and placed in the pass, so it stays on its row as the rows scroll under it. */
    paint(): void {
        const gesture = this.#gesture;
        if (gesture !== undefined && !this.#grid.stillUnder(gesture.against)) this.end();
        const geometry = this.#grid.scroll.geometry;
        const top = this.#gesture === undefined || geometry === undefined ? undefined
            : geometry.viewportTopPxOf(this.#gesture.row, this.#grid.scroll.topPx) + this.#heightPx;
        if (top === undefined || geometry === undefined || top < 0 || top > geometry.viewportHeightPx) {
            this.#guide?.remove();
            this.#guide = undefined;
            return;
        }
        let guide = this.#guide;
        if (guide === undefined) {
            guide = this.#grid.root.ownerDocument.createElement('div');
            guide.className = 'ex-row-resize-guide';
            guide.setAttribute('aria-hidden', 'true');
            this.#grid.scroller.after(guide);
            this.#guide = guide;
        }
        writeAttribute(guide, 'style', this.#grid.underBar(
            `top: ${ColumnGeometry.onDevicePixel(this.#grid.bandHeightPx + top, this.#grid.scroll.devicePixelRatio)}px; width: ${this.#grid.scroll.visibleWidthPx}px`));
    }

    /** The grip at a Row Heading's lower edge. */
    grip(): HTMLElement {
        const grip = this.#grid.root.ownerDocument.createElement('div');
        grip.className = 'ex-row-resize-grip';
        this.#grips.add(grip);
        return grip;
    }

    /** Row height… (ADR-0871): a column width's form for a row, its field holding the height it is painted at. Its
     * accessible name names the row as its Row Heading does, or by the number every sentence of the grid names it by
     * where none is shown (ADR-0731). What it changes is the row at a position, so it goes with the order it was opened
     * under. */
    openForm(row: number, against: OrderTaken): void {
        const geometry = this.#grid.scroll.geometry;
        if (geometry === undefined || !this.#grid.stillUnder(against)) return;
        const { pxPerUnit, ...unit } = this.#grid.options.rowHeightUnit === 'pt' ? pointHeights : pixelHeights;
        const form = new SizeForm(this.#grid.root.ownerDocument, {
            id: `${this.#grid.ids}height`, ...unit, size: geometry.heightPxOf(row) / pxPerUnit,
            words: id => this.#grid.labelOf(id),
            apply: height => {
                this.#grid.popovers.close(true);
                this.hear(row, height * pxPerUnit, against);
            },
            cancel: () => { this.#grid.popovers.close(true); },
            refused: words => { this.#grid.live.sayRefusal(words); },
        });
        const title = this.#grid.labelOf(rowHeightLabelIds.title).replaceAll('{row}', this.#grid.rowHeadings.labelOf(row) ?? this.#grid.rowHeadings.numbered(row));
        this.#grid.popovers.standFrame(() => form.element, title, { against });
        form.field.select();
    }

    /** The user's height for the row at `row`, or for every whole row selected where it is one of them, said once
     * (ADR-0871): `undefined` is the height each needs. The rows move when the Consumer's source names their height. An
     * order that moved since the row was named makes its position another row's, and nothing is said (ADR-0011). */
    hear(row: number, heightPx: number | undefined, against: OrderTaken): void {
        const heard = this.#grid.options.onRowHeightChanged;
        if (heard === undefined || !this.#grid.stillUnder(against)) return;
        this.#grid.kept.reconcile();
        const rows = rowsResizedWith(wholeRowRuns(this.#grid.kept.selection, this.#grid.extent), row);
        heard(Object.freeze({ rows, heightPx, rowSequenceVersion: this.#grid.handedVersion() }));
    }
}
