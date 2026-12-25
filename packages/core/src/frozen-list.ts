// How a list the core holds or hands out is kept from being written to (ADR-0350, section 16's note of 2026-12-25).

/** The longest list `frozenList` freezes. */
export const longestFrozenList = 1000;

/**
 * The list, frozen, so that a Consumer who writes to what it was handed is told rather than quietly changing what the
 * grid shows. A list longer than `longestFrozenList` is given back as it is, `readonly` to the type checker alone:
 * JavaScriptCore, Safari's engine, freezes a list item by item and reads it ten times slower from then on, so
 * a million rows took over a second to freeze at every Change Batch, where V8 takes no time.
 *
 * It is the list itself, not a copy: whoever passes one lets go of it.
 */
export function frozenList<T>(list: readonly T[]): readonly T[] {
    return list.length > longestFrozenList ? list : Object.freeze(list);
}
