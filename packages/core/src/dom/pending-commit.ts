// A Pending Commit's input (ADR-0380 section 3): what the root holds while a commit's answer is out, and how a
// held input is taken again once the answer has come. Every input made meanwhile waits and is taken in the order it
// was made, against what the answer left, so typing fast or slow ends the same (spine rule 6). A clipboard event's
// data is readable only inside the event, so a held paste keeps its flavours, and a held copy or cut is done at its
// turn by the grid's asynchronous route.

import { isA } from './any-window';
import { showCaret } from './caret-shown';
import { ownStepInputs } from './edit-history';
import { isImeKey } from './ime-key';
import type { OpenEdit } from './open-edit';

/** The input events the root holds while a commit is pending. A key, a press, a drag and what follows a press, typed
 * text and a composition, and the clipboard's three commands. A move with no button down is the hover's, and passes. */
export const heldEventTypes: readonly string[] = Object.freeze([
    'keydown', 'keyup', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
    'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'copy', 'cut', 'paste',
]);

/** One input made while a commit was pending, in the order it was made. */
export type HeldInput =
    /** An event to dispatch again, and a press's offsets into its target, read as it was made (`heldEvent`). A
     * `KeyboardEvent` or another event without offsets has none. */
    | { readonly kind: 'event'; readonly event: Event; readonly offset: PressOffset | undefined }
    /** A paste: its flavours, read while the event could still be read, or none where it carried no data. */
    | { readonly kind: 'paste'; readonly flavours: { readonly text: string; readonly html: string } | undefined }
    /** A copy or a cut: done at its turn, where the keyboard is then. */
    | { readonly kind: 'copy' | 'cut' }
    /** Work of the Consumer's placed in the order, what an Escape that named such work answers, or a held row command,
     * taken at its turn (ADR-0240 section 12); `dropped` hears that a commit this turn made pending did not land, so the
     * turn is not taken again as its gesture. */
    | { readonly kind: 'turn'; readonly take: () => void; readonly dropped?: () => void };

/** Where a press was made in its target, as the browser said it while the press was being dispatched. */
export interface PressOffset {
    readonly x: number;
    readonly y: number;
}

/**
 * An event held to be dispatched again. A press keeps its offsets into its target as they were when it was made: the
 * browser works them out only when they are first read, against the layout and the target as they stand then, so read
 * at the press's turn, once the commit it waited behind had closed its editor, they placed it 13 rows below the cell it
 * was made on (the sweep of 2026-11-08, ExGrid's differential seed 2006 on the Server host).
 */
export function heldEvent(event: Event): HeldInput {
    return { kind: 'event', event, offset: isA(event, 'MouseEvent') ? { x: event.offsetX, y: event.offsetY } : undefined };
}

/** What a held event becomes. A clipboard event keeps what only it could tell, and every other event is kept to be
 * dispatched again, a press with where it was made (`heldEvent`). */
export function heldInputOf(event: Event): HeldInput {
    if (isA(event, 'ClipboardEvent') && event.type === 'paste') {
        const data = event.clipboardData;
        return { kind: 'paste', flavours: data === null ? undefined : { text: data.getData('text/plain'), html: data.getData('text/html') } };
    }
    if (event.type === 'copy' || event.type === 'cut') return { kind: event.type };
    return heldEvent(event);
}

/** Whether a keydown is the Escape that cancels a Pending Commit: the plain key, as Escape cancels an edit
 * (ADR-0380 section 3, ADR-0240 section 12). */
export function cancelsPending(event: Event): boolean {
    if (!isA(event, 'KeyboardEvent') || event.type !== 'keydown') return false;
    return event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !isImeKey(event);
}

/**
 * A held event made again, to be dispatched where it lands now. The browser's own event cannot be dispatched twice
 * as it was, so its fields are copied into a new one of the same kind. A press keeps the offset it was made at, which
 * the rows resolve it by.
 */
export function eventAgain(event: Event, offset: PressOffset | undefined): Event {
    const base = { bubbles: event.bubbles, cancelable: event.cancelable, composed: event.composed };
    let again: Event;
    if (isA(event, 'KeyboardEvent')) {
        again = new KeyboardEvent(event.type, {
            ...base, key: event.key, code: event.code, location: event.location, repeat: event.repeat,
            isComposing: event.isComposing, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey,
            metaKey: event.metaKey,
        });
        // keyCode is read where an IME's key is told apart (229, ADR-0080); the constructor cannot set it.
        Object.defineProperty(again, 'keyCode', { value: event.keyCode });
    } else if (isA(event, 'MouseEvent')) {
        again = new MouseEvent(event.type, {
            ...base, clientX: event.clientX, clientY: event.clientY, screenX: event.screenX, screenY: event.screenY,
            button: event.button, buttons: event.buttons, detail: event.detail, relatedTarget: event.relatedTarget,
            ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey,
        });
        // Where it was made in its target; with none, the browser works them out from the point, in the target it is
        // dispatched on.
        if (offset !== undefined) {
            Object.defineProperty(again, 'offsetX', { value: offset.x });
            Object.defineProperty(again, 'offsetY', { value: offset.y });
        }
    } else if (typeof CompositionEvent !== 'undefined' && isA(event, 'CompositionEvent')) {
        again = new CompositionEvent(event.type, { ...base, data: event.data });
    } else if (typeof InputEvent !== 'undefined' && isA(event, 'InputEvent')) {
        again = new InputEvent(event.type, { ...base, data: event.data, inputType: event.inputType, isComposing: event.isComposing });
    } else {
        again = new Event(event.type, base);
    }
    return again;
}

/** A text field the browser would type into: an input or a text area that takes text now, at a caret. An email or a
 * number input has no selection to type at, and is not one. */
export function typedField(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | undefined {
    if (isA(target, 'HTMLTextAreaElement')) return target.readOnly || target.disabled ? undefined : target;
    if (isA(target, 'HTMLInputElement')) {
        const takesText = ['text', 'search', 'url', 'tel', 'password'].includes(target.type);
        return takesText && !target.readOnly && !target.disabled ? target : undefined;
    }
    return undefined;
}

/** Whether a keydown is one of the clipboard's commands, whose default is the browser's copy, cut or paste event: the
 * root holds the event that follows, and so lets the key's default run. */
export function isClipboardKey(event: Event): boolean {
    if (!isA(event, 'KeyboardEvent') || event.type !== 'keydown' || event.altKey) return false;
    const primary = event.ctrlKey || event.metaKey;
    const letter = event.key.toLowerCase();
    if (primary && !event.shiftKey && (letter === 'c' || letter === 'x' || letter === 'v')) return true;
    return (primary && event.key === 'Insert') || (event.shiftKey && !primary && (event.key === 'Insert' || event.key === 'Delete'));
}

/**
 * Whether the browser's own editing reaches `field`: it edits only the element that holds the keyboard. An edit made
 * through it joins the field's own undo history as the same input typed does, run for run (consecutive characters, and
 * consecutive deletions, are undone together), and the browser sends the field's `change` itself when it is left or
 * Enter is typed there. An edit put in from script with `setRangeText` joins no history, so a Ctrl+Z taken after held
 * typing undid nothing, or what came before it, where the same keys typed one at a time undid them (the Hunt of
 * 2026-11-05, ExGrid's differential seed 1165771808 on the Server host: "7.5Bravo 2" stood where Ctrl+Z had taken
 * typing back to "7").
 */
export function editsAsTyped(field: HTMLInputElement | HTMLTextAreaElement): boolean {
    const doc = field.ownerDocument;
    const root = field.getRootNode();
    const active = root === doc ? doc.activeElement : isA(root, 'ShadowRoot') ? root.activeElement : null;
    return active === field && typeof doc.execCommand === 'function';
}


/**
 * Runs one of the browser's editing commands on `field`, which holds the keyboard, as the input of `inputType`. A paste,
 * a drop or a cut is a step of its own in the field's history, as the browser makes it, so the typing run open before it
 * is closed, and the one it opens is closed after it: a selection put elsewhere and back is what closes one. The
 * command's own `input` event names the command's type, `insertText` for a paste; where that is not `inputType`, the
 * field's listeners hear the type the input had instead, as they did when the edit was put in from script. Throws where
 * the browser refuses the command, which an editable field that holds the keyboard does not.
 */
function runCommand(field: HTMLInputElement | HTMLTextAreaElement, command: 'insertText' | 'delete' | 'forwardDelete', text: string, inputType: string): void {
    const doc = field.ownerDocument;
    const own = ownStepInputs.has(inputType);
    if (own) closeTypingRun(field);
    const commandType = command === 'insertText' ? 'insertText' : command === 'delete' ? 'deleteContentBackward' : 'deleteContentForward';
    const view = doc.defaultView;
    const renamed = commandType !== inputType && view !== null;
    // The command's input event, stopped before anything hears it, ahead of every listener on its path. Only for the
    // call below, and only that field's.
    const stop = (event: Event): void => {
        if (event.target === field) event.stopImmediatePropagation();
    };
    if (renamed) view.addEventListener('input', stop, true);
    let done: boolean;
    try {
        done = doc.execCommand(command, false, text);
    } finally {
        if (renamed) view.removeEventListener('input', stop, true);
    }
    if (!done) throw new Error(`The browser refused to ${command} in a text field that holds the keyboard.`);
    if (renamed) field.dispatchEvent(new InputEvent('input', { bubbles: true, data: text === '' ? null : text, inputType }));
    if (own) closeTypingRun(field);
}

// The browser closes the typing run open in a field when its selection is moved: put elsewhere and back, the selection
// is where it was and the next edit starts a run of its own. An empty field has nowhere else to put it, and no text a
// run could join.
function closeTypingRun(field: HTMLInputElement | HTMLTextAreaElement): void {
    const start = selectionOf(field, 'start');
    const end = selectionOf(field, 'end');
    const direction = field.selectionDirection;
    if (direction === null) throw new Error('A text field that takes text has a selection, and this one has none.');
    const elsewhere = start === 0 && end === 0 ? field.value.length : 0;
    if (elsewhere === start && elsewhere === end) return;
    field.setSelectionRange(elsewhere, elsewhere);
    field.setSelectionRange(start, end, direction);
}

/**
 * Replaces a field's selected text, as typing or pasting it would, and tells the field's listeners. Through the
 * browser's own editing where the field holds the keyboard, so the edit is in the field's undo history (editsAsTyped);
 * a field that does not hold it, which no typing could reach either, is written from script. A deletion of nothing is
 * no edit.
 */
export function typeText(field: HTMLInputElement | HTMLTextAreaElement, text: string, inputType: string): void {
    const start = selectionOf(field, 'start');
    const end = selectionOf(field, 'end');
    if (text === '' && start === end) return;
    if (editsAsTyped(field)) {
        runCommand(field, text === '' ? 'delete' : 'insertText', text, inputType);
        return;
    }
    // oxlint-disable-next-line ex-grid/no-script-edit -- the field does not hold the keyboard, so the browser's editing cannot reach it
    field.setRangeText(text, start, end, 'end');
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType }));
}

/**
 * Deletes `from`..`to`, the character before the caret (`backward`, Backspace) or after it (Delete), a word or the line,
 * as the key does. A character goes through the browser's own deletion where the field holds the keyboard, which finds
 * the character's extent itself and joins consecutive deletions into one undo step as the key does; selecting it first
 * would make each deletion a step of its own.
 */
function deleteText(field: HTMLInputElement | HTMLTextAreaElement, from: number, to: number, inputType: string, character: 'backward' | 'forward' | undefined): void {
    if (from === to) return;
    if (character !== undefined && editsAsTyped(field)) {
        runCommand(field, character === 'backward' ? 'delete' : 'forwardDelete', '', inputType);
        return;
    }
    if (selectionOf(field, 'start') !== from || selectionOf(field, 'end') !== to) field.setSelectionRange(from, to);
    typeText(field, '', inputType);
}

/**
 * What the browser does with text put in a field with no key of its own, a paste from a menu or an automation's fill,
 * done again for its `beforeinput` taken at its turn: the text is typed over the selection, or a deletion takes the
 * selection away. Any other, a drop or a spelling fix whose place only the browser knew, or a deletion with nothing
 * selected, whose extent only the browser knew, cannot be done again, and is said.
 */
export function inputDefault(field: HTMLInputElement | HTMLTextAreaElement, input: InputEvent): KeyDefault {
    const { inputType, data } = input;
    if ((inputType === 'insertText' || inputType === 'insertFromPaste') && data !== null) {
        typeText(field, data, inputType);
        return 'done';
    }
    if ((inputType === 'deleteContentBackward' || inputType === 'deleteContentForward' || inputType === 'deleteByCut')
        && selectionOf(field, 'start') !== selectionOf(field, 'end')) {
        typeText(field, '', inputType);
        return 'done';
    }
    return 'lost';
}

/** What the browser's own meaning of a key taken again came to: done, none to do, or one that cannot be done again
 * now, which is said. */
export type KeyDefault = 'done' | 'none' | 'lost';

/**
 * What the browser does with a key the page left alone in a text field, done again for a key taken at its turn: a
 * character is typed, Backspace and Delete delete, the caret keys move the caret or, with Shift, the selection, by a
 * character, a word or the line (Up and Down to a one-line field's start and end, and lost in a text area, whose lines
 * are its layout's), the primary key with A selects all, and with Z or Y undoes or redoes. A key made again
 * is the page's own, and the browser does none of these for it. `metaIsPrimary` is the platform's: Command is the
 * primary key and Option moves by a word there, Control elsewhere. `history`, where the field holds an open edit, is
 * that edit's own history, which an undo or a redo walks instead of the field's (ADR-0380 section 3's note of
 * 2026-11-07).
 */
export function keyDefault(field: HTMLInputElement | HTMLTextAreaElement, key: KeyboardEvent, metaIsPrimary: boolean, history?: (redo: boolean) => void): KeyDefault {
    const value = field.value;
    const start = selectionOf(field, 'start');
    const end = selectionOf(field, 'end');
    const backward = field.selectionDirection === 'backward';
    const anchor = backward ? end : start;
    const moving = backward ? start : end;
    const primary = metaIsPrimary ? key.metaKey : key.ctrlKey;
    const word = metaIsPrimary ? key.altKey && !key.ctrlKey && !key.metaKey : key.ctrlKey && !key.altKey && !key.metaKey;
    const line = metaIsPrimary && key.metaKey && !key.ctrlKey && !key.altKey;
    const plain = !key.ctrlKey && !key.metaKey && !key.altKey;
    // The caret, or with Shift the selection's moving end, put at `to`.
    const reach = (to: number): KeyDefault => {
        if (key.shiftKey) field.setSelectionRange(Math.min(anchor, to), Math.max(anchor, to), to < anchor ? 'backward' : 'forward');
        else field.setSelectionRange(to, to);
        showCaret(field, to);
        return 'done';
    };
    const remove = (from: number, to: number, inputType: string, character?: 'backward' | 'forward'): KeyDefault => {
        deleteText(field, from, to, inputType, character);
        return 'done';
    };
    if (primary && !key.altKey && (key.key === 'a' || key.key === 'A')) {
        field.setSelectionRange(0, value.length, 'forward');
        return 'done';
    }
    // Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y, the grid's own keys for undo and redo (grid-keys.ts); Ctrl+Shift+Y is none.
    const historyKey = key.key.toLowerCase();
    if (primary && !key.altKey && (historyKey === 'z' || (historyKey === 'y' && !key.shiftKey))) {
        // A field's own history is the browser's, reached through the one command that walks it.
        const redo = historyKey === 'y' || key.shiftKey;
        if (history !== undefined) {
            history(redo);
            return 'done';
        }
        const doc = field.ownerDocument;
        // oxlint-disable-next-line ex-grid/no-field-history -- a field that holds no edit of the grid's, a panel's or a Consumer's, keeps the browser's own history
        return typeof doc.execCommand === 'function' && doc.execCommand(redo ? 'redo' : 'undo') ? 'done' : 'lost';
    }
    switch (key.key) {
        case 'Backspace':
            if (start !== end) return remove(start, end, 'deleteContentBackward');
            if (word || line) return remove(line ? 0 : wordStart(value, start), start, 'deleteWordBackward');
            return plain || key.shiftKey ? remove(stepBack(value, start), start, 'deleteContentBackward', 'backward') : 'none';
        case 'Delete':
            if (start !== end) return remove(start, end, 'deleteContentForward');
            if (word) return remove(end, wordEnd(value, end, metaIsPrimary), 'deleteWordForward');
            return plain ? remove(end, stepOn(value, end), 'deleteContentForward', 'forward') : 'none';
        case 'ArrowLeft':
            if (line) return reach(0);
            if (word) return reach(wordStart(value, moving));
            if (!plain) return 'none';
            return reach(key.shiftKey || start === end ? stepBack(value, moving) : start);
        case 'ArrowRight':
            if (line) return reach(value.length);
            if (word) return reach(wordEnd(value, moving, metaIsPrimary));
            if (!plain) return 'none';
            return reach(key.shiftKey || start === end ? stepOn(value, moving) : end);
        case 'ArrowUp':
        case 'ArrowDown': {
            // Command with Up or Down reaches the text's start or end in any field. A one-line field has no line, nor
            // paragraph, above or below, so there Up and Down, and Option with them, reach its start or end too, as
            // Chromium does. A text area's line above lies where its layout wraps it, which the grid never reads (P4),
            // and a list's suggestions are the browser's own: there the key cannot be done again, and is said.
            const to = key.key === 'ArrowUp' ? 0 : value.length;
            if (line) return reach(to);
            if (!plain && !(metaIsPrimary && word)) return 'none';
            if (isA(field, 'HTMLTextAreaElement') || field.list !== null) return 'lost';
            return reach(to);
        }
        // In a text area, the start or the end of the line the text itself breaks: where its layout wraps one is not read.
        case 'Home':
            if (!plain && !word) return 'none';
            return reach(word ? 0 : value.slice(0, moving).lastIndexOf('\n') + 1);
        case 'End': {
            if (!plain && !word) return 'none';
            const ends = word ? -1 : value.indexOf('\n', moving);
            return reach(ends === -1 ? value.length : ends);
        }
        default: {
            // A character: Control and Alt together type one, as AltGr does, and Option alone does where Command is
            // the primary key (ADR-0010).
            const types = !key.metaKey && (key.ctrlKey === key.altKey || (metaIsPrimary && key.altKey && !key.ctrlKey));
            // A key's value is one character, or the name of a key that types none: counted in code points, so a
            // character outside the Basic Multilingual Plane counts as one.
            // oxlint-disable-next-line typescript/no-misused-spread -- code points, not graphemes: a key types one
            if (!types || [...key.key].length !== 1) return 'none';
            typeText(field, key.key, 'insertText');
            return 'done';
        }
    }
}

/**
 * What the browser does with a key the page left alone on a control that is not a text field, or that a text field
 * does not take, done again: Enter submits the form a field stands in, Enter or Space presses a button or a link,
 * Space ticks a checkbox or a radio, and Tab moves the keyboard to the next control in the tab order, or with Shift
 * the previous. A Tab with nowhere left to go in the page would leave it, which cannot be done again.
 */
export function elementDefault(target: HTMLElement, key: KeyboardEvent): KeyDefault {
    if (key.ctrlKey || key.metaKey || key.altKey) return 'none';
    if (key.key === 'Tab') return tabFrom(target, key.shiftKey);
    const presses = isA(target, 'HTMLButtonElement') || (isA(target, 'HTMLAnchorElement') && target.href !== '')
        || (isA(target, 'HTMLInputElement') && ['button', 'submit', 'reset'].includes(target.type));
    const ticks = isA(target, 'HTMLInputElement') && (target.type === 'checkbox' || target.type === 'radio');
    // Shift+Enter in a field submits its form as Enter does, and the form reads the Shift: a find step runs backward.
    if (key.key === 'Enter' && key.shiftKey && isA(target, 'HTMLInputElement') && target.form !== null && !ticks && !presses) {
        target.form.requestSubmit();
        return 'done';
    }
    if (key.shiftKey) return 'none';
    if (key.key === 'Enter') {
        if (presses) {
            target.click();
            return 'done';
        }
        if (isA(target, 'HTMLInputElement') && target.form !== null && !ticks) {
            target.form.requestSubmit();
            return 'done';
        }
        return 'none';
    }
    if (key.key === ' ' && (ticks || (presses && !isA(target, 'HTMLAnchorElement')))) {
        target.click();
        return 'done';
    }
    return 'none';
}

// The tab order of a document, as the browser walks it: positive tabindexes first, in order, then the rest as they
// stand; controls disabled, hidden or taken out of it are not in it.
function tabFrom(target: HTMLElement, back: boolean): KeyDefault {
    const tabbable = [...target.ownerDocument.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
    )].filter(element => element.tabIndex >= 0 && !('disabled' in element && element.disabled === true)
        && !(isA(element, 'HTMLInputElement') && element.type === 'hidden') && element.closest('[hidden], [inert]') === null);
    const order = [...tabbable.filter(element => element.tabIndex > 0).toSorted((a, b) => a.tabIndex - b.tabIndex),
        ...tabbable.filter(element => element.tabIndex === 0)];
    const at = order.indexOf(target);
    const next = at < 0 ? undefined : order[back ? at - 1 : at + 1];
    if (next === undefined) return 'lost';
    next.focus();
    return 'done';
}

// One character back or on from `at`, a surrogate pair counted as one.
function stepBack(value: string, at: number): number {
    if (at <= 0) return 0;
    return at >= 2 && isLowSurrogate(value.charCodeAt(at - 1)) && isHighSurrogate(value.charCodeAt(at - 2)) ? at - 2 : at - 1;
}

function stepOn(value: string, at: number): number {
    if (at >= value.length) return value.length;
    return at + 1 < value.length && isHighSurrogate(value.charCodeAt(at)) && isLowSurrogate(value.charCodeAt(at + 1)) ? at + 2 : at + 1;
}

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;
const isSpace = (character: string | undefined): boolean => character !== undefined && /\s/u.test(character);

// The start of the word before `at`: past the spaces, then past the word.
function wordStart(value: string, at: number): number {
    let i = at;
    while (i > 0 && isSpace(value[i - 1])) i--;
    while (i > 0 && !isSpace(value[i - 1])) i--;
    return i;
}

// Where a word move from `at` lands: the end of the word where Option moves, the start of the next elsewhere.
function wordEnd(value: string, at: number, toItsEnd: boolean): number {
    let i = at;
    if (toItsEnd) {
        while (i < value.length && isSpace(value[i])) i++;
        while (i < value.length && !isSpace(value[i])) i++;
    } else {
        while (i < value.length && !isSpace(value[i])) i++;
        while (i < value.length && isSpace(value[i])) i++;
    }
    return i;
}

/** Where a text field's selection starts or ends: one that takes text always has one. */
export function selectionOf(field: HTMLInputElement | HTMLTextAreaElement, edge: 'start' | 'end'): number {
    const at = edge === 'start' ? field.selectionStart : field.selectionEnd;
    if (at === null) throw new Error('A text field that takes text has a selection, and this one has none.');
    return at;
}

/** A commit whose answer is out (ADR-0380 section 3): a verdict, or the Consumer's to an intent, answered as a
 * promise. */
export interface PendingCommit<Row> {
    /** What the root's `data-ex-pending-commit` says while it stands. */
    readonly stamp: number;
    /** Handed to the answer as its signal, and aborted when the user cancels. */
    readonly controller: AbortController;
    /** The editor standing read-only with the text, or none: a paste's, or a fill's once its editor is down. */
    readonly edit: OpenEdit<Row> | undefined;
    /** The verdict's answer, before any intent was raised, or the Consumer's to one. The rows or columns handed over
     * under the latter are the commit's own doing, as they are while a handler runs (ADR-0142), so they do not take
     * its editor away. `rows` is a write waiting for the rows of its target that the Window does not hold, to ask
     * them whether their cells are Editable (ADR-0520 section 4): no intent is raised yet. */
    readonly phase: 'verdict' | 'intent' | 'work' | 'step' | 'rows';
    /** The input whose handler made the commit, taken again once it lands: its gesture keeps its meaning. */
    readonly trigger: HeldInput | undefined;
    /** The inputs made meanwhile, in the order they were made. */
    readonly held: HeldInput[];
    /** What a cancel says, and what it takes back. */
    readonly cancelled: () => void;
    /** Whether the Consumer's handler answers a cancel ({@link GridEditIntent.answersCancel}, ED-34), asked as the
     * Escape comes: an Escape then aborts the signal and the commit stays pending until the handler says whether the
     * cancel came in time. */
    readonly answersCancel?: () => boolean;
    /** Says that a cancel the handler answered came after the write was made: `landed` where it stands, false where
     * the handler refused it, which its refusal says. */
    readonly answeredBeforeCancel?: (landed: boolean) => void;
    /** An Escape aborted the signal of a handler that answers a cancel, and its answer is awaited. */
    cancelling?: true;
    /** A paste's or a fill's intent, which has no editor to say it is pending: the root says it is under way, as a paste
     * read over a circuit did (ADR-0240 section 12). */
    readonly underWay?: true;
    /** The text field that held the keyboard, read-only while the answer is out, where it is not the editor. */
    readonly stilled: HTMLInputElement | HTMLTextAreaElement | undefined;
}

/** What a commit under way says of itself as it is placed (ADR-0380 section 3). */
export type PendingDetails<Row> =
    Pick<PendingCommit<Row>, 'controller' | 'edit' | 'phase' | 'cancelled' | 'underWay' | 'answersCancel' | 'answeredBeforeCancel'>;

/**
 * The turn of work placed in the Input Order, handed to that work (ADR-0240 section 6). Work placed through it runs at
 * once, inside that turn, rather than after the inputs held behind it: the inputs made meanwhile wait behind both. It
 * is how work whose turn is held while it asks something else — an adapter's handler running in another runtime —
 * places what that handler asks for as part of it, where placing it in the order would wait for the turn it belongs
 * to.
 */
export interface GridTurn {
    /** Runs `handling` at once, inside this turn, as the grid's `inOrder` runs work in its own turn.
     * @throws Error This turn's work has ended. */
    inOrder(handling: (turn: GridTurn) => void | PromiseLike<void>): Promise<void>;
    /** Runs `handling` at once, inside this turn, cancellable by Escape as the grid's `cancellableInOrder` makes it.
     * @throws Error This turn's work has ended, or cancellable work's handling is being called. */
    cancellableInOrder(handling: (signal: AbortSignal) => void | PromiseLike<void>, cancelledTooLate: (landed: boolean) => void): Promise<boolean>;
}
