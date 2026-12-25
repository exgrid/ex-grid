// The Cell Editor's keys (ADR-0010). Overwrite, Caret, Point and an open completion each claim keys of their own; every other is the
// field's, but for the few the browser would scroll the grid with.

import { isA } from './any-window';
import { keyDefault } from './pending-commit';
import { editingKeysByMode } from '../keys/editing-keys';
import { canonicalKey, resolveKey, type KeyPress } from '../keys/grid-keys';
import { movingKinds } from './key-moves';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What the Cell Editor's keys asks of the grid. */
export type EditorKeysHost<Row> = Pick<GridHost<Row>,
    'commits' | 'editor' | 'editText' | 'focusKeys' | 'help' | 'invalidate' | 'live' | 'metaIsPrimary' | 'options'
    | 'point' | 'reconcileSelection' | 'rootKeys' | 'selection'>;

/** Home and End where Command is the primary key, which the browser binds to a scroll in a text field (ticket 32). */
const appleCaretKeys: ReadonlySet<string> = new Set(['Home', 'End', 'Shift+Home', 'Shift+End']);

/** A key typed in the Cell Editor: the mode's own keys are the grid's, and every other is the field's. */
export class EditorKeys<Row> {
    readonly #grid: EditorKeysHost<Row>;

    constructor(grid: EditorKeysHost<Row>) {
        this.#grid = grid;
    }

    // A key typed in the Cell Editor: the mode's own keys are the grid's, and every other is the field's
    // (ADR-0010). Escape cancels, F2 switches the mode, Ctrl+Enter fills, and the rest commit and then do what
    // they do with no edit open: Enter and Tab cycle, and Overwrite's arrows move or extend (ED-2).
    key(event: KeyboardEvent, press: KeyPress, edit: OpenEdit<Row>): void {
        const canonical = canonicalKey(press);
        // A caret the field moved since Point wrote ends pointing before the key is decided (ADR-0051).
        this.#grid.point.settleCaret(edit);
        // F4 is taken while an edit is open where the Consumer rewrites References, and only then (ADR-0051).
        if (canonical === 'F4' && this.#grid.options.point.cycleReference !== undefined) {
            this.#grid.rootKeys.taken(event);
            this.#grid.point.cycle(edit, this.#grid.options.point.cycleReference);
            return;
        }
        // Ctrl+Z and Ctrl+Y walk the edit's own history, whatever a list or Point shows (ADR-0380 section 3's note of
        // 2026-11-07). Taken here, not left for the browser to ask through beforeinput: the browser asks only while its
        // own history has a step, and after an undo of the grid's its redo has none.
        const step = resolveKey(press).kind;
        if (step === 'undo' || step === 'redo') {
            this.#grid.rootKeys.taken(event);
            this.#grid.editText.walk(edit, step === 'redo');
            return;
        }
        // Alt+↓ shows a list of choices closed by Escape again, and ↑ and ↓ step a number in Caret (ADR-0850).
        if (edit.choices !== undefined && canonical === 'Alt+ArrowDown') {
            this.#grid.rootKeys.taken(event);
            this.#grid.help.showChoices(edit, this.#grid.editText.of(edit));
            return;
        }
        if (this.#grid.help.calendarKey(edit, canonical)) {
            this.#grid.rootKeys.taken(event);
            return;
        }
        if (edit.mode === 'caret' && (canonical === 'ArrowUp' || canonical === 'ArrowDown') && this.#grid.help.stepNumber(edit, canonical === 'ArrowUp')) {
            this.#grid.rootKeys.taken(event);
            return;
        }
        // A list for another text or caret than the field's is asked again before the key is decided against it.
        if (this.#grid.help.listOpen() && this.#grid.help.moved(edit)) this.#grid.help.ask(edit);
        const listed = this.#grid.help.listOpen();
        const overPoint = listed && this.#grid.help.overPoint(edit);
        // Alt+Enter breaks the line, as in Excel; in the editing dialog, whose OK commits and whose software keyboard has
        // no Alt, Enter does (ADR-0879).
        if ((canonical === 'Alt+Enter' && (this.#grid.options.breaksLines || (edit.lines && isA(event.target, 'HTMLTextAreaElement'))))
            || (canonical === 'Enter' && edit.lines && edit.dialog !== undefined && !listed && isA(event.target, 'HTMLTextAreaElement'))) {
            this.#grid.rootKeys.taken(event);
            this.#grid.editor.breakLine(edit);
            return;
        }
        const keys = listed ? overPoint ? 'completionOverPoint' : 'completion'
            : edit.mode === 'caret' ? 'editing' : edit.mode === 'overwrite' ? 'overwrite' : this.#grid.point.fromOutside ? 'pointed' : 'point';
        if (!editingKeysByMode[keys].includes(canonical)) {
            this.#scrollingKeyInField(event, canonical);
            return;
        }
        if (listed && this.#grid.help.listKey(canonical, overPoint)) {
            this.#grid.rootKeys.taken(event);
            this.#grid.invalidate();
            return;
        }
        if (this.#grid.point.key(canonical, edit)) {
            this.#grid.rootKeys.taken(event);
            this.#grid.invalidate();
            return;
        }
        this.#grid.rootKeys.taken(event);
        switch (canonical) {
            case 'Escape':
                // The uncommitted text was the grid's, and goes with the editor (ADR-0007).
                this.#grid.editor.end(undefined);
                return;
            case 'F2':
                this.#grid.point.f2(edit);
                // The key's one effect is the mode, which nothing on screen but the field's look says: the live region
                // says it, once per press (ADR-0580).
                this.#grid.live.sayMode(edit.mode);
                this.#grid.invalidate();
                return;
            case 'Control+Enter':
                this.#grid.commits.fill(edit);
                return;
            case 'Control+f':
            case 'Control+F':
            case 'Control+h':
            case 'Control+H':
                // Find and Replace are disabled while a cell is being edited (ADR-0055, ADR-0332 §2), and the
                // browser's own would search only the painted rows.
                return;
            default:
                this.#commitAndKey(press);
        }
    }

    // A key left to an editor surface that the browser would scroll the grid with is answered here (ADR-0010's note
    // of 2026-09-30, ticket 32): scrolled away, the edited cell left the painted rows. PageUp and PageDown, which move
    // no caret in a one-line field, do nothing on every platform, and Home and End, bound to a scroll where Command is
    // the primary key, place the caret or, with Shift, extend the selection as they do elsewhere. The keys the core
    // claims, Home and End in Overwrite and Point, stay the core's.
    #scrollingKeyInField(event: KeyboardEvent, canonical: string): void {
        if (canonical === 'PageUp' || canonical === 'PageDown') {
            this.#grid.rootKeys.taken(event);
            return;
        }
        const field = event.target;
        if (this.#grid.metaIsPrimary && appleCaretKeys.has(canonical) && (isA(field, 'HTMLInputElement') || isA(field, 'HTMLTextAreaElement'))) {
            this.#grid.rootKeys.taken(event);
            keyDefault(field, event, true);
        }
    }

    // Commits, and then does what the key does with no edit open (ADR-0010, ED-2). A held commit keeps the
    // key no meaning of its own (ADR-0034); a commit that left no Selection, its handler having moved the
    // order, moves nothing and places nothing from the first cell on screen (ADR-0011).
    #commitAndKey(press: KeyPress): void {
        if (!this.#grid.commits.commit()) return;
        this.#grid.reconcileSelection();
        if (this.#grid.selection.isEmpty) return;
        const action = resolveKey(press);
        if (movingKinds.has(action.kind)) this.#grid.focusKeys.move(action, press.key);
    }
}
