// The widths of columns and the heights of rows (ADR-0046, ADR-0872): as the user drags them, as the Consumer fits
// them, and as a column widens for a number that no longer fits, once the face it is painted in has loaded (ADR-0875
// section 3).

import type { GridColumnWidthChange, GridRowHeightChange } from '@ex-grid/core';
import { CellAddress, CellRange, SheetEdit, type Sheet, type WorkbookChange, type WorkbookStep } from '@ex-grid/sheet-engine';
import { charactersOfColumn, type ColumnFit } from '../sheet-columns';
import { pointsOf, sheetRowsOf } from '../sheet-heights';
import { LateFonts } from '../sheet-late-fonts';
import type { SheetHost } from './sheet-host';

/** What the widths and heights ask of the Sheet. */
export type SheetSizesHost = Pick<SheetHost,
    'alive' | 'changed' | 'element' | 'extent' | 'looks' | 'notice' | 'operations' | 'refusals' | 'selection' | 'sheetChanged' | 'source'
    | 'words' | 'workbook'>;

/** Sets the widths and the heights the Sheet records. */
export class SheetSizes {
    readonly #sheet: SheetSizesHost;
    // What was widened before a face it is painted in had loaded, judged again once it has (ADR-0875 section 3).
    readonly #lateFonts: LateFonts;
    // A resize of several whole columns, reported a column at a time: its first step, and the columns still to
    // come, which join that step on the undo stack (FN-12c, ADR-0048).
    #resizing: { readonly first: WorkbookStep; readonly pending: Set<number> } | undefined;

    constructor(sheet: SheetSizesHost) {
        this.#sheet = sheet;
        this.#lateFonts = new LateFonts(sheet.element, () => { this.#faceLoaded(); });
    }

    /** `fitColumns` of the handle: every Sheet's columns made wide enough for what their cells show. */
    fitColumns(): void {
        this.#sheet.alive();
        for (const sheet of this.#sheet.workbook.sheets) {
            if (sheet.isProtected) continue;
            const { widths, fonts } = this.#sheet.looks.columns.fittedTo(sheet, this.#sheet.looks.fonts);
            this.#lateFonts.fitted(fonts, this.#sheet.workbook.normalFont, this.#sheet.looks.fonts);
            for (const [column, characters] of widths) {
                const change = sheet.setAutomaticColumnWidth(CellRange.wholeColumns(column, column), characters);
                if (sheet === this.#sheet.source.sheet) this.#sheet.sheetChanged([change], false);
            }
        }
    }

    /** A column the user resized: its width recorded as theirs, in characters, one step of the undo stack. */
    readonly onColumnWidthChanged = (change: GridColumnWidthChange): void => {
        const column = CellAddress.tryParseColumn(change.column);
        if (column === undefined) throw new Error(`Internal: '${change.column}' is not one of the Sheet's columns.`);
        const characters = charactersOfColumn(change.widthPx, this.#sheet.looks.columns.metrics);
        if (characters === undefined) return;
        // The width is recorded as the user's, so an entry never widens the column again (ADR-0046).
        const sheet = this.#sheet.source.sheet;
        // A resize taken before the Sheet was protected and heard after it: the width stays (ADR-0650 section 4).
        if (this.#sheet.refusals.refusedByProtection()) return;
        const step = this.#sheet.workbook.do(sheet.name, SheetEdit.setColumnWidth(CellRange.wholeColumns(column, column), characters));
        const resizing = this.#resizing;
        if (resizing !== undefined && resizing.pending.delete(column) && this.#sheet.operations.history.tryExtend(resizing.first, step)) {
            if (resizing.pending.size === 0) this.#resizing = undefined;
        } else {
            this.#sheet.operations.history.record([step], sheet);
            // The whole columns the grid resizes with this one, from the Selection it chose them by (FN-12c).
            const places = this.#sheet.source.places;
            const resized = this.#sheet.selection === undefined ? [] : this.#sheet.selection.wholeColumns(this.#sheet.extent).map(c => places.sheetColumn(c));
            this.#resizing = resized.includes(column) && resized.length > 1 ? { first: step, pending: new Set(resized.filter(c => c !== column)) } : undefined;
        }
        this.#sheet.changed([step.change]);
    };

    /** The resize of several whole columns under way ends: a column resized after this is a step of its own. */
    endResize(): void {
        this.#resizing = undefined;
    }

    /** The rows the user made taller or shorter, by their edge or by the Row height… form, or fitted to their text
     * again (ADR-0871, ADR-0873): one step of the undo stack over the rows the grid shows among them. */
    readonly onRowHeightChanged = (change: GridRowHeightChange): void => {
        const snapshot = this.#sheet.source.snapshot();
        // Positions read under another order name other rows (ADR-0011).
        if (change.rowSequenceVersion !== snapshot.rowSequenceVersion) return;
        // A gesture taken before the Sheet was protected and heard after it: the height stays (ADR-0650 section 4).
        if (this.#sheet.refusals.refusedByProtection()) return;
        if (change.heightPx !== undefined && this.#sheet.source.pastWhatScrollsWith(change.rows, change.heightPx)) {
            this.#sheet.notice.tell(this.#sheet.words.rowsTooTall);
            return;
        }
        this.#sheet.operations.perform(SheetEdit.setRowHeights(sheetRowsOf(this.#sheet.source.places, change.rows), change.heightPx === undefined ? undefined : pointsOf(change.heightPx)));
    };

    /** The columns the numbers of `cells` no longer fit, widened in the operation that began with `first`; and widened
     * again in it once a face they are painted in that is still to load has (ADR-0875 section 3). */
    widen(first: WorkbookStep, sheet: Sheet, cells: readonly CellRange[]): readonly WorkbookStep[] {
        const { widths, fonts } = this.#sheet.looks.columns.widenedBy(sheet, cells, this.#sheet.looks.fonts);
        this.#lateFonts.entered({ first, sheet, cells }, fonts, this.#sheet.looks.fonts);
        return this.#widenTo(sheet, widths);
    }

    #widenTo(sheet: Sheet, widths: ColumnFit['widths']): readonly WorkbookStep[] {
        return widths.map(([column, characters]) => this.#sheet.workbook.do(sheet.name, SheetEdit.setAutomaticColumnWidth(CellRange.wholeColumns(column, column), characters)));
    }

    // What waited for a face, judged again once it has loaded: the Sheet's own columns first, whose characters may be its.
    #faceLoaded(): void {
        this.#sheet.looks.fontLoaded();
        this.widenLate();
        if (this.#lateFonts.takeFits()) this.fitColumns();
    }

    /** The faces to wait for are another font's: what waited is judged by those there now. */
    waitForFontsAnew(): void {
        this.#lateFonts.stop();
        this.#faceLoaded();
    }

    /** Nothing waits for a face any more. */
    forgetLateFonts(): void {
        this.#lateFonts.clear();
    }

    /** The columns of the entries that waited for a face, judged by the faces there now. A column only grows, as in the
     * entry, and one the user has sized since stays; the wider width is a part of the entry's operation, so one undo
     * puts back both. */
    widenLate(): void {
        const changes: WorkbookChange[] = [];
        for (const { first, sheet, cells } of this.#lateFonts.entriesOn(this.#sheet.operations.history)) {
            if (sheet.isProtected || !this.#sheet.workbook.sheets.includes(sheet)) continue;
            const { widths, fonts } = this.#sheet.looks.columns.widenedBy(sheet, cells, this.#sheet.looks.fonts);
            this.#lateFonts.wait(fonts, this.#sheet.workbook.normalFont, this.#sheet.looks.fonts);
            for (const step of this.#widenTo(sheet, widths)) {
                this.#sheet.operations.history.extend(first, step);
                changes.push(step.change);
            }
        }
        if (changes.length > 0) this.#sheet.changed(changes, true, false);
    }
}
