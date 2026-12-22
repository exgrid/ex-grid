// Excel's AutoFilter key (ADR-0733 section 4), as ExSheet declares it to its grid: Ctrl+Shift+L turns the AutoFilter on
// or off, its letter claimed in both cases for CapsLock. Excel's Reapply, Ctrl+Alt+L, is not declared: Ctrl+Alt is AltGr,
// which types a character on many layouts and opens the Cell Editor (ADR-0010), so the Filter item's list holds Reapply.
// Alt+Down on a header cell is the grid's own, which presses the cell's button (ADR-0734).

/** What an AutoFilter key does. */
export type SheetFilterKey = 'toggle';

const byKey: ReadonlyMap<string, SheetFilterKey> = new Map([
    ['Control+Shift+L', 'toggle'],
    ['Control+Shift+l', 'toggle'],
]);

/** The keys ExSheet declares to its grid for the AutoFilter, in the grid's canonical form. */
export function sheetFilterKeysDeclared(): readonly string[] {
    return Object.freeze([...byKey.keys()]);
}

/** What a declared key does; `undefined` for a key that is not one of these. */
export function sheetFilterKeyOf(key: string): SheetFilterKey | undefined {
    return byKey.get(key);
}
