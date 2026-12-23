// The order Excel's Sort command puts a range's rows in (ADR-0732; C#'s SortOrder.cs). Unlike the SORT function's
// order (ADR-0125), every Error Value is equal to every other, as Microsoft documents the command's order.
import { upperInvariant } from './dotnet';
import { compareValues } from './formulas/evaluator';
import type { Value } from './value';

/** One Sort Level (ADR-0732): a column of the range sorted, by its index on the Sheet, from 0, and its order. */
export interface SortLevel {
    /** The column whose cells order the rows, by its index on the Sheet, from 0; inside the range sorted. */
    readonly column: number;
    /** Z to A, largest to smallest, where `true`; A to Z where `false`. A blank cell is last either way. */
    readonly descending: boolean;
}

/** How a range is sorted, beside its levels (ADR-0732). */
export interface SortOptions {
    /** Whether the range's first row is a header, which does not move. `false` where left out. */
    readonly header?: boolean;
    /** Whether texts equal but for case are ordered a lowercase letter first, as Excel's Sort Options' Case sensitive. `false` where left out. */
    readonly caseSensitive?: boolean;
}

/** One key of a sort: a Value for each line, and whether it orders descending. @internal */
export interface SortKeyValues {
    readonly values: readonly (Value | undefined)[];
    readonly descending: boolean;
}

/**
 * The lines' order, stable: the index of the line that comes first, then second, and so on. Ascending, numbers, text
 * in Excel's collation, `FALSE`, `TRUE`, then Error Values, all equal; descending reverses that; a blank is last in
 * either order. Case sensitive, two texts the collation finds equal are ordered a lowercase letter before its
 * uppercase. @internal
 */
export function sortOrder(keys: readonly SortKeyValues[], lines: number, caseSensitive: boolean): number[] {
    const order: number[] = [];
    for (let i = 0; i < lines; i++) order.push(i);
    return order.toSorted((a, b) => {
        for (const { values, descending } of keys) {
            const x = values[a];
            const y = values[b];
            let compared: number;
            if (x === undefined && y === undefined) compared = 0;
            else if (x === undefined) compared = 1;
            else if (y === undefined) compared = -1;
            else compared = descending ? -compareSortKeys(x, y, caseSensitive) : compareSortKeys(x, y, caseSensitive);
            if (compared !== 0) return compared;
        }
        return a - b;
    });
}

/** Two keys that are not blank, ascending. */
function compareSortKeys(x: Value, y: Value, caseSensitive: boolean): number {
    if (x.isError) return y.isError ? 0 : 1;
    if (y.isError) return -1;
    const compared = compareValues(x, y);
    if (compared !== 0 || !caseSensitive || x.kind !== 'text' || y.kind !== 'text') return compared;
    return lowercaseFirst(x.text, y.text);
}

/** Two texts the collation finds equal, ordered at the first letter whose case differs: the lowercase first. */
function lowercaseFirst(x: string, y: string): number {
    const length = Math.min(x.length, y.length);
    for (let i = 0; i < length; i++) {
        const a = x.charCodeAt(i);
        const b = y.charCodeAt(i);
        if (a === b) continue;
        // A letter is lowercase where its invariant uppercase is another character, as C#'s char.ToUpperInvariant says.
        const aLower = upperInvariant(a) !== a;
        const bLower = upperInvariant(b) !== b;
        if (aLower !== bLower) return aLower ? -1 : 1;
    }
    return 0;
}
