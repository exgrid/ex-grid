// @vitest-environment happy-dom
// Layer 2 (tickets 32 and 75): the offset a field is given to show the caret at its text's end. What the browser makes
// of it is layer 3's; what WebKit cannot be given is known, and held here.
import { describe, expect, it } from 'vitest';
import { showCaret } from '../src/dom/caret-shown';

/** The largest scroll offset WebKit reads as itself: one over a 32-bit integer is read as 0 (measured in 26.4 and 27.2). */
const largestInWebKit = 2 ** 31 - 1;

function fieldOf(value: string): HTMLInputElement {
    const field = document.createElement('input');
    field.value = value;
    return field;
}

describe('showCaret', () => {
    it('ticket 32: a caret at the text\'s end is shown by an offset past any end, and none WebKit reads as the start', () => {
        const field = fieldOf('Quarterly settlement, final amount 1250');
        showCaret(field, field.value.length);
        expect(field.scrollLeft).toBeGreaterThan(1_000_000_000);
        expect(field.scrollLeft).toBeLessThanOrEqual(largestInWebKit);
    });

    it('ticket 32: a caret at the text\'s start is shown at offset 0, and one between is left where the browser shows it', () => {
        const field = fieldOf('Quarterly settlement');
        field.scrollLeft = 40;
        showCaret(field, 5);
        expect(field.scrollLeft).toBe(40);
        showCaret(field, 0);
        expect(field.scrollLeft).toBe(0);
    });
});
