// Committing an edit (ADR-0007, ADR-0034, ADR-0142, ADR-0380). A commit leaves the grid as an intent and nothing else: the entry is read, the column
// is asked its verdict, the Consumer hears the intent, and each may answer later, the commit pending meanwhile. What is refused holds the
// editor with its typing.

import { pasteShape, planPaste } from '../clipboard/clipboard-rules';
import { commitAlreadyLandedId, commitCancelledId } from '../chrome/refusal-words';
import { GridPasteIntent } from '../clipboard/paste-intent';
import { textFor } from '../cells/display-text';
import { checkedVerdict, GridEditIntent, type EditVerdict } from '../cells/edit-intent';
import type { PendingCommit } from './pending-commit';
import { defined, itemAt } from '../must';
import { isThenable } from '../thenable';
import type { CellPosition } from '../selection/cell';
import { fromCorners } from '../selection/range';
import { Selection } from '../selection/selection';
import type { ResolvedColumn } from './grid-column';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What committing an edit asks of the grid. */
export type EditCommitsHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'editedRow' | 'editor' | 'editText' | 'entries' | 'extent' | 'gate' | 'handedVersion' | 'help'
    | 'inHand' | 'inputOrder' | 'invalidate' | 'kept' | 'labelOf' | 'live' | 'options' | 'sequence' | 'source'
    | 'userWrites' | 'writeKeys'>;

/** Commits an open edit: into its cell, or over the Selection as Ctrl+Enter's fill. */
export class EditCommits<Row> {
    readonly #grid: EditCommitsHost<Row>;

    constructor(grid: EditCommitsHost<Row>) {
        this.#grid = grid;
    }

    /**
     * A commit leaves the grid as an Edit Intent and nothing else (ADR-0007): the painted value does not change
     * until the source hands over a new row instance. True once no edit stands; false when a Reject or a
     * refusal held the editor, or a Discard ended the edit (ADR-0774), whose gesture then keeps no meaning of its own (ADR-0034), and false while the
     * commit is pending (ADR-0380): its gesture is taken again once it lands. `retake` is false for a commit made
     * by the Consumer's own call, whose caller is told and has no gesture to take again. `judged` is a verdict
     * answered later, with the signal it was handed: the commit is taken again against the rows as they stand
     * then, and the verdict is not asked again.
     */
    commit(retake = true, judged?: { readonly verdict: EditVerdict; readonly controller: AbortController }): boolean {
        // One commit at a time (ADR-0142): nothing is committed, nor placed after it, while another is pending. Work of
        // the Consumer's out is no commit: with no edit open there is nothing to commit, and a command it calls as it
        // lands is taken (ADR-0240 section 6).
        const { pending } = this.#grid.inputOrder;
        if (pending !== undefined && (pending.phase === 'verdict' || pending.phase === 'intent' || this.#grid.editor.open !== undefined)) return false;
        const edit = this.#grid.editor.open;
        if (edit === undefined) return true;
        // Made on the newest rows the source holds: one that gathers live changes puts them out now
        // (ADR-0142 D5). What they did to the edit is answered here, by the row the commit goes to.
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        if (this.#grid.editor.open !== edit) return true;
        const column = itemAt(this.#grid.options.columns, edit.cell.column);
        const name = column.column.name;
        const landing = this.#grid.editedRow.landingOf(edit);
        if (landing.kind === 'discard') {
            this.#grid.editor.end(landing.reason);
            return true;
        }
        if (landing.kind === 'refused') {
            this.#grid.editor.hold(edit, undefined);
            this.#grid.options.onRefused?.({ kind: 'commit', reason: landing.reason, cell: edit.cell, column: name });
            return false;
        }
        // Asked again, not assumed from when the editor opened: a Consumer may revoke the declaration
        // mid-edit, and `editable` means a write may land here (ADR-0035).
        const heard = this.#grid.options.onEdit;
        if (!column.editable || heard === undefined) {
            this.#grid.editor.end('columnNoLongerEditable');
            return true;
        }
        const { row } = landing;
        // The row is asked again too, as it stands where the commit lands: another version of it may have come
        // in under the editor, and one that answers no takes no write (ADR-0520 section 2).
        if (column.editableOf !== undefined && !column.editableOf(row)) {
            this.#grid.editor.end('cellNoLongerEditable');
            return true;
        }
        // The choice the list marks is what is written, and choices still on their way are waited for (ADR-0850).
        if (!this.#grid.help.settleChoice(edit, retake, () => this.#grid.editor.open === edit && this.commit(retake, judged))) return false;
        // The calendar has said its day, and a reason the commit is held for stands where it stood (ADR-0851).
        if (edit.calendar !== undefined) {
            edit.calendar.open = false;
            edit.calendar.choosing = undefined;
        }
        const text = this.#grid.editText.committed(edit);
        const entry = this.#grid.entries.entryReading(edit, column, text);
        if (entry?.kind === 'refused') {
            this.#grid.editor.hold(edit, entry.message);
            return false;
        }
        const controller = judged?.controller ?? new AbortController();
        // The Consumer's judgement, at the one moment a veto is still possible (ADR-0034), now or later (ADR-0380).
        const verdict = judged?.verdict ?? this.verdictOf(column, row, text, controller,
            { edit, cancelled: () => { this.cancelled(edit, name); } }, retake,
            answered => this.#grid.editor.open === edit && this.commit(retake, { verdict: answered, controller }));
        if (verdict === undefined) return false;
        if (verdict.kind === 'reject') {
            this.#grid.editor.hold(edit, verdict.message);
            return false;
        }
        // Dropped on the user's word to the Consumer, as Escape drops it: the gesture keeps no meaning (ADR-0774).
        if (verdict.kind === 'discard') {
            this.#grid.editor.end(undefined);
            return false;
        }
        // The commit lands over whatever the cell paints now, and the intent says what the user saw of it
        // (ADR-0142). A flag raises the intent unchanged: the mark comes back through what the cell shows.
        this.#grid.writeKeys.supersede();
        // Away, the cell is not painted: what it holds is read from the edit's own row as the grid last held it, so a
        // change made to that row is told as any other is (LV-11), and no cell shown is the user's write (ADR-0331 §5).
        // A row the Consumer replaced with another instance while away is not seen: the grid holds no Window of it.
        const away = this.#grid.editedRow.away(edit);
        const replaced = away ? textFor(column.column, column.column.value(row)) : this.#grid.entries.paintedTextAt(landing.cell);
        const intent = new GridEditIntent(row, name, text, edit.seenText, replaced, controller.signal, entry?.value);
        // The user's own write (D1), noted before the Consumer hears it, and taken back if refused.
        const written = this.#grid.userWrites.note(away ? [] : [fromCorners(landing.cell, landing.cell)]);
        const answer = this.#grid.gate.hear(() => heard(intent), failed => { this.#grid.gate.answered(intent, written, failed); });
        if (answer !== undefined) {
            this.#grid.inputOrder.pend(answer, {
                controller, edit, phase: 'intent',
                cancelled: () => {
                    this.#grid.gate.answered(intent, written, true);
                    this.cancelled(edit, name);
                },
                answersCancel: () => intent.answeringCancel,
                answeredBeforeCancel: landed => { if (landed && !intent.refused) this.#grid.live.sayRefusal(this.#grid.labelOf(commitAlreadyLandedId)); },
            }, retake, () => {
                this.#grid.gate.answered(intent, written, false);
                return this.#landed(edit, intent, landing.cell);
            }, () => { this.#grid.gate.answered(intent, written, true); });
            return false;
        }
        return this.#landed(edit, intent, landing.cell);
    }

    /** A column's verdict on `text` for `row` (ADR-0034), or none yet: answered with a promise, the commit is pending,
     * and `again` takes it up with the verdict once it comes, against the rows as they stand then (ADR-0380). */
    verdictOf(column: ResolvedColumn<Row>, row: Row, text: string, controller: AbortController,
        pending: Pick<PendingCommit<Row>, 'edit' | 'cancelled'>, retake: boolean, again: (verdict: EditVerdict) => boolean): EditVerdict | undefined {
        const { validate, name } = column.column;
        const given: unknown = validate === undefined ? { kind: 'accept' } : validate(row, text, controller.signal);
        if (!isThenable(given)) return checkedVerdict(given, name);
        this.#grid.inputOrder.pend(given, { ...pending, controller, phase: 'verdict' }, retake, answer => again(checkedVerdict(answer, name)));
        return undefined;
    }

    // An intent answered and not refused ends the edit as committed; refused, it holds the editor. A source or
    // columns the Consumer handed over while it answered are the commit's own doing: accepted, the edit ends as
    // committed; refused, the editor cannot stand over rows or columns the grid no longer shows, and the edit is
    // discarded with the reason (ADR-0142). Neither raises a notice: its cell would name a position among rows or
    // columns the grid no longer shows. Nor does a commit away whose answer did not hand its own rows back, for the
    // same reason (ADR-0331 §5).
    #landed(edit: OpenEdit<Row>, intent: GridEditIntent<Row>, cell: CellPosition): boolean {
        const outlived = this.#grid.editedRow.outlivedBy(edit);
        const refusal = intent.refusalMessage;
        const amongItsRows = !this.#grid.editedRow.away(edit) || this.#grid.kept.rowSetAhead === edit.set;
        if (refusal === undefined || outlived !== undefined) {
            this.#grid.editor.end(refusal === undefined ? undefined : outlived);
            if (refusal === undefined && outlived === undefined && amongItsRows) {
                this.#raiseOverwriteNotice(cell, intent.column, intent.seenText, intent.replacedText);
            }
            return true;
        }
        this.#grid.editor.hold(edit, refusal);
        return false;
    }

    /** A commit the user cancelled while its answer was out (ADR-0380 section 3): the editor stays with the text, and
     * the cancel is said aloud and raised, as a refused commit is. */
    cancelled(edit: OpenEdit<Row>, column: string): void {
        if (this.#grid.editor.open === edit) this.#grid.editor.hold(edit, undefined);
        this.#grid.live.sayRefusal(this.#grid.labelOf(commitCancelledId));
        this.#grid.options.onRefused?.({ kind: 'commit', reason: 'cancelled', cell: edit.cell, column });
    }

    /** A click on a row command, answered: the stamp counts it, and an open edit is committed first, as any click away
     * does. False where a Reject, a refusal or an answer still out holds the edit, and the click keeps no meaning of its
     * own, or waits for that answer. */
    forRowCommand(): boolean {
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        return this.commit();
    }

    // The Overwrite Notice a landed commit owes (ADR-0142, LV-11): exactly when what the user saw and what
    // the commit replaced differ.
    #raiseOverwriteNotice(cell: CellPosition, column: string, seenText: string, replacedText: string): void {
        if (seenText === replacedText || this.#grid.destroyed) return;
        this.#grid.options.onOverwriteNotice?.({ cell, column, seenText, replacedText });
    }

    /** Ctrl+Enter fills the Selection with the editor's text (ADR-0007, ADR-0035): one paste intent carrying
     * every cell, judged by the paste's gate over the whole Selection, not the one cell the editor opened on.
     * A refusal judges the operation and never the text, so the editor stays with the typing in it. `judged` is a
     * verdict answered later (ADR-0380): the gate is passed again, and the verdict not asked again.
     * `asked` says the target's rows have answered for their cells (ADR-0520): they are not asked again. */
    fill(edit: OpenEdit<Row>, judged?: { readonly verdict: EditVerdict; readonly controller: AbortController }, asked = false): void {
        if (this.#grid.inputOrder.answerOut) return;
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        if (this.#grid.editor.open !== edit) return;
        // A fill is positional: once the order has moved since the editor opened, the Selection it was aimed
        // with no longer names those rows (ADR-0142; ADR-0011's note of 2026-10-07). Away among another set's rows,
        // the Selection names that set's rows, never the edit's, whatever version they are shown under (ADR-0331 §5).
        if (this.#grid.editedRow.away(edit) || this.#grid.sequence() !== edit.sequence) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        const heard = this.#grid.options.onPaste;
        const columns = this.#grid.options.columns;
        const selection = this.#grid.kept.selection.isEmpty ? Selection.empty.click(edit.cell, this.#grid.extent) : this.#grid.kept.selection;
        const decision = planPaste(selection, pasteShape(1, 1),
            column => heard !== undefined && column >= 0 && column < columns.length && itemAt(columns, column).editable);
        if (decision.refused) {
            this.#grid.live.refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const column = itemAt(columns, edit.cell.column);
        const name = column.column.name;
        // The cells the fill would write are asked by their rows before the value is judged: a Refusal judges the
        // operation, and leaves the editor with its typing as the column's does (ADR-0035, ADR-0520). Rows beyond
        // the Window are read first, and the gate is passed again once they are in.
        if (!asked) {
            this.#grid.gate.askRows(decision.plan.targets, edit, () => {
                if (this.#grid.editor.open === edit) this.fill(edit, judged, true);
            }, () => { this.cancelled(edit, name); });
            return;
        }
        if (!this.#grid.help.settleChoice(edit, false, () => {
            if (this.#grid.editor.open === edit) this.fill(edit, judged, true);
            return false;
        })) return;
        const text = this.#grid.editText.committed(edit);
        // Read by the column the text was typed in, as the verdict is asked of it (ADR-0850): the other cells are the
        // Consumer's to read.
        const entry = this.#grid.entries.entryReading(edit, column, text);
        if (entry?.kind === 'refused') {
            this.#grid.editor.hold(edit, entry.message);
            return;
        }
        // The verdict judges the value, once, against the row the editor opened on, as the Window holds it now
        // or, gone from it, as it opened: a fill's targets may lie outside the Window, with no row to pass for
        // most of them (ADR-0034's fill carve-out), and a fill is never left unjudged. The other rows are the
        // Consumer's to judge in onPaste (ADR-0380 section 4).
        const controller = judged?.controller ?? new AbortController();
        const held = this.#grid.inHand.heldAt(edit.cell.row);
        const verdict = judged?.verdict ?? this.verdictOf(column, held === undefined ? edit.openedOn : held.row, text, controller,
            { edit, cancelled: () => { this.cancelled(edit, name); } }, false, answered => {
                if (this.#grid.editor.open === edit) this.fill(edit, { verdict: answered, controller }, true);
                return false;
            });
        if (verdict === undefined) return;
        if (verdict.kind === 'reject') {
            this.#grid.editor.hold(edit, verdict.message);
            return;
        }
        if (verdict.kind === 'discard') {
            this.#grid.editor.end(undefined);
            return;
        }
        this.#grid.writeKeys.supersede();
        const intent = new GridPasteIntent(decision.plan, [[text]], [['shownText']], this.#grid.handedVersion(), undefined, controller.signal, edit.cell);
        // The fill lands over its target as entered (ADR-0142, LV-13). The edited cell lay under the editor: a
        // change there is told once the fill lands (LV-11).
        const seen = edit.seenText;
        const replaced = this.#grid.entries.paintedTextAt(edit.cell);
        const written = this.#grid.userWrites.note(decision.plan.targets);
        // The editor is down before the Consumer hears the fill, so whatever it hands over meanwhile discards
        // nothing: it is the fill's own doing (ADR-0142), and no notice follows another source or other columns.
        let answer: PromiseLike<unknown> | undefined;
        this.#grid.editor.end(undefined, () => {
            answer = this.#grid.gate.hear(() => defined(heard, 'the paste\'s listener')(intent), failed => { this.#grid.gate.answered(intent, written, failed); });
        });
        const landed = (): void => {
            if (this.#grid.editedRow.outlivedBy(edit) === undefined && !intent.refused) this.#raiseOverwriteNotice(edit.cell, name, seen, replaced);
        };
        if (answer === undefined) landed();
        else this.#grid.gate.pend(answer, intent, controller, written, landed);
    }

    /** The keyboard came to a field of the grid's own beside the rows, such as the Name Box or the Search Box: an edit standing
     * is committed in place, as Excel's is; one a Reject or a refusal holds takes the keyboard back to where it was typed
     * (ADR-0051, ADR-0034). */
    fieldFocused(): void {
        const edit = this.#grid.editor.open;
        // A commit pending lands in place too, the keyboard left where the user put it (ADR-0380).
        if (edit === undefined || this.commit(false) || this.#grid.inputOrder.pending?.edit === edit) return;
        const surface = this.#grid.editor.surfaceOf(edit);
        if (surface.isConnected) surface.focus({ preventScroll: true });
    }
}
