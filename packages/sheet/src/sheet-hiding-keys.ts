// Excel's keys for hiding and unhiding (ADR-0731 section 5), as ExSheet declares them to its grid: Ctrl+9 hides the
// rows the Selection spans, Ctrl+0 its columns, and Ctrl+( (Ctrl+Shift+9 on a US layout) shows the rows hidden inside
// it. Like the formatting keys they are read by the character typed, as Excel's list names them, so a layout that types
// `(` elsewhere reaches Unhide by its own key. Ctrl+Shift+0, Excel's Unhide for columns, is not declared: Windows takes
// it for switching the input language, so Excel's users rarely have it, and the Context Menu's Unhide stands for it.

/** What a hiding key does. */
export type SheetHidingKey = 'hideRows' | 'hideColumns' | 'unhideRows';

const byKey: ReadonlyMap<string, SheetHidingKey> = new Map([
    ['Control+9', 'hideRows'],
    ['Control+0', 'hideColumns'],
    ['Control+(', 'unhideRows'],
    ['Control+Shift+(', 'unhideRows'],
]);

/** The keys ExSheet declares to its grid for hiding and unhiding, in the grid's canonical form. */
export function sheetHidingKeysDeclared(): readonly string[] {
    return Object.freeze([...byKey.keys()]);
}

/** What a declared key does; `undefined` for a key that is not one of these. */
export function sheetHidingKeyOf(key: string): SheetHidingKey | undefined {
    return byKey.get(key);
}
