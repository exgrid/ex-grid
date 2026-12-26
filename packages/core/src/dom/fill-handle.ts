// The fill handle (ADR-0050, item 5): a drag from a Selection's corner reaches out along one axis, and its release raises exactly
// one Fill Intent, or one refusal. By touch the same Fill is previewed first, and raised by Apply (ADR-0700 section 11).

import { isA } from './any-window';
import { gridLabelIds } from '../chrome/command-ids';
import { itemAt } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import { bottomRow, boundingRange, rangeContains, rightColumn, sameRange as sameSelectionRange, type SelectionRange } from '../selection/range';
import { GridFillIntent } from '../selection/fill-intent';
import {
    fillExtensionFor, fillHandleCorner, fillHandleRange, planHandleFill, type FillExtension, type FillHandleCorner,
} from '../selection/fill-rules';
import { handle as paintedHandle, handleCell, handleCentrePx } from '../paint/selection-styles';
import type { GridSource } from '../source/grid-source';
import { fillBarStyle } from './menu-popover';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import { frameBox, frameButton } from './touch-frame';

/** What the fill handle asks of the grid. */
export type FillHandleHost<Row> = Pick<GridHost<Row>,
    'columnWidths' | 'destroyed' | 'editor' | 'extent' | 'gate' | 'handedVersion' | 'ids' | 'inputOrder' | 'invalidate'
    | 'kept' | 'labelOf' | 'live' | 'options' | 'places' | 'pointer' | 'presses' | 'root' | 'scroll' | 'scroller'
    | 'sequence' | 'source' | 'touch' | 'visualViewport' | 'writeKeys'>;

// A Fill by touch standing (ADR-0045 Q10, ADR-0700 section 11): the source, and the order and the source it was taken
// under, as a fill-handle drag's are; the bar that applies or cancels it; and what the handle has reached, the cell and
// the outline the preview paints, kept after the finger lifts until Apply or Cancel.
interface TouchFill<Row> {
    readonly source: SelectionRange;
    readonly sequence: number;
    readonly binding: GridSource<Row>;
    readonly bar: HTMLElement;
    readonly apply: HTMLButtonElement;
    outline: SelectionRange | undefined;
    reached: CellPosition | undefined;
}

/** The fill handle: where it stands, what a drag of it reaches, and the Fill Intent its release raises, or touch's Apply. */
export class FillHandle<Row> {
    readonly #grid: FillHandleHost<Row>;
    // A fill-handle drag (ADR-0050, item 5): the range it started from, and the order and the source it was taken
    // under; the cell the pointer last reached; and the outline that paints, the source and what the drag has
    // reached as one rectangle, kept so the layers see the same object until the drag reaches elsewhere.
    #drag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> } | undefined;
    #reached: CellPosition | undefined;
    #dragOutline: SelectionRange | undefined;
    // A Fill by touch standing (TouchFill).
    #touch: TouchFill<Row> | undefined;

    constructor(grid: FillHandleHost<Row>) {
        this.#grid = grid;
    }

    /** Whether the mouse drags the handle. */
    get dragging(): boolean {
        return this.#drag !== undefined;
    }

    /** What the drag, or the Fill by touch standing, reaches now: outlined. */
    get outline(): SelectionRange | undefined {
        return this.#dragOutline ?? this.#touch?.outline;
    }

    /** The Fill by touch standing (ADR-0700 section 11): its source and what it reaches. */
    get preview(): { readonly source: SelectionRange; readonly outline: SelectionRange | undefined } | undefined {
        return this.#touch;
    }

    /** Whether a node is in that Fill's bar. */
    barHolds(target: EventTarget | null): boolean {
        return this.#touch !== undefined && isA(target, 'Node') && this.#touch.bar.contains(target);
    }

    /** The handle where it is painted: declared, with no edit open, on a Selection of one range that is not every
     * cell, at the corner that range's shape names. */
    stands(): { readonly range: SelectionRange; readonly corner: FillHandleCorner } | undefined {
        if (!this.#grid.options.showFillHandle || this.#grid.touch.handles || this.#grid.editor.open !== undefined) return undefined;
        const range = fillHandleRange(this.#grid.kept.selection);
        const corner = range === undefined ? undefined : fillHandleCorner(range, this.#grid.extent);
        return range === undefined || corner === undefined ? undefined : { range, corner };
    }

    /** The range whose fill handle a press lands on, or `undefined`: arithmetic, as every other press on the rows is
     * (ADR-0008), at the place the handle is painted, with a grab box twice its side about its centre. A handle
     * not painted, or scrolled under the Pinned Columns at either edge or the Row Headings, cannot be grabbed, as it cannot be
     * seen; and a press on a Row Heading is the Heading's, though a whole row's handle stands beside it. */
    under(event: MouseEvent): SelectionRange | undefined {
        const handle = this.stands();
        const visible = this.#grid.scroll.visible;
        const geometry = this.#grid.scroll.geometry;
        const point = this.#grid.pointer.pointOf(event);
        if (handle === undefined || visible === undefined || geometry === undefined || point === undefined) return undefined;
        const columns = this.#grid.columnWidths.styles.geometry;
        if (columns.isInLead(point.x, this.#grid.scroll.leftPx)) return undefined;
        const size = this.#grid.options.metrics.fillHandleSizePx;
        const readable = this.#grid.places.readableEdge(visible, geometry);
        const cornerBand = columns.bandOf(handleCell(handle.range, handle.corner).column);
        // Grabbed only where it is painted: the same judgement the layer makes.
        if (paintedHandle(handle.range, handle.corner, columns, geometry.rows, visible, size, cornerBand, readable) === undefined) return undefined;
        const [x, y] = handleCentrePx(handle.range, handle.corner, columns, geometry.rows, visible.start, size, readable);
        const scrollLeft = readable.leftPx - columns.pinnedWidthPx;
        // The pinned layer stays put as the content pans, and the press is read in the content's coordinates.
        const held = cornerBand !== 'scrollable';
        if (!held && (x - scrollLeft < columns.pinnedWidthPx
            || (columns.pinnedTrailingCount > 0 && x - scrollLeft > columns.viewportWidthPx - columns.pinnedTrailingWidthPx))) return undefined;
        const centreX = held ? x + scrollLeft : x;
        return Math.abs(point.x - centreX) <= size && Math.abs(point.y - y) <= size ? handle.range : undefined;
    }

    /** A press on the handle of `grabbed` starts a fill drag, not a selection: the Selection stays as it is, and the
     * moves reach out from it along one axis. Whether one started: a Selection the press's reconcile changed is
     * not the one whose handle the user grabbed. */
    start(grabbed: SelectionRange): boolean {
        const source = fillHandleRange(this.#grid.kept.selection);
        if (source === undefined || !sameSelectionRange(source, grabbed)) return false;
        this.#drag = { source, sequence: this.#grid.sequence(), binding: this.#grid.source };
        this.#reached = undefined;
        this.#dragOutline = undefined;
        this.#grid.presses.setDragging(true);
        this.#grid.invalidate();
        return true;
    }

    /** The drag's pointer moved onto `cell`. Whether what is painted changes: the outline moves only when what the
     * drag reaches does. */
    move(cell: CellPosition): boolean {
        const drag = this.#drag;
        if (drag === undefined || (this.#reached !== undefined && sameCell(cell, this.#reached))) return false;
        this.#reached = cell;
        const reached = fillExtensionFor(drag.source, cell);
        const outline = reached === undefined ? undefined : boundingRange(drag.source, reached.target);
        const was = this.#dragOutline;
        if (outline === undefined ? was === undefined : was !== undefined && sameSelectionRange(outline, was)) return false;
        this.#dragOutline = outline;
        return true;
    }

    /** A fill drag over, raised or not: its outline goes. */
    endDrag(): void {
        if (this.#drag === undefined) return;
        this.#drag = undefined;
        this.#reached = undefined;
        this.#dragOutline = undefined;
        this.#grid.invalidate();
    }

    /** The drag's release (ADR-0050, item 5): exactly one Fill Intent, or one refusal, or nothing when the pointer
     * came back inside the source. Editable is judged on the target before anything is raised (ADR-0035). Judged
     * on the newest rows the source holds (ADR-0142 D5): positions taken under an order that has moved since, or
     * on what a source since replaced painted, name other rows, so such a drag is refused, as a paste aimed under
     * another order is (ADR-0011). */
    finish(releasedOn: CellPosition | undefined): void {
        const drag = this.#drag;
        const pointer = releasedOn ?? this.#reached;
        this.#grid.presses.setDragging(false);
        // An edit opened while the button was held takes the handle away, and with it the drag: nothing is raised
        // under an open editor (ADR-0034).
        if (this.#grid.destroyed || drag === undefined || pointer === undefined || this.#grid.editor.open !== undefined) return;
        this.#raise(drag, pointer);
    }

    // The Fill a handle reached `pointer` from `drag`'s source raises: by the mouse's release, or by touch's Apply
    // (ADR-0045 Q10), the same judgement either way.
    #raise(drag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> }, pointer: CellPosition): void {
        const columns = this.#grid.options.columns;
        const decision = planHandleFill(drag.source, pointer, column => column >= 0 && column < columns.length && itemAt(columns, column).editable);
        // A release back inside the source raises nothing, under any order.
        if (decision === undefined) return;
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        if (drag.binding !== this.#grid.source) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'sourceChanged' });
            return;
        }
        if (drag.sequence !== this.#grid.sequence()) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        if (decision.refused) {
            this.#grid.live.refuse({ kind: 'paste', reason: decision.reason }, decision.column);
            return;
        }
        // Nobody taking the intent is nobody accepting it: the Selection stays on the source.
        if (this.#grid.options.onFill === undefined) return;
        const { extension } = decision;
        // The cells the fill would write are asked by their rows (ADR-0520), the source's own never.
        this.#grid.gate.askRows([extension.target], undefined, () => { this.#raised(drag, extension); });
    }

    /** Fill, chosen from the Context Menu while touch is the input (ADR-0045 Q10, ADR-0700 section 11): the Selection's one
     * range is the source, taken with the order and the source it was chosen under. Its handle stands where the
     * Selection Handle stood, a drag of it previews the cells the Fill would write, and a bar across the bottom of the
     * visual viewport says so and holds Cancel and Apply. Nothing is written until Apply. */
    enterPreview(): void {
        this.#grid.kept.reconcile();
        const source = fillHandleRange(this.#grid.kept.selection);
        if (this.#grid.destroyed || source === undefined || this.#grid.editor.open !== undefined || this.#grid.options.onFill === undefined) return;
        this.cancelPreview();
        const doc = this.#grid.root.ownerDocument;
        const bar = frameBox(doc, 'ex-edit-dialog ex-fill-bar');
        bar.setAttribute('role', 'group');
        const said = frameBox(doc, 'ex-edit-dialog-title');
        said.id = `${this.#grid.ids}fill-bar`;
        said.textContent = this.#grid.labelOf(gridLabelIds.fillBar);
        bar.setAttribute('aria-labelledby', said.id);
        const actions = frameBox(doc, 'ex-edit-dialog-actions');
        const button = (id: string, run: () => void): HTMLButtonElement => {
            const made = frameButton(doc, id, this.#grid.labelOf(id), () => {
                if (this.#touch?.bar !== bar || made.disabled) return;
                run();
                this.#grid.inputOrder.answer();
            });
            return made;
        };
        const apply = button(gridLabelIds.fillApply, () => { this.#applyPreview(); });
        // Nothing to apply until the handle has reached past the source.
        apply.disabled = true;
        actions.append(button(gridLabelIds.fillCancel, () => { this.cancelPreview(); }), apply);
        bar.append(said, actions);
        this.#touch = { source, sequence: this.#grid.sequence(), binding: this.#grid.source, bar, apply, outline: undefined, reached: undefined };
        this.#grid.scroller.after(bar);
        this.#grid.visualViewport.hear();
        this.placeBar();
        this.#grid.invalidate();
    }

    /** The Fill's handle reached `at`: the preview is the source and the cells the Fill would write, as the mouse's
     * drag outlines them (ADR-0050, item 5). An order moved under the drag ends it, and Apply will refuse. */
    movePreview(version: number, at: CellPosition): boolean {
        const fill = this.#touch;
        if (fill === undefined) return false;
        if (this.#grid.sequence() !== version) {
            this.#grid.presses.setDragging(false);
            return false;
        }
        const reached = fillExtensionFor(fill.source, at);
        fill.reached = reached === undefined ? undefined : at;
        fill.apply.disabled = reached === undefined;
        const outline = reached === undefined ? undefined : boundingRange(fill.source, reached.target);
        const was = fill.outline;
        if (outline === undefined ? was === undefined : was !== undefined && sameSelectionRange(outline, was)) return false;
        fill.outline = outline;
        return true;
    }

    // Apply: the Fill the preview shows, raised once, judged as the mouse's release is, against the source, the order
    // and the source it was chosen under: never rebound to rows that have moved since (ADR-0045 Q10).
    #applyPreview(): void {
        const fill = this.#touch;
        if (fill === undefined) return;
        const { reached } = fill;
        this.cancelPreview();
        if (this.#grid.destroyed || reached === undefined || this.#grid.editor.open !== undefined) return;
        this.#raise(fill, reached);
    }

    /** The Fill ends, written nothing: Cancel, Escape, a contact elsewhere or an interrupted drag. */
    cancelPreview(): void {
        const fill = this.#touch;
        if (fill === undefined) return;
        this.#touch = undefined;
        fill.bar.remove();
        this.#grid.visualViewport.release();
        this.#grid.invalidate();
    }

    /** The grid goes, and the frame with it. */
    forget(): void {
        this.#touch = undefined;
    }

    /** The bar stands across the bottom of the visual viewport, clear of the cells a finger drags over above it. */
    placeBar(): void {
        const fill = this.#touch;
        const rect = this.#grid.visualViewport.rect;
        if (fill === undefined || rect === undefined) return;
        writeAttribute(fill.bar, 'style', fillBarStyle(rect));
    }

    // A Fill Handle drag's extension, its target judged: its one Fill Intent raised.
    #raised(drag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> }, extension: FillExtension): void {
        const listener = this.#grid.options.onFill;
        if (listener === undefined) return;
        this.#grid.writeKeys.supersede();
        const controller = new AbortController();
        const intent = new GridFillIntent(drag.source, extension.target, extension.direction, this.#grid.handedVersion(), controller.signal);
        // The user's own write (ADR-0142 D1), taken back if refused; what the source gathered while the Consumer
        // filled is put out as it answers (D5). The Selection is placed once the fill lands, now or later (ADR-0380).
        this.#grid.gate.raise(intent, controller, [intent.target], () => listener(intent), () => {
            if (!intent.refused) this.#selectFilled(drag.source, intent.target, drag.sequence, drag.binding);
        });
    }

    // After a fill the Consumer accepted, the Selection is the source and the target together, as in Excel
    // (ADR-0050, item 5 refined), the Focus on the cell it was on, inside the source, so nothing scrolls. Positions
    // mean something only under the order they were written in, and the Selection is the user's: if the order or
    // the source moved while the Consumer filled, or the Selection is no longer the source, nothing is placed
    // (ADR-0011).
    #selectFilled(source: SelectionRange, target: SelectionRange, sequence: number, binding: GridSource<Row>): void {
        this.#grid.kept.reconcile();
        if (this.#grid.destroyed || sequence !== this.#grid.sequence() || binding !== this.#grid.source) return;
        const current = this.#grid.kept.selection;
        const focus = current.focus;
        if (current.ranges.length !== 1 || !sameSelectionRange(itemAt(current.ranges, 0), source) || focus === undefined || !rangeContains(source, focus)) {
            return;
        }
        const extent = this.#grid.extent;
        const filled = boundingRange(source, target);
        if (bottomRow(filled) >= extent.rowCount || rightColumn(filled) >= extent.columnCount) return;
        if (this.#grid.kept.apply(current.place(filled, focus, extent))) this.#grid.invalidate();
    }
}
