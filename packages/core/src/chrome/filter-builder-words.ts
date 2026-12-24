/** The ids of the words of the Filter Builder (ADR-0855), resolved through the grid's `commandLabel`, as the menus' words
 * are. The operators' and the periods' names are the filter panel's. */
export const filterBuilderLabelIds = Object.freeze({
    /** The band's button, which opens the panel. */
    open: 'filter-builder-open',
    /** The panel's name. */
    title: 'filter-builder-title',
    /** The band's button that takes the conditions away. */
    clear: 'filter-builder-clear',
    /** A group that keeps a row where every condition of it holds. */
    all: 'filter-builder-all',
    /** A group that keeps a row where any condition of it holds. */
    any: 'filter-builder-any',
    /** What a group's choice between those two is named. */
    combinator: 'filter-builder-combinator',
    /** The button that adds a condition to a group. */
    addCondition: 'filter-builder-add-condition',
    /** The button that adds a group to a group. */
    addGroup: 'filter-builder-add-group',
    /** The name of the button that takes a condition away. */
    removeCondition: 'filter-builder-remove-condition',
    /** The name of the button that takes a group away. */
    removeGroup: 'filter-builder-remove-group',
    /** The name of a condition's column choice. */
    column: 'filter-builder-column',
    /** The name of a condition's operator choice. */
    operator: 'filter-builder-operator',
    /** The name of a condition's value. */
    value: 'filter-builder-value',
    /** What a condition with no value typed is refused with. */
    valueMissing: 'filter-builder-value-missing',
    /** Between two conditions that both hold, in the band's line. */
    and: 'filter-builder-and',
    /** Between two conditions of which either holds, in the band's line. */
    or: 'filter-builder-or',
} as const);

/** The built-in English for those ids. */
export const filterBuilderWords: readonly (readonly [string, string])[] = Object.freeze([
    [filterBuilderLabelIds.open, 'Conditions…'],
    [filterBuilderLabelIds.title, 'Conditions'],
    [filterBuilderLabelIds.clear, 'Clear the conditions'],
    [filterBuilderLabelIds.all, 'All of these hold'],
    [filterBuilderLabelIds.any, 'Any of these holds'],
    [filterBuilderLabelIds.combinator, 'How the conditions combine'],
    [filterBuilderLabelIds.addCondition, 'Add condition'],
    [filterBuilderLabelIds.addGroup, 'Add group'],
    [filterBuilderLabelIds.removeCondition, 'Remove this condition'],
    [filterBuilderLabelIds.removeGroup, 'Remove this group'],
    [filterBuilderLabelIds.column, 'Column'],
    [filterBuilderLabelIds.operator, 'Operator'],
    [filterBuilderLabelIds.value, 'Value'],
    [filterBuilderLabelIds.valueMissing, 'Enter a value.'],
    [filterBuilderLabelIds.and, 'and'],
    [filterBuilderLabelIds.or, 'or'],
]);
