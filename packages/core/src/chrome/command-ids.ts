/**
 * The ids of the commands the core defines (ADR-0010, ADR-0036, ADR-0044), in one place: the core builds
 * its menus with them, and a Chrome (the built-in one's labels, a Wrapper's words and icons) resolves its
 * rendering from them. A Consumer's own command carries an id of its own choosing, which none of these is.
 */
export const gridCommandIds = Object.freeze({
    /** Sorts the column ascending. Excel's S. */
    sortAscending: 'sort-ascending',
    /** Sorts the column descending. Excel's O. */
    sortDescending: 'sort-descending',
    /** Removes the column's filter; enabled only while it has one. Excel's C. */
    clearFilter: 'clear-filter',
    /** Hides the column. */
    hide: 'hide',
    /** Pins the columns up to this one. */
    pin: 'pin',
    /** Pins this column and those after it at the right edge (ADR-0857). */
    pinTrailing: 'pin-trailing',
    /** Unpins all columns, at both edges. */
    unpin: 'unpin',
    /** Sizes the column to fit what the Window holds (ADR-0016). */
    sizeToFit: 'size-to-fit',
    /** Moves the column one place left among the places a drag could drop it (ADR-0581). */
    moveLeft: 'move-left',
    /** Moves the column one place right among the places a drag could drop it (ADR-0581). */
    moveRight: 'move-right',
    /** Opens the Column width form, where a width is typed (ADR-0581). */
    columnWidth: 'column-width',
    /** Groups the rows by the column, inside those they are grouped by already; shown on a grid that hears a grouping
     * (ADR-0862). */
    groupBy: 'group-by',
    /** Takes the column out of those the rows are grouped by; shown in place of {@link gridCommandIds.groupBy} on one of them
     * (ADR-0862). */
    ungroup: 'ungroup',
    /** Opens the form of a new Computed Column, after this one (ADR-0894); shown where its answer is heard. */
    addComputedColumn: 'add-computed-column',
    /** Opens the form of this Computed Column (ADR-0894); shown on one, where a change is heard. */
    editComputedColumn: 'edit-computed-column',
    /** Asks for this Computed Column to be taken away (ADR-0894); shown on one, where a change is heard, and disabled while
     * another Computed Column of the grid reads it. */
    removeComputedColumn: 'remove-computed-column',
    /** Opens the Column Panel, which shows, hides and orders every column in one place; shown where the grid is given
     * `columnChoices` (ADR-0856). */
    columns: 'columns',
    /** Selects the whole column: ExGrid's explicit column selection, for an input with no Shift+click (ADR-0700
     * section 10). */
    selectColumn: 'select-column',
    /** Stands a handle on the column's right edge that a drag resizes it by; shown while touch is the input (ADR-0700
     * section 10). */
    resizeColumn: 'resize-column',
    /** Stands a handle on the column that a drag moves it by; shown while touch is the input (ADR-0700 section 10). */
    moveColumn: 'move-column',
    /** The Context Menu's copy of the selection (ADR-0036). */
    copy: 'copy',
    /** The Context Menu's copy of the selection with its headers (ADR-0005, ADR-0036). */
    copyWithHeaders: 'copy-with-headers',
    /** The Context Menu's paste onto the selection, read from the clipboard in the tap or click that chose it: the path a
     * phone, which has no Ctrl+V, pastes by (ADR-0700 section 5). Shown on a grid that edits. */
    paste: 'paste',
    /** Begins a Fill by touch from the Selection: its handle chooses the cells, a preview shows them, and nothing is
     * written until Apply (ADR-0045 Q10, ADR-0700 section 11). Shown while touch is the input, on a grid that fills. */
    fill: 'fill',
    /** Edits the Focus, as a double tap does: the editing dialog by touch (ADR-0045 Q5, ADR-0700 section 14). Shown while
     * touch is the input, on a grid that edits. */
    edit: 'edit',
    /** Clears the Selection's contents, as Delete does (ADR-0054, ADR-0700 section 14). Shown while touch is the input, on
     * a grid that hears a clear. */
    clear: 'clear',
    /** Adds rows above the ones selected, on a grid that takes them (ADR-0858). */
    insertRowsAbove: 'insert-rows-above',
    /** Adds rows below the ones selected. */
    insertRowsBelow: 'insert-rows-below',
    /** Deletes the rows selected, on a grid that takes it. */
    deleteRows: 'delete-rows',
    /** Opens the Row height form, where a height is typed (ADR-0871): shown on a grid that hears a row's height. */
    rowHeight: 'row-height',
    /** Gives the row back the height it needs, as a double click on its heading's edge does (ADR-0871): shown on a grid that
     * hears a row's height. */
    fitRowHeight: 'fit-row-height',
} as const);

/**
 * The ids of the words of the notices a page holding another version's files calls for (ADR-0123), as the C# core's
 * `ReloadNoticeLabelIds` names them: each product resolves its stylesheet's notice by the same id.
 */
export const reloadNoticeLabelIds = Object.freeze({
    /** The stylesheet the page holds is not the one a product was built with: shown at the top of that product's
     * root, by the stylesheet's own rules (ERR-11). */
    stylesheet: 'reload-notice-stylesheet',
} as const);

/**
 * The ids of the names the core gives its own fields (ADR-0051, ADR-0203), for assistive technology: a Consumer's
 * `commandLabel` answers them in its own words, as it answers a command's.
 */
export const gridLabelIds = Object.freeze({
    /** The grid's own name, on its root and its Keyboard Field, where the Consumer gave it no `ariaLabel` (ADR-0620). */
    grid: 'grid',
    /** The Formula Bar's Name Box. */
    nameBox: 'name-box',
    /** The Formula Bar's text field. */
    formulaBar: 'formula-bar',
    /** The Group Panel, the band that holds the columns the rows are grouped by (ADR-0862). */
    groupPanel: 'group-panel',
    /** What the Group Panel says while it holds none (ADR-0862). */
    groupPanelEmpty: 'group-panel-empty',
    /** A Group Panel's button that takes a column out; `{label}` is the column's header (ADR-0862). */
    groupPanelRemove: 'group-panel-remove',
    /** The Search Box's field, and its placeholder (ADR-0852). */
    searchBox: 'search-box',
    /** The Search Box's button that empties it (ADR-0852). */
    searchBoxClear: 'search-box-clear',
    /** A field of the Filter Row: `{label}` is its column's header (ADR-0853). */
    filterRowField: 'filter-row-field',
    /** A header's ▾, which opens the column menu (ADR-0044). */
    columnMenu: 'column-menu',
    /** A header's ▾ on a column the Filter holds a spec for, which shows the filter's mark under either Header
     * Display (ADR-0500, ADR-0501). */
    columnMenuFiltered: 'column-menu-filtered',
    /** The filter's mark on a compact header that has no ▾ (ADR-0500). */
    columnFiltered: 'column-filtered',
    /** A collapsed Header Group's toggle, its group's label at `{label}` (ADR-0400 section 8). */
    headerGroupExpand: 'header-group-expand',
    /** An expanded Header Group's toggle, its group's label at `{label}` (ADR-0400 section 8). */
    headerGroupCollapse: 'header-group-collapse',
    /** What the Row Panel under a row is, the row's own text at `{label}` (ADR-0876 section 8). */
    rowPanel: 'row-panel',
    /** The Cell Editor's field, the edited column's header at `{column}` and the row's number in the result at `{row}`
     * (ADR-0580). */
    cellEditor: 'cell-editor',
    /** The Cell Editor in Enter, where an arrow commits and moves (ADR-0010, ADR-0580). */
    editorModeEnter: 'editor-mode-enter',
    /** The Cell Editor in Edit, where an arrow moves the caret (ADR-0010, ADR-0580). */
    editorModeEdit: 'editor-mode-edit',
    /** The Cell Editor in Point, where an arrow points at a Reference (ADR-0051, ADR-0580). */
    editorModePoint: 'editor-mode-point',
    /** The editing dialog's button that commits the edit, as Enter does but moving nothing (ADR-0045 Q11, ADR-0700). */
    editDialogCommit: 'edit-dialog-commit',
    /** The editing dialog's button that cancels the edit, as Escape does (ADR-0045 Q27, ADR-0700). */
    editDialogCancel: 'edit-dialog-cancel',
    /** The words of the bar a Fill by touch stands with, which say what the handle does (ADR-0700 section 11). */
    fillBar: 'fill-bar',
    /** The Fill bar's button that writes the previewed Fill, once (ADR-0045 Q10, ADR-0700 section 11). */
    fillApply: 'fill-apply',
    /** The Fill bar's button that ends the Fill and writes nothing (ADR-0045 Q27, ADR-0700 section 11). */
    fillCancel: 'fill-cancel',
    /** The editing dialog's button that opens its stage of choosing a Reference by touch, where the edit can point
     * (ADR-0045 Q14, ADR-0700 section 12). */
    editDialogPoint: 'edit-dialog-point',
    /** The words the editing dialog says while its stage of choosing a Reference stands (ADR-0700 section 12). */
    editDialogPointing: 'edit-dialog-pointing',
    /** The button that ends that stage keeping the Reference chosen, back to the edit (ADR-0045 Q14, ADR-0700 section 12). */
    editDialogPointDone: 'edit-dialog-point-done',
    /** The button that ends that stage, the edit's text and caret back as they stood at its start (ADR-0045 Q21,
     * ADR-0700 section 12). */
    editDialogPointCancel: 'edit-dialog-point-cancel',
} as const);
