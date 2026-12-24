// Text of several lines in a text field (ADR-0879). An `input` drops a line break the moment its value is set, and a commit
// read back from it would write the text without them: so a text with lines is edited in a `textarea`, and where a Chrome
// draws an `input` for one, the field shows the text in one line and the text itself is kept while nothing is typed.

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

/** What `field` holds, where it was last written with `text`: `text` itself, lines and all, where it shows it in one line
 * and nothing has been typed since. */
export function fieldText(field: EditorField, text: string): string {
    return isA(field, 'HTMLInputElement') && hasLines(text) && field.value === oneLine(text) ? text : field.value;
}
