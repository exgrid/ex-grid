// Where the keyboard is (ADR-0010, ADR-0012, ADR-0070, ADR-0080, ADR-0610). With no edit open the grid holds it on its Keyboard Field, or on the grid element
// where nothing edits; a focus that lands on the root or the scroller is passed on there. It is given to nobody, and taken back by nobody, once the
// user has moved it out of the grid, and Escape with nothing left to dismiss lets the next Tab take it out.

import { isA } from './any-window';
import { canonicalKey, type KeyPress } from '../keys/grid-keys';
import type { GridHost } from './grid-host';
import { keyboardTargetIn } from './keyboard-target';

/** What the keyboard's place asks of the grid. */
export type KeyboardPlaceHost<Row> = Pick<GridHost<Row>,
    'bar' | 'destroyed' | 'editor' | 'filterBands' | 'keyField' | 'root' | 'scroller' | 'table' | 'typing'>;

/** Where the keyboard is, how it came there, and who it may be given to. */
export class KeyboardPlace<Row> {
    readonly #grid: KeyboardPlaceHost<Row>;
    // Whether the keyboard last came to the grid by a press, which a text field's :focus-visible cannot tell
    // (KB-12, ADR-0080).
    #byPress = false;
    // Escape with nothing to dismiss releases Tab: the next Tab is the browser's (ADR-0012).
    #tabReleased = false;

    constructor(grid: KeyboardPlaceHost<Row>) {
        this.#grid = grid;
    }

    /** The next Tab is the browser's, and takes the keyboard out of the grid (ADR-0012). */
    releaseTab(): void {
        this.#tabReleased = true;
    }

    /** Whether a key is a released Tab, which is the browser's. Any other key ends the release (ADR-0012). */
    leavesByTab(press: KeyPress): boolean {
        if (!this.#tabReleased) return false;
        this.#tabReleased = false;
        const key = canonicalKey(press);
        return key === 'Tab' || key === 'Shift+Tab';
    }

    /** The keyboard comes by a key from here on, which the root's ring says (KB-12, ADR-0080). */
    cameByKey(): void {
        this.#byPress = false;
    }

    /** The keyboard comes by the pointer from here on (KB-12). */
    cameByPress(): void {
        this.#byPress = true;
    }

    /** Tab is the grid's again: the user has come back to it (ADR-0012). */
    keepTab(): void {
        this.#tabReleased = false;
    }

    /** The keyboard goes to the field an open edit is typed in, else to where the grid takes keys (ADR-0080). */
    focus(): void {
        const edit = this.#grid.editor.open;
        if (edit === undefined) {
            this.take();
            return;
        }
        const surface = this.#grid.editor.surfaceOf(edit);
        if (surface.isConnected) surface.focus({ preventScroll: true });
    }

    /** The keyboard comes back from what held it over the grid, while it is still this grid's, or on the frame it comes back `from`
     * (ADR-0021, ADR-0050 item 16). */
    comeBack(from: Element | undefined): void {
        const active = this.#grid.root.ownerDocument.activeElement;
        const fromFrame = from !== undefined && active !== null && from.contains(active);
        if (!fromFrame && (!this.isHere() || this.#onOwnField())) return;
        this.focus();
    }

    /** The keyboard goes on to a control of the Consumer's, while it is still this grid's (ADR-0070). One taken away since has nothing
     * to hand it to. */
    handTo(control: HTMLElement, preventScroll: boolean): void {
        if (!control.isConnected) return;
        const { target, field } = keyboardTargetIn(control, 'handKeyboardTo');
        if (!this.#grid.destroyed && (!this.isHere() || this.#onOwnField())) return;
        target.focus({ preventScroll });
        field?.select();
    }

    // DOM focus on the Formula Bar's text, the Name Box or the Search Box, the fields of the grid's own beside the rows that hold
    // the keyboard while the user types in them: a hand-back leaves it there (ADR-0021, widened 2026-09-28).
    #onOwnField(): boolean {
        const active = this.#grid.root.ownerDocument.activeElement;
        return active !== null && (active === this.#grid.bar.text || active === this.#grid.bar.nameBox || this.#grid.filterBands.owns(active));
    }

    /** DOM focus leaving the grid ends a release of Tab, as the C# core's key gate does (ADR-0080). The
     * Keyboard Field left takes the root's ring with it, and the keyboard back in from outside is the
     * keyboard's, whatever pressed last. An edit left for another control stands (ED-26). */
    readonly onLeft = (event: FocusEvent): void => {
        const next = event.relatedTarget;
        if (event.target === this.#grid.keyField) {
            this.#grid.typing.settle();
            this.#markVisible(false);
            if (isA(next, 'Element')) this.#grid.typing.letCaretGo();
        }
        // A key the IME took that is still being told ends here: its keyup, if it comes, is told wherever the
        // keyboard went, and none of it can start a composition here (ADR-0080). The editor's request that
        // waited for it is judged where the keyboard is going, since DOM focus is on nothing meanwhile.
        if (this.#grid.typing.endKey()) this.#grid.editor.focus(isA(next, 'Element') ? next : undefined);
        if (!isA(next, 'Node') || !this.#grid.root.contains(next)) {
            this.#tabReleased = false;
            this.#byPress = false;
        }
    };

    /** Focus that lands on the root, on the grid element of a grid that edits, or on the scroller by a press on the rows,
     * is passed on at once to what holds the keyboard here: an open edit's editor, or the Keyboard Field where the grid has one
     * (ADR-0080). The keys and aria-activedescendant are never the scroller's (ADR-0033). */
    readonly onFocused = (event: FocusEvent): void => {
        const target = event.target;
        const edit = this.#grid.editor.open;
        if (edit !== undefined && (this.isOnGrid(target) || target === this.#grid.scroller || target === this.#grid.keyField)) {
            // Back into a grid whose edit stands, the keyboard is the edit's (ED-26), on the surface it was typed on.
            this.focus();
            return;
        }
        // The grid element holds the keyboard itself where the grid has no Keyboard Field (ADR-0610).
        if (target === this.#grid.root || target === this.#grid.scroller || (target === this.#grid.table && this.#grid.keyField.isConnected)) {
            this.take();
        } else if (target === this.#grid.keyField) {
            this.#markVisible(!this.#byPress);
        }
    };

    /** The root's keyup: a key the IME took in the Keyboard Field has been told whole, since everything it owed
     * the page came before it, so the editor's request that waited for it is granted (ADR-0080). */
    readonly onKeyUp = (): void => {
        if (this.#grid.typing.endKey()) this.#grid.editor.focus();
    };

    // The root's ring while its Keyboard Field holds a keyboard that did not come of a press: a text field
    // matches :focus-visible on every focus, so it cannot say how the keyboard arrived (KB-12, ADR-0080).
    #markVisible(on: boolean): void {
        this.#grid.root.toggleAttribute('data-ex-focus-visible', on);
    }

    /** An event on the grid element, or on the root, which is focusable so that focus handed to it, by a script or a
     * test's driver, comes to the grid: the root hands it on as it arrives, and an event dispatched on it is the grid's
     * as it was while the root was the tab stop (ADR-0610). */
    isOnGrid(target: EventTarget | null): boolean {
        return target === this.#grid.table || target === this.#grid.root;
    }

    /** Whether an event is on what holds the keyboard with no edit open: the grid's own, never a control's inside it. */
    isOn(target: EventTarget | null): boolean {
        return this.isOnGrid(target) || target === this.#grid.keyField;
    }

    /** Puts the keyboard where the grid holds it with no edit open: its Keyboard Field where it has one, its
     * grid element otherwise (ADR-0080, ADR-0610). */
    take(): void {
        const field = this.#grid.keyField;
        if (field.isConnected) field.focus({ preventScroll: true });
        else this.#grid.table.focus({ preventScroll: true });
    }

    /** A Chrome slot's control takes the keyboard (ADR-0204, ADR-0390). A focus the grid owes, the one a menu's
     * opening asked for, is taken wherever DOM focus stands, as the built-in menu takes it: a press on a ▾ never moves
     * the keyboard itself (ADR-0039). Any other only while the keyboard is still this grid's, so a grid or a field
     * of the page's the user has moved to keeps it. */
    giveToChrome(control: HTMLElement, preventScroll: boolean, owed: boolean): void {
        if (!control.isConnected) return;
        // A focus the grid asked for is the grid's to give wherever its contents stand, a Wrapper's popover outside the
        // root included; but not once the user took the keyboard to another grid meanwhile (ADR-0204, SRV-5).
        if (owed ? this.#isInAnotherGrid() : !this.isHere()) return;
        keyboardTargetIn(control, 'takeFocus').target.focus({ preventScroll });
    }

    // DOM focus in a grid that is not this one: another on the page, or one nested in this root.
    #isInAnotherGrid(): boolean {
        const grid = this.#grid.root.ownerDocument.activeElement?.closest('.ex-grid');
        return grid !== null && grid !== undefined && grid !== this.#grid.root;
    }

    /** DOM focus inside this root and not in a grid nested in it, or on nothing; or, while the keyboard is
     * moving, where it is going. */
    isHere(toward?: Element): boolean {
        const active = toward ?? this.#grid.root.ownerDocument.activeElement;
        const doc = this.#grid.root.ownerDocument;
        return active === null || active === doc.body || active === doc.documentElement
            || (this.#grid.root.contains(active) && active.closest('.ex-grid') === this.#grid.root);
    }
}
