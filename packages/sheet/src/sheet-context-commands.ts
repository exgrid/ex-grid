// ExSheet's Context Menu commands (ADR-0036), C#'s SheetCommandIds and ContextCommandsFor: inserting and deleting the
// rows or columns the Selection spans, hiding and unhiding them over whole rows or whole columns (ADR-0731), what is
// said about the Focus's cell (ADR-0776), and Format Cells (ADR-0071). A command carries no label: the menu asks the grid's `commandLabel` for the wording of an id, which
// the Sheet answers from its words for its own ids.

import type { GridCommand, GridExtent, SelectionRange } from '@ex-grid/core';
import { SheetEdit, type CellRange } from '@ex-grid/sheet-engine';
import type { SheetAnnotationCommand } from './sheet-annotations';
import { sheetFindLabelIds } from './sheet-find-panel';
import type { SheetPlaces } from './sheet-places';
import type { SheetContextCommand, SheetFindWithinWord, SheetSortChoice, SheetWords } from './sheet-words';

/** The ids of the commands ExSheet adds to the grid's Context Menu, as C#'s SheetCommandIds spells them. */
export const sheetCommandIds: Readonly<Record<SheetContextCommand, string>> = Object.freeze({
    insertRows: 'exsheet.insert-rows',
    deleteRows: 'exsheet.delete-rows',
    insertColumns: 'exsheet.insert-columns',
    deleteColumns: 'exsheet.delete-columns',
    hideRows: 'exsheet.hide-rows',
    unhideRows: 'exsheet.unhide-rows',
    hideColumns: 'exsheet.hide-columns',
    unhideColumns: 'exsheet.unhide-columns',
    mergeCells: 'exsheet.merge-cells',
    unmergeCells: 'exsheet.unmerge-cells',
    sortAscending: 'exsheet.sort-ascending',
    sortDescending: 'exsheet.sort-descending',
    customSort: 'exsheet.custom-sort',
    newComment: 'exsheet.new-comment',
    newNote: 'exsheet.new-note',
    replyToComment: 'exsheet.reply-to-comment',
    deleteComment: 'exsheet.delete-comment',
    editNote: 'exsheet.edit-note',
    deleteNote: 'exsheet.delete-note',
    formatCells: 'exsheet.format-cells',
});

const commands: readonly SheetContextCommand[] = [
    'insertRows', 'deleteRows', 'insertColumns', 'deleteColumns', 'hideRows', 'unhideRows', 'hideColumns', 'unhideColumns', 'mergeCells', 'unmergeCells',
    'sortAscending', 'sortDescending', 'customSort', 'newComment', 'newNote', 'replyToComment', 'deleteComment', 'editNote', 'deleteNote', 'formatCells',
];
const commandOfId: ReadonlyMap<string, SheetContextCommand> = new Map(commands.map(command => [sheetCommandIds[command], command]));

const findWords: readonly SheetFindWithinWord[] = ['within', 'withinSheet', 'withinWorkbook'];
const findWordOfId: ReadonlyMap<string, SheetFindWithinWord> = new Map(findWords.map(word => [sheetFindLabelIds[word], word]));

/** The Sheet's word for one of its own ids the grid shows, a Context Menu command's or the find panel's Within, or
 * `undefined` for an id that is not ExSheet's. */
export function sheetCommandWord(words: SheetWords, id: string): string | undefined {
    const command = commandOfId.get(id);
    if (command !== undefined) return words.command(command);
    const find = findWordOfId.get(id);
    return find === undefined ? undefined : words.findWithin(find);
}

/** What the commands do, as the Sheet does them: a structural edit, each one step on the undo stack; the Sheet's rows
 * or columns of each range hidden or shown, no step (ADR-0731); and Format Cells opened by the user. */
export interface SheetContextActions {
    readonly structure: (edit: SheetEdit) => void;
    readonly hide: (rows: boolean, hide: boolean, ranges: readonly CellRange[]) => void;
    /** Merge Cells or Unmerge Cells over the Selection, as the toolbar's list does it (ADR-0877). */
    readonly merge: (kind: 'mergeCells' | 'unmergeCells') => void;
    /** Sort A to Z, Sort Z to A or Custom Sort… over the Selection, as the toolbar's Sort menu does it (ADR-0732). */
    readonly sort: (kind: SheetSortChoice) => void;
    readonly formatCells: () => void;
    /** What the menu offers for what is said about the Focus's cell, by what it has now (ADR-0776 section 4). */
    readonly annotation: readonly { readonly command: SheetAnnotationCommand; readonly invoke: () => void }[];
}

/**
 * The Sheet's commands for a Context Menu opened over `selection`, the grid's positions, which `places` turns into the
 * Sheet's rows and columns: a span over hidden rows covers them, as Excel's 4:7 over hidden 5 and 6 is four rows
 * (ADR-0731 section 3). Rows and columns are places, so the Row Sequence Version does not move and the Selection stays
 * where it was (ADR-0046). A Selection of several ranges has no one span to act on, so the structural commands are
 * unavailable for it rather than guessing one; Format Cells acts on every range of the Selection, so it stands for
 * several as for one. Hide and Unhide are the headings' commands, as Excel's are: offered for rows over a Selection of
 * whole rows, which a press on the Row Headings makes, and for columns over whole columns, acting on every range.
 */
export function sheetContextCommands(selection: readonly SelectionRange[], extent: GridExtent, places: SheetPlaces,
    actions: SheetContextActions): readonly GridCommand[] {
    const span = selection.length === 1 ? selection[0] : undefined;
    const structure = (id: string, edit: (range: CellRange) => SheetEdit): GridCommand => ({
        id,
        enabled: span !== undefined,
        invoke: () => {
            if (span === undefined) throw new Error('Internal: a disabled command is never run.');
            actions.structure(edit(places.span(span)));
        },
    });
    const hiding = (rows: boolean): readonly GridCommand[] => {
        const whole = selection.length > 0 && selection.every(range => rows
            ? range.leftColumn === 0 && range.columnCount === extent.columnCount
            : range.topRow === 0 && range.rowCount === extent.rowCount);
        if (!whole) return [];
        const ranges = selection.map(range => places.span(range));
        return [
            { id: rows ? sheetCommandIds.hideRows : sheetCommandIds.hideColumns, enabled: true, invoke: () => { actions.hide(rows, true, ranges); } },
            { id: rows ? sheetCommandIds.unhideRows : sheetCommandIds.unhideColumns, enabled: true, invoke: () => { actions.hide(rows, false, ranges); } },
        ];
    };
    // Merge Cells where a range is more than the one cell a Merged Cell is, Unmerge Cells where one is merged (ADR-0877 section 2).
    const merging = (): readonly GridCommand[] => {
        const merged = places.mergedCells;
        const ranges = selection.map(range => places.range(range));
        const merge = ranges.some(range => range.cellCount > 1 && merged.at(range.first)?.equals(range) !== true);
        const unmerge = ranges.some(range => merged.touching(range).length > 0);
        return [
            ...(merge ? [{ id: sheetCommandIds.mergeCells, enabled: true, invoke: () => { actions.merge('mergeCells'); } }] : []),
            ...(unmerge ? [{ id: sheetCommandIds.unmergeCells, enabled: true, invoke: () => { actions.merge('unmergeCells'); } }] : []),
        ];
    };
    return [
        structure(sheetCommandIds.insertRows, r => SheetEdit.insertRows(r.first.row, r.rowCount)),
        structure(sheetCommandIds.deleteRows, r => SheetEdit.deleteRows(r.first.row, r.rowCount)),
        structure(sheetCommandIds.insertColumns, r => SheetEdit.insertColumns(r.first.column, r.columnCount)),
        structure(sheetCommandIds.deleteColumns, r => SheetEdit.deleteColumns(r.first.column, r.columnCount)),
        ...hiding(true),
        ...hiding(false),
        ...merging(),
        // Excel's Sort submenu, flat (ADR-0732 section 5): several ranges are refused when it runs, in Excel's words.
        { id: sheetCommandIds.sortAscending, enabled: selection.length > 0, invoke: () => { actions.sort('ascending'); } },
        { id: sheetCommandIds.sortDescending, enabled: selection.length > 0, invoke: () => { actions.sort('descending'); } },
        { id: sheetCommandIds.customSort, enabled: selection.length > 0, invoke: () => { actions.sort('custom'); } },
        ...actions.annotation.map(({ command, invoke }) => ({ id: sheetCommandIds[command], enabled: true, invoke })),
        { id: sheetCommandIds.formatCells, enabled: selection.length > 0, invoke: actions.formatCells },
    ];
}
