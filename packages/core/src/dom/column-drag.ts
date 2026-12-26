// A column's width or its place, dragged: from the grip at its header's edge (ADR-0016), by the header itself or a Header
// Group's rectangle (ADR-0011, ADR-0032), into the Group Panel and along its chips (ADR-0862), and from the handle a touch
// drags either by (ADR-0700 section 10).

import { touchParameters } from './touch-gestures';
import { ColumnGeometry } from '../columns/column-geometry';
import type { HeaderGroupLayout } from '../columns/header-groups';
import { reorderColumns } from '../columns/header-reorder';
import { itemAt } from '../must';
import { sameItems } from '../same-items';
import {
    boundaryLeftPx, columnsResizedWith, dragThresholdPx, dropBoundaries, grabbedAt, guideLeftPx, nearestBoundary, type ColumnGesture,
} from './column-gestures';
import { groupedWith, type GroupPanelPlace } from './group-panel';
import { writeStyle } from './own-styles';
import type { GridHost } from './grid-host';

/** What a column's drag asks of the grid. */
export type ColumnDragHost<Row> = Pick<GridHost<Row>,
    'columnNamed' | 'columnWidths' | 'extent' | 'grouping' | 'headerPresses' | 'headerPx' | 'inputOrder' | 'invalidate'
    | 'kept' | 'options' | 'pointer' | 'root' | 'scroll' | 'spacer'>;

// A column handle standing (ADR-0700 section 10): what a drag of it does, the column it stands on by name, its element,
// whether a drag of it is under way, and where that drag has taken it, in content space.
interface ColumnHandle {
    readonly kind: 'resize' | 'move';
    readonly name: string;
    readonly element: HTMLElement;
    dragging: boolean;
    dragLeftPx: number | undefined;
}

// A long press on a column handle opens no menu of the browser's: the press is the handle's.
function preventDefault(event: Event): void {
    event.preventDefault();
}

/** Follows the drag of a column's width or place, and tells the Consumer what it ends in. */
export class ColumnDrag<Row> {
    readonly #grid: ColumnDragHost<Row>;
    // A drag on the header's grip or of a header (ADR-0011, ADR-0016): what it holds, and the one element it
    // paints, the resize guide or the drop indicator, over the band and the rows.
    #gesture: ColumnGesture | undefined;
    // Whether the drag in hand is a pointer's from a column handle (ADR-0700 section 10), heard as pointer events, and
    // followed by no click of its own to swallow.
    #byPointer = false;
    #line: HTMLElement | undefined;
    // The column handle a touch drags a column's width or place by, while it stands (ADR-0700 section 10).
    #handle: ColumnHandle | undefined;
    #drops: { readonly geometry: ColumnGeometry; readonly layout: HeaderGroupLayout; readonly boundaries: readonly number[] } | undefined;

    constructor(grid: ColumnDragHost<Row>) {
        this.#grid = grid;
    }

    /** The guide starts at the width the column declares, not the one painted on Device Pixels (ADR-0090): a
     * resize reports the declared width moved by the drag, never a rounding the Consumer did not ask for. */
    beginResize(column: number, event: MouseEvent): void {
        const geometry = this.#grid.columnWidths.styles.geometry;
        const startWidthPx = geometry.declaredWidthPxOf(column);
        this.#begin({ kind: 'resize', name: itemAt(this.#grid.options.columns, column).column.name, startClientX: event.clientX, startWidthPx });
        this.#showLine('ex-resize-guide', guideLeftPx(geometry, column, startWidthPx, this.#grid.scroll.leftPx));
    }

    /** What a press grabs is the unit that moves (ADR-0032): the leaf under it, or the rectangle standing over it
     * in a tier above. Nothing moves until the pointer passes the threshold, so a plain click stays a sort. */
    beginReorder(event: MouseEvent): void {
        const column = this.#grid.pointer.columnUnderHeader(event);
        if (column === undefined) return;
        const grabbed = grabbedAt(this.#grid.options.headerLayout, column, event.offsetY, this.#grid.headerPx, this.#grid.options.metrics.headerHeightPx);
        if (grabbed === undefined) return;
        const leaf = grabbed === 'leaf';
        this.#begin({
            kind: 'reorder', names: this.#grid.options.columns.map(({ column: { name } }) => name),
            unitFirst: leaf ? column : grabbed.firstColumn, unitCount: leaf ? 1 : grabbed.memberCount,
            startClientX: event.clientX, startContentX: event.offsetX, reordering: false, boundary: undefined,
            name: leaf && this.#grid.grouping.groupable(column) ? itemAt(this.#grid.options.columns, column).column.name : undefined, place: undefined,
        });
    }

    /** A chip of the Group Panel is dragged to another place in it (ADR-0862). */
    beginChip(name: string, event: MouseEvent): void {
        this.#begin({ kind: 'grouped', name, startClientX: event.clientX, place: undefined });
    }

    /** The column a drag holds that can go into the Group Panel, and the place it would take there while it is over it. */
    get held(): { readonly name: string | undefined; readonly place: GroupPanelPlace | undefined } {
        const gesture = this.#gesture;
        return gesture === undefined || gesture.kind === 'resize' ? { name: undefined, place: undefined } : { name: gesture.name, place: gesture.place };
    }

    // The drag is heard on the root, over the header and the rows alike, and only while it runs.
    #begin(gesture: ColumnGesture, pointer = false): void {
        this.end();
        this.#gesture = gesture;
        this.#byPointer = pointer;
        if (pointer) {
            this.#grid.root.addEventListener('pointermove', this.#onMove);
            this.#grid.root.addEventListener('pointerup', this.#onEnd);
            this.#grid.root.addEventListener('pointercancel', this.#onCancelled);
            return;
        }
        this.#grid.root.addEventListener('mousemove', this.#onMove);
        this.#grid.root.addEventListener('mouseup', this.#onEnd);
    }

    readonly #onMove = (event: MouseEvent): void => {
        const gesture = this.#gesture;
        if (gesture === undefined) return;
        // Released outside the grid: nothing is applied, and a vanished drag drops nowhere.
        if ((event.buttons & 1) === 0) {
            this.end();
            return;
        }
        const geometry = this.#grid.columnWidths.styles.geometry;
        if (gesture.kind === 'resize') {
            // A column handed over meanwhile is followed by its name; one gone takes the drag with it.
            const column = this.#grid.columnNamed(gesture.name);
            if (column === undefined) {
                this.end();
                return;
            }
            const widthPx = Math.max(itemAt(this.#grid.options.columns, column).spec.minWidthPx, gesture.startWidthPx + (event.clientX - gesture.startClientX));
            const guidePx = guideLeftPx(geometry, column, widthPx, this.#grid.scroll.leftPx);
            this.#showLine('ex-resize-guide', guidePx);
            this.#followHandle(guidePx);
            return;
        }
        // Over the Group Panel the column is grouped by, not moved (ADR-0862).
        const place = this.#grid.options.grouping?.shown === true && gesture.name !== undefined ? this.#grid.grouping.placeAt(event.target) : undefined;
        if (gesture.kind === 'grouped') {
            if (gesture.place === place || (gesture.place === undefined && Math.abs(event.clientX - gesture.startClientX) <= dragThresholdPx)) return;
            this.#gesture = { ...gesture, place };
            this.#grid.grouping.paint();
            return;
        }
        if (!this.#inOrder(gesture.names)) {
            this.end();
            return;
        }
        if (place !== undefined) {
            this.#line?.remove();
            this.#line = undefined;
            this.#gesture = { ...gesture, reordering: true, boundary: undefined, place };
            this.#grid.grouping.paint();
            return;
        }
        if (gesture.place !== undefined) {
            this.#gesture = { ...gesture, place: undefined };
            this.#grid.grouping.paint();
        }
        if (!gesture.reordering && Math.abs(event.clientX - gesture.startClientX) <= dragThresholdPx) return;
        const contentX = gesture.startContentX + (event.clientX - gesture.startClientX);
        // Worked out once per geometry and layout, not on every move.
        let drops = this.#drops;
        if (drops === undefined || drops.geometry !== geometry || drops.layout !== this.#grid.options.headerLayout) {
            drops = { geometry, layout: this.#grid.options.headerLayout, boundaries: dropBoundaries(geometry, this.#grid.options.headerLayout, gesture.unitFirst, gesture.unitCount) };
            this.#drops = drops;
        }
        const boundary = nearestBoundary(geometry, drops.boundaries, gesture.unitFirst, contentX, this.#grid.scroll.leftPx);
        // With no reorder heard the header goes nowhere but the Group Panel, so no place is promised here.
        if (this.#grid.options.onColumnOrderChanged === undefined) {
            this.#gesture = { ...gesture, reordering: true, boundary: undefined, place: undefined };
            return;
        }
        this.#gesture = { ...gesture, reordering: true, boundary, place: undefined };
        // Where the unit will land: it stops at the pinned boundary and at a group's edge rather than promising a
        // drop that would be refused (ADR-0011).
        this.#showLine('ex-drop-indicator', boundaryLeftPx(geometry, boundary, gesture.unitFirst, this.#grid.scroll.leftPx));
        this.#followHandle(contentX);
    };

    readonly #onEnd = (event: MouseEvent): void => {
        const gesture = this.#gesture;
        // Another button let go mid-drag ends nothing: the drag is the left button's.
        if (gesture === undefined || event.button !== 0) return;
        this.end();
        this.#grid.inputOrder.answer();
        // A pointer's drag from a handle is followed by no click of its own: the next click is the user's.
        const pointer = this.#byPointer;
        if (gesture.kind === 'resize') {
            // The click that ends it is the gesture's tail, not a sort.
            if (!pointer) this.#grid.headerPresses.consumeClick();
            const deltaPx = event.clientX - gesture.startClientX;
            const grabbed = this.#grid.columnNamed(gesture.name);
            const heard = this.#grid.options.onColumnWidthChanged;
            // A press that barely moved is a click, or half of a double click: it reports nothing, or it would turn
            // an Auto column Fixed behind the user's back (ADR-0016).
            if (Math.abs(deltaPx) <= dragThresholdPx || grabbed === undefined || heard === undefined) return;
            this.#grid.kept.reconcile();
            // Every whole column takes the grabbed one's new width, the guide's, as in Excel, each bounded below
            // by its own MinWidth (FN-12c), and decided before the first is heard.
            const widthPx = Math.max(itemAt(this.#grid.options.columns, grabbed).spec.minWidthPx, gesture.startWidthPx + deltaPx);
            const changes = columnsResizedWith(this.#grid.kept.selection.wholeColumns(this.#grid.extent), grabbed).map(column => {
                const { column: { name }, spec } = itemAt(this.#grid.options.columns, column);
                return { column: name, widthPx: Math.max(spec.minWidthPx, widthPx) };
            });
            for (const change of changes) heard(change);
            return;
        }
        if (gesture.place !== undefined && gesture.name !== undefined) {
            this.#grid.headerPresses.consumeClick();
            const grouping = this.#grid.options.grouping;
            if (grouping?.shown === true) this.#grid.grouping.ask(groupedWith(grouping.by, gesture.name, gesture.place));
            return;
        }
        // A chip let go outside the panel stays in it: its button takes it out.
        if (gesture.kind === 'grouped') return;
        // A candidate that never crossed the threshold: the click that follows stays a sort.
        if (!gesture.reordering) return;
        if (!pointer) this.#grid.headerPresses.consumeClick();
        const { boundary, unitFirst, unitCount, names } = gesture;
        const heard = this.#grid.options.onColumnOrderChanged;
        // Dropped on its own edges, the unit stays where it was, and nothing is heard.
        if (boundary === undefined || heard === undefined || !this.#inOrder(names)
            || (boundary >= unitFirst && boundary <= unitFirst + unitCount)) return;
        heard(reorderColumns({ names, unitFirst, unitCount, insertAt: boundary }));
    };

    // A cancelled contact applies nothing (RT-12): the guide or the indicator goes, and the handle with it.
    readonly #onCancelled = (): void => {
        if (this.#gesture === undefined) return;
        this.end();
        this.#grid.invalidate();
    };

    /** The drag goes with what it paints, and nothing is reported. */
    end(): void {
        const over = this.#gesture !== undefined && this.#gesture.kind !== 'resize' && this.#gesture.place !== undefined;
        this.#gesture = undefined;
        // The Group Panel shows no drop once nothing is held over it.
        if (over) this.#grid.grouping.paint();
        this.#drops = undefined;
        this.#line?.remove();
        this.#line = undefined;
        this.#grid.root.removeEventListener('mousemove', this.#onMove);
        this.#grid.root.removeEventListener('mouseup', this.#onEnd);
        this.#grid.root.removeEventListener('pointermove', this.#onMove);
        this.#grid.root.removeEventListener('pointerup', this.#onEnd);
        this.#grid.root.removeEventListener('pointercancel', this.#onCancelled);
        // A handle's drag is one operation: it ends with the drag, applied or not.
        if (this.#handle?.dragging === true) this.#dropHandle();
    }

    // The guide or the indicator: one element over the band and the rows, its left edge on a Device Pixel as a
    // column's is (ADR-0090), the selection overlay's mechanism for the overlay's reason (ADR-0016).
    #showLine(className: string, leftPx: number): void {
        let line = this.#line;
        if (line === undefined) {
            line = this.#grid.root.ownerDocument.createElement('div');
            line.className = className;
            line.setAttribute('aria-hidden', 'true');
            this.#grid.spacer.append(line);
            this.#line = line;
        }
        writeStyle(line, `left: ${ColumnGeometry.onDevicePixel(leftPx, this.#grid.scroll.devicePixelRatio)}px`);
    }

    // Whether the columns still stand in the order a reorder lifted its unit from: a drop against another order
    // would report a move of other columns, so the drag ends instead (a gesture carries what it was taken
    // against).
    #inOrder(names: readonly string[]): boolean {
        return sameItems(names, this.#grid.options.columns.map(({ column }) => column.name));
    }

    /** Resize by dragging or Move by dragging (ADR-0700 section 10): the column's handle stands in the header band until
     * a drag of it ends, a contact anywhere else in the grid, or Escape. */
    standHandle(kind: ColumnHandle['kind'], name: string): void {
        this.#dropHandle();
        const element = this.#grid.root.ownerDocument.createElement('div');
        element.className = `ex-selection-handle ex-column-handle ex-column-handle-${kind}`;
        element.setAttribute('aria-hidden', 'true');
        element.addEventListener('pointerdown', this.#onHandleDown);
        element.addEventListener('contextmenu', preventDefault);
        this.#grid.spacer.append(element);
        this.#handle = { kind, name, element, dragging: false, dragLeftPx: undefined };
        this.#grid.invalidate();
    }

    /** The handle stands in the header band, which sticks to the scroller's top: on the column's right edge for a resize,
     * on its middle for a move, and under the finger's place while it is dragged. Placed from the geometry, never
     * measured; a column gone takes the handle with it. */
    placeHandle(): void {
        const handle = this.#handle;
        if (handle === undefined) return;
        const column = this.#grid.columnNamed(handle.name);
        if (column === undefined) {
            this.#dropHandle();
            return;
        }
        const geometry = this.#grid.columnWidths.styles.geometry;
        const rides = geometry.heldShiftPx(column, this.#grid.scroll.leftPx);
        const leftPx = handle.dragLeftPx ?? (handle.kind === 'resize'
            ? guideLeftPx(geometry, column, geometry.declaredWidthPxOf(column), this.#grid.scroll.leftPx)
            : rides + geometry.offsetPxOf(column) + (geometry.widthPxOf(column) / 2));
        const grabPx = touchParameters.selectionHandleGrabPx;
        // Under Header Groups it stands on the column's own leaf, anchored to the band's bottom, never on a group's
        // label above it (ADR-0032).
        const layout = this.#grid.options.headerLayout;
        const leafPx = layout.tierCount === 0 ? this.#grid.headerPx : layout.leafTierSpanOf(column) * this.#grid.options.metrics.headerHeightPx;
        const topPx = this.#grid.scroll.topPx + this.#grid.headerPx - (leafPx / 2) - (grabPx / 2);
        writeStyle(handle.element, `left: ${leftPx - (grabPx / 2)}px; top: ${topPx}px; width: ${grabPx}px; height: ${grabPx}px; `
            + `--ex-selection-handle-dot: ${touchParameters.selectionHandleDotPx}px`);
    }

    // A dragged handle stands where the finger has taken it: on the guide, or under the finger along the header.
    #followHandle(leftPx: number): void {
        const handle = this.#handle;
        if (handle?.dragging !== true) return;
        handle.dragLeftPx = leftPx;
        this.placeHandle();
    }

    // A contact on the handle begins the drag the handle stands for, as the mouse's grip or header drag would begin it,
    // heard as pointer events until it lifts or is cancelled.
    readonly #onHandleDown = (event: PointerEvent): void => {
        const handle = this.#handle;
        if (handle === undefined || event.button !== 0 || this.#gesture !== undefined) return;
        const column = this.#grid.columnNamed(handle.name);
        if (column === undefined) return;
        event.preventDefault();
        if (typeof handle.element.setPointerCapture === 'function') handle.element.setPointerCapture(event.pointerId);
        const geometry = this.#grid.columnWidths.styles.geometry;
        if (handle.kind === 'resize') {
            const startWidthPx = geometry.declaredWidthPxOf(column);
            this.#begin({ kind: 'resize', name: handle.name, startClientX: event.clientX, startWidthPx }, true);
            this.#showLine('ex-resize-guide', guideLeftPx(geometry, column, startWidthPx, this.#grid.scroll.leftPx));
        } else {
            const rides = geometry.heldShiftPx(column, this.#grid.scroll.leftPx);
            this.#begin({
                kind: 'reorder', names: this.#grid.options.columns.map(({ column: { name } }) => name), unitFirst: column, unitCount: 1,
                startClientX: event.clientX, startContentX: rides + geometry.offsetPxOf(column) + (geometry.widthPxOf(column) / 2),
                reordering: false, boundary: undefined, name: undefined, place: undefined,
            }, true);
        }
        handle.dragging = true;
    };

    /** A contact anywhere else in the grid takes a standing handle away (ADR-0700 section 10). */
    contactAt(target: EventTarget | null): void {
        const handle = this.#handle;
        if (handle === undefined || target === handle.element || this.#gesture !== undefined) return;
        this.#dropHandle();
        this.#grid.invalidate();
    }

    /** Escape takes a standing handle away, and a drag of it applies nothing. Whether one stood. */
    cancelHandle(): boolean {
        if (this.#handle === undefined) return false;
        this.end();
        this.#dropHandle();
        return true;
    }

    #dropHandle(): void {
        const handle = this.#handle;
        if (handle === undefined) return;
        this.#handle = undefined;
        handle.element.removeEventListener('pointerdown', this.#onHandleDown);
        handle.element.removeEventListener('contextmenu', preventDefault);
        handle.element.remove();
    }
}
