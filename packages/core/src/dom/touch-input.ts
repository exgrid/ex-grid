// Touch on the rows (ADR-0045, ADR-0260, ADR-0700): a finger's facts are handed to the recogniser, and what it makes of them, a
// long press or a double tap, is taken against the press it was made of; the Selection Handle and the actions button are dragged
// and tapped here; and the kind of the last pointer says whether touch's handles stand or the mouse's.

import { onceRested } from '../../../shared/src/rest';
import { isA } from './any-window';
import { touchParameters, TouchGestures, type TouchCandidate } from './touch-gestures';
import { cell as cellPosition, sameCell, type CellPosition } from '../selection/cell';
import { selectionHandleMove, type SelectionHandleCorner } from '../selection/selection-handle';
import type { RowRange } from '../viewport/row-range';
import type { GridHost } from './grid-host';
import type { ClientPoint } from './open-edit';

/** What touch asks of the grid. */
export type TouchInputHost<Row> = Pick<GridHost<Row>,
    'bands' | 'columnDrag' | 'columnWidths' | 'commits' | 'contextMenu' | 'destroyed' | 'edgeScroll' | 'editor'
    | 'entries' | 'extent' | 'fillHandle' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'keyField' | 'layers'
    | 'options' | 'places' | 'point' | 'pointed' | 'pointer' | 'presses' | 'reports' | 'root' | 'rowPanels' | 'scroll'
    | 'sequence' | 'spacer' | 'viewport'>;

// The Selection Handle as its layer drew it (ADR-0700): its box's top-left in the layer, and the layer.
interface DrawnSelectionHandle {
    readonly leftPx: number;
    readonly topPx: number;
    readonly pinned: boolean;
    readonly band?: RowRange;
}

// A drag of the Selection Handle (ADR-0045 Q6, ADR-0700): the finger it follows, the Row Sequence Version the Selection
// it moves was made in, the distance from the finger to the handle's corner when it was taken, which the corner keeps
// while the finger moves, where the finger came down, whether it has moved past the slop, and the cell last reached.
interface SelectionDrag {
    readonly pointerId: number;
    readonly version: number;
    readonly corner: SelectionHandleCorner;
    readonly toCornerX: number;
    readonly toCornerY: number;
    readonly downX: number;
    readonly downY: number;
    moved: boolean;
    reached: CellPosition | undefined;
}

// A touch contact's press on the rows (ADR-0700): the cell under it and where in the Viewport's readable box, read as it
// was made, and the Row Sequence Version they are written in.
interface TouchPress {
    readonly pointerId: number;
    readonly at: CellPosition | undefined;
    readonly leftPx: number;
    readonly topPx: number | undefined;
    readonly version: number;
    /** Where the finger came down in the layout viewport's coordinates: where a frame it opens is placed. */
    readonly client: ClientPoint;
}

// A touch pointer event's facts, as the recogniser takes them.
function touchFact(event: PointerEvent): { readonly pointerId: number; readonly x: number; readonly y: number; readonly time: number } {
    return { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
}

/** Reads a finger's taps, long presses and drags on the rows, and says which presentation stands, touch's or the mouse's. */
export class TouchInput<Row> {
    readonly #grid: TouchInputHost<Row>;
    // The touch path (ADR-0260, ADR-0700): the recogniser; the press a touch contact made on the rows, read as it was
    // made with the Row Sequence Version it was read in, which is what its candidate is taken against (principle 6);
    // and whether the browser's compatibility mouse events for the contact's lift are the grid's to stop, because the
    // grid answered its candidate itself.
    readonly #gestures: TouchGestures;
    #press: TouchPress | undefined;
    #taken = false;
    // Where the double tap that is opening an edit in its dialog was made, while it opens (ADR-0700 section 12).
    #framedFrom: ClientPoint | undefined;
    // The handles' presentation (ADR-0045 revised Q9, ADR-0260): the Selection Handle while touch is the input, the fill
    // handle (where declared) while the mouse is. First what the browser reports of its pointers, then the input
    // itself. The Selection Handle as drawn, and its drag; and a first touch that landed on a painted fill handle,
    // which only changes the presentation (Q9), by its pointer.
    #handles: boolean;
    readonly #handleElements = new WeakMap<Element, DrawnSelectionHandle>();
    // The Selection's actions buttons drawn (ADR-0700 section 14), and the touch pressed on one, lifted where it went down.
    readonly #actionsElements = new WeakSet<Element>();
    #actionsPress: { readonly pointerId: number; readonly client: ClientPoint } | undefined;
    #drag: SelectionDrag | undefined;
    #dragDown: CellPosition | undefined;
    #swallowed: number | undefined;

    constructor(grid: TouchInputHost<Row>) {
        this.#grid = grid;
        this.#gestures = new TouchGestures((ms, run) => onceRested(grid.reports.clock, ms, run), this.#onLongPress);
        this.#handles = grid.reports.pointsFinely(grid.root) !== true;
    }

    /** Whether touch is the presentation now: its Selection Handle stands, and the mouse's fill handle does not. */
    get handles(): boolean {
        return this.#handles;
    }

    /** Where the double tap that is opening an edit was made, while it opens. */
    get framedFrom(): ClientPoint | undefined {
        return this.#framedFrom;
    }

    /** Hears a touch pointer's facts on the rows, and its lift's compatibility mouse events, which only a listener that may
     * cancel can stop (ADR-0260, ADR-0700). The move is heard only while a contact is down. */
    attach(): void {
        this.#grid.viewport.addEventListener('pointerdown', this.#onTouchDown);
        this.#grid.viewport.addEventListener('pointerup', this.#onTouchUp);
        this.#grid.viewport.addEventListener('pointercancel', this.#onTouchCancel);
        this.#grid.viewport.addEventListener('touchend', this.#onTouchEnd, { passive: false });
        // Which kind of pointer the user is using, from its origin and never from compatibility events (ADR-0045, Q9).
        this.#grid.root.addEventListener('pointerdown', this.#onPointerKind, true);
    }

    /** Hears nothing more: the grid is gone. */
    detach(): void {
        this.#grid.viewport.removeEventListener('pointerdown', this.#onTouchDown);
        this.#grid.viewport.removeEventListener('pointermove', this.#onTouchMove);
        this.#grid.viewport.removeEventListener('pointermove', this.#onHandleMove);
        this.#grid.viewport.removeEventListener('pointerup', this.#onTouchUp);
        this.#grid.viewport.removeEventListener('pointercancel', this.#onTouchCancel);
        this.#grid.viewport.removeEventListener('touchend', this.#onTouchEnd);
        this.#grid.root.removeEventListener('pointerdown', this.#onPointerKind, true);
        this.#gestures.stop();
    }

    /** Whether an element is one of touch's own, the Selection Handle or the actions button. */
    onControl(target: EventTarget | null): boolean {
        return isA(target, 'Element') && (this.#handleElements.has(target) || this.#actionsElements.has(target));
    }

    /** A pass drew the Selection Handle as an element. */
    noteHandle(element: Element, drawn: DrawnSelectionHandle): void {
        this.#handleElements.set(element, drawn);
    }

    /** A pass drew the Selection's actions button as an element. */
    noteActions(element: Element): void {
        this.#actionsElements.add(element);
    }

    // The kind of pointer pressed anywhere in the instance (ADR-0045 revised Q9, ADR-0700 section 4): a touch puts the
    // Keyboard Field in `inputmode="none"`, so focusing it opens no software keyboard, and an actual mouse press takes
    // that off. A pen or a pointer the browser cannot name changes nothing.
    readonly #onPointerKind = (event: PointerEvent): void => {
        this.#grid.columnDrag.contactAt(event.target);
        if (event.pointerType === 'touch') {
            this.#grid.keyField.setAttribute('inputmode', 'none');
            // A touch takes the Selection Handle, but not while a drag holds the meaning it began with (Q9). A first touch
            // on the fill handle painted for the mouse only does that: it starts no Fill and no selection.
            if (!this.#handles && !this.#grid.presses.dragging) {
                this.#swallowed = this.#grid.fillHandle.under(event) === undefined ? undefined : event.pointerId;
                this.#handles = true;
                this.#grid.invalidate();
            }
        } else if (event.pointerType === 'mouse') {
            this.#grid.keyField.removeAttribute('inputmode');
            // The mouse has its own fill handle: a Fill by touch standing ends, written nothing.
            if (!this.#grid.fillHandle.barHolds(event.target)) this.#grid.fillHandle.cancelPreview();
            // A touch the grid answered is over: the mouse's own secondary click opens its menu again.
            this.#taken = false;
            // A mouse press brings its presentation back; a mouse that only moves does not (Q9).
            if (this.#handles && !this.#grid.presses.dragging) {
                this.#handles = false;
                this.#grid.invalidate();
            }
        }
    };

    // A touch contact pressed on the rows: its facts to the recogniser, and the cell it landed on read now, where the
    // user saw it, with the Row Sequence Version it was read in. A contact on anything that takes its own press, an
    // action's button or a row's checkbox, is that control's, and makes no candidate here.
    readonly #onTouchDown = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        // A finger in a Row Panel is its contents' (ADR-0876 section 7).
        if (this.#grid.rowPanels.contains(event.target)) return;
        // A first touch on the mouse's fill handle has done its one thing, and its lift is stopped (Q9).
        if (this.#swallowed === event.pointerId) {
            this.#swallowed = undefined;
            this.#taken = true;
            return;
        }
        // While the Selection Handle is dragged, another finger makes nothing of its own here.
        if (this.#drag !== undefined) return;
        // A finger on the actions button is the button's: its lift opens the menu, and nothing else is made of it.
        if (isA(event.target, 'Element') && this.#actionsElements.has(event.target)) {
            if (!this.#gestures.active) {
                this.#grid.fillHandle.cancelPreview();
                this.#taken = true;
                this.#actionsPress = { pointerId: event.pointerId, client: { x: event.clientX, y: event.clientY } };
            }
            return;
        }
        const handle = isA(event.target, 'Element') ? this.#handleElements.get(event.target) : undefined;
        // A contact anywhere else on the rows ends a Fill by touch, written nothing (ADR-0045 Q27).
        if (handle === undefined) this.#grid.fillHandle.cancelPreview();
        if (handle !== undefined && !this.#gestures.active) {
            this.#startDrag(event, handle);
            return;
        }
        if (!this.#gestures.active) {
            this.#taken = false;
            this.#press = event.target === this.#grid.viewport || event.target === this.#grid.spacer
                ? {
                    pointerId: event.pointerId, at: this.#grid.pointer.cellUnder(event), leftPx: event.offsetX - this.#grid.scroll.leftPx, topPx: this.#grid.pointer.viewportYOf(event),
                    version: this.#grid.sequence(), client: { x: event.clientX, y: event.clientY },
                }
                : undefined;
            this.#grid.viewport.addEventListener('pointermove', this.#onTouchMove);
        }
        this.#gestures.down(touchFact(event));
    };

    readonly #onTouchMove = (event: PointerEvent): void => {
        if (event.pointerType === 'touch') this.#gestures.move(touchFact(event));
    };

    // A contact lifted: a tap is left to the browser's compatibility events, which select as a press does; the second
    // tap of a double tap is the grid's, and its compatibility events are stopped at the touchend that follows.
    readonly #onTouchUp = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        if (this.#drag?.pointerId === event.pointerId) {
            this.#liftHandle();
            return;
        }
        if (this.#actionsPress?.pointerId === event.pointerId) {
            this.#liftActions(event);
            return;
        }
        const candidate = this.#gestures.up(touchFact(event));
        if (!this.#gestures.active) this.#grid.viewport.removeEventListener('pointermove', this.#onTouchMove);
        // While cells are chosen for a Reference, a second tap points again, as the first did (ADR-0700 section 12).
        if (candidate?.kind !== 'doubleTap' || this.#grid.editor.open?.dialog?.stage !== undefined) return;
        this.#taken = true;
        this.#take(candidate);
    };

    readonly #onTouchCancel = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        // A drag of the Selection Handle the browser took back keeps the last Selection it reached (RT-12).
        if (this.#drag?.pointerId === event.pointerId) {
            this.#grid.presses.setDragging(false);
            // A Fill's drag interrupted discards its preview, and the Fill with it (ADR-0045 Q20).
            this.#grid.fillHandle.cancelPreview();
            this.#grid.invalidate();
            return;
        }
        // A finger on the actions button the browser took for a pan opens nothing.
        if (this.#actionsPress?.pointerId === event.pointerId) {
            this.#actionsPress = undefined;
            return;
        }
        this.#gestures.cancel(event.pointerId);
        if (!this.#gestures.active) this.#grid.viewport.removeEventListener('pointermove', this.#onTouchMove);
    };

    // The lift's touchend: where the grid answered the contact itself, the browser's compatibility mousedown, click
    // and dblclick would answer it a second time, so they are stopped here, the one place they can be (ADR-0260).
    readonly #onTouchEnd = (event: TouchEvent): void => {
        if (this.#taken && event.cancelable) event.preventDefault();
    };

    readonly #onLongPress = (candidate: TouchCandidate): void => {
        this.#taken = true;
        this.#take(candidate);
    };

    /** Whether a contextmenu was a touch's. The browser's own menu for a held touch (Android's long press) is the grid's
     * long press, made now and once; any other while a touch is down, or for one the grid has answered, opens nothing
     * more (ADR-0700). */
    pressesLong(): boolean {
        if (!this.#gestures.active && !this.#taken) return false;
        const candidate = this.#gestures.pressLongNow();
        if (candidate !== undefined) this.#onLongPress(candidate);
        return true;
    }

    // A candidate taken in its place in the Input Order, behind whatever is held (ADR-0240), against the press it was
    // made of: a press read in another Row Sequence Version, or made where no cell was, means nothing now (principle 6).
    #take(candidate: TouchCandidate): void {
        const press = this.#press;
        if (press?.pointerId !== candidate.pointerId) return;
        const take = (): void => {
            if (this.#grid.destroyed || press.at === undefined || press.topPx === undefined || this.#grid.sequence() !== press.version || this.#grid.pointed.tookPress()) return;
            // While cells are chosen for a Reference, a tap points and nothing else opens (ADR-0700 section 12).
            if (this.#grid.editor.open?.dialog?.stage !== undefined) return;
            if (candidate.kind === 'longPress') this.#openMenu(press.at, press.leftPx, press.topPx, press.client);
            else if (candidate.kind === 'doubleTap') this.edit(press.at, press.client);
        };
        if (!this.#grid.inputOrder.stepInTurn(take)) take();
    }

    // A long press on the rows: the Selection's actions, as a secondary click opens them (ADR-0045 Q5). Inside the
    // Selection it stands; outside, the pressed cell becomes it first. The menu writes nothing.
    #openMenu(at: CellPosition, leftPx: number, topPx: number, client: ClientPoint): void {
        this.#grid.inputOrder.answer();
        if (!this.#grid.commits.commit()) return;
        this.#grid.kept.reconcile();
        this.#grid.keyboard.keepTab();
        const selection = this.#grid.kept.selection;
        if (!selection.contains(at)) this.#grid.kept.apply(selection.click(at, this.#grid.extent));
        this.#grid.contextMenu.open(at, leftPx, topPx, client);
    }

    /** A double tap on the rows: the edit a double click opens, where the cell edits (ADR-0045 Q4); elsewhere the
     * Consumer hears it, as a double click is heard. The field the edit is typed in has no `inputmode="none"`, so the
     * software keyboard opens for it in this gesture (ADR-0261). */
    edit(at: CellPosition, client: ClientPoint | undefined): void {
        if (this.#grid.editor.open !== undefined) return;
        this.#grid.kept.reconcile();
        this.#grid.inputOrder.answer();
        if (this.#grid.entries.isEditableCell(at)) {
            this.#grid.kept.apply(this.#grid.kept.selection.click(at, this.#grid.extent));
            if (!this.#grid.entries.typesInto(at)) return;
            this.#framedFrom = client;
            try {
                this.#grid.editor.start(at, 'caret', this.#grid.entries.openingTextAt(at), 'cell', true, true);
            } finally {
                this.#framedFrom = undefined;
            }
            return;
        }
        this.#grid.entries.tellEditNotOpened(at);
        this.#grid.options.onCellDoubleClick?.(at);
    }

    // A tap on the Selection's actions button (ADR-0045 Q5, ADR-0700 section 14): the Context Menu over the Selection as
    // it stands, at the Focus, placed by the finger as a long press's is. A finger that moved off the button before its
    // lift, as far as a tap's slop, took nothing. Taken in its place in the Input Order, as a long press is.
    #liftActions(event: PointerEvent): void {
        const press = this.#actionsPress;
        this.#actionsPress = undefined;
        if (press === undefined || Math.hypot(event.clientX - press.client.x, event.clientY - press.client.y) > touchParameters.slopPx) return;
        const take = (): void => {
            if (this.#grid.destroyed || this.#grid.pointed.tookPress() || this.#grid.editor.open !== undefined) return;
            const focus = this.#grid.kept.selection.focus;
            const geometry = this.#grid.scroll.geometry;
            if (focus === undefined || geometry === undefined) return;
            this.#openMenu(focus, this.#grid.places.leftPxOf(focus.column), geometry.viewportTopPxOf(focus.row, this.#grid.scroll.topPx), press.client);
        };
        if (!this.#grid.inputOrder.stepInTurn(take)) take();
    }

    // A finger taken on the Selection Handle (ADR-0045 Q6, ADR-0700): the drag follows it wherever it goes, the Viewport
    // holding the pointer, so its moves are read in the Viewport's offsets, the rows' arithmetic (ADR-0012), whatever
    // the layers paint meanwhile. The handle's box takes `touch-action: pinch-zoom`, so the finger pans nothing, and a
    // second finger still pinches (ADR-0260). Its lift's compatibility events are the grid's to stop.
    #startDrag(event: PointerEvent, drawn: DrawnSelectionHandle): void {
        const handle = this.#grid.layers.selectionHandle();
        if (handle === undefined) return;
        this.#taken = true;
        const half = touchParameters.selectionHandleGrabPx / 2;
        const fingerX = drawn.leftPx + event.offsetX;
        const fingerY = drawn.topPx + event.offsetY;
        this.#drag = {
            pointerId: event.pointerId, version: this.#grid.sequence(), corner: handle.corner,
            toCornerX: half - event.offsetX, toCornerY: half - event.offsetY,
            downX: event.clientX, downY: event.clientY, moved: false, reached: undefined,
        };
        // The cell under the finger, for a lift that never moved (#liftHandle).
        this.#dragDown = this.#cellAtHandle(drawn, fingerX, fingerY);
        this.#grid.viewport.setPointerCapture(event.pointerId);
        this.#grid.viewport.addEventListener('pointermove', this.#onHandleMove);
        this.#grid.presses.setDragging(true);
    }

    /** Whether the Selection Handle is being dragged. */
    get handleDragged(): boolean {
        return this.#drag !== undefined;
    }

    // The cell under a point of the handle's box, given in the box's layer's offsets (a Reference's grip is read the same way).
    #cellAtHandle(drawn: DrawnSelectionHandle, x: number, y: number): CellPosition | undefined {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const band = drawn.band;
        const row = band === undefined ? geometry.rowAt(y + geometry.offsetPxOf(visible.start)) : this.#grid.bands.rowAt(band, y);
        const column = this.#grid.columnWidths.styles.geometry.columnAt(x + (drawn.pinned ? this.#grid.scroll.leftPx : 0), this.#grid.scroll.leftPx);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    // A move of the finger on the handle: the corner, which keeps its distance from the finger, reaches a cell when it
    // passes half a row into it, and the Extent goes there; the Focus stays (RT-5). At the Viewport's edge the rows
    // scroll as a selecting drag's do (ADR-0008).
    readonly #onHandleMove = (event: PointerEvent): void => {
        const drag = this.#drag;
        if (drag?.pointerId !== event.pointerId || event.target !== this.#grid.viewport) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.downX, event.clientY - drag.downY) > touchParameters.slopPx) drag.moved = true;
        const bias = this.#grid.options.metrics.rowHeightPx / 2;
        const x = event.offsetX + drag.toCornerX + (drag.corner.horizontal === 'right' ? -bias : bias);
        const y = event.offsetY + drag.toCornerY + (drag.corner.vertical === 'bottom' ? -bias : bias);
        const at = drag.moved ? this.#handleTarget(x, y, drag.corner) : undefined;
        if (at !== undefined && (drag.reached === undefined || !sameCell(at, drag.reached))) {
            drag.reached = at;
            if (this.moveHandle(at)) this.#grid.invalidate();
        }
        const fingerY = this.#grid.pointer.viewportYOf(event);
        if (fingerY !== undefined) this.#grid.edgeScroll.pointerAt(event.offsetX - this.#grid.scroll.leftPx, fingerY);
    };

    // The cell a handle's corner at (x, y) in the Viewport's offsets reaches. Whole columns move along the columns
    // only, so a corner over the header still reaches its column; whole rows along the rows only.
    #handleTarget(x: number, y: number, corner: SelectionHandleCorner): CellPosition | undefined {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const column = this.#grid.columnWidths.styles.geometry.columnAt(x, this.#grid.scroll.leftPx);
        const row = geometry.rowAtReadable(y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#grid.scroll.topPx), this.#grid.scroll.topPx, this.#grid.presses.draggedFrom);
        if (corner.wholeColumns) return column === undefined ? undefined : cellPosition(0, column);
        if (corner.wholeRows) return row === undefined ? undefined : cellPosition(row, 0);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    /** The Selection a reached cell makes, against the Selection the drag began on: an order moved or a Selection
     * replaced meanwhile ends the drag, and nothing moves (principle 6). */
    moveHandle(at: CellPosition): boolean {
        const drag = this.#drag;
        if (drag === undefined) return false;
        if (this.#grid.fillHandle.preview !== undefined) return this.#grid.fillHandle.movePreview(drag.version, at);
        const edit = this.#grid.editor.open;
        if (edit?.dialog?.stage !== undefined) return this.#grid.point.moveHandle(edit, at);
        if (this.#grid.sequence() !== drag.version || this.#grid.pointed.tookPress()) {
            this.#grid.presses.setDragging(false);
            return false;
        }
        const next = selectionHandleMove(this.#grid.kept.selection, at, this.#grid.extent);
        return next !== undefined && this.#grid.kept.apply(next);
    }

    // The finger lifted from the handle. One that never moved was a tap where the handle's box lies over the cells:
    // outside the Selection it selects the cell, as a tap there would; inside it, the Selection stands.
    #liftHandle(): void {
        const drag = this.#drag;
        const down = this.#dragDown;
        this.#grid.presses.setDragging(false);
        this.#grid.invalidate();
        // A Fill's handle lifted writes nothing: its preview stands for Apply (ADR-0045 Q10).
        if (this.#grid.fillHandle.preview !== undefined) return;
        // The outline's handle lifted leaves the Reference it wrote standing (ADR-0700 section 12).
        if (this.#grid.editor.open?.dialog?.stage !== undefined) return;
        if (drag === undefined || drag.moved || down === undefined || this.#grid.sequence() !== drag.version) return;
        this.#grid.inputOrder.answer();
        if (!this.#grid.kept.selection.contains(down)) this.#grid.kept.apply(this.#grid.kept.selection.click(down, this.#grid.extent));
    }

    /** The grid's drag is over: the handle's ends with it. */
    endDrag(): void {
        if (this.#drag === undefined) return;
        this.#drag = undefined;
        this.#dragDown = undefined;
        this.#grid.edgeScroll.stop();
        this.#grid.viewport.removeEventListener('pointermove', this.#onHandleMove);
    }
}
