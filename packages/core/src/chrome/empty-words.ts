/** The ids of what a grid with no rows says (ADR-0859), resolved through the grid's `commandLabel`, as the menus' words are. */
export const emptyLabelIds = Object.freeze({
    /** Said where there are no rows, and no filter in force. */
    noRows: 'empty-no-rows',
    /** Said where a filter, a condition or a search is in force and leaves no row. */
    noMatch: 'empty-no-match',
    /** The button that clears it. */
    clear: 'empty-clear-filters',
} as const);

/** The built-in English for those ids. */
export const emptyWords: readonly (readonly [string, string])[] = Object.freeze([
    [emptyLabelIds.noRows, 'There are no rows.'],
    [emptyLabelIds.noMatch, 'No row matches the filter.'],
    [emptyLabelIds.clear, 'Clear the filter'],
]);
