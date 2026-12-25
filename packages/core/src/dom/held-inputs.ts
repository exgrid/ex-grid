// Taking a held input again (ADR-0380 section 3). An input made while an answer was out is taken once it has come, against what it
// left: a key, typed text and the clipboard's commands go to what holds the keyboard then, a press to where it was made. An event
// made again has no default of its own, so what the browser would have done with one the page left alone is done here.

import { isA } from './any-window';
import { fieldCopyFlavours } from '../clipboard/clipboard-data';
import {
    editsAsTyped, elementDefault, eventAgain, inputDefault, keyDefault, selectionOf, typedField, typeText, type HeldInput,
} from './pending-commit';
import { HeldTextCommit } from './held-text-commit';
import { isHistoryInput } from './edit-history';
import { isImeKey } from './ime-key';
import type { GridHost } from './grid-host';
import { inInputRoot, inProductSurface } from './input-root';

/** What taking a held input again asks of the grid. */
export type HeldInputsHost<Row> = Pick<GridHost<Row>,
    'copies' | 'destroyed' | 'editor' | 'editText' | 'inputRoot' | 'keyField' | 'live' | 'metaIsPrimary' | 'pastes'
    | 'reports' | 'root'>;

/** A press let through for the drag the browser starts from it (ADR-0362): the control its default focuses, and whether
 * the focus that default made was kept from the product. */
interface LetThroughPress {
    /** What held the keyboard as it was pressed: the keys held before it are taken there, not on the control. */
    readonly from: Element | null;
    readonly control: HTMLElement | undefined;
    kept: boolean;
}

/** Whether `event` is a press the browser may start a drag from: the primary button's, on an element of the Input Root
 * marked draggable (ADR-0362). */
function startsDrag(event: Event, within: (element: Element) => boolean): boolean {
    if (!isA(event, 'MouseEvent') || event.type !== 'mousedown' || event.button !== 0) return false;
    const element = isA(event.target, 'Element') ? event.target : null;
    const draggable = element?.closest<HTMLElement>('[draggable="true"]');
    return draggable !== null && draggable !== undefined && within(draggable);
}

/** The control a press on `target` focuses by its default: the nearest focusable element around it. */
function pressedControl(target: EventTarget | null): HTMLElement | undefined {
    if (!isA(target, 'Element')) return undefined;
    const control = target.closest<HTMLElement>('input, textarea, select, button, [tabindex]');
    return control === null ? undefined : control;
}

/** The control a press let through for its drag gives the keyboard back to at its turn: the one the pressed label names,
 * as a Field List field's caption names its tick, before a focusable box around the press (ADR-0362). */
function labelledControl(target: Element): HTMLElement | undefined {
    const label = target.closest('label');
    return isA(label?.control, 'HTMLElement') ? label.control : pressedControl(target);
}

/** Takes a held input again at its turn, doing what the browser would have done with it. */
export class HeldInputs<Row> {
    readonly #grid: HeldInputsHost<Row>;
    // The field held typing changed last, whose text is committed when it is left (ADR-0210).
    readonly #typed = new HeldTextCommit();
    // Presses let through behind a pending input for the drag the browser starts from them (ADR-0362), each with the
    // control its default focuses and whether the product was kept from hearing that focus, until its turn.
    readonly #presses = new WeakMap<Event, LetThroughPress>();
    // The latest of them while its release has not come: the focus its default makes is kept from the product.
    #pressFocusing: LetThroughPress | undefined;
    // Those whose turn has not come, in their order.
    readonly #pressesWaiting: LetThroughPress[] = [];

    constructor(grid: HeldInputsHost<Row>) {
        this.#grid = grid;
    }

    /** One held input taken at its turn, and the field it typed into noted, so leaving the field commits that text as
     * the browser would have had the user typed it (ADR-0210). Text put in with no key lands on the field it was put in;
     * the rest where the keyboard is. The Keyboard Field's text and the built-in Cell Editor's are the grid's own, which
     * it hears as they are typed. False for one that cannot be taken again. */
    take(input: HeldInput): boolean {
        const holder = this.keyboardHolder();
        const put = input.kind === 'event' && input.event.type === 'beforeinput' && isA(input.event.target, 'Element') && input.event.target.isConnected
            ? input.event.target : holder;
        const edit = this.#grid.editor.open;
        const own = put === this.#grid.keyField || (edit !== undefined && edit.slot === undefined && put === this.#grid.editText.field(edit));
        const field = own ? undefined : typedField(put);
        const before = field?.value;
        // Text put into the field that holds the keyboard goes through the browser's own editing, which commits it itself.
        const byBrowser = field !== undefined && editsAsTyped(field);
        const taken = this.#takeOne(input);
        if (field !== undefined && before !== undefined && field.isConnected && field.value !== before) this.#typed.typed(field, before, byBrowser);
        return taken;
    }

    /** The grid goes, and the text held typing put in a field is committed no more. */
    giveUp(): void {
        this.#typed.retire();
    }

    // One held input, taken at its turn where it lands now. A key, typed text and the clipboard's commands go to
    // what holds the keyboard; a press to where it was made. An event made again has no default of its own, so
    // what the browser would have done with one the page left alone is done here: a field types or moves its caret,
    // a control is pressed, Tab moves on, a press focuses. False for one that cannot be taken again.
    #takeOne(input: HeldInput): boolean {
        const holder = this.keyboardHolder();
        const field = typedField(holder);
        const grids = holder === this.#grid.root || holder === this.#grid.keyField;
        switch (input.kind) {
            case 'paste': {
                const { flavours } = input;
                if (!grids) {
                    if (field !== undefined && flavours !== undefined) typeText(field, flavours.text, 'insertFromPaste');
                } else if (flavours === undefined) {
                    this.#grid.live.refuse({ kind: 'paste', reason: 'unreadable' });
                } else {
                    this.#grid.pastes.flavours(flavours.text, flavours.html);
                }
                return true;
            }
            case 'copy':
            case 'cut':
                if (field !== undefined && !grids) this.#fieldCopy(field, input.kind === 'cut');
                // The grid's copy, by the asynchronous route a menu's takes: the event that carried data is gone.
                // The grid has no cut of its own (ADR-0005).
                else if (grids && input.kind === 'copy') this.#grid.copies.command(false);
                return true;
            case 'turn':
                input.take();
                return true;
            case 'event':
                break;
        }
        const { event } = input;
        if (isA(event, 'CompositionEvent') && event.type === 'compositionend') {
            // A composition held whole is taken as its text (ADR-0380 section 3).
            if (field !== undefined && event.data !== '') typeText(field, event.data, 'insertText');
            return true;
        }
        // A key held had its default prevented, so no text followed it: text put in a field while input was held came
        // with no key, a drop, a dictation or an automation's fill, and is put in again (ADR-0380 section 3).
        if (event.type === 'beforeinput' && isA(event, 'InputEvent') && !event.isComposing && !event.inputType.includes('Composition')) {
            const target = typedField(isA(event.target, 'Element') && event.target.isConnected ? event.target : holder);
            // An undo or a redo asked by the browser's menu, in an open edit: its history's (ADR-0380 section 3's note
            // of 2026-11-07).
            const walk = target === undefined ? undefined : this.#grid.editText.historyOf(target);
            if (walk !== undefined && isHistoryInput(event.inputType)) {
                walk(event.inputType === 'historyRedo');
                return true;
            }
            return target !== undefined && inputDefault(target, event) !== 'lost';
        }
        if (event.type === 'compositionstart' || event.type === 'compositionupdate' || event.type === 'beforeinput' || event.type === 'input') {
            return true;
        }
        let again = eventAgain(event, input.offset);
        if (isA(event, 'KeyboardEvent')) {
            // A key an IME was composing carries none of its text: it cannot be typed again.
            if (event.type === 'keydown' && isImeKey(event)) return false;
            this.#typed.handOn(holder, event, () => holder.dispatchEvent(again));
            if (event.type !== 'keydown' || again.defaultPrevented) return true;
            const done = field === undefined ? 'none' : keyDefault(field, event, this.#grid.metaIsPrimary, this.#grid.editText.historyOf(field));
            return (done === 'none' ? elementDefault(holder, event) : done) !== 'lost';
        }
        // A press lands where it was made. A pass may have painted that control anew since: it lands then on what stands
        // at the same point, and on nothing where nothing of the grid's does.
        let target = event.target;
        const letThrough = this.#presses.get(event);
        if (letThrough !== undefined) {
            this.#pressesWaiting.splice(this.#pressesWaiting.indexOf(letThrough), 1);
            if (this.#pressFocusing === letThrough) this.#pressFocusing = undefined;
            // Its drag has run, and may have taken what it pressed away: the press is not made again on what stands there
            // since.
            if (!isA(target, 'Element') || !target.isConnected) return true;
        }
        if (!isA(target, 'Element') || !target.isConnected) {
            const doc = this.#grid.root.ownerDocument;
            const under = isA(event, 'MouseEvent') && typeof doc.elementFromPoint === 'function' ? doc.elementFromPoint(event.clientX, event.clientY) : null;
            target = under !== null && inInputRoot(this.#grid.inputRoot, under) ? under : null;
            // Its offsets were into what it pressed: into what stands there now, the browser works them out from the point.
            again = eventAgain(event, undefined);
        }
        if (!isA(target, 'Element')) return false;
        target.dispatchEvent(again);
        if (event.type !== 'mousedown' || again.defaultPrevented) return true;
        if (letThrough === undefined) {
            pressedControl(target)?.focus({ preventScroll: true });
            return true;
        }
        // A press let through for its drag gives the keyboard back to what it pressed, only while the keyboard is still
        // the instance's or on nothing: a click elsewhere since put it where the user wanted it. Where its default left
        // the keyboard there already, the product hears now the focus it was kept from (ADR-0362).
        const doc = this.#grid.root.ownerDocument;
        const active = doc.activeElement;
        if (active !== null && active !== doc.body && !inInputRoot(this.#grid.inputRoot, active)) return true;
        const control = labelledControl(target);
        if (control === undefined) return true;
        const told = letThrough.kept && control === active;
        control.focus({ preventScroll: true });
        if (told) control.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        return true;
    }

    /** What holds the keyboard in the grid now: what has DOM focus inside the Input Root, the grid or a surface of the
     * product's around it, or, where the keyboard has left it, what the grid would hand it to (ADR-0080). */
    keyboardHolder(): HTMLElement {
        let active = this.#grid.root.ownerDocument.activeElement;
        // A press let through for its drag moved DOM focus ahead of its turn: until that turn, the keyboard is where it
        // was pressed from, unless an answer since moved it on (ADR-0362).
        const waiting = this.#pressesWaiting[0];
        if (waiting !== undefined && active === waiting.control && waiting.from !== null && waiting.from.isConnected) active = waiting.from;
        if (isA(active, 'HTMLElement') && (this.#grid.root.contains(active) || inProductSurface(this.#grid.root, this.#grid.inputRoot, active))) return active;
        const edit = this.#grid.editor.open;
        if (edit !== undefined && edit.element.isConnected) return this.#grid.editText.field(edit) ?? edit.element;
        return this.#grid.keyField.isConnected ? this.#grid.keyField : this.#grid.root;
    }

    // A copy or a cut in a text field, taken at its turn: its selected text goes to the clipboard as the field's own
    // copy would put it, and a cut deletes it.
    #fieldCopy(field: HTMLInputElement | HTMLTextAreaElement, cut: boolean): void {
        const start = selectionOf(field, 'start');
        const end = selectionOf(field, 'end');
        if (start === end) return;
        const text = field.value.slice(start, end);
        // oxlint-disable-next-line ex-grid/no-catch -- a field's copy the browser refused is said, as the grid's own is; anything else is rethrown
        void this.#grid.reports.writeClipboard(this.#grid.root, Promise.resolve(fieldCopyFlavours(text))).then(undefined, (error: unknown) => {
            if (this.#grid.destroyed) return;
            if (typeof error === 'object' && error !== null && Reflect.get(error, 'name') === 'NotAllowedError') {
                this.#grid.live.refuse({ kind: 'copy', reason: 'clipboardUnavailable' });
                return;
            }
            throw error;
        });
        if (cut) typeText(field, '', 'deleteByCut');
    }

    /** A press the browser may drag from keeps its default, from which the browser starts the drag: a press whose default is
     * prevented starts none. The product hears it, and the focus its default made, only at its turn (ADR-0362 and its note of
     * 2026-10-26). Whether `event` is one. */
    letThrough(event: Event): boolean {
        if (!startsDrag(event, within => inInputRoot(this.#grid.inputRoot, within))) return false;
        const press: LetThroughPress = { from: this.#grid.root.ownerDocument.activeElement, control: pressedControl(event.target), kept: false };
        this.#presses.set(event, press);
        this.#pressesWaiting.push(press);
        this.#pressFocusing = press;
        return true;
    }

    /** The button is up again: the default of the press let through last has done its focusing. */
    pressReleased(): void {
        this.#pressFocusing = undefined;
    }

    /** The focus the default of a press let through for its drag gave the control it pressed, kept from the product until
     * the press's turn, behind the inputs held before it (ADR-0362's note of 2026-10-26). */
    readonly onPressFocused = (event: FocusEvent): void => {
        const press = this.#pressFocusing;
        if (press === undefined || press.control === undefined || event.target !== press.control) return;
        event.stopImmediatePropagation();
        press.kept = true;
    };

    /** A drag started: the default of the press it started from has done its focusing, and a focus an earlier answer
     * moves during the drag is the product's to hear. */
    readonly onDragStarted = (): void => {
        this.#pressFocusing = undefined;
    };
}
