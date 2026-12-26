/** The ids of the words of the Row height form the Context Menu opens (ADR-0871), resolved through the grid's
 * `commandLabel`, as the Column width form's are. */
export const rowHeightLabelIds = Object.freeze({
    /** The form's name, the row's heading, or its position where no Row Headings stand, at `{row}`. */
    title: 'row-height-title',
    /** The field's label. */
    field: 'row-height-field',
    /** The field's label where the grid's `rowHeightUnit` is points (ADR-0873). */
    fieldInPoints: 'row-height-field-in-points',
    /** The button that applies the height. */
    apply: 'row-height-apply',
    /** The button that closes the form and changes nothing. */
    cancel: 'row-height-cancel',
    /** What the form says of a height it refuses, the least and the greatest it takes at `{min}` and `{max}`. */
    outOfRange: 'row-height-out-of-range',
    /** The same where the height is in points, which has parts. */
    outOfRangeInPoints: 'row-height-out-of-range-in-points',
} as const);

/** The built-in English for those ids. */
export const rowHeightWords: readonly (readonly [string, string])[] = Object.freeze([
    [rowHeightLabelIds.title, 'Row height, {row}'],
    [rowHeightLabelIds.field, 'Height in pixels'],
    [rowHeightLabelIds.fieldInPoints, 'Height in points'],
    [rowHeightLabelIds.apply, 'OK'],
    [rowHeightLabelIds.cancel, 'Cancel'],
    [rowHeightLabelIds.outOfRange, 'Enter a whole number from {min} to {max}.'],
    [rowHeightLabelIds.outOfRangeInPoints, 'Enter a number from {min} to {max}.'],
]);
