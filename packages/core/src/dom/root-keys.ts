// The keys typed in the grid (ADR-0010, ADR-0012, ADR-0018), heard on its root in the capture phase, ahead of anything inside it. An Escape peels one layer;
// a key in an editor is the edit's, one in a control its own; and what is left is the grid's, answered in one order.

import { isA } from './any-window';
import { isThenable } from '../thenable';
import {
    canonicalKey, copiesWithHeaders, errorStepOf, headerGroupKeyOf, resolveKey, rowEditKeyOf, rowPanelKeyOf, type GridKeyAction,
    type KeyPress,
} from '../keys/grid-keys';
import { opensAnEdit } from './cell-editing';
import { movingKinds } from './key-moves';
import { isImeKey } from './ime-key';
import type { GridDeclaredKeyPress } from './grid-options';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';
import type { OpenPopover } from './popovers';

/** What a key typed in the grid asks of it. */
export type RootKeysHost<Row> = Pick<GridHost<Row>,
    'aims' | 'bar' | 'buttons' | 'columnDrag' | 'columnMenu' | 'commits' | 'contextMenu' | 'copies' | 'dialogs'
    | 'editor' | 'editorKeys' | 'editText' | 'entries' | 'errorStep' | 'fillHandle' | 'filterBands' | 'find'
    | 'focusKeys' | 'gate' | 'handedVersion' | 'headerControls' | 'history' | 'inputOrder' | 'invalidate' | 'kept'
    | 'keyboard' | 'keyField' | 'metaIsPrimary' | 'options' | 'panelKeyboard' | 'popovers' | 'presses' | 'referenceDrag'
    | 'root' | 'rowEdits' | 'rowPanels' | 'typing' | 'viewport' | 'works' | 'writeKeys'>;

// Whether an event is on something a popover holds.
function isInside(popover: OpenPopover, target: EventTarget | null): boolean {
    return isA(target, 'Node') && popover.element.contains(target);
}

/** The keys whose own keydown is no key of the grid's: they neither take nor end a release of Tab. */
const modifierKeys: ReadonlySet<string> = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

/** A key typed anywhere in the grid: which layer an Escape peels, whose key it is, and what the grid does with one of its own. */
export class RootKeys<Row> {
    readonly #grid: RootKeysHost<Row>;
    // Whether the grid answered the Escape now held down, whose repeats it then takes and does nothing with (DC-62).
    #escapeAnswered = false;

    constructor(grid: RootKeysHost<Row>) {
        this.#grid = grid;
    }

    /** A key pressed anywhere in the grid. What stands over it is asked first, an Escape's layer, an edit, a control in a cell; and what
     * is typed on the grid itself is the grid's. */
    readonly onKeyDown = (event: KeyboardEvent): void => {
        this.#grid.keyboard.cameByKey();
        // Mid-composition an IME owns Enter, Escape and the arrows; one it takes in the Keyboard Field is told
        // until its keyup (ADR-0080). A modifier's own keydown is no key.
        if (isImeKey(event)) {
            if (event.target === this.#grid.keyField) this.#grid.typing.tellKey();
            return;
        }
        const press: KeyPress = {
            key: event.key, ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey, meta: event.metaKey,
            metaIsPrimary: this.#grid.metaIsPrimary,
        };
        if (modifierKeys.has(event.key)) {
            this.#pressModifier(event, press);
            return;
        }
        // The page's text selection is never the grid's to copy (CP-10): a key on the root drops it before the
        // browser runs the command it is the default of, so Ctrl+C fires its copy event on the root. It leaves a caret
        // in the element that holds the keyboard, since Firefox aims the copy and the paste of a page with no
        // selection at the body, and the grid heard neither. Not from the Keyboard Field (ADR-0080), whose caret is
        // the document's selection then, and which an IME needs.
        if (this.#grid.keyboard.isOnGrid(event.target) && isA(event.target, 'Node')) {
            this.#grid.root.ownerDocument.getSelection()?.collapse(event.target, 0);
        }
        // A held Escape is one press (ADR-0012, refined with ADR-0070): the press peels its one layer, and the
        // repeats dismiss nothing more, nor end the release of Tab the press made. Otherwise a held key closed a
        // popover and then cancelled the edit under it, or released Tab and raised onLeave again and again (DC-62).
        if (!event.repeat) {
            this.#escapeAnswered = false;
        } else if (this.#isAnsweredEscape(event)) {
            this.taken(event);
            return;
        }
        if (this.#peel(event) || this.#typedInEdit(event, press) || this.#openFind(event, press) || this.#leaveControl(event, press)) return;
        // A key typed in a control inside the root is that control's: only the root and this grid's own
        // Keyboard Field are the grid's (ADR-0010, ADR-0080).
        if (this.#grid.keyboard.isOn(event.target)) this.#typedOnGrid(event, press);
    };

    // The Alt key alone is the one modifier a Consumer may declare (ADR-0100), heard where the grid holds the
    // keyboard: its root, its Keyboard Field, or an editor surface.
    #pressModifier(event: KeyboardEvent, press: KeyPress): void {
        const edit = this.#grid.editor.open;
        const held = this.#grid.keyboard.isOn(event.target) || (edit !== undefined && this.#isInEdit(edit, event.target));
        if (event.key === 'Alt' && held) this.#raiseDeclared(event, press);
    }

    // Whether an event is on a surface the edit is typed in: its field over the cell, or the Formula Bar's text (ADR-0051).
    #isInEdit(edit: OpenEdit<Row>, target: EventTarget | null): boolean {
        return this.#grid.editText.holds(edit, target) || target === this.#grid.bar.text;
    }

    // Whether a repeat is of an Escape the grid answered: one it left to the page, a control or a chord keeps its repeats too,
    // and a control of the Consumer's in a cell keeps its own whatever brought the keyboard back to it.
    #isAnsweredEscape({ key, target }: KeyboardEvent): boolean {
        const inCell = isA(target, 'Element') && target !== this.#grid.keyField && this.#grid.viewport.contains(target);
        return key === 'Escape' && this.#escapeAnswered && !inCell;
    }

    // The layer an Escape peels before anything else is asked, one a press (ADR-0012's layering). Whether it peeled one.
    #peel(event: KeyboardEvent): boolean {
        if (event.key !== 'Escape' || event.ctrlKey || event.altKey || event.metaKey) return false;
        if (!event.repeat && this.#endGesture()) {
            this.taken(event);
            return true;
        }
        // Then a popover, from inside it or from the grid (ADR-0039); the keyboard comes back to the grid.
        const popover = this.#grid.popovers.standing;
        if (popover === undefined || !(this.#grid.keyboard.isOn(event.target) || isInside(popover, event.target))
            || this.#grid.popovers.innerPopupOpen) return false;
        this.taken(event);
        this.#grid.popovers.close(true);
        return true;
    }

    // Ends the gesture or the stage under way, the innermost layers an Escape peels. Whether there was one.
    #endGesture(): boolean {
        // A grip drag is the innermost: the Reference goes back, and the edit stays (ADR-0480, section 6).
        if (this.#grid.referenceDrag.dragging && this.#grid.referenceDrag.cancel()) return true;
        // A stage of choosing a Reference is next: the edit's text and caret go back, and the edit goes on (Q21).
        if (this.#grid.editor.open?.dialog?.stage !== undefined) {
            this.#grid.dialogs.leaveStage(false);
            return true;
        }
        // Then a Fill by touch: it ends, and nothing is written (ADR-0045 Q27).
        if (this.#grid.fillHandle.preview !== undefined) {
            this.#grid.presses.setDragging(false);
            this.#grid.fillHandle.cancelPreview();
            return true;
        }
        // Then a column handle standing: it goes, and a drag of it applies nothing (ADR-0700 section 10).
        return this.#grid.columnDrag.cancelHandle();
    }

    // A key of the open edit's, typed on one of its surfaces or ahead of it, or one in the Formula Bar's text. Whether it was one.
    #typedInEdit(event: KeyboardEvent, press: KeyPress): boolean {
        const { target } = event;
        const edit = this.#grid.editor.open;
        if (edit === undefined) {
            // The bar's text with no edit open reads a cell that does not edit: Escape, Enter and Tab hand the keyboard
            // back to the grid, since the field is no tab stop to leave by (ADR-0051, ADR-0020).
            if (target !== this.#grid.bar.text || (event.key !== 'Escape' && event.key !== 'Enter' && event.key !== 'Tab')) return false;
            this.taken(event);
            this.#grid.keyboard.take();
            return true;
        }
        const ahead = target === this.#grid.keyField;
        if (!ahead && !this.#isInEdit(edit, target)) return false;
        // A declared key is the Consumer's to answer while the edit stays as it is, waiting for the keyboard too.
        if (this.#raiseDeclared(event, press)) return true;
        // A key the IME did not take, typed while the editor a composition opened still waits for the keyboard
        // in the Keyboard Field: the key it took before has been told whole, so the editor takes the keyboard
        // now, and the key is the editor's, its character typed where DOM focus now is (ADR-0080).
        if (ahead) {
            this.#grid.typing.endKey();
            this.#grid.editor.takeKeyboard();
        }
        this.#grid.editorKeys.key(event, press, edit);
        return true;
    }

    // Ctrl+F and Ctrl+H on the grid, or anywhere in a popover of its own, its fields included: the find panel
    // takes the popover's place, and the browser's own find, which sees only the painted rows, stays shut. Taken
    // on every grid, and refused where nothing can search (ADR-0055, ADR-0332 §2). Whether the key was one of them.
    #openFind(event: KeyboardEvent, press: KeyPress): boolean {
        const { target } = event;
        const popover = this.#grid.popovers.standing;
        const inPopover = popover !== undefined && isInside(popover, target);
        if (!inPopover && !this.#grid.keyboard.isOn(target) && !this.#grid.filterBands.owns(target)) return false;
        const { kind } = resolveKey(press);
        if (kind !== 'find' && kind !== 'replace') return false;
        this.taken(event);
        // A Consumer's popover holds work of the Consumer's, as Format Cells holds a draft: the find panel does
        // not take its place, and the browser's find stays shut too.
        if (!(inPopover && popover.kind === 'consumer')) this.#grid.find.open(kind === 'replace');
        return true;
    }

    // The way out of a control that holds the keyboard inside the rows: Escape from one in a cell, and Shift+F6 from anywhere in a
    // Row Panel. Whether the key was that.
    #leaveControl(event: KeyboardEvent, press: KeyPress): boolean {
        const { target } = event;
        if (!isA(target, 'Element')) return false;
        const panel = this.#grid.rowPanels.holding(target);
        // Escape from a control inside a cell, a Template Column's own, is the way out of that cell and not of
        // the grid (ADR-0020): the keyboard comes back to the grid, and an Interactive cell the pointer walked
        // away from ends too. Not from a control of a grid nested in a cell, whose own Escape it is. A held
        // Escape's repeats are the control's: the press brought the keyboard back, and they bring nothing more.
        const leaves = !event.repeat && target !== this.#grid.keyField && this.#grid.viewport.contains(target)
            && target.closest('.ex-grid') === this.#grid.root && resolveKey(press).kind === 'leave';
        // Shift+F6 in a Row Panel comes back to the grid whose panel it is, from a grid inside it too (ADR-0876 section 6).
        if (!leaves && (panel === undefined || rowPanelKeyOf(press) !== 'leave')) return false;
        this.taken(event);
        if (panel === undefined) {
            this.#grid.buttons.leaveCell();
            this.#grid.keyboard.take();
        } else {
            this.#grid.panelKeyboard.leave(panel);
        }
        return true;
    }

    // A key typed on the grid itself, asked in one order what it is for: the Interactive cell it chooses within, the Consumer who
    // declared it, the Focus cell's content, an edit, a write, a menu, a command, and last a move or the way out.
    #typedOnGrid(event: KeyboardEvent, press: KeyPress): void {
        // A key on the grid while a menu's Chrome contents still owe the opening focus, a round trip away on a
        // circuit, is the menu's, answered against the place it keeps as a key on an item is (ADR-0410 section 5).
        const popover = this.#grid.popovers.standing;
        if (popover !== undefined && (popover.kind === 'column' || popover.kind === 'context')
            && popover.items.keyOnGrid(event.key, event.shiftKey, event.ctrlKey || event.altKey || event.metaKey)) {
            this.taken(event);
            return;
        }
        if (this.#grid.keyboard.leavesByTab(press)) return;
        // A held Space engages once (ADR-0037): it fires a single action, and its repeats would fire it again on
        // the same row for as long as it is held. They are taken, so the page does not scroll by them either,
        // and dropped. Shift+Space and Ctrl+Space name whole regions, and repeat harmlessly.
        if (event.repeat && canonicalKey(press) === ' ') {
            this.taken(event);
            return;
        }
        const action = resolveKey(press);
        // Inside a cell with several actions the keyboard never left the root (ADR-0037): the arrows, Home and
        // End choose within it, clamped at both ends, never leaving it by overshoot; Space and Escape are
        // answered below; every other key leaves the cell first and keeps the meaning it has everywhere else,
        // Enter and Tab included, which is why nothing ever fires on them (ADR-0020).
        this.#grid.kept.reconcile();
        if (this.#grid.buttons.chooseByKey(action)) {
            this.taken(event);
            return;
        }
        // A declared key is the Consumer's, and resolves to nothing of the core's (ADR-0050, item 14): raised, and
        // it moves nothing.
        if (action.kind === 'none' && this.#raiseDeclared(event, press)) return;
        if (this.#engage(event, action) || this.#openEditor(event, action) || this.#write(event, action) || this.#openMenu(event, action)
            || this.#command(event, press)) return;
        if (action.kind === 'leave') {
            this.taken(event);
            this.#escape();
        } else if (movingKinds.has(action.kind)) {
            this.taken(event);
            this.#grid.focusKeys.move(action, event.key);
        }
    }

    // Space engages with the Focus cell's content (ADR-0020, ADR-0037). Aimed with a Selection an order move
    // or a replaced source has dropped since, it engages nothing, never the Focus in force the user did not
    // aim at, and an action it was aimed at is refused (ADR-0142). With nothing selected it is a first key
    // like any other, and only places the Focus (ADR-0012): it never fires or enters a cell the user has not
    // seen focused. Whether it did more than that.
    #engage(event: KeyboardEvent, action: GridKeyAction): boolean {
        if (action.kind !== 'engage') return false;
        const { dropped } = this.#grid.aims;
        if (dropped !== undefined) {
            this.taken(event);
            this.#grid.buttons.refuseDropped(dropped);
            return true;
        }
        if (this.#grid.kept.selection.isEmpty) return false;
        this.taken(event);
        this.#grid.focusKeys.engage();
        return true;
    }

    // F2 and a character the key table does not name open the Cell Editor on a cell that edits (ADR-0010):
    // the character typed onto it is not lost, since the editor opens holding it; Caret keeps the cell's
    // text. Shift+Space and Ctrl+Space are the key table's, and select. Whether the key opened one.
    #openEditor(event: KeyboardEvent, action: GridKeyAction): boolean {
        if (!this.#grid.entries.canEdit) return false;
        if (action.kind === 'none' && opensAnEdit(event.key, event.ctrlKey, event.altKey, event.metaKey, event.shiftKey)) {
            const caret = event.key === 'F2';
            if (!this.#grid.editor.tryOpen(caret ? 'caret' : 'overwrite', caret ? undefined : event.key)) return false;
            this.taken(event);
            return true;
        }
        // Backspace opens an empty Overwrite on a grid that edits (ADR-0035).
        if (action.kind !== 'clearAndEdit') return false;
        this.taken(event);
        this.#grid.editor.tryOpen('overwrite', '');
        return true;
    }

    // The keys that write, undo or do again, each on a grid that hears it. An edit left open while the keyboard went elsewhere
    // (ED-26) is answered first: none of these keys writes past it, or undoes under it. Whether the key was one.
    #write(event: KeyboardEvent, action: GridKeyAction): boolean {
        if (this.#grid.editor.open !== undefined) return false;
        const { options } = this.#grid;
        // Ctrl+Z and Ctrl+Y ask the history the grid was given (ADR-0790), or are forwarded and nothing else, while the
        // Consumer listens (ADR-0007): the history, and what the screen shows afterwards, are the Consumer's, and arrive
        // as new row instances.
        if (action.kind === 'undo' || action.kind === 'redo') {
            if (options.history !== undefined) {
                this.taken(event);
                this.#grid.history.step(options.history, action.kind);
                return true;
            }
            const heard = action.kind === 'undo' ? options.onUndo : options.onRedo;
            if (heard === undefined) return false;
            this.taken(event);
            heard();
            return true;
        }
        // Delete clears, and Ctrl+D and Ctrl+R fill (ADR-0054, ADR-0035).
        if (action.kind === 'clear' && this.#grid.gate.hasTaker(options.onClear)) {
            this.taken(event);
            this.#grid.writeKeys.clear();
            return true;
        }
        if ((action.kind === 'fillDown' || action.kind === 'fillRight') && this.#grid.gate.hasTaker(options.onPaste)) {
            this.taken(event);
            this.#grid.writeKeys.fill(action.kind === 'fillDown' ? 'down' : 'right');
            return true;
        }
        return false;
    }

    // The keys that open a menu on the Focus: the Context Menu's, and Alt+↓. Whether the key was one.
    #openMenu(event: KeyboardEvent, action: GridKeyAction): boolean {
        // The ContextMenu key and Shift+F10 open the Context Menu on the Focus, and the browser's own never
        // appears (ADR-0036, CTX-4).
        if (action.kind === 'openContextMenu') {
            this.taken(event);
            this.#grid.contextMenu.openAtFocus();
            return true;
        }
        if (action.kind !== 'openColumnMenu') return false;
        // Alt+↓ on a cell that carries a Cell Button presses it, as Excel's opens a header cell's drop-down (ADR-0734
        // section 4), in place of the column menu.
        if (this.#grid.buttons.atFocus() !== undefined) {
            this.taken(event);
            if (!this.#grid.commits.commit()) return true;
            const pressed = this.#grid.buttons.atFocus();
            if (pressed !== undefined) this.#grid.buttons.pressCellButton(pressed.pressed, pressed.resolved);
            return true;
        }
        // Then the Header Button of the Focus's column, where it carries one, as Excel's opens a PivotTable header's
        // drop-down (ADR-0911): it stands in the column menu's place.
        const place = this.#grid.headerControls.placeAtFocus();
        this.taken(event);
        if (place !== undefined) {
            if (this.#grid.commits.commit()) this.#grid.headerControls.press(place);
            return true;
        }
        // Then the Focus's column menu, where its header carries one (ADR-0039). Where it carries none, on the whole grid
        // or on that column (ADR-1030), the key does nothing, and is taken all the same: left to the browser it scrolls a
        // page of rows by (KB-28).
        this.#grid.columnMenu.openAtFocus();
        return true;
    }

    // The keys of what a grid is given or offers beside its cells. None acts past an edit left open (ED-26), whose value it would copy
    // before it is written, or whose row or Focus it would move from under it. Whether the key is one, taken or left to the page.
    #command(event: KeyboardEvent, press: KeyPress): boolean {
        if (this.#grid.editor.open !== undefined) return false;
        const { options } = this.#grid;
        // Ctrl+Shift+C copies with headers, on a grid that offers it (ADR-0005), as the Context Menu's item does: the key
        // fires no copy event, so the write takes the asynchronous route, inside the press's activation.
        if (!options.hideCopyWithHeaders && copiesWithHeaders(press)) {
            this.taken(event);
            this.#grid.copies.command(true);
            return true;
        }
        // Ctrl+Shift+Plus adds rows and Ctrl+Minus deletes them, each on a grid given its handler (ADR-0858). A held key's
        // repeats are taken, so the page does not zoom by them, and dropped: each press is one gesture.
        const rowKey = rowEditKeyOf(press);
        if ((rowKey === 'insert' && options.onInsertRows !== undefined) || (rowKey === 'delete' && options.onDeleteRows !== undefined)) {
            this.taken(event);
            if (event.repeat) return true;
            if (rowKey === 'insert') this.#grid.rowEdits.insert('above');
            else this.#grid.rowEdits.delete();
            return true;
        }
        // F8 and Shift+F8 step to the next and the previous error cell, on a grid given findError (ADR-0381).
        const errorStep = options.findError === undefined ? undefined : errorStepOf(press);
        if (errorStep !== undefined) {
            this.taken(event);
            this.#grid.errorStep.take(errorStep === 'previous');
            return true;
        }
        // F6 goes into the Row Panel open under the Focus's row (ADR-0876 section 6); with none open there the key is the
        // page's.
        if (this.#grid.rowPanels.panel !== undefined && rowPanelKeyOf(press) === 'enter') {
            if (this.#grid.panelKeyboard.enter()) this.taken(event);
            return true;
        }
        // Alt+Shift+↓ and ↑ open and close the lowest Header Group over the Focus's column that answers, on a grid
        // given onHeaderGroupToggled (ADR-0400 section 4); where none answers, the key is the page's.
        const groupKey = options.onHeaderGroupToggled === undefined ? undefined : headerGroupKeyOf(press);
        if (groupKey === undefined) return false;
        const { focus } = this.#grid.kept.selection;
        const group = focus === undefined ? undefined : options.headerLayout.toggleOver(focus.column, groupKey === 'expand');
        if (group === undefined) return true;
        this.taken(event);
        this.#grid.headerControls.toggleGroup(group.group);
        return true;
    }

    // Escape on the grid itself. The Interactive layer comes first (ADR-0037, ADR-0012's layering): Escape leaves the cell, and the
    // Focus and the keyboard stay. Then the Copy Notice: a copy under way is cancelled, and what is said of one that ended goes
    // (ADR-0980). The Copied Range is the last layer before the way out (ADR-0170): with
    // a copy outlined, Escape removes the outline and does nothing else. With nothing left to dismiss it
    // is the way out of Enter and Tab cycling: the keyboard stays and the next Tab leaves the grid.
    // An edit still open, reached by an Escape on the root rather than in the editor, is a layer too, and
    // the one the Escape cancels (ADR-0230): leaving over it would let the Consumer close a dialog on
    // text nobody committed.
    #escape(): void {
        this.#grid.kept.reconcile();
        if (this.#grid.editor.open !== undefined) this.#grid.editor.end(undefined);
        else if (this.#grid.buttons.choice() !== undefined) this.#grid.buttons.leaveCell();
        else if (this.#grid.copies.answerEscape()) return;
        else if (this.#grid.copies.outline === undefined) this.#leave();
        else this.#grid.copies.dropOutline();
    }

    // The Escape with nothing left to dismiss (ADR-0012, ADR-0070): Tab is released first, so a Consumer's handler
    // that puts the keyboard elsewhere finds the release made, and then the Consumer that listens hears it.
    #leave(): void {
        this.#grid.keyboard.releaseTab();
        this.#grid.options.onLeave?.();
    }

    /** A key the grid answers: the browser's own meaning is prevented, nothing inside hears it, and the pass
     * that paints the answer is asked for. */
    taken(event: KeyboardEvent): void {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape' && !event.repeat) this.#escapeAnswered = true;
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
    }

    /** An Escape answered ahead of its turn, which no key handler of the grid's hears: it is counted, and its repeats are its own. */
    answerEscape(): void {
        this.#escapeAnswered = true;
        this.#grid.inputOrder.count();
    }

    // Raises the key when it is declared (ADR-0050, item 14), and answers whether it was: the key then means nothing
    // more to the core, in either state, and the browser does nothing with it either. Nothing is reconciled first:
    // an open edit is left exactly as it was, and the Selection is the one the grid holds at the key.
    #raiseDeclared(event: KeyboardEvent, press: KeyPress): boolean {
        const heard = this.#grid.options.onDeclaredKey;
        const key = canonicalKey(press);
        if (heard === undefined || !this.#grid.options.declaredKeys.has(key)) return false;
        this.taken(event);
        const pressed: GridDeclaredKeyPress = Object.freeze({
            key, editOpen: this.#grid.editor.open !== undefined, selection: this.#grid.kept.selection, rowSequenceVersion: this.#grid.handedVersion(),
        });
        // An answer still out takes the key's place in the Input Order: every input made after the key is held until it
        // settles, as behind Blazor's awaited OnDeclaredKey (ADR-0240's note of 2026-10-19). A failure the handler throws
        // is thrown here, and one its promise rejects with reaches the page as that rejection, unheard.
        const answer = heard(pressed);
        if (isThenable(answer)) this.#grid.works.place(() => answer);
        return true;
    }
}
