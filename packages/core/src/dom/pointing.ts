// Point in a grid (ADR-0051, ADR-0058). While an edit is open whose text can take a Reference at the caret, an arrow or a press on
// a cell writes one there, and a dashed outline stands over the cells it names. Pointing stands only while the text is still what
// it wrote and the caret stands after it: anything typed ends it, as a caret moved does.

import { defined, elementAt, unreachable } from '../must';
import { cell as cellPosition, sameCell, type CellPosition } from '../selection/cell';
import { bottomRow, rightColumn, sameRange as sameSelectionRange, type SelectionRange } from '../selection/range';
import { selectionHandleMove } from '../selection/selection-handle';
import { Selection } from '../selection/selection';
import type { PointPaint } from './selection-layers';
import { checkedRewrite, pointArrowOf, pointStep, type GridPointState, type PointOptions } from './point-mode';
import { replaceSpan } from '../cells/editor-text';
import type { PointedSpan } from './reference-text';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { EditText } from './edit-text';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What Point asks of the grid. */
export type PointingHost<Row> = Pick<GridHost<Row>,
    'askReferences' | 'destroyed' | 'editedRow' | 'editor' | 'editText' | 'extent' | 'help' | 'inputOrder'
    | 'invalidate' | 'kept' | 'options' | 'presses' | 'reveals'>;

// What the writes of one pointing join in the edit's undo history: the References written as the outline moves, by
// press, drag or key, are one step, as is text written from outside and taken back (ADR-0380 section 3's note of
// 2026-11-07).
const pointingWrites: object = Object.freeze({});

/** What Point has written in an edit's text (ADR-0051): the outline it stands for, its span, and the whole text as the core
 * last wrote it. */
export interface PointedText {
    readonly outline: Selection | undefined;
    readonly start: number;
    readonly length: number;
    readonly written: string | undefined;
}

/** An open edit's Point as it stood before a write from outside: what taking the write back returns it to. */
interface PointBefore {
    readonly text: string;
    readonly caret: number;
    readonly mode: 'overwrite' | 'caret' | 'point';
    readonly pointed: PointedText;
    readonly fromOutside: boolean;
}

/** Points at cells for the Reference an open edit is being written with, and tells the Consumer when it could. */
export class Pointing<Row> {
    readonly #grid: PointingHost<Row>;
    // The outline as a Focus and an Extent of its own, a one-range selection moved by the transitions the Selection's own
    // use; the span of the text its Reference occupies, and the text as the core last wrote it.
    #pointer: Selection | undefined;
    #start = 0;
    #length = 0;
    #written: string | undefined;
    // Whether the pointer's drag extends the outline.
    #dragging = false;
    // Whether what Point wrote was handed in from outside (ADR-0058): no outline stands over this grid's cells for
    // it, and F4 and the arrows change nothing while it stands. With it, the edit as it was before that write.
    #fromOutside = false;
    #before: PointBefore | undefined;
    // Whether what Point wrote stands with no outline, which stood over rows another set has replaced (setAside):
    // the next arrow or press points afresh, from where pointing starts among the rows shown, and writes in its place.
    #aside = false;
    // The Point state the Consumer last heard (ADR-0058).
    #told: GridPointState = 'none';
    // Options handed over while an edit is open: the next pass tells the Point state as they left it, when it is not
    // what the Consumer last heard, through whichever handler it now hands.
    #owed = false;

    constructor(grid: PointingHost<Row>) {
        this.#grid = grid;
    }

    get #text(): EditText<Row> {
        return this.#grid.editText;
    }

    /** Whether the pointer's drag extends the outline. */
    get dragging(): boolean {
        return this.#dragging;
    }

    /** Whether what stands was written from outside the grid (ADR-0058). */
    get fromOutside(): boolean {
        return this.#fromOutside;
    }

    /** The outline pointed, while an edit is open: one range whose Focus and Extent are its own, or none. */
    get outline(): Selection | undefined {
        return this.#grid.editor.open === undefined ? undefined : this.#pointer;
    }

    /** Whether what Point wrote stands, its outline over this grid's cells or text written from outside, the
     * editor's text is still the text it was written into, and the caret still stands after it. */
    continues(edit: OpenEdit<Row>): boolean {
        return (this.#pointer !== undefined || this.#fromOutside || this.#aside) && this.#text.of(edit) === this.#written
            && this.#text.caret(edit) === this.#start + this.#length;
    }

    /** Whether the grid can write a Reference at the caret, and the Consumer says one can go there. */
    canPoint(edit: OpenEdit<Row>): boolean {
        const { pointAt, referenceText } = this.#grid.options.point;
        if (pointAt === undefined || referenceText === undefined) return false;
        const text = this.#text.of(edit);
        const caret = this.#text.caret(edit);
        return caret >= 0 && caret <= text.length && pointAt(text, caret);
    }

    /** Where the open edit stands with respect to Point (ADR-0058). */
    state(): GridPointState {
        const edit = this.#grid.editor.open;
        const { pointAt } = this.#grid.options.point;
        if (edit === undefined || pointAt === undefined) return 'none';
        if (this.continues(edit)) return this.#fromOutside ? 'writtenFromOutside' : 'inPoint';
        const text = this.#text.of(edit);
        const caret = this.#text.caret(edit);
        return caret >= 0 && caret <= text.length && pointAt(text, caret) ? 'inPoint' : 'none';
    }

    /** Tells the Consumer the Point state when it is not what the Consumer last heard. */
    tell(): void {
        // A Chrome's cell editor hears the mode where it changed, Point's steps among them (ADR-0390).
        this.#grid.editor.open?.slot?.review();
        // Select cells is offered where a Reference can go at the caret (ADR-0700 section 12).
        const point = this.#grid.editor.open?.dialog?.point;
        if (point !== undefined) point.disabled = this.state() === 'none';
        const told = this.#grid.options.point.onPointStateChanged;
        if (told === undefined) return;
        const state = this.state();
        if (state === this.#told) return;
        this.#told = state;
        told(state);
    }

    /** The options in force are new. Pointing taken away mid-edit: what it wrote stays, and the edit goes on as typing
     * leaves it. The Consumer hears where Point stands under them as the pass ends. */
    review(): void {
        const edit = this.#grid.editor.open;
        const { pointAt, referenceText } = this.#grid.options.point;
        if (edit?.mode === 'point' && (pointAt === undefined || referenceText === undefined)) {
            this.end();
            this.#grid.presses.setDragging(false);
            edit.mode = this.#modeAfter(edit);
        }
        this.#owed = edit !== undefined;
    }

    /** Tells where Point stands under options taken since the last pass. */
    tellOwed(): void {
        if (!this.#owed) return;
        this.#owed = false;
        this.tell();
    }

    /** Where what Point wrote stands, shown selected (ADR-0051, ADR-0058): the Reference Point is writing, or the text a
     * press outside the grid wrote, while pointing; none otherwise. A look only: the field's text is never selected. */
    span(edit: OpenEdit<Row>): PointedSpan | undefined {
        return this.continues(edit) ? { start: this.#start, length: this.#length } : undefined;
    }

    /** Point's outline (ADR-0051, ADR-0057): dashes in the Focus outline's colour. Where the text names the range it
     * points at, that range has its Reference Outline, and the dashes lie just inside its line; where it does not, or
     * where no References function is given, the dashes are Point's own look. */
    paint(colouring: ReferenceColouring): PointPaint | undefined {
        const range = this.outline?.ranges[0];
        if (range === undefined) return undefined;
        return { range, className: colouring.colourOf(range) === undefined ? 'ex-point' : 'ex-point ex-point-on-reference' };
    }

    /** The outline goes; the text written stays. Whether anything stood. */
    end(): boolean {
        const stood = this.#pointer !== undefined || this.#fromOutside || this.#written !== undefined;
        this.#pointer = undefined;
        this.#aside = false;
        this.#written = undefined;
        this.#dragging = false;
        this.#fromOutside = false;
        this.#before = undefined;
        return stood;
    }

    /** Typing ends pointing: the outline goes, and Point gives way to Overwrite, whose arrows point again wherever
     * the Consumer says a Reference can go, or to Caret in the Formula Bar, which is never in Overwrite (ADR-0051,
     * 2026-09-30; ED-29). */
    typed(edit: OpenEdit<Row>): void {
        const stood = this.end();
        if (edit.mode === 'point') edit.mode = this.#modeAfter(edit);
        // An editor of lines grows with what is typed in it (ADR-0879).
        if (stood || edit.lines) this.#grid.invalidate();
        this.tell();
    }

    // What Point gives way to when typing or a rewrite ends it: Overwrite, or Caret in the Formula Bar.
    #modeAfter(edit: OpenEdit<Row>): 'caret' | 'overwrite' {
        return edit.surface === 'bar' ? 'caret' : 'overwrite';
    }

    /** A caret moved away from what Point wrote ends pointing, as typing ends it, and the edit is in Caret: the user
     * has taken the caret into the text (ADR-0051's third round).
     * In Point that has written nothing yet, as F2 leaves it, the caret moved from where it stood ends Point so too. */
    settleCaret(edit: OpenEdit<Row>): void {
        if (this.#written === undefined) {
            if (edit.mode === 'point' && this.#text.caret(edit) !== this.#start) {
                edit.mode = 'caret';
                this.#grid.invalidate();
            }
            return;
        }
        if (this.continues(edit)) return;
        if (this.#text.of(edit) !== this.#written) {
            this.typed(edit);
            return;
        }
        this.end();
        if (edit.mode === 'point') edit.mode = 'caret';
        this.#grid.invalidate();
    }

    /** The rows its outline stands over are replaced by another set's (ADR-0331 §5): the outline goes, whether or not it
     * still stood, and what it wrote stays for the next point. */
    setAside(edit: OpenEdit<Row>): void {
        if (this.#pointer === undefined) return;
        this.#aside = this.continues(edit);
        this.#pointer = undefined;
    }

    /** The pointer's drag is over: what it pointed stays. */
    endDrag(): void {
        this.#dragging = false;
    }

    // The next Reference written goes in at `caret`, in place of nothing.
    #beginAt(caret: number): void {
        this.#start = caret;
        this.#length = 0;
    }

    // Where pointing starts: the edited cell, or, while the edit is away, the Focus of the rows shown, the first cell
    // where they have none, as Excel points from the active cell of the Sheet shown (ADR-0331 §5).
    #origin(edit: OpenEdit<Row>): CellPosition {
        if (!this.#grid.editedRow.away(edit)) return edit.cell;
        return this.#grid.kept.selection.focus ?? cellPosition(0, 0);
    }

    /**
     * A key Point may take while editing (ADR-0051): while an outline stands over unchanged text it moves or extends
     * it, the Primary Modifier's to the data edge the Consumer answers, and Shift+Home extends it to the row's first
     * column. Otherwise, in Overwrite or Point, it starts pointing from the edited cell where the Consumer says a
     * Reference can go at the caret, and End there is taken and does nothing (ADR-0058, Q53). What a press outside the
     * grid wrote has no cell here to move from: its keys are taken and move nothing. Whether the key was Point's.
     */
    key(canonical: string, edit: OpenEdit<Row>): boolean {
        const { pointAt, referenceText } = this.#grid.options.point;
        const step = pointStep(canonical);
        if (pointAt === undefined || referenceText === undefined || step === undefined) return false;
        const continues = this.continues(edit);
        if (continues && this.#fromOutside) {
            // The text stands for a cell of another instance: the Consumer that wrote it moves it there (ADR-0058).
            // Home, End, and the arrows where no Consumer hears them, are taken and move nothing, as the C# core's.
            const arrow = pointArrowOf(canonical);
            const heard = this.#grid.options.point.onPointArrowFromOutside;
            if (arrow !== undefined && heard !== undefined) heard(arrow);
            return true;
        }
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return false;
        let pointer = continues ? this.#pointer : undefined;
        if (!continues) {
            this.end();
            const caret = this.#text.caret(edit);
            // Caret's arrows are the field's.
            if (edit.mode === 'caret' || caret < 0 || !pointAt(this.#text.of(edit), caret)) return false;
            // End turns on an End Mode in Excel, which the grid does not have: it writes nothing and commits nothing.
            if (canonical === 'End') return true;
            pointer = Selection.empty.click(this.#origin(edit), extent);
            this.#beginAt(caret);
        } else if (pointer === undefined) {
            // Set aside with the rows it stood over: the arrow points afresh from among the rows shown, over what was
            // written (ADR-0331 §5).
            pointer = Selection.empty.click(this.#origin(edit), extent);
            this.#aside = false;
        }
        const { direction, move } = step;
        const edge = this.#grid.options.dataEdge;
        switch (move) {
            case 'move': this.#pointer = pointer.move(direction, extent); break;
            case 'extend': this.#pointer = pointer.extend(direction, extent); break;
            case 'edge': this.#pointer = pointer.moveToEdge(direction, extent); break;
            case 'extendToEdge': this.#pointer = pointer.extendToEdge(direction, extent); break;
            case 'dataEdge': this.#pointer = pointer.moveToEdge(direction, extent, edge); break;
            case 'extendToDataEdge': this.#pointer = pointer.extendToEdge(direction, extent, edge); break;
            default: return unreachable(move);
        }
        this.#write(edit, true);
        return true;
    }

    /**
     * A press on a cell while editing (ADR-0051): it points, at that cell, or with Shift from the outline's Focus or
     * the edited cell, where an outline stands over unchanged text or the Consumer says a Reference can go at the
     * caret. The press does not commit, and the drag it starts extends the outline. Whether it pointed.
     */
    press(event: MouseEvent, at: CellPosition): boolean {
        const edit = this.#grid.editor.open;
        const { pointAt, referenceText } = this.#grid.options.point;
        if (edit === undefined || pointAt === undefined || referenceText === undefined) return false;
        const extent = this.#grid.extent;
        const continues = this.continues(edit);
        // What a press outside the grid wrote is replaced by this cell's Reference, in the same place (ADR-0058):
        // there is no outline here to move, so Shift reaches from the edited cell.
        const from = continues ? this.#pointer : undefined;
        if (!continues) {
            this.end();
            const caret = this.#text.caret(edit);
            // A caret not known is not guessed at: the Reference would land somewhere else.
            if (caret < 0 || !pointAt(this.#text.of(edit), caret)) return false;
            this.#beginAt(caret);
        }
        // What was pointed among rows since replaced is replaced in the same place, and Shift reaches from where
        // pointing starts, as it does before anything is pointed (ADR-0331 §5).
        this.#aside = false;
        this.#pointer = event.shiftKey ? (from ?? Selection.empty.click(this.#origin(edit), extent)).extendTo(at, extent) : Selection.empty.click(at, extent);
        this.#write(edit, false);
        this.#grid.presses.setDragging(true);
        this.#dragging = true;
        return true;
    }

    /** The pointing drag moved onto `at`: the outline extends to it. */
    drag(at: CellPosition): void {
        const edit = this.#grid.editor.open;
        const pointer = this.#pointer;
        if (edit === undefined || pointer === undefined || !this.continues(edit)) return;
        const reached = pointer.extent;
        if (reached !== undefined && sameCell(reached, at)) return;
        this.#pointer = pointer.extendTo(at, this.#grid.extent);
        this.#write(edit, false);
    }

    /** The outline's handle reached `at`: the outline extends to it from its Focus, as a Selection's handle extends a
     * Selection, and the Reference written for it is written again. */
    moveHandle(edit: OpenEdit<Row>, at: CellPosition): boolean {
        const pointer = this.#pointer;
        if (pointer === undefined || !this.continues(edit)) {
            this.#grid.presses.setDragging(false);
            return false;
        }
        const next = selectionHandleMove(pointer, at, this.#grid.extent);
        if (next === undefined) return false;
        const [was, now] = [elementAt(pointer.ranges, 0), elementAt(next.ranges, 0)];
        if (sameSelectionRange(was, now)) return false;
        this.#pointer = next;
        this.#write(edit, false);
        return true;
    }

    /** F2 moves between the states (ADR-0010), and where pointing is declared between Caret and Point: from Caret it
     * points where the Consumer says a Reference can go at the caret, and from Point it moves the caret again, the
     * outline gone and its Reference left written (ADR-0051). */
    f2(edit: OpenEdit<Row>): void {
        const caret = this.#text.caret(edit);
        const points = this.canPoint(edit);
        edit.mode = edit.mode === 'point' ? 'caret' : edit.mode === 'caret' ? (points ? 'point' : 'overwrite') : 'caret';
        if (this.end()) this.#grid.invalidate();
        // Point here has written nothing: it stands at this caret until the caret moves.
        if (edit.mode === 'point') this.#beginAt(caret);
        this.tell();
    }

    /**
     * F4 while an edit is open (ADR-0051, 2026-09-29): the Consumer's rewrite of the text at the selection in the
     * surface typed in, written back and its selection placed: as a selection where the key found one or a caret
     * before the text's end, and as a caret at the selection's end where the caret stood at the text's end (the
     * seventeenth Windows run, Part C; R1 (iv) and (v); run 18a). While pointing it is the whole Reference the outline
     * wrote, so both ends of a pointed range cycle together (R1 (vi)), and pointing goes on over what it became, the
     * caret at its end. After a press outside the grid, F4 changes nothing (ADR-0058).
     */
    cycle(edit: OpenEdit<Row>, cycle: NonNullable<PointOptions['cycleReference']>): void {
        const pointing = this.continues(edit);
        if (pointing && this.#fromOutside) return;
        const text = this.#text.of(edit);
        const start = pointing ? this.#start : this.#text.caret(edit);
        let end = pointing ? this.#start + this.#length : this.#text.surface(edit)?.selectionEnd ?? start;
        if (start < 0 || start > text.length) return;
        if (end < start || end > text.length) end = start;
        const answer: unknown = cycle(text, start, end);
        if (answer === undefined) return;
        const { text: rewritten, selectionStart, selectionEnd } = checkedRewrite(answer);
        // The outline's Reference is what lies between the text before it and the text after it, both unchanged; a
        // rewrite that touched either has rewritten more than the outline's Reference, and pointing ends as typing ends it.
        const before = this.#start;
        const after = text.length - this.#start - this.#length;
        const keeps = pointing && rewritten.length >= before + after && rewritten.startsWith(text.slice(0, before))
            && rewritten.endsWith(text.slice(text.length - after));
        const selects = !keeps && (start !== end || start < text.length);
        if (keeps) {
            this.#length = rewritten.length - before - after;
            this.#written = rewritten;
        } else {
            this.end();
            if (edit.mode === 'point') edit.mode = this.#modeAfter(edit);
        }
        this.#text.write(edit, rewritten, selects ? selectionStart : selectionEnd, selectionEnd);
        // What pointing goes on over takes no list; text rewritten otherwise is asked about at its new caret.
        if (keeps) this.#grid.help.close();
        else this.#grid.help.ask(edit);
        this.tell();
        this.#grid.askReferences();
        this.#grid.invalidate();
    }

    /**
     * Writes the Consumer's Reference text for the outline in place of the one written for it before, or the first
     * time at the caret, and leaves the caret after it (ADR-0051). The edit is now in Point. Its moving end is kept on
     * screen as the Extent is (ADR-0052): the pointed cell when the outline moves, the far end when Shift extends it.
     */
    #write(edit: OpenEdit<Row>, reveal: boolean): void {
        const pointer = defined(this.#pointer, 'the outline a Reference is written for');
        const referenceText = defined(this.#grid.options.point.referenceText, 'the Reference text pointing writes');
        const range = elementAt(pointer.ranges, 0);
        const reference: unknown = referenceText(range);
        if (typeof reference !== 'string' || reference === '') {
            throw new TypeError('referenceText answered no text for a pointed range: a Reference is a non-empty string (ADR-0051).');
        }
        const [text, caret] = replaceSpan(this.#text.of(edit), this.#start, this.#length, reference);
        this.#length = reference.length;
        this.#text.write(edit, text, caret, caret, pointingWrites);
        this.#written = text;
        edit.mode = 'point';
        this.#aside = false;
        // This grid's own cell replaces whatever a press outside it wrote.
        this.#fromOutside = false;
        this.#before = undefined;
        if (reveal) this.#grid.reveals.showReached(defined(pointer.extent, 'the outline\'s moving end'), pointer.focusRange);
        this.#grid.help.close();
        this.tell();
        this.#grid.askReferences();
        this.#grid.invalidate();
    }

    /** What Point has written as it stands, for a drag that may be taken back (ADR-0480, section 6). */
    get pointed(): PointedText {
        return { outline: this.#pointer, start: this.#start, length: this.#length, written: this.#written };
    }

    /** What Point had written stands again, as a drag found it; where it had written nothing, nothing is put back. */
    putBack(was: PointedText): void {
        if (was.written !== undefined) this.#stand(was);
    }

    #stand(was: PointedText): void {
        this.#pointer = was.outline;
        this.#start = was.start;
        this.#length = was.length;
        this.#written = was.written;
    }

    /** A drag is about to write a Reference of the edit's text again (ADR-0480), `length` long, over the range it `reached`:
     * pointing goes on, over that range where the Reference is the one Point writes, its span moved otherwise. */
    referenceMoved(edit: OpenEdit<Row>, was: { readonly start: number; readonly length: number }, length: number, reached: SelectionRange, text: string): void {
        if (this.#written === undefined || !this.continues(edit)) return;
        const extent = this.#grid.extent;
        if (this.#start === was.start && this.#pointer !== undefined) {
            this.#length = length;
            this.#pointer = Selection.empty.click(cellPosition(reached.topRow, reached.leftColumn), extent)
                .extendTo(cellPosition(bottomRow(reached), rightColumn(reached)), extent);
        } else if (this.#start >= was.start + was.length) {
            this.#start += length - was.length;
        }
        this.#written = text;
    }

    /** Writes a text a press outside the grid stands for, where the last such text or the outline's Reference stands, or at
     * the caret (ADR-0058). Whether it was written. */
    writeFromOutside(text: string): boolean {
        const given: unknown = text;
        if (typeof given !== 'string' || given === '') throw new TypeError('A text written from outside is a non-empty string (ADR-0058).');
        const edit = this.#grid.editor.open;
        // A commit waiting on its verdict keeps the text that verdict judges (ADR-0380).
        if (this.#grid.destroyed || edit === undefined || this.#grid.inputOrder.answerOut || this.state() === 'none') return false;
        if (!this.continues(edit)) {
            // Nothing this Point wrote stands: the text goes in at the caret.
            this.end();
            this.#beginAt(this.#text.caret(edit));
        }
        const before: PointBefore = {
            text: this.#text.of(edit), caret: this.#text.caret(edit), mode: edit.mode, pointed: this.pointed, fromOutside: this.#fromOutside,
        };
        const [written, caret] = replaceSpan(this.#text.of(edit), this.#start, this.#length, text);
        this.#pointer = undefined;
        this.#grid.presses.setDragging(false);
        this.#length = text.length;
        this.#text.write(edit, written, caret, caret, pointingWrites);
        this.#written = written;
        this.#fromOutside = true;
        this.#before = before;
        edit.mode = 'point';
        this.#grid.help.close();
        this.tell();
        this.#grid.askReferences();
        this.#grid.invalidate();
        return true;
    }

    /** Takes such a write back, while it still stands: the edit is as it was before it. Whether it was. */
    takeBackFromOutside(): boolean {
        const edit = this.#grid.editor.open;
        const before = this.#before;
        if (this.#grid.destroyed || edit === undefined || this.#grid.inputOrder.answerOut || before === undefined || !this.#fromOutside
            || !this.continues(edit)) return false;
        this.#before = undefined;
        this.#grid.presses.setDragging(false);
        // A write is taken only where a caret stood (state), so the one before it is known.
        if (before.caret < 0) throw new Error('A text written from outside was taken where no caret stood (ADR-0058).');
        this.#text.write(edit, before.text, before.caret, before.caret, pointingWrites);
        edit.mode = before.mode;
        this.#stand(before.pointed);
        this.#fromOutside = before.fromOutside;
        // What Point wrote before stands again, and takes no list; text that was only waiting for a Reference is
        // asked about again, as it was before the press.
        if (this.continues(edit)) this.#grid.help.close();
        else this.#grid.help.ask(edit);
        this.tell();
        this.#grid.askReferences();
        this.#grid.invalidate();
        return true;
    }
}
