import type { RowsRefusalReason } from '../rows/row-intents';

/** The ids of what is said as rows are added and deleted (ADR-0858), resolved through the grid's `commandLabel`, as the
 * menus' words are. */
export const rowLabelIds = Object.freeze({
    /** Said once rows were added, how many at `{count}`. */
    added: 'rows-added',
    /** Said where some of them are not shown, a Filter leaving them out: how many were added at `{count}`. */
    addedHidden: 'rows-added-hidden',
    /** Said once rows were deleted, how many at `{count}`. */
    deleted: 'rows-deleted',
} as const);

/** The ids a refusal's words are asked for by (ADR-0203). */
export const rowsRefusalLabelIds: Readonly<Record<RowsRefusalReason, string>> = Object.freeze({
    emptySelection: 'refused-rows-empty-selection',
    wholeColumns: 'refused-rows-whole-columns',
});

/** The built-in English for those ids. */
export const rowWords: readonly (readonly [string, string])[] = Object.freeze([
    [rowLabelIds.added, 'Rows added: {count}.'],
    [rowLabelIds.addedHidden, 'Rows added: {count}. Not all of them are shown: a filter leaves them out.'],
    [rowLabelIds.deleted, 'Rows deleted: {count}.'],
    [rowsRefusalLabelIds.emptySelection, 'No row is selected. Select a cell in the row first.'],
    [rowsRefusalLabelIds.wholeColumns, 'Nothing was done: whole columns are selected. Select the rows first.'],
]);
