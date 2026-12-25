// Excel's keys for what is said about a cell (ADR-0776 section 4), as ExSheet declares them to its grid: Shift+F2 opens the Note of
// the Focus's cell or a new one, and Ctrl+Shift+F2 its Comment Thread or a new one.

/** Which kind of Annotation a key opens. */
export type SheetAnnotationKey = 'note' | 'thread';

const byKey: ReadonlyMap<string, SheetAnnotationKey> = new Map([
    ['Shift+F2', 'note'],
    ['Control+Shift+F2', 'thread'],
]);

/** The keys ExSheet declares to its grid for Notes and Comments, in the grid's canonical form. */
export function sheetAnnotationKeysDeclared(): readonly string[] {
    return Object.freeze([...byKey.keys()]);
}

/** What a declared key opens; `undefined` for a key that is not one of these. */
export function sheetAnnotationKeyOf(key: string): SheetAnnotationKey | undefined {
    return byKey.get(key);
}
