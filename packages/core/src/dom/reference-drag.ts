// A Reference dragged by its outline (ADR-0480). While an edit is open whose References the Consumer answers and rewrites, each
// outline carries grips: an edge moves the range, a corner's square resizes it, and the Consumer's answer replaces the Reference
// in the edit's text each time the range reached changes. Escape puts the edit back as the press found it.

import { isA } from './any-window';
import { defined } from '../must';
import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { bottomRow, fromCorners, rightColumn, sameRange as sameSelectionRange, selectionRange, type SelectionRange } from '../selection/range';
import { gripResizes, gripCursor, type ReferenceGripKind } from '../paint/selection-styles';
import type { RowRange } from '../viewport/row-range';
import { clamp } from '../viewport/checks';
import type { GripPaint, LayerGrip } from './selection-layers';
import { replaceSpan } from '../cells/editor-text';
import { withinExtent } from './reference-outlines';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { GridHost } from './grid-host';
import type { PointedText } from './pointing';

/** What dragging a Reference Outline asks of the grid. */
export type ReferenceDragHost<Row> = Pick<GridHost<Row>,
    'askReferences' | 'bands' | 'columnWidths' | 'editor' | 'editText' | 'extent' | 'help' | 'inputOrder' | 'invalidate'
    | 'options' | 'places' | 'point' | 'presses' | 'referenceOutlines' | 'root' | 'scroll'>;

// A grip as it was drawn (ADR-0480): in the pinned layer or the scrolling one, and in a band of Pinned Rows, whose
// rows it stands over, or among the scrolling rows (ADR-0600).
export interface DrawnGrip {
    readonly grip: LayerGrip;
    readonly pinned: boolean;
    readonly band?: RowRange;
}

/**
 * A Reference Outline's grip drag (ADR-0480): the edit it was pressed in, the Reference's span in the text as it now
 * stands and the text last written, the range drawn when it was pressed and the one reached since, what the drag
 * holds still (the cell pressed, for a move; the opposite corner, for a resize), and the edit as it was, which Escape
 * puts back.
 */
interface GripDrag {
    readonly edit: object;
    readonly resizes: boolean;
    readonly from: SelectionRange;
    readonly held: CellPosition;
    readonly start: number;
    length: number;
    written: string;
    reached: SelectionRange;
    readonly before: GripBefore;
}

/** The edit as a grip drag found it (ADR-0480, section 6). */
interface GripBefore {
    readonly text: string;
    readonly selectionStart: number;
    readonly selectionEnd: number;
    readonly mode: 'overwrite' | 'caret' | 'point';
    readonly pointed: PointedText;
}

// The corner of `range` across from the square `kind` names: what a resize holds still (ADR-0480).
function oppositeCorner(range: SelectionRange, kind: ReferenceGripKind): CellPosition {
    const top = kind === 'bottomLeft' || kind === 'bottomRight';
    const left = kind === 'topRight' || kind === 'bottomRight';
    return cellPosition(top ? range.topRow : bottomRow(range), left ? range.leftColumn : rightColumn(range));
}

// The cell of `range` nearest a press at `at` on the edge `kind` names: what a move holds (ADR-0480). Across the edge
// it is the edge's own row or column, whatever `at` says there, as half the edge's strip lies outside the range.
function edgeCellOf(range: SelectionRange, kind: ReferenceGripKind, at: CellPosition): CellPosition {
    const row = kind === 'top' ? range.topRow : kind === 'bottom' ? bottomRow(range) : clamp(at.row, range.topRow, bottomRow(range));
    const column = kind === 'left' ? range.leftColumn : kind === 'right' ? rightColumn(range) : clamp(at.column, range.leftColumn, rightColumn(range));
    return cellPosition(row, column);
}

/** Moves or resizes a Reference of the open edit by the grips on its outline, rewriting it in place as the drag goes. */
export class ReferenceDrag<Row> {
    readonly #grid: ReferenceDragHost<Row>;
    // A Reference Outline's grip drag (ADR-0480): what it was pressed on and against, and what it has reached. The
    // grips as last drawn, each element with what it is, so a press on one is read without the layout.
    #drag: GripDrag | undefined;
    readonly #drawn = new WeakMap<Element, DrawnGrip>();

    constructor(grid: ReferenceDragHost<Row>) {
        this.#grid = grid;
    }

    /** Whether the open edit's outlines carry grips: a Reference can be dragged while an edit is open whose References
     * the Consumer answers and rewrites, its commit not waiting on a verdict. */
    gripsShown(): boolean {
        const { referencesIn, moveReference } = this.#grid.options.referenceOutlines;
        // While cells are chosen for a Reference by touch, the outline's own handle extends it, and no grip stands over
        // that handle (ADR-0700 section 12).
        return this.#grid.editor.open !== undefined && referencesIn !== undefined && moveReference !== undefined && !this.#grid.inputOrder.answerOut
            && this.#grid.editor.open.dialog?.stage === undefined;
    }

    /** A grip was drawn as `element`: a press on it is read by where it was drawn, without the layout. */
    noteDrawn(element: Element, drawn: DrawnGrip): void {
        this.#drawn.set(element, drawn);
    }

    /** The grip an event is on, or none. */
    gripAt(target: EventTarget | null): DrawnGrip | undefined {
        return isA(target, 'Element') ? this.#drawn.get(target) : undefined;
    }

    /** Whether a grip is being dragged. */
    get dragging(): boolean {
        return this.#drag !== undefined;
    }

    /** The outlines that carry grips, by their place among the colouring's outlines, as they are drawn on the grid. */
    paint(colouring: ReferenceColouring, rowCount: number, columnCount: number): GripPaint | undefined {
        const visible = this.#grid.scroll.visible;
        const geometry = this.#grid.scroll.geometry;
        if (visible === undefined || geometry === undefined) return undefined;
        const outlines = colouring.outlines.flatMap(([range, colour], outline) => {
            const drawn = withinExtent(range, { rowCount, columnCount });
            return drawn === undefined ? [] : [{ outline, range: drawn, named: range, colour }];
        });
        if (outlines.length === 0) return undefined;
        const readable = this.#grid.places.readableEdge(visible, geometry);
        return {
            outlines, gripPx: this.#grid.options.metrics.referenceGripPx, squarePx: this.#grid.options.metrics.referenceHandleSizePx,
            pinnedLeftPx: this.#grid.columnWidths.styles.geometry.leadWidthPx, scrollableLeftPx: readable.leftPx,
        };
    }

    /** The cell under a press on a grip, from where the grip was drawn and the press's offset inside it: a pinned
     * layer's coordinates are the Viewport's less the scroll offset, as it is held against the Viewport's left edge.
     * `along` reads an edge's strip only along its edge: across it, half the strip lies outside the range, past the
     * last row or column where the range ends there, and the drag holds the edge's own row or column (edgeCellOf),
     * so the axis across is not read and is answered as 0. */
    cellAt(event: MouseEvent, drawn: DrawnGrip, along = false): CellPosition | undefined {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const x = drawn.grip.leftPx + event.offsetX + (drawn.pinned ? this.#grid.scroll.leftPx : 0);
        // A band's grip stands over the band's rows, its top counted from the band's first row (ADR-0600).
        const band = drawn.band;
        const row = band === undefined
            ? geometry.rowAt(drawn.grip.topPx + event.offsetY + geometry.offsetPxOf(visible.start))
            : this.#grid.bands.rowAt(band, drawn.grip.topPx + event.offsetY);
        const column = this.#grid.columnWidths.styles.geometry.columnAt(x, this.#grid.scroll.leftPx);
        const { kind } = drawn.grip;
        if (along && (kind === 'left' || kind === 'right')) return row === undefined ? undefined : cellPosition(row, 0);
        if (along && (kind === 'top' || kind === 'bottom')) return column === undefined ? undefined : cellPosition(0, column);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    /**
     * A press on a grip (ADR-0480, section 3): an edge holds the cell of the range nearest the press, a square the
     * opposite corner, and the drag begins; the text is not touched until the range reached changes. Taken against
     * the colouring the grips were drawn for: an outline gone, or text changed since, refuses the press, which does
     * nothing. Whether the press was the grip's.
     */
    press(grip: LayerGrip, at: CellPosition | undefined): boolean {
        const edit = this.#grid.editor.open;
        const moveReference = this.#grid.options.referenceOutlines.moveReference;
        if (edit === undefined || moveReference === undefined || !this.gripsShown()) return false;
        const text = this.#grid.editText.of(edit);
        const colouring = this.#grid.referenceOutlines.asked;
        const named = colouring.references.filter(reference => reference.range !== undefined)[grip.outline];
        // The range as the Reference names it, never cut to the grid's extent: a move or a resize of a Reference that
        // reaches past the grid keeps what lies there (the spine's first rule).
        const from = colouring.outlines[grip.outline]?.[0];
        const resizes = gripResizes(grip.kind);
        if (this.#grid.referenceOutlines.askedFor !== text || named === undefined || from === undefined
            || withinExtent(from, this.#grid.extent) === undefined || (!resizes && at === undefined)) return true;
        const surface = this.#grid.editText.surface(edit);
        const held = resizes ? oppositeCorner(from, grip.kind) : edgeCellOf(from, grip.kind, defined(at, 'the cell an edge was pressed on'));
        this.#drag = {
            edit, resizes, from, held, start: named.start, length: named.length, written: text, reached: from,
            before: {
                text, selectionStart: surface?.selectionStart ?? -1, selectionEnd: surface?.selectionEnd ?? -1, // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: a caret not known is put back as not known
                mode: edit.mode, pointed: this.#grid.point.pointed,
            },
        };
        this.#grid.root.setAttribute('data-ex-reference-drag', gripCursor(grip.kind));
        this.#grid.presses.setDragging(true);
        // The keyboard stays in the edit, and comes back to its surface from a control it had gone to (ADR-0058, SH-35).
        if (surface !== undefined && this.#grid.root.ownerDocument.activeElement !== surface) surface.focus({ preventScroll: true });
        return true;
    }

    /**
     * The drag reached `at` (ADR-0480, section 3): a move takes the range by as many rows and columns as `at` lies
     * from the cell held, kept inside the grid, or where it reached past the grid when pressed, no further past it
     * than it was; a resize spans the held corner and `at`. Where the range reached
     * changed, the Reference is rewritten in place by the Consumer's answer, the caret and Point's span moved with the
     * text around them. Text changed meanwhile by anything but the drag ends it: the span it holds is no longer the
     * Reference's. Whether anything changed.
     */
    move(at: CellPosition): boolean {
        const drag = this.#drag;
        const edit = this.#grid.editor.open;
        const moveReference = this.#grid.options.referenceOutlines.moveReference;
        if (drag === undefined) return false;
        if (edit === undefined || edit !== drag.edit || moveReference === undefined || this.#grid.editText.of(edit) !== drag.written) {
            this.#grid.presses.setDragging(false);
            return false;
        }
        const extent = this.#grid.extent;
        const { from, held } = drag;
        const reached = drag.resizes ? fromCorners(held, at) : selectionRange(
            clamp(from.topRow + at.row - held.row, 0, Math.max(extent.rowCount - from.rowCount, from.topRow)),
            clamp(from.leftColumn + at.column - held.column, 0, Math.max(extent.columnCount - from.columnCount, from.leftColumn)),
            from.rowCount, from.columnCount);
        if (sameSelectionRange(reached, drag.reached)) return false;
        const answer: unknown = moveReference(drag.written.slice(drag.start, drag.start + drag.length), reached);
        if (typeof answer !== 'string' || answer === '') {
            throw new TypeError('moveReference answered no text for a dragged Reference: a Reference is a non-empty string (ADR-0480).');
        }
        const [text] = replaceSpan(drag.written, drag.start, drag.length, answer);
        const end = drag.start + drag.length;
        // Text after the Reference moves with it; a place inside it goes to its end (ADR-0480, section 3).
        const moved = (place: number): number =>
            (place < 0 || place <= drag.start ? place : place >= end ? place + answer.length - drag.length : drag.start + answer.length);
        const surface = this.#grid.editText.surface(edit);
        const selectionStart = moved(surface?.selectionStart ?? -1); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: a caret not known stays not known
        const selectionEnd = moved(surface?.selectionEnd ?? -1); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: as above
        this.#grid.point.referenceMoved(edit, drag, answer.length, reached, text);
        // The drag, press to release, is one step of the edit's history.
        this.#grid.editText.rewrite(edit, text, selectionStart, selectionEnd, drag);
        drag.length = answer.length;
        drag.written = text;
        drag.reached = reached;
        this.#grid.help.close();
        this.#grid.askReferences();
        this.#grid.point.tell();
        this.#grid.invalidate();
        return true;
    }

    /** Escape mid-drag (ADR-0480, section 6): the edit as the press found it, its text, caret, mode and pointing, and
     * the drag over. The edit stays open. Text typed since the drag last wrote has ended the drag already, as the
     * next move would find (move): the drag is over, nothing is put back, and the Escape is not the drag's.
     * Whether the Escape was the drag's. */
    cancel(): boolean {
        const drag = this.#drag;
        const edit = this.#grid.editor.open;
        this.#grid.presses.setDragging(false);
        if (drag === undefined || edit === undefined || edit !== drag.edit || this.#grid.editText.of(edit) !== drag.written) return false;
        const { before } = drag;
        // The drag's step is taken back with it: nothing is left to undo of a drag cancelled.
        if (this.#grid.editText.of(edit) !== before.text) this.#grid.editText.rewrite(edit, before.text, before.selectionStart, before.selectionEnd, drag);
        edit.mode = before.mode;
        this.#grid.point.putBack(before.pointed);
        this.#grid.askReferences();
        this.#grid.point.tell();
        this.#grid.invalidate();
        return true;
    }

    /** The drag is over, wherever it reached: the root's cursor and the grips' pointer events come back. */
    endDrag(): void {
        if (this.#drag === undefined) return;
        this.#drag = undefined;
        this.#grid.root.removeAttribute('data-ex-reference-drag');
    }
}
