// The Name Box (ADR-0051, ADR-0832): it shows the Focus's address, or the Defined Name the Selection is, and what is
// typed in it goes to a place or names the Selection.

import type { CellPosition, SelectionRange } from '@ex-grid/core';
import { CellAddress, CellRange, SheetEdit, whyNotADefinedName, type Workbook } from '@ex-grid/sheet-engine';
import { absoluteText, nameOfRange, readNameBoxPlace, tableData, type NameBoxPlace } from '../name-box-text';
import type { SheetHost } from './sheet-host';

/** What the Name Box asks of the Sheet. */
export type SheetNameBoxHost = Pick<SheetHost,
    'commands' | 'goTo' | 'notice' | 'rangeOf' | 'select' | 'selectionNow' | 'source' | 'words' | 'workbook'>;

/** What the Name Box shows, and what a text typed in it does. */
export class SheetNameBox {
    readonly #sheet: SheetNameBoxHost;
    // The Name Box's label for the Focus: the Sheet's address of the cell the grid shows there (ADR-0731 section 3).
    // While the Selection is exactly the place a Defined Name stands for, that name (ADR-0832), as Excel's shows. Another
    // function once the names change, so the grid asks it again.
    #label = this.#labelNow();
    // The names the label was made over: the Workbook's list is another once any of them changes.
    #namesLabelled: Workbook['heldNames'] | undefined;

    constructor(sheet: SheetNameBoxHost) {
        this.#sheet = sheet;
    }

    #labelNow(): (focus: CellPosition, range?: SelectionRange) => string {
        return (focus, range) => {
            const nameOf = (covered: CellRange): string | undefined => nameOfRange(this.#sheet.workbook, this.#sheet.source.sheet, covered);
            const named = range === undefined ? undefined : nameOf(this.#namedBy(range)) ?? nameOf(this.#sheet.rangeOf(range));
            return named === undefined ? this.#sheet.source.places.address(focus).toString() : named;
        };
    }

    // What a name given to a Selection stands for: one Merged Cell selected is its first cell, which holds its Entry
    // (ADR-0877 section 6), and every other range is itself.
    #namedBy(range: SelectionRange): CellRange {
        const covered = this.#sheet.rangeOf(range);
        const merged = this.#sheet.source.sheet.mergedCells.at(covered.first);
        return merged?.contains(covered.last) === true ? new CellRange(merged.first) : covered;
    }

    /** The label for the grid: another function once the Workbook's names are others. */
    label(): (focus: CellPosition, range?: SelectionRange) => string {
        if (this.namesMoved) {
            this.#namesLabelled = this.#sheet.workbook.heldNames;
            this.#label = this.#labelNow();
        }
        return this.#label;
    }

    /** Whether the names are others than those the label was made over: the Name Box names a Defined Name's place
     * (ADR-0832). */
    get namesMoved(): boolean {
        return this.#namesLabelled !== this.#sheet.workbook.heldNames;
    }

    // What was typed into the Name Box, read as a Defined Name (ADR-0832), as Excel's: the place it stands for; 'answered'
    // where it stands for none, which is said, or where no such name is defined and it is now, for the Selection.
    #placeOfName(typed: string): NameBoxPlace | 'answered' | undefined {
        const name = typed.trim();
        const shown = this.#sheet.source.sheet;
        const at = this.#sheet.workbook.rangeOfName(name, shown.name);
        if (at !== undefined) return { sheet: at.sheet.name, range: at.range };
        // A Sheet Table's name goes to its data, as Excel's does (ADR-0833).
        const found = this.#sheet.workbook.findTable(name);
        if (found !== undefined) return { sheet: found.sheet.name, range: tableData(found.table) };
        if (whyNotADefinedName(name) !== undefined) return undefined;
        if (this.#sheet.workbook.findName(name, undefined, shown) !== undefined) {
            this.#sheet.notice.tell(this.#sheet.words.nameOfNoPlace(name));
            return 'answered';
        }
        const ranges = this.#sheet.selectionNow?.ranges;
        const only = ranges?.[0];
        if (ranges === undefined || only === undefined || ranges.length > 1) {
            this.#sheet.notice.tell(this.#sheet.words.nameNeedsOneRange(name));
            return 'answered';
        }
        this.#sheet.notice.clear();
        this.#sheet.commands.structure(SheetEdit.defineName(name, `=${absoluteText(this.#namedBy(only))}`));
        return 'answered';
    }

    /** What was typed into the Name Box, read as a place: a range of the Sheet shown, or of the Sheet named before it,
     * which is shown with the place selected (ADR-0051; ADR-0331 §5). */
    readonly onEntered = (typed: string): void => {
        const place = readNameBoxPlace(typed) ?? this.#placeOfName(typed);
        if (place === 'answered') return;
        const sheet = place === undefined ? undefined : place.sheet === undefined ? this.#sheet.source.sheet : this.#sheet.workbook.find(place.sheet);
        if (place === undefined || sheet === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.addressUnreadable(typed));
            return;
        }
        // A hidden Sheet is not shown by a place typed: unhidden first, as Excel's Go To does nothing there (ADR-0735 section 4).
        if (sheet.isHidden) {
            this.#sheet.notice.tell(this.#sheet.words.goToHiddenSheet(sheet.name));
            return;
        }
        // Whole columns and whole rows are the Sheet Size's; a place past it is refused by name (ADR-0460).
        const range = this.#sheet.workbook.size.fit(place.range);
        if (range === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.addressPastEdge(typed.trim(), this.#sheet.workbook.size.lastCell));
            return;
        }
        // A place whose first cell the Sheet hides is refused, and said: Excel would put the Focus there unseen, where
        // typing changes a cell nobody sees (ADR-0731 section 4).
        const hidden = sheet.hiddenRows.has(range.first.row) ? this.#sheet.words.goToHiddenRow(range.first.row + 1)
            : sheet.hiddenColumns.has(range.first.column) ? this.#sheet.words.goToHiddenColumn(CellAddress.columnName(range.first.column)) : undefined;
        if (hidden !== undefined) {
            this.#sheet.notice.tell(hidden);
            return;
        }
        this.#sheet.notice.clear();
        this.#sheet.goTo(sheet);
        this.#sheet.select(range);
    };
}
