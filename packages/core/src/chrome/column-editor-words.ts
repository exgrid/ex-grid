// The words of a column that declares its editor (ADR-0850), by id, resolved as every word of the grid's own is: the
// Consumer's `commandLabel`, else the built-in English. A word with `{name}` is a template.

/** The label ids of a Column Editor's refusals, and of the line under a list too long to show whole. */
export const columnEditorLabelIds = Object.freeze({
    /** A text that is none of the choices: `{text}` typed. */
    notAChoice: 'column-editor-not-a-choice',
    /** A number below the smallest allowed: `{text}` typed, `{min}` the bound. */
    belowMin: 'column-editor-below-min',
    /** A number above the largest allowed: `{text}` typed, `{max}` the bound. */
    aboveMax: 'column-editor-above-max',
    /** A date before the first day allowed: `{text}` typed, `{min}` the bound. */
    beforeMin: 'column-editor-before-min',
    /** A date after the last day allowed: `{text}` typed, `{max}` the bound. */
    afterMax: 'column-editor-after-max',
    /** The calendar's button to the month before the one shown. */
    previousMonth: 'column-editor-previous-month',
    /** The calendar's button to the month after the one shown. */
    nextMonth: 'column-editor-next-month',
    /** The line under a list of choices that shows only the first of them: `{shown}` of `{count}`. */
    moreChoices: 'column-editor-more-choices',
    /** A commit whose row's choices failed to arrive. */
    choicesNotArrived: 'column-editor-choices-not-arrived',
} as const);

/** The built-in English, by id. */
export const columnEditorWords: ReadonlyMap<string, string> = new Map([
    [columnEditorLabelIds.notAChoice, '“{text}” is not one of the choices.'],
    [columnEditorLabelIds.belowMin, '{text} is below the smallest number allowed, {min}.'],
    [columnEditorLabelIds.aboveMax, '{text} is above the largest number allowed, {max}.'],
    [columnEditorLabelIds.beforeMin, '{text} is before the first day allowed, {min}.'],
    [columnEditorLabelIds.afterMax, '{text} is after the last day allowed, {max}.'],
    [columnEditorLabelIds.previousMonth, 'Previous month'],
    [columnEditorLabelIds.nextMonth, 'Next month'],
    [columnEditorLabelIds.moreChoices, '{shown} of {count} choices. Type to narrow the list.'],
    [columnEditorLabelIds.choicesNotArrived, 'The choices for this cell could not be read, so nothing was written. Press Escape and edit the cell again.'],
]);
