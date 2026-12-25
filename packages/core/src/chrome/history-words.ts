import type { GridStepDirection } from '../history/grid-history';

// What the grid says of an undo or a redo (ADR-0790 section 3): what it put back, or why it did not. Said in the live
// region, since what an undo changes may be nowhere on screen.

/** What the grid says of one direction, by what became of the step. */
export interface StepLabelIds {
    /** There is no step to take. */
    readonly nothing: string;
    /** The step was taken, and the source named no cell of it. */
    readonly done: string;
    /** The step was taken: `{count}` cells changed. */
    readonly cells: string;
    /** The step was taken: `{count}` cells changed, and more that a Filter, a closed group or a hidden column hides. */
    readonly partHidden: string;
    /** The step was taken, and nothing it changed is shown. */
    readonly hidden: string;
    /** The step was refused, and nothing says which cell stopped it. */
    readonly refused: string;
    /** The step was refused over the column at `{column}`, in a row that is not shown. */
    readonly refusedColumn: string;
    /** The step was refused over the cell at `{column}` in the row numbered `{row}`. */
    readonly refusedCell: string;
}

/** The ids of those words, resolved through the grid's `commandLabel`, as the menus' words are (ADR-0203). */
export const historyLabelIds: Readonly<Record<GridStepDirection, StepLabelIds>> = Object.freeze({
    undo: Object.freeze({
        nothing: 'undo-nothing', done: 'undo-done', cells: 'undo-cells', partHidden: 'undo-part-hidden', hidden: 'undo-hidden',
        refused: 'undo-refused', refusedColumn: 'undo-refused-column', refusedCell: 'undo-refused-cell',
    }),
    redo: Object.freeze({
        nothing: 'redo-nothing', done: 'redo-done', cells: 'redo-cells', partHidden: 'redo-part-hidden', hidden: 'redo-hidden',
        refused: 'redo-refused', refusedColumn: 'redo-refused-column', refusedCell: 'redo-refused-cell',
    }),
});

/** The built-in English for those ids. */
export const historyWords: readonly (readonly [string, string])[] = Object.freeze([
    [historyLabelIds.undo.nothing, 'There is nothing to undo.'],
    [historyLabelIds.undo.done, 'Undone.'],
    [historyLabelIds.undo.cells, 'Undone. Cells: {count}'],
    [historyLabelIds.undo.partHidden, 'Undone. Cells: {count}. Some of what changed is not shown.'],
    [historyLabelIds.undo.hidden, 'Undone. What changed is not shown.'],
    [historyLabelIds.undo.refused, 'Nothing was undone: the data has changed since.'],
    [historyLabelIds.undo.refusedColumn, 'Nothing was undone: {column} has changed since.'],
    [historyLabelIds.undo.refusedCell, 'Nothing was undone: {column} in row {row} has changed since.'],
    [historyLabelIds.redo.nothing, 'There is nothing to redo.'],
    [historyLabelIds.redo.done, 'Redone.'],
    [historyLabelIds.redo.cells, 'Redone. Cells: {count}'],
    [historyLabelIds.redo.partHidden, 'Redone. Cells: {count}. Some of what changed is not shown.'],
    [historyLabelIds.redo.hidden, 'Redone. What changed is not shown.'],
    [historyLabelIds.redo.refused, 'Nothing was redone: the data has changed since.'],
    [historyLabelIds.redo.refusedColumn, 'Nothing was redone: {column} has changed since.'],
    [historyLabelIds.redo.refusedCell, 'Nothing was redone: {column} in row {row} has changed since.'],
]);
