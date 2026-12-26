// What the grid's gestures write: an edit, a paste, a fill and a clear, each one step (ADR-0048), and the copy a paste
// of the Sheet's own cells is read from. Over rows a filter hides, only the rows shown are written (ADR-0733).

import type {
    CellPosition, GridClearIntent, GridCopyAnswer, GridCopyRequest, GridEditIntent, GridFillIntent, GridPasteIntent, SelectionRange,
} from '@ex-grid/core';
import { CellAddress, CellRange, Entry, SheetEdit, Value, type FillDirection, type SheetRefusal } from '@ex-grid/sheet-engine';
import { Finishable, inSlices } from '../../../shared/src/in-slices';
import { elementAt } from '../must';
import { exactNumberFor, isTooNarrowToShow, refusedIn, typedFor } from '../sheet-clipboard';
import { sheetCopyAnswer, sheetCopySteps, type SheetCopied, type SheetOwnCopy } from '../sheet-copy';
import type { SheetRow } from '../sheet-row';
import type { SheetHost } from './sheet-host';

/** What the grid's writes ask of the Sheet. */
export type GridWritesHost = Pick<SheetHost,
    'goTo' | 'notice' | 'operations' | 'rangeOf' | 'refusals' | 'selectionNow' | 'source' | 'words' | 'workbook'>;

/** The cell the first pasted field ExSheet marked refused was copied from, in the order of the copied block, or
 * `undefined` for a paste that holds none. */
function firstRefusedIn(intent: GridPasteIntent): CellAddress | undefined {
    const source = intent.plan.source;
    for (const range of intent.plan.targets) {
        // Every field of the block lands in each target range, from its top-left (ADR-0014).
        for (let row = 0; row < Math.min(source.rows, range.rowCount); row++) {
            for (let column = 0; column < Math.min(source.columns, range.columnCount); column++) {
                const from = refusedIn(intent.markFor({ row: range.topRow + row, column: range.leftColumn + column }));
                if (from !== undefined) return from;
            }
        }
    }
    return undefined;
}

/** Each row of `runs`, in order, with the first and last column its run writes. */
function* rowsOf(runs: readonly CellRange[]): Generator<readonly [row: number, first: number, last: number]> {
    for (const { first, last } of runs) {
        for (let row = first.row; row <= last.row; row++) yield [row, first.column, last.column];
    }
}

function firstTarget(intent: GridPasteIntent): SelectionRange {
    const [first] = intent.plan.targets;
    if (first === undefined) throw new Error('Internal: a paste names at least one target.');
    return first;
}

/** What a block's fields put in the cells: texts, each read as typed, and numbers a grid's own copy says exactly
 * (ADR-0048). */
interface PastedFields {
    readonly typed: readonly (readonly [CellAddress, string])[];
    readonly exact: readonly (readonly [CellAddress, Entry])[];
}

/** Answers the grid's intents to write, and its copies. */
export class GridWrites {
    readonly #sheet: GridWritesHost;
    // The copy last put on the clipboard, whose Entries a paste of exactly it carries (ADR-0048), and the sentence a
    // copy of the Sheet's own was last refused with (ADR-0049).
    #ownCopy: SheetOwnCopy | undefined;

    constructor(sheet: GridWritesHost) {
        this.#sheet = sheet;
    }

    // Whether the Selection is one range that holds the grid's `range`.
    #selectionHolds(range: SelectionRange): boolean {
        const selection = this.#sheet.selectionNow;
        if (selection?.ranges.length !== 1) return false;
        const [only] = selection.ranges;
        return only !== undefined && only.topRow <= range.topRow && only.leftColumn <= range.leftColumn
            && range.topRow + range.rowCount <= only.topRow + only.rowCount
            && range.leftColumn + range.columnCount <= only.leftColumn + only.columnCount;
    }

    // Whether `range` spans a row its Sheet's AutoFilter leaves out.
    #spansFiltered(range: CellRange): boolean {
        return this.#sheet.source.sheet.filteredRows.hasAny(range.first.row, range.last.row);
    }

    // The runs of `range`'s rows a write over it reaches: the rows shown where it spans rows the AutoFilter leaves
    // out, and otherwise the whole of it, the rows hidden by hand included (ADR-0733 section 5, ADR-0731 section 4).
    #writtenRunsOf(range: CellRange): readonly CellRange[] {
        if (!this.#spansFiltered(range)) return [range];
        return this.#sheet.source.places.hiddenRows.shownRowsOf(range);
    }

    // Those runs where each cell of `range` takes the same: a Merged Cell a part of which is shown holds its Entry in
    // its first cell, whose row may be left out, so that cell is written too (ADR-0877 section 6).
    #filledRunsOf(range: CellRange): readonly CellRange[] {
        const runs = this.#writtenRunsOf(range);
        const { places, sheet } = this.#sheet.source;
        const firsts = sheet.mergedCells.touching(range).map(({ first }) => first)
            .filter(first => range.contains(first) && !runs.some(run => run.contains(first)) && places.position(first) !== undefined);
        return [...runs, ...firsts.map(first => new CellRange(first))];
    }

    /** An edit committed, or a Replace of the grid's: the text entered in its cell as one step, which wraps a cell a
     * text with a line break was typed into (ADR-0873). */
    readonly onEdit = (intent: GridEditIntent<SheetRow>): void => {
        const column = CellAddress.tryParseColumn(intent.column);
        if (column === undefined) throw new Error(`Internal: '${intent.column}' is not one of the Sheet's columns.`);
        // A Formula committed while another Sheet is shown lands on the Sheet it was typed on (ADR-0331 §5).
        if (intent.row.sheet !== this.#sheet.source.sheet) {
            if (!this.#sheet.workbook.sheets.includes(intent.row.sheet)) {
                intent.refuse(this.#sheet.words.editSheetGone);
                return;
            }
            // Shown, and told, before the commit, which may yet be refused.
            this.#sheet.goTo(intent.row.sheet);
        }
        const address = intent.row.placeAt(column);
        try {
            const cell = [new CellRange(address)];
            this.#sheet.operations.perform(SheetEdit.enter(address, intent.value), undefined, cell, undefined, cell);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            // Refused, so the grid holds the edit with the reason, or a Replace names the cell, rather than taking a
            // write that did not happen as made. The column's verdict rejects an unreadable Formula before the intent
            // is raised (ADR-0034); this is the net under it.
            intent.refuse(this.#sheet.refusals.sentenceOf(error));
        }
    };

    /** A copy (ADR-0050 item 9, ADR-0048): the engine copies the range, so the clipboard carries the Values exactly as
     * the engine gives them however far the range runs beyond the Window, and a copy reaching #GETTING_DATA is
     * refused in the engine's words (ADR-0049). The Entries of a one-range copy are kept, so that a paste of exactly
     * this block back into the Sheet carries them. */
    readonly copyAnswer = (request: GridCopyRequest): GridCopyAnswer => {
        return this.#copied(sheetCopyAnswer(this.#sheet.source.sheet, request, this.#refusedWords, this.#sheet.source.places));
    };

    /** A copy of more cells than one task writes, made a part at a time while the Sheet goes on answering (ADR-0980). What is
     * copied is the Sheet as it stood when the copy was asked for: before anything of the Workbook changes, an edit or a
     * Linked Table's push, the rest is made at once. */
    readonly copyAnswerAsync = async (request: GridCopyRequest, signal: AbortSignal, tell: (share: number) => void): Promise<GridCopyAnswer> => {
        const copying = new Finishable(sheetCopySteps(this.#sheet.source.sheet, request, this.#refusedWords, this.#sheet.source.places));
        const stop = this.#sheet.workbook.beforeChange(() => {
            if (!signal.aborted) copying.finish();
        });
        try {
            return this.#copied(await inSlices(copying.steps(), signal, tell));
        } finally {
            stop();
        }
    };

    readonly #refusedWords = (refusal: SheetRefusal): string => this.#sheet.refusals.words(refusal);

    #copied({ answer, own }: SheetCopied): GridCopyAnswer {
        if (answer.kind === 'refuse') {
            // The clipboard still holds the last copy, so the Entries kept for it still stand.
            this.#sheet.refusals.copyRefusedAs(answer.sentence);
            return answer;
        }
        this.#ownCopy = own;
        return answer;
    }

    /** What the grid asks to be written over ranges: a range copied into the next (Ctrl+D, Ctrl+R), one text into every
     * cell (Ctrl+Enter), or the block a paste carries. */
    readonly onPaste = (intent: GridPasteIntent): void => {
        // Rows are places, so the order moves only when another Sheet is shown (ADR-0046); an intent written
        // under any other version names positions that mean something else, and is dropped (ADR-0011).
        if (intent.rowSequenceVersion !== this.#sheet.source.snapshot().rowSequenceVersion) {
            intent.refuse();
            return;
        }
        if (intent.fillSource !== undefined) this.#fillFrom(intent, intent.fillSource);
        else if (intent.enteredAt !== undefined) this.#enterInto(intent, intent.enteredAt);
        else this.#pasteBlock(intent);
    };

    // Ctrl+D and Ctrl+R (ADR-0035): the range the grid read, its Entries copied with relative References shifted, never
    // a series (ADR-0050 item 5).
    #fillFrom(intent: GridPasteIntent, fillSource: SelectionRange): void {
        const { places } = this.#sheet.source;
        const over = firstTarget(intent);
        const direction: FillDirection = over.topRow > fillSource.topRow + fillSource.rowCount - 1 ? 'down' : 'right';
        const target = places.filled(fillSource, over, direction);
        // A Selection one row tall fills from the row shown above it: with rows hidden between, they are not selected
        // and are not written, and the row above the Selection is one nobody can see (ADR-0731 section 4).
        if (!target.equals(this.#sheet.rangeOf(over)) && !this.#selectionHolds(fillSource)) {
            this.#sheet.refusals.refuseIntent(intent, this.#sheet.words.fillFromHidden);
            return;
        }
        const source = this.#sheet.rangeOf(fillSource);
        if (!this.#spansFiltered(target)) {
            this.#sheet.operations.performChecked(intent, SheetEdit.fillCopy(source, target, direction));
            return;
        }
        // Over rows the AutoFilter leaves out, the rows shown are written and no other, as a paste writes them (ADR-0733
        // section 5). Whole columns filled to the right take their format with them, which reaches every row: refused.
        if (source.isWholeColumns) this.#sheet.refusals.refuseIntent(intent, this.#sheet.words.filterFillRefused);
        else this.#sheet.operations.performChecked(intent, SheetEdit.fillCopyOver(source, target, direction, places.hiddenRows));
    }

    // Ctrl+Enter (ADR-0050 item 5): text typed into every cell of the Selection, read as entered in the cell the grid
    // names, a Formula's relative References shifted by each cell's offset. Into the shown cells only, as Excel's
    // Ctrl+Enter writes a filtered range (ADR-0733 section 5).
    #enterInto(intent: GridPasteIntent, at: CellPosition): void {
        const targets = intent.plan.targets.map(this.#sheet.rangeOf).flatMap(range => this.#filledRunsOf(range));
        this.#sheet.operations.performRefusing(intent, () => SheetEdit.enterInto(targets, this.#sheet.source.places.address(at), intent.valueFor(at)), undefined, targets);
    }

    #pasteBlock(intent: GridPasteIntent): void {
        const targets = this.#pasteTargets(intent);
        // One value pasted over a range goes into each cell once, so a Merged Cell takes it in its first (ADR-0877 section 6).
        const oneValue = intent.values.length === 1 && intent.values[0]?.length === 1;
        // Over rows the AutoFilter leaves out, the block's rows are laid onto the rows shown, one after another, and nothing
        // is written where nobody can see it (ADR-0733 section 5).
        const written = targets.map(range => (oneValue ? this.#filledRunsOf(range) : this.#writtenRunsOf(range)));
        // The grid judged the shape by the rows and columns it shows; over hidden ones the Sheet's range is larger, and a
        // block that does not repeat over it whole would leave a cell of the Selection unwritten: refused in the words of
        // any other shape that does not fit (ADR-0014, ADR-0731 section 4).
        const { rows, columns } = intent.plan.source;
        if (written.some(runs => runs.reduce((count, run) => count + run.rowCount, 0) % rows !== 0)
            || targets.some(range => range.columnCount % columns !== 0)) {
            this.#sheet.refusals.refuseIntent(intent, this.#sheet.words.pasteRefused('shapeMismatch', this.#sheet.workbook.size.lastCell));
            return;
        }
        // More cells than one edit writes, Ctrl+A's among them: refused before a field is read for one (ADR-0050 item 10).
        const tooMany = SheetEdit.pastesTooMany(written.flat());
        if (tooMany !== undefined) {
            this.#sheet.refusals.refuseIntent(intent, this.#sheet.refusals.words(tooMany));
            return;
        }
        // Each edit is one engine edit, so one step on the undo stack, whose undo selects the ranges pasted over
        // (ADR-0048, ADR-0331 §3).
        const own = this.#ownCopy;
        if (own?.isPastedAs(intent.values, intent.origins) === true) {
            // This Sheet's own copy pasted back (ADR-0048): its Entries, formats and alignment, relative References
            // shifted by the distance pasted, over each target range the grid approved.
            this.#sheet.operations.performRefusing(intent, () => SheetEdit.pasteOverRuns(own.block, written), targets);
        }
        else {
            // A Sheet's copy holding a refused cell, marked in its table: refused whole, rather than turn the refusal
            // into an Error Value a Formula can catch (ADR-0047, 2026-10-12).
            const refusedFrom = firstRefusedIn(intent);
            const fields = refusedFrom === undefined ? this.#fieldsOver(intent, written, oneValue) : this.#sheet.words.pasteRefusedFormula(refusedFrom);
            if (typeof fields === 'string') {
                this.#sheet.refusals.refuseIntent(intent, fields);
                return;
            }
            this.#sheet.operations.performRefusing(intent, () => SheetEdit.pasteFields(fields.typed, fields.exact), targets);
        }
        this.#standPasted(intent, targets);
    }

    // What each cell of `written` takes of the block, which tiles over the rows written from the first of them, and
    // over the Sheet's columns, hidden ones counted: a text to be read as typed, or the number a grid's own copy says
    // exactly. Or the words that refuse the paste, over a field that says neither.
    #fieldsOver(intent: GridPasteIntent, written: readonly (readonly CellRange[])[], oneValue: boolean): PastedFields | string {
        const { sheet } = this.#sheet.source;
        const { rows, columns } = intent.plan.source;
        const typed: [CellAddress, string][] = [];
        const exact: [CellAddress, Entry][] = [];
        for (const runs of written) {
            let laid = 0;
            for (const [row, first, last] of rowsOf(runs)) {
                const fieldRow = laid++ % rows;
                for (let column = first; column <= last; column++) {
                    const address = new CellAddress(row, column);
                    if (oneValue && sheet.mergedCells.isCovered(address)) continue;
                    const fieldColumn = (column - first) % columns;
                    const field = elementAt(elementAt(intent.values, fieldRow), fieldColumn);
                    const origin = elementAt(elementAt(intent.origins, fieldRow), fieldColumn);
                    const number = exactNumberFor(field, origin);
                    if (number !== undefined) {
                        exact.push([address, Entry.fromValue(Value.fromNumber(number))]);
                        continue;
                    }
                    if (isTooNarrowToShow(field, origin)) return this.#sheet.words.pasteTooNarrowToShow(field, address);
                    const text = typedFor(field, origin, sheet.culture);
                    if (text === undefined) return this.#sheet.words.pasteReadsDifferently(field, sheet.culture);
                    typed.push([address, text]);
                }
            }
        }
        return { typed, exact };
    }

    // The Sheet's ranges a paste is over (ADR-0731 section 4), the hidden rows and columns inside them included, as Excel's
    // paste writes over rows hidden by hand. Over the Selection, each range between its corners, as every other write over
    // it. A block pasted onto one cell runs as many of the Sheet's rows and columns from that cell as it holds, and where
    // that would span rows the AutoFilter leaves out, as many of the rows shown (ADR-0733 section 5).
    #pasteTargets(intent: GridPasteIntent): readonly CellRange[] {
        const { targets, source } = intent.plan;
        const [only] = targets;
        if (targets.length !== 1 || only === undefined || !this.#pastesOntoOneCell(only)) return targets.map(this.#sheet.rangeOf);
        const first = this.#sheet.source.places.address({ row: only.topRow, column: only.leftColumn });
        const lastColumn = first.column + source.columns - 1;
        const range = new CellRange(first, new CellAddress(first.row + source.rows - 1, lastColumn));
        if (!this.#spansFiltered(range)) return [range];
        return [new CellRange(first, new CellAddress(this.#sheet.source.places.sheetRow(only.topRow + source.rows - 1), lastColumn))];
    }

    // Whether the grid's `target` is a block run from one selected cell, not the Selection it was pasted over.
    #pastesOntoOneCell(target: SelectionRange): boolean {
        const selection = this.#sheet.selectionNow;
        if (selection?.ranges.length !== 1) return false;
        const [only] = selection.ranges;
        return only?.rowCount === 1 && only.columnCount === 1 && only.topRow === target.topRow && only.leftColumn === target.leftColumn;
    }

    // Where a block just pasted stands in the grid, told where hidden rows or columns inside it make that fewer cells than
    // it holds, so the Selection covers what was pasted and nothing after it (ADR-0050 item 3, ADR-0731 section 3).
    #standPasted(intent: GridPasteIntent, targets: readonly CellRange[]): void {
        const [only] = targets;
        if (intent.refused || targets.length !== 1 || only === undefined || intent.plan.collapsesSelection) return;
        const shown = this.#sheet.source.places.selection(only);
        if (shown !== undefined) intent.standsIn(shown);
    }

    /** A Fill Intent (ADR-0050, item 5), filled as Excel fills by the engine: copies with relative References shifted,
     * a linear series from two or more numbers, dates by day, as one step on the undo stack. Any other pattern is
     * refused before anything is written: the grid is told, so the Selection stays on the source, and the user is
     * told why. */
    readonly onFill = (intent: GridFillIntent): void => {
        if (intent.rowSequenceVersion !== this.#sheet.source.snapshot().rowSequenceVersion) {
            intent.refuse();
            return;
        }
        // A fill over rows the AutoFilter leaves out would write them too (ADR-0733 section 5, note of 2026-12-22).
        const target = this.#sheet.source.places.filled(intent.source, intent.target, intent.direction);
        if (this.#spansFiltered(target)) this.#sheet.refusals.refuseIntent(intent, this.#sheet.words.filterFillRefused);
        else this.#sheet.operations.performChecked(intent, SheetEdit.fill(this.#sheet.rangeOf(intent.source), target, intent.direction));
    };

    /** Delete: the Entries of the Selection cleared as one step. */
    readonly onClear = (intent: GridClearIntent): void => {
        if (intent.rowSequenceVersion !== this.#sheet.source.snapshot().rowSequenceVersion) return;
        // The engine clears the ranges as one edit of its own, judged by what they cover: a Protected Sheet refuses a
        // Delete over a Locked cell whatever the cells hold (ADR-0650 section 3). Only the cells that hold an Entry
        // are written, so a Delete over whole columns costs what they hold, not a million cells each (ADR-0054);
        // formats stay, as Excel's Delete leaves them. A Delete that would clear nothing is no step.
        const sheet = this.#sheet.source.sheet;
        // Delete clears the shown cells only, as Excel's does over a filtered range (ADR-0733 section 5).
        const ranges = intent.targets.map(this.#sheet.rangeOf).flatMap(range => this.#filledRunsOf(range));
        const edit = SheetEdit.clear(ranges);
        const refusal = this.#sheet.workbook.check(sheet.name, edit);
        if (refusal !== undefined) {
            this.#sheet.notice.tell(this.#sheet.refusals.words(refusal));
            return;
        }
        if (sheet.entriesIn(ranges).length === 0) return;
        this.#sheet.refusals.orTold(() => { this.#sheet.operations.perform(edit, ranges); });
    };
}
