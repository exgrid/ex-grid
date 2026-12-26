/** The ids of the words of the Column Panel (ADR-0856), resolved through the grid's `commandLabel`, as the menus' words
 * are. */
export const columnPanelLabelIds = Object.freeze({
    /** The panel's name. */
    title: 'column-panel-title',
    /** The name of the field that looks for a column. */
    search: 'column-panel-search',
    /** The checkbox that shows or hides every column listed. */
    all: 'column-panel-all',
    /** The heading over the Pinned Columns. */
    pinned: 'column-panel-pinned',
    /** The heading over the columns that scroll, while some are pinned. */
    scrolling: 'column-panel-scrolling',
    /** The heading over the columns pinned at the right edge (ADR-0857). */
    pinnedTrailing: 'column-panel-pinned-trailing',
    /** The name of a row's button that moves it up, the column's header or the group's label at `{column}`. */
    moveUp: 'column-panel-move-up',
    /** The name of a row's button that moves it down, the column's header or the group's label at `{column}`. */
    moveDown: 'column-panel-move-down',
    /** What is said once a row has moved: the column's header or the group's label at `{column}`, its place at `{position}`
     * and how many could stand there at `{count}`. */
    moved: 'column-panel-moved',
    /** What the list says where no column has the words looked for. */
    noneFound: 'column-panel-none-found',
    /** What OK is refused with where no column would be shown. */
    noneShown: 'column-panel-none-shown',
    /** The button that applies the panel. */
    apply: 'column-panel-apply',
    /** The button that closes the panel and changes nothing. */
    cancel: 'column-panel-cancel',
} as const);

/** The built-in English for those ids. */
export const columnPanelWords: readonly (readonly [string, string])[] = Object.freeze([
    [columnPanelLabelIds.title, 'Columns'],
    [columnPanelLabelIds.search, 'Find a column'],
    [columnPanelLabelIds.all, 'All columns'],
    [columnPanelLabelIds.pinned, 'Pinned'],
    [columnPanelLabelIds.scrolling, 'Not pinned'],
    [columnPanelLabelIds.pinnedTrailing, 'Pinned at the right'],
    [columnPanelLabelIds.moveUp, 'Move {column} up'],
    [columnPanelLabelIds.moveDown, 'Move {column} down'],
    [columnPanelLabelIds.moved, '{column}: {position} of {count}'],
    [columnPanelLabelIds.noneFound, 'No column has these words.'],
    [columnPanelLabelIds.noneShown, 'Show at least one column.'],
    [columnPanelLabelIds.apply, 'OK'],
    [columnPanelLabelIds.cancel, 'Cancel'],
]);
