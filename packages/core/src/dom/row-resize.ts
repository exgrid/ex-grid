// A row's height by its heading's lower edge (ADR-0871): a press on the grip there begins the drag, as a header's grip begins
// a column's, and a double click asks for the height the row needs.

import { isA } from './any-window';
import { ColumnGeometry } from '../columns/column-geometry';
import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { dragThresholdPx } from './column-gestures';
import { draggedRowHeightPx, type RowResizeGesture } from './row-gestures';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';

/** What a row's drag asks of the grid. */
export type RowResizeHost<Row> = Pick<GridHost<Row>,
    'answer' | 'bandHeightPx' | 'devicePixelRatio' | 'firstVisibleColumn' | 'geometry' | 'hearRowHeight' | 'invalidate'
    | 'options' | 'pressedRowOf' | 'root' | 'scroller' | 'scrollTopPx' | 'stillUnder' | 'underBar' | 'visibleWidthPx'>;

/** Makes the grips of the Row Headings, follows the drag of one, and asks for the height it ends at. */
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

    // A press on the grip of a Row Heading begins a resize, as a header's does (ADR-0016): applied on release, and never
    // the heading's own press. Whether the press was a grip's.
    begin(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#grips.has(grip)) return false;
        this.#grid.answer();
        const pressed = this.#grid.pressedRowOf(grip);
        const geometry = this.#grid.geometry;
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

    // Where a press on a Row Heading's grip is, as the Viewport reads one beside it: its row, in the first column on
    // screen, as a press on the heading itself. None where the press is not a grip's.
    gripPoint(event: MouseEvent): { readonly at: CellPosition; readonly leftPx: number; readonly topPx: number } | undefined {
        const grip = event.target;
        const geometry = this.#grid.geometry;
        if (!isA(grip, 'Element') || !this.#grips.has(grip) || geometry === undefined) return undefined;
        const pressed = this.#grid.pressedRowOf(grip);
        if (pressed === undefined) return undefined;
        const endPx = geometry.viewportTopPxOf(pressed.index, this.#grid.scrollTopPx) + geometry.heightPxOf(pressed.index);
        return { at: cellPosition(pressed.index, this.#grid.firstVisibleColumn), leftPx: event.offsetX, topPx: endPx - this.#grid.options.metrics.resizeGripWidthPx + event.offsetY };
    }

    // The drag goes, and nothing is asked for.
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
        this.#grid.answer();
        this.end();
        // A press that barely moved is a click, or half of a double click (ADR-0016).
        if (Math.abs(event.clientY - gesture.startClientY) <= dragThresholdPx) return;
        this.#grid.hearRowHeight(gesture.row, draggedRowHeightPx(gesture, event.clientY), gesture.against);
    };

    // A double click on a grip asks for the height the row needs (ADR-0871). Whether it was a grip's.
    fit(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#grips.has(grip)) return false;
        this.#grid.answer();
        const pressed = this.#grid.pressedRowOf(grip);
        if (pressed !== undefined) this.#grid.hearRowHeight(pressed.index, undefined, pressed);
        return true;
    }

    // The line where the dragged row would end, across the grid's box: painted beside the scroller as a message is, so
    // it adds nothing to what scrolls, and placed in the pass, so it stays on its row as the rows scroll under it.
    paint(): void {
        const gesture = this.#gesture;
        if (gesture !== undefined && !this.#grid.stillUnder(gesture.against)) this.end();
        const geometry = this.#grid.geometry;
        const top = this.#gesture === undefined || geometry === undefined ? undefined
            : geometry.viewportTopPxOf(this.#gesture.row, this.#grid.scrollTopPx) + this.#heightPx;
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
            `top: ${ColumnGeometry.onDevicePixel(this.#grid.bandHeightPx + top, this.#grid.devicePixelRatio)}px; width: ${this.#grid.visibleWidthPx}px`));
    }

    // The grip at a Row Heading's lower edge.
    grip(): HTMLElement {
        const grip = this.#grid.root.ownerDocument.createElement('div');
        grip.className = 'ex-row-resize-grip';
        this.#grips.add(grip);
        return grip;
    }
}
