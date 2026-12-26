/** The ids of what the Copy Notice says while a copy is under way and once it has ended (ADR-0980), resolved through the grid's
 * `commandLabel`, as the menus' words are. The empty string leaves that sentence out; a refused copy says the words of
 * `copyRefusalLabelIds`. */
export const copyNoticeLabelIds = Object.freeze({
    /** Shown while a copy is under way and how far it has come is not known. */
    underWay: 'copy-under-way',
    /** Shown while a copy is under way, with how much of it is done at `{percent}`. */
    progress: 'copy-progress',
    /** Said once to a screen reader as a copy starts: it is under way, and an Escape cancels it. */
    started: 'copy-started',
    /** The button that cancels the copy, beside which the notice names the Esc key. */
    cancel: 'copy-cancel',
    /** Said once the clipboard holds the copy, with how many cells it carries at `{count}`. */
    landed: 'copy-landed',
    /** The same of a copy of one cell. */
    landedOne: 'copy-landed-one',
    /** Said of a copy the user cancelled. */
    cancelled: 'copy-cancelled',
} as const);

/** The built-in English for those ids. */
export const copyNoticeWords: readonly (readonly [string, string])[] = Object.freeze([
    [copyNoticeLabelIds.underWay, 'Copying…'],
    [copyNoticeLabelIds.progress, 'Copying… {percent}%'],
    [copyNoticeLabelIds.started, 'Copying. Press Escape to cancel.'],
    [copyNoticeLabelIds.cancel, 'Cancel'],
    [copyNoticeLabelIds.landed, 'Copied {count} cells.'],
    [copyNoticeLabelIds.landedOne, 'Copied 1 cell.'],
    [copyNoticeLabelIds.cancelled, 'The copy was cancelled. The clipboard holds what it held before.'],
]);
