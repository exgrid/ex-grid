// The Sheet's commands in the grid's context menu, the words of the menu, and the insertion and the deletion of rows
// and columns (ADR-0050 item 14, ADR-0071).

import type { GridCommand, GridContextMenuContext } from '@ex-grid/core';
import type { SheetEdit } from '@ex-grid/sheet-engine';
import type { SheetRow } from '../sheet-row';
import type { SheetWords } from '../sheet-words';
import { sheetContextCommands, sheetCommandWord } from '../sheet-context-commands';
import { sheetStructureEditFor, type SheetStructureKey } from '../sheet-structure-keys';
import type { SheetHost } from './sheet-host';
import type { SheetOptions } from '../sheet-options';

/** What the commands of the menu ask of the Sheet. */
export type SheetCommandsHost = Pick<SheetHost,
    'annotations' | 'extent' | 'formatCells' | 'frame' | 'hiding' | 'merging' | 'notice' | 'operations' | 'options' | 'refusals' | 'selectionNow'
    | 'sorting' | 'source' | 'words'>;

function commandLabelOf(words: SheetWords, consumer: ((id: string) => string | undefined) | undefined): (id: string) => string | undefined {
    if (consumer === undefined) return id => sheetCommandWord(words, id);
    return id => {
        const given: unknown = consumer(id);
        if (given !== undefined && typeof given !== 'string') throw new TypeError(`commandLabel answers a word or undefined, not ${typeof given} (ADR-0036).`);
        return given ?? sheetCommandWord(words, id);
    };
}

/** The commands the Sheet adds to its grid's menu, and the words of all of them. */
export class SheetCommands {
    readonly #sheet: SheetCommandsHost;
    /** The grid's commandLabel: the Consumer's word for an id first, the empty string that silences a refusal among
     * them, then the Sheet's word for one of its own ids, and otherwise none, so the grid words the rest. A new
     * function only when the words or the Consumer's commandLabel change, so the grid words its menu again then and
     * only then. */
    label: (id: string) => string | undefined;

    constructor(sheet: SheetCommandsHost) {
        this.#sheet = sheet;
        this.label = commandLabelOf(sheet.words, sheet.options.commandLabel);
    }

    /** The words of the grid's ids, which are others. */
    wordAgain(consumer: SheetOptions['commandLabel']): void {
        this.label = commandLabelOf(this.#sheet.words, consumer);
        this.#sheet.frame.wordStylesheetNotice();
    }

    /** Inserting and deleting the rows or columns the Selection spans, and Format Cells (ADR-0071), after the grid's
     * clipboard commands, as C#'s ContextCommandsFor adds them. */
    readonly contextCommands = (context: GridContextMenuContext<SheetRow>): readonly GridCommand[] => sheetContextCommands(context.selection, this.#sheet.extent, this.#sheet.source.places, {
        structure: edit => { this.structure(edit); },
        hide: (rows, hide, ranges) => { this.#sheet.hiding.hideByUser(rows, hide, ranges); },
        merge: kind => { this.#sheet.merging.mergeByUser(kind); },
        sort: kind => { this.#sheet.sorting.sortByUser(kind); },
        formatCells: () => { this.#sheet.formatCells.openByUser(); },
        annotation: this.#sheet.annotations.actions(),
    });

    /** A structural command from the menu: one step on the undo stack; refused while an edit is open, or by the
     * engine, it changes nothing and the notice says why (ADR-0048). */
    structure(edit: SheetEdit): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.editIsOpen)) return;
        this.#sheet.refusals.orTold(() => { this.#sheet.operations.perform(edit); });
    }

    /** Ctrl+Plus and Ctrl+Minus: over whole rows they insert or delete those rows, over whole columns those columns,
     * each one step; over any other Selection, and while an edit is open, nothing changes and the notice says why
     * (ADR-0050 item 14). */
    onStructureKey(kind: SheetStructureKey): void {
        const insert = kind === 'insert';
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.structureKeyWhileEditing(insert))) return;
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || selection.isEmpty) return;
        const edit = sheetStructureEditFor(kind, selection, this.#sheet.extent, range => this.#sheet.source.places.span(range));
        if (edit === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.structureKeyNeedsWholeRowsOrColumns(insert));
            return;
        }
        this.#sheet.refusals.orTold(() => { this.#sheet.operations.perform(edit); });
    }
}
