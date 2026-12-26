// The lines above a file's headers (ADR-1004), checked where the writers meet a table: a label outside its columns, or two
// over one column, would head figures that are not its own.

/** Checks that `tiers` stand over `columnCount` columns, each label over columns of its own. */
export function checkHeaderTiers(tiers: readonly (readonly { readonly label: string; readonly firstColumn: number; readonly columnCount: number }[])[], columnCount: number): void {
    for (const tier of tiers) {
        let next = 0;
        for (const { label, firstColumn, columnCount: over } of tier) {
            if (!Number.isSafeInteger(firstColumn) || !Number.isSafeInteger(over) || over < 1 || firstColumn < 0 || firstColumn + over > columnCount) {
                throw new RangeError(`The label '${label}' stands over ${String(over)} columns from ${String(firstColumn)}, and the table has ${String(columnCount)}.`);
            }
            if (firstColumn < next) throw new RangeError(`The label '${label}' stands over a column another label of its line stands over, or before it.`);
            next = firstColumn + over;
        }
    }
}
