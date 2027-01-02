// What a CSV writer puts in a field: the cell's value, or its text as the screen shows it.

/** Whether a field holds the shown text, checked as an untyped caller may hand it (CONVENTIONS.md). */
export function showsText(values: unknown): boolean {
    if (values === undefined || values === 'value') return false;
    if (values === 'text') return true;
    throw new TypeError(`A field holds the 'value' or the 'text' of a cell, not ${JSON.stringify(values)}.`);
}
