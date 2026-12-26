import { gridCommandIds, gridLabelIds, reloadNoticeLabelIds } from './command-ids';
import { columnEditorWords } from './column-editor-words';
import { columnWidthWords } from './column-width-words';
import { computedColumnWords } from './computed-column-words';
import { copyNoticeWords } from './copy-words';
import { columnPanelWords } from './column-panel-words';
import { filterBuilderWords } from './filter-builder-words';
import { errorCountWords } from './error-count-words';
import { filterPanelWords } from './filter-panel-words';
import { findPanelWords } from './find-panel-labels';
import { historyWords } from './history-words';
import { markWords } from './mark-words';
import { rowHeightWords } from './row-height-words';
import { errorStepWords, pendingCommitWords, refusalWords, rowCommandRefusalWords } from './refusal-words';
import { emptyWords } from './empty-words';
import { rowWords } from './row-words';
import { selectionWords } from './selection-words';
import { summaryWords } from './summary-words';

// The built-in Chrome's English for the core's commands, as the C# core's BuiltInCommandLabels says them
// (ADR-0036). A command is an id, whether it may run, and what running it does: what it is called is
// rendering, so it belongs to the Chrome and is resolved from the id. A Consumer who keeps the built-in menu
// and wants it in another language answers `commandLabel` first. The find panel's and the filter panel's words are
// resolved the same way, by their ids (ADR-0055, ADR-0009).
const words: ReadonlyMap<string, string> = new Map([
    [gridCommandIds.sortAscending, 'Sort ascending'],
    [gridCommandIds.sortDescending, 'Sort descending'],
    [gridCommandIds.clearFilter, 'Clear filter'],
    [gridCommandIds.hide, 'Hide this column'],
    [gridCommandIds.pin, 'Pin up to this column'],
    [gridCommandIds.pinTrailing, 'Pin from this column to the right'],
    [gridCommandIds.unpin, 'Unpin all columns'],
    [gridCommandIds.sizeToFit, 'Size to fit'],
    [gridCommandIds.moveLeft, 'Move left'],
    [gridCommandIds.moveRight, 'Move right'],
    [gridCommandIds.columnWidth, 'Column width…'],
    [gridCommandIds.groupBy, 'Group by this column'],
    [gridCommandIds.ungroup, 'Stop grouping by this column'],
    [gridCommandIds.addComputedColumn, 'Add computed column…'],
    [gridCommandIds.editComputedColumn, 'Edit computed column…'],
    [gridCommandIds.removeComputedColumn, 'Remove computed column'],
    [gridCommandIds.columns, 'Columns…'],
    [gridCommandIds.selectColumn, 'Select column'],
    [gridCommandIds.resizeColumn, 'Resize by dragging'],
    [gridCommandIds.moveColumn, 'Move by dragging'],
    [gridCommandIds.copy, 'Copy'],
    [gridCommandIds.copyWithHeaders, 'Copy with headers'],
    [gridCommandIds.paste, 'Paste'],
    [gridCommandIds.fill, 'Fill'],
    [gridCommandIds.edit, 'Edit'],
    [gridCommandIds.clear, 'Clear contents'],
    [gridCommandIds.insertRowsAbove, 'Insert rows above'],
    [gridCommandIds.insertRowsBelow, 'Insert rows below'],
    [gridCommandIds.deleteRows, 'Delete rows'],
    [gridCommandIds.rowHeight, 'Row height…'],
    [gridCommandIds.fitRowHeight, 'Fit row height'],
    [gridLabelIds.grid, 'Grid'],
    [gridLabelIds.nameBox, 'Name Box'],
    [gridLabelIds.searchBox, 'Search the rows'],
    [gridLabelIds.searchBoxClear, 'Clear the search'],
    [gridLabelIds.filterRowField, 'Filter {label}'],
    [gridLabelIds.formulaBar, 'Formula Bar'],
    [gridLabelIds.groupPanel, 'Grouped by'],
    [gridLabelIds.groupPanelEmpty, 'Drag a column header here to group by it'],
    [gridLabelIds.groupPanelRemove, 'Stop grouping by {label}'],
    [gridLabelIds.columnMenu, 'Column menu'],
    [gridLabelIds.columnMenuFiltered, 'Column menu, filtered'],
    [gridLabelIds.columnFiltered, 'Filtered'],
    [gridLabelIds.headerGroupExpand, 'Expand {label}'],
    [gridLabelIds.headerGroupCollapse, 'Collapse {label}'],
    [gridLabelIds.rowPanel, 'Details of {label}'],
    [gridLabelIds.cellEditor, '{column}, row {row}'],
    [gridLabelIds.editorModeEnter, 'Enter mode'],
    [gridLabelIds.editorModeEdit, 'Edit mode'],
    [gridLabelIds.editorModePoint, 'Point mode'],
    [gridLabelIds.editDialogCommit, 'OK'],
    [gridLabelIds.editDialogCancel, 'Cancel'],
    [gridLabelIds.fillBar, 'Drag the handle over the cells to fill'],
    [gridLabelIds.fillApply, 'Apply'],
    [gridLabelIds.fillCancel, 'Cancel'],
    [gridLabelIds.editDialogPoint, 'Select cells'],
    [gridLabelIds.editDialogPointing, 'Tap a cell, or drag its handle over a range'],
    [gridLabelIds.editDialogPointDone, 'Done'],
    [gridLabelIds.editDialogPointCancel, 'Cancel'],
    [reloadNoticeLabelIds.stylesheet, 'This page holds another version\'s stylesheet. Reload the page.'],
    ...findPanelWords,
    ...filterPanelWords,
    ...refusalWords,
    ...rowCommandRefusalWords,
    ...pendingCommitWords,
    ...errorStepWords,
    ...markWords,
    ...selectionWords,
    ...rowWords,
    ...emptyWords,
    ...copyNoticeWords,
    ...summaryWords,
    ...errorCountWords,
    ...columnWidthWords,
    ...computedColumnWords,
    ...filterBuilderWords,
    ...columnPanelWords,
    ...columnEditorWords,
    ...historyWords,
    ...rowHeightWords,
]);

/**
 * What the built-in menu calls a command: the built-in English for one of the core's, and the id itself for
 * any other. A Consumer's command that reaches the built-in menu unlabelled then says what it is, rather than
 * showing a blank (ADR-0036).
 */
export function builtInCommandLabel(id: string): string {
    return words.get(id) ?? id;
}

/** Every id the built-in Chrome has English for: the ids a Consumer's `commandLabel` answers to give the core's own
 * words another language, as an adapter that cannot hand a function across asks them up front. */
export function builtInLabelIds(): readonly string[] {
    return Object.freeze([...words.keys()]);
}
