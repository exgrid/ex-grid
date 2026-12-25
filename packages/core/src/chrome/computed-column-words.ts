/** The ids of the words of the form a Computed Column is added and changed in (ADR-0894), resolved through the grid's
 * `commandLabel`, as the menus' words are. */
export const computedColumnLabelIds = Object.freeze({
    /** The form's name for a column to add. */
    addTitle: 'computed-column-add-title',
    /** The form's name for one there is, its header at `{column}`. */
    editTitle: 'computed-column-edit-title',
    /** The label of the field of the column's header. */
    name: 'computed-column-name',
    /** The label of the formula's field. */
    formula: 'computed-column-formula',
    /** The name of the buttons that write a column into the formula. */
    insert: 'computed-column-insert',
    /** The label of the list of number formats. */
    format: 'computed-column-format',
    /** The format that shows the number as it is. */
    plain: 'computed-column-plain',
    /** The button that adds or changes the column. */
    apply: 'computed-column-apply',
    /** The button that closes the form and changes nothing. */
    cancel: 'computed-column-cancel',
    /** The refusal of a column without a name. */
    noName: 'computed-column-no-name',
    /** The refusal of a formula that reads no column. */
    noColumn: 'computed-column-no-column',
    /** The refusal of a formula that reads a column not there, its name at `{column}`. */
    unknownColumn: 'computed-column-unknown-column',
    /** The refusal of a formula that reads a column of something else, its header at `{column}`. */
    notANumber: 'computed-column-not-a-number',
    /** The refusal of a formula that reads the column itself, or one computed from it, at `{column}`. */
    circle: 'computed-column-circle',
    /** The refusal of a formula that divides by a number that is 0. */
    zeroDivisor: 'computed-column-zero-divisor',
    /** The refusal of a formula with a parenthesis left open. */
    openParenthesis: 'computed-column-open-parenthesis',
    /** The refusal of a formula that calls a function, at `{name}`. */
    aFunction: 'computed-column-function',
    /** The refusal of a formula that reads a whole column, at `{column}`. */
    wholeColumn: 'computed-column-whole-column',
    /** The refusal of a formula that ends where more of it is due, after an operation, say. */
    unfinished: 'computed-column-unfinished',
    /** The refusal of a formula that cannot be read, the place at `{at}`, counted from 1. */
    unread: 'computed-column-unread',
} as const);

/** The built-in English for those ids. */
export const computedColumnWords: readonly (readonly [string, string])[] = Object.freeze([
    [computedColumnLabelIds.addTitle, 'New computed column'],
    [computedColumnLabelIds.editTitle, 'Computed column, {column}'],
    [computedColumnLabelIds.name, 'Column name'],
    [computedColumnLabelIds.formula, 'Formula'],
    [computedColumnLabelIds.insert, 'Insert a column'],
    [computedColumnLabelIds.format, 'Number format'],
    [computedColumnLabelIds.plain, 'As computed'],
    [computedColumnLabelIds.apply, 'OK'],
    [computedColumnLabelIds.cancel, 'Cancel'],
    [computedColumnLabelIds.noName, 'Give the column a name.'],
    [computedColumnLabelIds.noColumn, 'The formula reads no column. Press a column to insert it.'],
    [computedColumnLabelIds.unknownColumn, 'There is no column “{column}”.'],
    [computedColumnLabelIds.notANumber, 'The column “{column}” holds no numbers.'],
    [computedColumnLabelIds.circle, '“{column}” is itself computed from this column.'],
    [computedColumnLabelIds.zeroDivisor, 'The formula divides by 0.'],
    [computedColumnLabelIds.openParenthesis, 'A parenthesis is not closed.'],
    [computedColumnLabelIds.aFunction, '{name} cannot be used here. The formula takes + - * / and parentheses.'],
    [computedColumnLabelIds.wholeColumn, '[{column}] is the whole column. Write [@{column}] for this row\'s value.'],
    [computedColumnLabelIds.unfinished, 'The formula is not finished.'],
    [computedColumnLabelIds.unread, 'The formula cannot be read at character {at}.'],
]);
