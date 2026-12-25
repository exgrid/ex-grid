// Hidden rows and columns (ADR-0731): hidden and shown again by a key, a menu and the Consumer.

import type { CellRange, Sheet } from '@ex-grid/sheet-engine';
import type { SheetHidingKey } from '../sheet-hiding-keys';
import type { SheetHost } from './sheet-host';

/** What the hiding of rows and columns asks of the Sheet. */
export type SheetHidingHost = Pick<SheetHost,
    'changed' | 'documents' | 'find' | 'forgetView' | 'frame' | 'namedForCode' | 'notice' | 'panels' | 'refusals' | 'selectionNow'
    | 'showPlacesMoved' | 'source' | 'words' | 'workbook'>;

// Runs of positions, merged where they meet or overlap, in order: each hidden or shown once (ADR-0731).
function mergedRuns(runs: readonly { readonly first: number; readonly count: number }[]): { readonly first: number; readonly count: number }[] {
    const merged: { first: number; count: number }[] = [];
    for (const run of runs.toSorted((a, b) => a.first - b.first)) {
        const last = merged.at(-1);
        if (last !== undefined && run.first <= last.first + last.count) last.count = Math.max(last.count, run.first + run.count - last.first);
        else merged.push({ first: run.first, count: run.count });
    }
    return merged;
}

/** Hides rows and columns, and shows them again. */
export class SheetHiding {
    readonly #sheet: SheetHidingHost;

    constructor(sheet: SheetHidingHost) {
        this.#sheet = sheet;
    }

    /** `hideRows`, `unhideRows`, `hideColumns` and `unhideColumns` of the handle. */
    hideByCode(rows: boolean, hide: boolean, start: number, count: number, sheet?: string): boolean {
        return this.#hide(this.#sheet.namedForCode(sheet), rows, hide, [{ first: start, count }]);
    }

    /** The user's Hide or Unhide over the Sheet's `ranges`, from the Context Menu or a key (ADR-0731 section 5):
     * refused while an edit is open, over a Protected Sheet, and where it would hide every row or column, the notice
     * saying why. */
    hideByUser(rows: boolean, hide: boolean, ranges: readonly CellRange[]): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.hidingWhileEditing)) return;
        if (this.#sheet.refusals.refusedByProtection()) return;
        const sheet = this.#sheet.source.sheet;
        const runs = mergedRuns(ranges.map(range => (rows
            ? { first: range.first.row, count: range.rowCount } : { first: range.first.column, count: range.columnCount })));
        if (hide) {
            const hidden = rows ? sheet.hiddenRows : sheet.hiddenColumns;
            const shown = rows ? this.#sheet.source.places.rowCount : this.#sheet.source.places.columnCount;
            const hiding = runs.reduce((sum, run) => sum + run.count - (hidden.hiddenBefore(run.first + run.count) - hidden.hiddenBefore(run.first)), 0);
            if (hiding >= shown) {
                this.#sheet.notice.tell(this.#sheet.words.hideEvery(rows));
                return;
            }
        }
        this.#hide(sheet, rows, hide, runs);
    }

    /** A hiding key over the Selection (ADR-0731 section 5): the rows or the columns every range spans. */
    onKey(kind: SheetHidingKey): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.hidingWhileEditing)) return;
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || selection.isEmpty) return;
        this.hideByUser(kind !== 'hideColumns', kind !== 'unhideRows', selection.ranges.map(range => this.#sheet.source.places.span(range)));
    }

    // Rows or columns of `sheet` hidden or shown, run by run (ADR-0731 sections 1 and 3): no step, and the undo stack
    // stays as it is. On the Sheet shown the grid is shown the new mapping under a new Row Sequence Version, scrolled
    // where it was, and the Selection is mapped through it; another Sheet's view, read under the mapping it had, is
    // dropped, so it opens on A1. The document is raised. Answers whether anything changed.
    #hide(sheet: Sheet, rows: boolean, hide: boolean, runs: readonly { readonly first: number; readonly count: number }[]): boolean {
        const before = rows ? sheet.hiddenRows : sheet.hiddenColumns;
        const shown = sheet === this.#sheet.source.sheet;
        const changes = runs.map(({ first, count }) => {
            if (rows) return hide ? this.#sheet.workbook.hideRows(sheet.name, first, count) : this.#sheet.workbook.unhideRows(sheet.name, first, count);
            return hide ? this.#sheet.workbook.hideColumns(sheet.name, first, count) : this.#sheet.workbook.unhideColumns(sheet.name, first, count);
        });
        if ((rows ? sheet.hiddenRows : sheet.hiddenColumns).equals(before)) return false;
        if (!shown) {
            this.#sheet.forgetView(sheet);
            this.#sheet.changed(changes);
            return true;
        }
        this.#sheet.find.dropMatches();
        this.#sheet.panels.endForChange();
        this.#sheet.notice.clear();
        this.#sheet.showPlacesMoved();
        this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }
}
