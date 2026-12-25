// Text of several lines in a text field (ADR-0879). An `input` drops a line break the moment its value is set, and a commit
// read back from it would write the text without them: so a text with lines is edited in a `textarea`, and where a Chrome
// draws an `input` for one, the field shows the text in one line and the core keeps its breaks.

import { isA } from './any-window';

/** A text field the core reads and writes. */
export type EditorField = HTMLInputElement | HTMLTextAreaElement;

/** Whether `text` has a line break. */
export function hasLines(text: string): boolean {
    return /[\r\n]/u.test(text);
}

/** `text` with each line break written as a text field holds one. */
export function fieldLines(text: string): string {
    return text.replaceAll(/\r\n?/gu, '\n');
}

/** `text` in one line, each line break a space: as a cell that does not wrap paints it. */
export function oneLine(text: string): string {
    return text.replaceAll(/\r\n|\r|\n/gu, ' ');
}

/** Writes `text` in `field`, in one line where the field holds only one. Nothing is written where it shows it already: a
 * write moves the caret. */
export function writeField(field: EditorField, text: string): void {
    const shown = isA(field, 'HTMLInputElement') ? oneLine(text) : fieldLines(text);
    if (field.value !== shown) field.value = shown;
}

/** What `field` holds, where the text it stands for was `text`: `text` itself, lines and all, where it shows it in one
 * line and nothing has been typed since, and with what was typed in its place among the lines where something was: an
 * `input` shows each line break as a space, and what is typed before or after one leaves it a break. */
export function fieldText(field: EditorField, text: string): string {
    const shown = oneLine(text);
    const { value } = field;
    if (!isA(field, 'HTMLInputElement') || !hasLines(text)) return value;
    if (value === shown) return text;
    if (shown.length !== text.length) return value;
    const most = Math.min(shown.length, value.length);
    // What follows the caret of a field just typed in is what followed it before, then what stands before is as it was,
    // and, where a script wrote the field, whatever else ends as it did.
    const followsCaret = Math.min(most, value.length - (field.selectionEnd ?? value.length));
    let after = 0;
    while (after < followsCaret && value.at(-1 - after) === shown.at(-1 - after)) after += 1;
    let before = 0;
    while (before < most - after && value[before] === shown[before]) before += 1;
    while (after < most - before && value.at(-1 - after) === shown.at(-1 - after)) after += 1;
    return text.slice(0, before) + value.slice(before, value.length - after) + text.slice(text.length - after);
}

/** Gives `to`, which takes the place of `from` with the same text, its selection, and the keyboard where `from` held it. */
export function handOver(from: EditorField, to: EditorField): void {
    const { selectionStart, selectionEnd } = from;
    if (from.ownerDocument.activeElement === from) to.focus({ preventScroll: true });
    to.setSelectionRange(selectionStart, selectionEnd);
}

// The core's own editor, the field its edit's box is (ADR-0010): a text area where its text stands on lines (ADR-0879).
export function builtInEditor(element: HTMLElement): EditorField {
    if (!isA(element, 'HTMLInputElement') && !isA(element, 'HTMLTextAreaElement')) throw new Error('Internal: the built-in Cell Editor is an input or a text area.');
    return element;
}
