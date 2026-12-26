// One user operation on a Sheet, described before it is done (C#'s SheetEdit.cs; ADR-0048, ADR-0331).
import { CellAddress } from './cell-address';
import { horizontalAlignments, type HorizontalAlignment } from './cell-format';
import { CellFormatChange } from './cell-format-change';
import { CellRange } from './cell-range';
import { mostCellsWritten, tooManyCells } from './cells-written';
import type { ConditionalFormat } from './conditional-format';
import { Annotations, annotationsAfterPaste, checkedAnnotation, type AnnotatedCell, type CellAnnotation } from './annotation';
import { withoutOverlaps, type DataValidation } from './data-validation';
import { StructuralEdit } from './formulas/structural-edit';
import { equalsIgnoreCase } from './dotnet';
import { Entry } from './entry';
import { HiddenPositions } from './hidden-positions';
import { elementAt, defined } from './must';
import { NumberFormat } from './number-format';
import { rulesAfterFill, rulesAfterPaste, rulesWritten, ruleWithout, type PastedPart, type RangedRule } from './ranged-rule';
import { partsOver, Sheet, type EntryOfCell, type FillDirection, type MergeOptions, type Rewritten, type SheetBlock, type SheetRules, SheetStep, type TypedCell } from './sheet';
import { SheetChange, SheetColumnWidth, SheetRefusal, SheetRefusedError } from './sheet-change';
import type { SheetDocument } from './sheet-document';
import { SheetSize } from './sheet-size';
import type { MergedCells } from './merged-cells';
import { checkRowHeight } from './row-heights';
import type { SortLevel, SortOptions } from './sort-order';
import { namedByHeader, type HeldTable, type SheetTableStyle } from './sheet-table';
import type { HeldNames, Workbook } from './workbook';

const fillDirections: readonly FillDirection[] = ['down', 'right', 'up', 'left'];

/**
 * One user operation on a Sheet, described before it is done: an edit, a paste, a Cell Format, an insertion or
 * deletion, a fill, or an operation on the Workbook's Sheets. `Workbook.do` does it and returns the one step that
 * undoes it (ADR-0048): a paste over a thousand cells is one step.
 */
export abstract class SheetEdit {
    /** @internal */
    protected constructor() {
        // Only this module's edits derive from it, as C#'s private protected constructor allows.
    }

    /** The most cells an edit given ranges writes, as many as one whole column holds (ADR-0050 item 10). @internal */
    static readonly mostCells: number = mostCellsWritten;

    /** Why a paste over `ranges` is refused before what it writes is listed: they hold more than `mostCells` together. @internal */
    static pastesTooMany(ranges: readonly CellRange[]): SheetRefusal | undefined {
        return tooManyCells('Pasting over', ranges);
    }

    /** Text typed into one cell, read under the Sheet's culture (`Sheet.enter`). */
    static enter(address: CellAddress, typed: string): SheetEdit {
        return SheetEdit.enterMany([[address, typed]]);
    }

    /** Several typed texts as one operation, such as a paste from another program. */
    static enterMany(typed: Iterable<TypedCell>): SheetEdit {
        const list = [...typed];
        return new CellsEdit(list.map(([a]) => a), sheet => sheet.enterMany(list), { written: writtenBy(list) });
    }

    /** Entries set or cleared (`undefined`) as one operation. */
    static setEntries(entries: Iterable<EntryOfCell>): SheetEdit {
        const list = [...entries];
        return new CellsEdit(list.map(([a]) => a), sheet => sheet.setEntries(list), { written: writtenBy(list) });
    }

    /** A Number Format set on cells; `undefined` is General. */
    static setNumberFormatOf(addresses: Iterable<CellAddress>, format: NumberFormat | undefined): SheetEdit {
        const list = [...addresses];
        return new CellsEdit(list, sheet => sheet.setNumberFormatOf(list, format), { formats: true });
    }

    /** A horizontal alignment set on cells. */
    static setAlignmentOf(addresses: Iterable<CellAddress>, alignment: HorizontalAlignment): SheetEdit {
        const list = [...addresses];
        return new CellsEdit(list, sheet => sheet.setAlignmentOf(list, alignment), { formats: true });
    }

    /**
     * A Number Format set on a range (`Sheet.setNumberFormat`); `undefined` is General. Whole columns and whole rows
     * are recorded as one entry each, and undoing the step puts back every level exactly (ADR-0047).
     */
    static setNumberFormat(range: CellRange, format: NumberFormat | undefined): SheetEdit {
        return new CellFormatEdit(range, new CellFormatChange({ numberFormat: format ?? NumberFormat.general }));
    }

    /** A horizontal alignment set on a range, recorded as `setNumberFormat` records a Number Format. Throws a RangeError for one that is not an alignment. */
    static setAlignment(range: CellRange, alignment: HorizontalAlignment): SheetEdit {
        if (!horizontalAlignments.includes(alignment)) throw new RangeError(`Not an alignment: ${alignment}.`);
        return new CellFormatEdit(range, new CellFormatChange({ alignment }));
    }

    /**
     * The parts `change` names set on several ranges as one step (ADR-0046, ADR-0071), such as a selection of several
     * rectangles, whole columns and whole rows among them. The change's Borders are relative to each range, so each
     * range gets its own outline. Undoing the step puts back every level exactly. Throws when there is no range, or the
     * change sets nothing.
     */
    static setCellFormat(ranges: Iterable<CellRange>, change: CellFormatChange): SheetEdit {
        return new CellFormatsEdit(Sheet.checkCellFormat(ranges, change), change);
    }

    /**
     * A width the user set on every column `columns` spans, in characters (`Sheet.setColumnWidth`): set by the user, so
     * an entry never widens them; `undefined` puts them back at the default width. Undoing the step puts back every
     * column's width, and its kind, exactly (ADR-0046). Throws a RangeError for a width not more than 0 and at most 255.
     */
    static setColumnWidth(columns: CellRange, width: number | undefined): SheetEdit {
        const checked = Sheet.checkColumnWidth(width);
        return new ColumnWidthEdit(columns, checked === undefined ? undefined : new SheetColumnWidth(checked, 'setByUser'));
    }

    /**
     * A width an entry widened every column `columns` spans to, in characters (`Sheet.setAutomaticColumnWidth`):
     * widened by entry, and widened again by a longer entry (ADR-0046, 2026-09-28; CW-028). Undoing the step puts back
     * every column's width, and its kind, exactly.
     */
    static setAutomaticColumnWidth(columns: CellRange, width: number): SheetEdit {
        const checked = Sheet.checkColumnWidth(width);
        if (checked === undefined) throw new Error('Internal: a width checked is a width.');
        return new ColumnWidthEdit(columns, new SheetColumnWidth(checked, 'widenedByEntry'));
    }

    /**
     * A height set by hand on every row `rows` spans, in points (ADR-0873): `undefined` makes them automatic again, as tall
     * as what they show. Undoing the step puts back every row's height exactly. Throws a RangeError for a height that is not
     * more than 0 and at most 409.5.
     */
    static setRowHeight(rows: CellRange, height: number | undefined): SheetEdit {
        return new RowHeightEdit([rows], checkRowHeight(height));
    }

    /** A height set by hand on every row of several runs, in one step, as `setRowHeight` sets it on one; throws a RangeError where there is no run. */
    static setRowHeights(rows: Iterable<CellRange>, height: number | undefined): SheetEdit {
        const list = [...rows];
        if (list.length === 0) throw new RangeError('A height is set on at least one row.');
        return new RowHeightEdit(list, checkRowHeight(height));
    }

    /** Rows inserted (`Sheet.insertRows`). */
    static insertRows(row: number, count = 1): SheetEdit {
        return new StructureEdit(new StructuralEdit('rows', row, count, true));
    }

    /** Rows deleted (`Sheet.deleteRows`). */
    static deleteRows(row: number, count = 1): SheetEdit {
        return new StructureEdit(new StructuralEdit('rows', row, count, false));
    }

    /** Columns inserted (`Sheet.insertColumns`). */
    static insertColumns(column: number, count = 1): SheetEdit {
        return new StructureEdit(new StructuralEdit('columns', column, count, true));
    }

    /** Columns deleted (`Sheet.deleteColumns`). */
    static deleteColumns(column: number, count = 1): SheetEdit {
        return new StructureEdit(new StructuralEdit('columns', column, count, false));
    }

    /**
     * A block copied inside ExSheet, pasted (ADR-0048, ADR-0071): Entries with their relative References shifted by the
     * distance pasted (a Reference shifted off the Sheet is `#REF!`, as in Excel), Cell Formats with them, and the
     * Conditional Formats of the cells copied in place of those of the cells written (ADR-0770 section 4).
     *
     * - At a cell, its top-left cell lands there. A block that would run past the Sheet's edge is refused by name (ADR-0050).
     * - Over a range, it is repeated to fill it, as Excel repeats a paste over a selection that is a whole multiple of
     *   the block's size.
     * - Over several ranges, it is pasted over each as one operation (ADR-0014, ADR-0180); a cell two ranges share is
     *   written once, with what the later range gives it.
     *
     * The Merged Cells the block was copied with are merged again wherever it lands, in place of those there, and a block of
     * one cell goes into the Merged Cells it is pasted over (ADR-0877); a range that would cut one is refused
     * (`cutsMergedCell`). So are ranges of more cells together than one whole column holds, 1,048,576 (`tooManyCells`; ADR-0050).
     *
     * Throws when there is no range, or a range is not a whole multiple of the block in both directions.
     */
    static paste(block: SheetBlock, at: CellAddress | CellRange | Iterable<CellRange>): SheetEdit {
        if (at instanceof CellAddress) {
            // The edge is the Sheet's own, Excel's or the Workbook's size (ADR-0460), so it is asked of the Sheet the paste is done on.
            const fits = SheetSize.excel.holds(at, block.rowCount, block.columnCount);
            const ranges = fits ? [new CellRange(at, new CellAddress(at.row + block.rowCount - 1, at.column + block.columnCount - 1))] : [];
            const tooMany = SheetEdit.pastesTooMany(ranges);
            return tooMany === undefined ? new PasteEdit(block, at, fits ? [ranges] : [], [{ source: block.source, origin: at }]) : new RefusedEdit(tooMany);
        }
        if (at instanceof CellRange) {
            checkWholeMultiple(block, at);
            return pastedOver(block, [[at]]);
        }
        const ranges = [...at];
        if (ranges.length === 0) throw new RangeError('There is no range to paste over.');
        for (const target of ranges) checkWholeMultiple(block, target);
        return pastedOver(block, ranges.map(range => [range]));
    }

    /**
     * A block copied inside ExSheet, pasted over the rows an AutoFilter shows (ADR-0733 section 5): each of `targets` is
     * the runs of rows one target writes, over the same columns and in order, and the block's rows are laid onto them one
     * after another, repeated to fill them, as `paste` repeats a block over one range. Each Entry's relative References
     * are shifted by the distance its own cell was pasted. One operation: one step, and one change, and a cell two
     * targets share takes what the later one gives it. Throws when there is no run, or a target is not a whole multiple
     * of the block in both directions. @internal
     */
    static pasteOverRuns(block: SheetBlock, targets: Iterable<readonly CellRange[]>): SheetEdit {
        const each = [...targets];
        const runs = each.flat();
        if (runs.length === 0) throw new RangeError('There is no range to paste over.');
        for (const target of each) {
            const rows = target.reduce((count, run) => count + run.rowCount, 0);
            if (rows % block.rowCount !== 0 || target.some(run => run.columnCount % block.columnCount !== 0)) {
                throw new RangeError(`A target of ${String(rows)} row(s) is not a whole multiple of a ${String(block.rowCount)} × ${String(block.columnCount)} block.`);
            }
        }
        return pastedOver(block, each, true);
    }

    /**
     * Text pasted from another program, each field taken as if the user had typed it into its cell under the Sheet's
     * culture: `=A1+1` becomes a Formula and `1,234` a number under `en-US` (ADR-0048). A field beginning with `=` that
     * cannot be read as a Formula is taken as text, as Excel takes a pasted `=1+`. `fields` is rectangular, rows of
     * columns, with the top-left field at `origin`; an empty field clears its cell. A block that would run past the
     * Sheet's edge is refused by name (ADR-0050). Throws when the rows are not all the same length, or there are none.
     */
    static pasteText(fields: readonly (readonly string[])[], origin: CellAddress): SheetEdit {
        const first = fields[0];
        if (first === undefined || first.length === 0) throw new RangeError('Nothing to paste.');
        const width = first.length;
        if (fields.some(row => row.length !== width)) throw new RangeError('The pasted fields are not rectangular.');
        // Past Excel's edge, no address can be made; past the Workbook's size, the Sheet it is done on refuses it (ADR-0460).
        if (!SheetSize.excel.holds(origin, fields.length, width)) {
            return new RefusedEdit(new SheetRefusal('blockWouldLeaveSheet',
                `A block of ${String(fields.length)} × ${String(width)} at ${origin.toString()} would run past the Sheet's edge (${SheetSize.excel.lastCell.toString()}).`));
        }
        const typed: TypedCell[] = [];
        fields.forEach((row, r) => {
            row.forEach((field, c) => typed.push([new CellAddress(origin.row + r, origin.column + c), field]));
        });
        return SheetEdit.pasteFields(typed);
    }

    /**
     * Text pasted from another program, given field by field, each taken as `pasteText` takes it; with `entries`,
     * some cells carry their exact Value, set as they are, such as an invariant number with every digit its double
     * holds (ADR-0048, ADR-0050 item 10). The fields are read first, so a format typing gives a cell is given before
     * the Entries are set; a cell named in both takes its Entry. One operation: one step, and one change (ADR-0180).
     */
    static pasteFields(fields: Iterable<TypedCell>, entries?: Iterable<EntryOfCell>): SheetEdit {
        const typed = [...fields];
        if (entries === undefined) return new CellsEdit(typed.map(([a]) => a), sheet => sheet.enterMany(typed, true), { written: writtenBy(typed) });
        const exact = [...entries];
        return new CellsEdit([...typed.map(([a]) => a), ...exact.map(([a]) => a)],
            sheet => SheetChange.merge([sheet.enterMany(typed, true), sheet.setEntries(exact)]), { written: [...writtenBy(typed), ...writtenBy(exact)] });
    }

    /**
     * A Fill Intent resolved as Excel fills (ADR-0050, item 5): `target` extends `source` in `direction`, given as the
     * new cells alone or as the whole extended range. Formulas are copied with their References shifted, two or more
     * numbers continue as Excel's linear trend, a single date goes on by day, a single number in a line of a fill from
     * whole columns or whole rows goes on by one, and any other single number, text without a pattern, booleans, Error
     * Values and blanks are copied. Any other pattern is refused (`fillPatternNotSupported`), never filled with copies, and so is
     * a fill that would write more cells than one whole column holds, a line that holds nothing not counted (`tooManyCells`; ADR-0050);
     * `Workbook.check` says so before anything is written.
     */
    static fill(source: CellRange, target: CellRange, direction: FillDirection): SheetEdit {
        if (!fillDirections.includes(direction)) throw new RangeError(`Not a fill direction: ${direction}.`);
        return new FillEdit(source, target, direction, false);
    }

    /**
     * Excel's fill keys, Ctrl+D and Ctrl+R (ADR-0035; ADR-0050, item 5, 2026-09-28): `target` extends `source` in
     * `direction` as a copy of it, repeated, and never as a series. Only a target that does not extend the source along
     * one axis is refused, and one of too many cells, as `fill` refuses it.
     */
    static fillCopy(source: CellRange, target: CellRange, direction: FillDirection): SheetEdit {
        if (!fillDirections.includes(direction)) throw new RangeError(`Not a fill direction: ${direction}.`);
        return new FillEdit(source, target, direction, true);
    }

    /**
     * `fillCopy` over rows an AutoFilter leaves out (ADR-0733 section 5): the rows of `leftOut` are not written, neither
     * their cells nor the format a whole row records. `source` is one row tall for a fill down, as Ctrl+D's is, so no
     * row skipped moves what the next one copies; a taller one, or a fill of whole columns, whose format would reach
     * every row, throws. @internal
     */
    static fillCopyOver(source: CellRange, target: CellRange, direction: 'down' | 'right', leftOut: HiddenPositions): SheetEdit {
        if (direction === 'down' ? source.rowCount !== 1 : source.isWholeColumns) {
            throw new RangeError(`A fill ${direction} from ${source.toString()} cannot pass over rows left out.`);
        }
        return new FillEdit(source, target, direction, true, leftOut);
    }

    /**
     * Excel's Delete (ADR-0054): every Entry inside `ranges` cleared as one operation, the Cell Formats left as they
     * are. On a Protected Sheet it is judged on every cell the ranges cover, whether or not it holds an Entry, so the
     * same ranges get the same answer whatever they hold (ADR-0650). Throws when there is no range.
     */
    static clear(ranges: Iterable<CellRange>): SheetEdit {
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to clear.');
        return new ClearEdit(list);
    }

    /**
     * Excel's Ctrl+Enter (ADR-0050, item 5, 2026-09-28): `typed`, read under the Sheet's culture as entered in
     * `enteredAt`, written into every cell of `targets` as one operation. A Formula is written as entered in
     * `enteredAt`, and into every other cell with its relative References shifted by that cell's offset from it, by the
     * rule `fillCopy` shifts them, and into the first cell of a Merged Cell (ADR-0877). Anything else is entered into every cell as typed. Overlapping ranges write their
     * shared cells once, and ranges of more cells together than one whole column holds are refused (`tooManyCells`; ADR-0050). Throws when there is no target, or `enteredAt` lies outside every target; doing it throws a
     * FormulaSyntaxError for a Formula that cannot be read, and nothing changes.
     */
    static enterInto(targets: Iterable<CellRange>, enteredAt: CellAddress, typed: string): SheetEdit {
        const ranges = [...targets];
        if (ranges.length === 0) throw new RangeError('There is no cell to enter into.');
        if (!ranges.some(range => range.contains(enteredAt))) throw new RangeError(`${enteredAt.toString()} is not inside any target range.`);
        const tooMany = tooManyCells('Entering into', ranges);
        if (tooMany !== undefined) return new RefusedEdit(tooMany);
        const seen = new Set<number>();
        const cells: CellAddress[] = [];
        for (const range of ranges) {
            for (const cell of range.cells()) {
                if (seen.has(cell.key)) continue;
                seen.add(cell.key);
                cells.push(cell);
            }
        }
        return new CellsEdit(cells, sheet => sheet.enterInto(cells, enteredAt, typed), { ranges: focusFirst(ranges, enteredAt), written: [enteredAt] });
    }

    /**
     * The Defined Name `name` standing for `refersTo` (ADR-0832), a Formula beginning with `=`: the Workbook's, or with
     * `ofSheet` the own name of the Sheet the edit is done on; one of the same name there, without regard to case, is
     * replaced. A Reference in it that names no Sheet names the Sheet the edit is done on. Refused
     * (`nameCannotBeDefined`) for a name Excel lets no workbook define, a Linked Table's, a relative Reference, and a name
     * that would stand for itself. Throws a FormulaSyntaxError when `refersTo` cannot be read.
     */
    static defineName(name: string, refersTo: string, ofSheet = false): SheetEdit {
        return new NameEdit(name, Entry.fromFormula(refersTo), ofSheet);
    }

    /** The Defined Name `name` deleted (ADR-0832), the Workbook's or with `ofSheet` the Sheet's own: a Formula that reads it is `#NAME?`. Refused (`nameNotDefined`) where there is none. */
    static deleteName(name: string, ofSheet = false): SheetEdit {
        return new NameEdit(name, undefined, ofSheet);
    }

    /**
     * A Sheet Table named `name` over `range` (ADR-0833), its header's texts naming its columns: a blank one is named
     * `Column1`, a repeated one numbered, and any other Value made its text, as Excel leaves a header. Refused
     * (`tableCannotBeDefined`) for a name no table can have or something else has, a range with no row of data, one that
     * shares cells with another table and one that holds an array.
     */
    static defineTable(name: string, range: CellRange, options: SheetTableOptions = {}): SheetEdit {
        return new TableEdit(name, { range, options });
    }

    /** The table `name` named `newName`, with every Formula that reads it (ADR-0833). Refused (`tableNotDefined`, `tableCannotBeDefined`). */
    static renameTable(name: string, newName: string): SheetEdit {
        return new TableEdit(name, { newName });
    }

    /** The table `name` made a range again, as Excel's Convert to Range: its cells stay, and what read it reads them by Reference (ADR-0833). Refused (`tableNotDefined`). */
    static deleteTable(name: string): SheetEdit {
        return new TableEdit(name, {});
    }

    /**
     * The Sheet renamed (ADR-0046, ADR-0331): every Reference on every Sheet qualified with the old name is rewritten to
     * the new one, as Excel rewrites them. A rename is a change, so `RAND`, `RANDBETWEEN` and `RANDARRAY` draw again (ADR-0180); a
     * rename to the name the Sheet already has changes nothing. A name another Sheet has, without regard to case, is
     * refused (`sheetNameTaken`). Throws a RangeError for a name a Sheet cannot have.
     */
    static rename(name: string): SheetEdit {
        return new RenameEdit(Sheet.checkName(name));
    }

    /**
     * A new, empty Sheet inserted beside the Sheet the edit is done on — after it, as Excel's `+` button adds one, or
     * before it, as Shift+F11 does — named `name`, or `Sheet` and the next number of the Workbook's count of the Sheets
     * it has made, as Excel numbers one (ADR-0331). Undoing it takes the Sheet out again, and gives its number back. The
     * step's Sheet is the new Sheet.
     */
    static insertSheet(name?: string, before = false): SheetEdit {
        return new InsertSheetEdit(name === undefined ? undefined : Sheet.checkName(name), before);
    }

    /**
     * The Sheet deleted (ADR-0331): every Reference on another Sheet qualified with its name becomes `#REF!`. Undoing it
     * gives back the Sheet and those Formulas exactly. The Workbook's last Sheet, or the last not hidden, is not deleted (`lastSheet`).
     */
    static deleteSheet(): SheetEdit {
        return new DeleteSheetEdit();
    }

    /** The Sheet moved to `index` in the order of the Sheets after the move (ADR-0331). Throws a RangeError for a negative index. */
    static moveSheet(index: number): SheetEdit {
        if (!Number.isInteger(index) || index < 0) throw new RangeError(`${String(index)} is not a place in the order.`);
        return new MoveSheetEdit(index);
    }

    /**
     * A copy of the Sheet — its Entries, Cell Formats and column widths — named as Excel names one, `Name (2)`, placed at
     * `index` in the order after the copy, or just after the Sheet (ADR-0331). A Reference in it qualified with the
     * Sheet's name names the copy. The step's Sheet is the copy.
     */
    static copySheet(index?: number): SheetEdit {
        if (index !== undefined && (!Number.isInteger(index) || index < 0)) throw new RangeError(`${String(index)} is not a place in the order.`);
        return new CopySheetEdit(index);
    }

    /**
     * Excel's Sort (ADR-0732): the rows of `range` reordered by `levels`, the first deciding first, equal rows keeping
     * their order, as one step. Each row's cells move together as a paste moves them, a Formula's relative References
     * following its row; the rows the Sheet hides keep their places, and so does the first row where `options.header`.
     * Ascending, numbers, text in Excel's collation, `FALSE`, `TRUE`, then Error Values, all equal; descending reverses
     * that; a blank cell is last either way. Refused on a Protected Sheet (`sheetProtected`), over a cell of a Spill
     * Range (`sortCutsArray`), over a range that holds nothing below its header (`sortRangeEmpty`), and keyed on a
     * `#GETTING_DATA` (`waitingForData`). Throws a RangeError where there is no level, or a level's column lies outside
     * the range or appears twice.
     */
    static sort(range: CellRange, levels: readonly SortLevel[], options: SortOptions = {}): SheetEdit {
        if (levels.length === 0) throw new RangeError('A sort has at least one level.');
        const seen = new Set<number>();
        for (const level of levels) {
            if (!Number.isInteger(level.column) || level.column < range.first.column || level.column > range.last.column) {
                throw new RangeError(`Column ${String(level.column)} is not a column of ${range.toString()}.`);
            }
            if (seen.has(level.column)) throw new RangeError(`Column ${String(level.column)} is sorted by twice.`);
            seen.add(level.column);
        }
        return new SortEdit(range, levels.map(level => ({ column: level.column, descending: level.descending })),
            { header: options.header === true, caseSensitive: options.caseSensitive === true });
    }

    /**
     * The Sheet's Conditional Formats become `rules`, the first first (ADR-0770): what Excel's Rules Manager does, as one
     * step. Refused on a Protected Sheet (`sheetProtected`), and where a rule not on the Sheet already applies past the
     * Workbook's size (`blockWouldLeaveSheet`).
     */
    static setConditionalFormats(rules: Iterable<ConditionalFormat>): SheetEdit {
        const list = Object.freeze([...rules]);
        return new RulesEdit(conditionalFormats, () => list, list);
    }

    /** `rule` added before every rule the Sheet has, as Excel's New Rule adds one (ADR-0770). Refused as `setConditionalFormats`. */
    static addConditionalFormat(rule: ConditionalFormat): SheetEdit {
        return new RulesEdit(conditionalFormats, rules => [rule, ...rules], [rule]);
    }

    /**
     * The Conditional Formats taken off the cells of `ranges`, or off the whole Sheet when none are given (ADR-0770):
     * Excel's Clear Rules. A rule goes on over the cells it keeps. Refused on a Protected Sheet (`sheetProtected`).
     */
    static clearConditionalFormats(ranges?: Iterable<CellRange>): SheetEdit {
        if (ranges === undefined) return new RulesEdit(conditionalFormats, () => [], []);
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to clear.');
        return new RulesEdit(conditionalFormats, rules => withoutRanges(rules, list), []);
    }

    /**
     * The Sheet's Data Validations become `validations` (ADR-0773), as one step; of two over one cell, the first keeps it. Refused on
     * a Protected Sheet (`sheetProtected`), and where a validation not on the Sheet already applies past the Workbook's size
     * (`blockWouldLeaveSheet`).
     */
    static setDataValidations(validations: Iterable<DataValidation>): SheetEdit {
        const list = Object.freeze([...withoutOverlaps([...validations])]);
        return new RulesEdit(dataValidations, () => list, list);
    }

    /**
     * `validation` set on the cells of its ranges, in place of any they had (ADR-0773), as Excel's Data Validation dialog sets one; one
     * that allows any value and says nothing takes theirs away. A validation of the Sheet that allows and says the same takes
     * the cells in. Refused as `setDataValidations`.
     */
    static setDataValidation(validation: DataValidation): SheetEdit {
        const placed = validation.isEmpty ? [] : [{ rule: validation, ranges: validation.ranges }];
        return new RulesEdit(dataValidations, rules => rulesWritten(rules, placed, validation.ranges, false), [validation]);
    }

    /**
     * The Data Validations taken off the cells of `ranges`, or off the whole Sheet when none are given (ADR-0773): Excel's Clear
     * All. A validation goes on over the cells it keeps. Refused on a Protected Sheet (`sheetProtected`).
     */
    static clearDataValidations(ranges?: Iterable<CellRange>): SheetEdit {
        if (ranges === undefined) return new RulesEdit(dataValidations, () => [], []);
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to clear.');
        return new RulesEdit(dataValidations, rules => withoutRanges(rules, list), []);
    }

    /**
     * `annotation` put on the cell at `address`, in place of any it has (ADR-0776): a Note written or changed, a Comment Thread
     * begun, answered or resolved, each a whole Annotation given again. Refused on a Protected Sheet (`sheetProtected`), and past the Workbook's size
     * (`blockWouldLeaveSheet`).
     */
    static annotate(address: CellAddress, annotation: CellAnnotation): SheetEdit {
        const placed = [{ address, annotation: checkedAnnotation(annotation) }];
        return new AnnotationsEdit(now => now.with(placed), placed.map(cell => cell.address));
    }

    /** The Sheet's Annotations become `cells` (ADR-0776), as one step; of two on one cell, the last stands. Refused as `annotate`. */
    static setAnnotations(cells: Iterable<AnnotatedCell>): SheetEdit {
        const list = Annotations.of([...cells].map(({ address, annotation }) => ({ address, annotation: checkedAnnotation(annotation) })));
        return new AnnotationsEdit(() => list, list.list.map(cell => cell.address));
    }

    /**
     * The Annotations taken off the cells of `ranges`, or off the whole Sheet when none are given (ADR-0776): Excel's Clear Comments and
     * Notes. Refused on a Protected Sheet (`sheetProtected`).
     */
    static clearAnnotations(ranges?: Iterable<CellRange>): SheetEdit {
        if (ranges === undefined) return new AnnotationsEdit(() => Annotations.none, []);
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to clear.');
        return new AnnotationsEdit(now => now.without(list), []);
    }

    /**
     * Each range merged into one Merged Cell (CONTEXT.md; ADR-0877), as one step, or with `across` each of its rows. The
     * first Entry in reading order is kept, moved to the first cell as it is written, and every cell takes the Cell Format
     * of the one it was in, its Borders aside. Its Annotation goes with it, or, where it has none, the first there is. Where
     * another Entry or Annotation would go, the merge is refused (`mergeWouldDiscard`)
     * unless `discardOthers`. Merged Cells inside a range become part of it. A range of one cell is not merged, and is only
     * centred where `center`. Refused over a part of a Merged Cell and where two ranges share a cell (`cutsMergedCell`), over
     * a cell of a Spill Range (`mergeCutsArray`), and on a Protected Sheet (`sheetProtected`). Throws a RangeError where
     * there is no range.
     */
    static mergeCells(ranges: Iterable<CellRange>, options: MergeOptions = {}): SheetEdit {
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to merge.');
        return new MergeEdit(list, options);
    }

    /**
     * Every Merged Cell that shares a cell with one of `ranges` made its cells again, as one step (ADR-0877): its Entry stays
     * in its first cell, and the others are blank. Refused on a Protected Sheet. Throws a RangeError where there is no range.
     */
    static unmergeCells(ranges: Iterable<CellRange>): SheetEdit {
        const list = [...ranges];
        if (list.length === 0) throw new RangeError('There is no range to unmerge.');
        return new UnmergeEdit(list);
    }

    /** Whether the Sheet would refuse this operation as it stands, and why. Changes nothing. @internal */
    check(_sheet: Sheet): SheetRefusal | undefined {
        return undefined;
    }

    /**
     * Why a Protected Sheet refuses this operation (ADR-0650): a write that covers a Locked cell, or a change to a
     * format, a width or the rows and columns. Asked only of a Protected Sheet, after `check`. An operation on the
     * Workbook's Sheets is not refused. @internal
     */
    checkProtected(_sheet: Sheet): SheetRefusal | undefined {
        return undefined;
    }

    /** Does the operation on `sheet`, checked already, and answers the step that undoes it. @internal */
    abstract apply(sheet: Sheet): SheetStep;

    /** The ranges the operation changes on its Sheet: what an undo or a redo of it selects (ADR-0331 §3). None for an operation on the Sheets. @internal */
    get ranges(): readonly CellRange[] {
        return [];
    }

    /**
     * Whether the operation moves cells, so that an address names other cells after it than before: rows or columns
     * inserted or deleted, a sort, and a Sheet renamed (ADR-0804). @internal
     */
    get movesCells(): boolean {
        return false;
    }

    /**
     * The Sheet made to record what `document` does of its cells, the formats of its rows and columns, and the widths given
     * its columns, exactly; a width an entry widened a column to stays where the document gives none (ADR-0804). @internal
     */
    static revise(document: SheetDocument): SheetEdit {
        return new ReviseEdit(document);
    }

    /** Whether it writes Entries where they were not, which a table beside them takes in (ADR-0833). @internal */
    get typesEntries(): boolean {
        return false;
    }

    /** The rows it inserts, the first and the last; `undefined` for any other operation. @internal */
    get insertedRows(): readonly [number, number] | undefined {
        return undefined;
    }

    /** The smallest range holding every one of `cells`; none for no cells. @internal */
    static bounding(cells: Iterable<CellAddress>): CellRange[] {
        let top = Number.MAX_SAFE_INTEGER;
        let left = Number.MAX_SAFE_INTEGER;
        let bottom = -1;
        let right = -1;
        for (const cell of cells) {
            top = Math.min(top, cell.row);
            left = Math.min(left, cell.column);
            bottom = Math.max(bottom, cell.row);
            right = Math.max(right, cell.column);
        }
        return bottom < 0 ? [] : [new CellRange(new CellAddress(top, left), new CellAddress(bottom, right))];
    }
}

// `block` over `targets`, or its refusal: judged before a cell or a copy of the block is listed (ADR-0050 item 10).
function pastedOver(block: SheetBlock, targets: readonly (readonly CellRange[])[], leavesOut = false): SheetEdit {
    const tooMany = SheetEdit.pastesTooMany(targets.flat());
    return tooMany === undefined ? PasteEdit.over(block, targets, leavesOut) : new RefusedEdit(tooMany);
}

function checkWholeMultiple(block: SheetBlock, target: CellRange): void {
    if (target.rowCount % block.rowCount !== 0 || target.columnCount % block.columnCount !== 0) {
        throw new RangeError(`A ${String(target.rowCount)} × ${String(target.columnCount)} target is not a whole multiple of a ${String(block.rowCount)} × ${String(block.columnCount)} block.`);
    }
}

/** The cells given something, and not only cleared: a covered cell takes none of it (ADR-0877). */
function writtenBy(given: readonly (TypedCell | EntryOfCell)[]): CellAddress[] {
    return given.filter(([, what]) => what !== undefined && what !== '').map(([address]) => address);
}

/** `step`, and the Merged Cells made `merged` with it, as one step (ADR-0877). */
function withMerged(sheet: Sheet, merged: MergedCells, step: SheetStep): SheetStep {
    const before = sheet.mergedCells;
    if (before.equals(merged)) return step;
    return new SheetStep(sheet, SheetChange.merge([step.change, sheet.putMergedCells(merged)]),
        s => SheetChange.merge([s.putMergedCells(before), step.undo()]),
        s => SheetChange.merge([step.redo(), s.putMergedCells(merged)]));
}

/** `ranges` with the one holding `cell` first. */
function focusFirst(ranges: readonly CellRange[], cell: CellAddress): readonly CellRange[] {
    const at = ranges.findIndex(range => range.contains(cell));
    return at <= 0 ? ranges : [elementAt(ranges, at), ...ranges.filter((_, i) => i !== at)];
}

/** An operation on cells in place: undone by putting back what those cells recorded before, redone by what they recorded after. */
class CellsEdit extends SheetEdit {
    readonly #touched: readonly CellAddress[];
    readonly #apply: (sheet: Sheet) => SheetChange;
    #ranges: readonly CellRange[] | undefined;
    readonly #formats: boolean;
    readonly #written: readonly CellAddress[];

    /** `formats`: the operation sets a Cell Format, where every other sets Entries. `written`: the cells it writes an Entry into. */
    constructor(touched: readonly CellAddress[], apply: (sheet: Sheet) => SheetChange,
        of: { readonly ranges?: readonly CellRange[]; readonly formats?: boolean; readonly written?: readonly CellAddress[] } = {}) {
        super();
        this.#touched = touched;
        this.#apply = apply;
        this.#ranges = of.ranges;
        this.#formats = of.formats === true;
        this.#written = of.written ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- an operation that names none writes no Entry of its own
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.coveredRefusal(this.#written);
    }

    // An Entry is judged on the cells it is written into; a format is refused whatever cells it names (ADR-0650).
    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return this.#formats ? sheet.protectedRefusal() : sheet.lockedRefusalOf(this.#touched);
    }

    override get typesEntries(): boolean {
        return !this.#formats;
    }

    // The cells it names, unless it was given the ranges they were named from.
    override get ranges(): readonly CellRange[] {
        this.#ranges ??= SheetEdit.bounding(this.#touched);
        return this.#ranges;
    }

    apply(sheet: Sheet): SheetStep {
        const distinct = new Map<number, CellAddress>();
        for (const address of this.#touched) if (!distinct.has(address.key)) distinct.set(address.key, address);
        const addresses = [...distinct.values()];
        const before = sheet.record(addresses);
        const change = this.#apply(sheet);
        const after = sheet.record(addresses);
        return new SheetStep(sheet, change, s => s.restore(before), s => s.restore(after));
    }
}

/** A block pasted: cells written whole, Entry and Cell Format, planned against the Sheet as it stands when it is checked or done (ADR-0877). */
class PasteEdit extends SheetEdit {
    readonly #block: SheetBlock;
    readonly #at: CellAddress | undefined;
    readonly #targets: readonly (readonly CellRange[])[];
    readonly #copies: readonly PastedPart[];
    readonly #leavesOut: boolean;

    /** `at`: the one cell the block was pasted at, which may leave it running past the Sheet's edge; `targets`: the runs each
     * target writes; `copies`: each part of `block` laid down, and where, which its rules and Annotations are laid from
     * (ADR-0770, ADR-0776): the whole of it each time, but where rows are left out; `leavesOut`: the runs are those shown. */
    constructor(block: SheetBlock, at: CellAddress | undefined, targets: readonly (readonly CellRange[])[], copies: readonly PastedPart[], leavesOut = false) {
        super();
        this.#block = block;
        this.#at = at;
        this.#targets = targets;
        this.#copies = copies;
        this.#leavesOut = leavesOut;
    }

    static over(block: SheetBlock, targets: readonly (readonly CellRange[])[], leavesOut = false): PasteEdit {
        return new PasteEdit(block, undefined, targets, targets.flatMap(target => [...partsOver(block, target)]), leavesOut);
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        const { rowCount, columnCount } = this.#block;
        return (this.#at === undefined ? undefined : sheet.offSheet(this.#at, rowCount, columnCount)) ?? sheet.planPaste(this.#block, this.#targets, this.#leavesOut).refusal;
    }

    override get typesEntries(): boolean {
        return true;
    }

    override get ranges(): readonly CellRange[] {
        return this.#targets.flat();
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.lockedRefusal(this.ranges);
    }

    apply(sheet: Sheet): SheetStep {
        const plan = sheet.planPaste(this.#block, this.#targets, this.#leavesOut);
        if (plan.refusal !== undefined) throw new SheetRefusedError(plan.refusal);
        const placed = sheet.settle(plan.states);
        const after = <T extends RangedRule<T>>(rules: readonly T[], copied: readonly T[]): readonly T[] => rulesAfterPaste(rules, copied, this.#copies, this.ranges);
        const rules = {
            formats: after(sheet.conditionalFormats, this.#block.conditionalFormats), validations: after(sheet.dataValidations, this.#block.dataValidations),
            annotations: annotationsAfterPaste(sheet.rules.annotations, this.#block.annotations, this.#copies).uncovered(plan.merged),
        };
        return withRules(withMerged(sheet, plan.merged, new CellsEdit(placed.map(p => p.address), s => s.restore(placed)).apply(sheet)), rules);
    }
}

/** `step`, just done, with the Sheet's rules become `rules` in it (ADR-0770 section 4, ADR-0773 section 6). */
function withRules(step: SheetStep, rules: SheetRules): SheetStep {
    const before = step.sheet.rules;
    const change = step.sheet.putRules(rules);
    if (change === SheetChange.none) return step;
    return new SheetStep(step.sheet, SheetChange.merge([step.change, change]),
        s => SheetChange.merge([step.undo(), s.putRules(before)]),
        s => SheetChange.merge([step.redo(), s.putRules(rules)]));
}

// `rules` with the cells of `ranges` taken from each; one left with none goes.
function withoutRanges<T extends RangedRule<T>>(rules: readonly T[], ranges: readonly CellRange[]): readonly T[] {
    return rules.map(rule => ranges.reduce<T | undefined>((left, range) => (left === undefined ? undefined : ruleWithout(left, range)), rule)).filter(rule => rule !== undefined);
}

/** What a list of a Sheet's rules is, for an edit that changes it: how it is read, and how it is put in place. */
interface RuleList<T> {
    readonly of: (sheet: Sheet) => readonly T[];
    readonly put: (sheet: Sheet, rules: readonly T[]) => SheetChange;
}

const conditionalFormats: RuleList<ConditionalFormat> = { of: sheet => sheet.conditionalFormats, put: (sheet, rules) => sheet.putConditionalFormats(rules) };
const dataValidations: RuleList<DataValidation> = { of: sheet => sheet.dataValidations, put: (sheet, rules) => sheet.putDataValidations(rules) };

/** One of the Sheet's lists of rules changed: undone by the list it was, redone by the list it became (ADR-0770, ADR-0773). */
class RulesEdit<T extends RangedRule<T>> extends SheetEdit {
    readonly #list: RuleList<T>;
    readonly #next: (rules: readonly T[]) => readonly T[];
    readonly #given: readonly T[];

    /** `given`: the rules the caller brings, judged against the Workbook's size where the Sheet has them not already. */
    constructor(list: RuleList<T>, next: (rules: readonly T[]) => readonly T[], given: readonly T[]) {
        super();
        this.#list = list;
        this.#next = next;
        this.#given = given;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        const held = this.#list.of(sheet);
        return sheet.pastSize(this.#given.filter(rule => !held.some(each => each.equals(rule))).flatMap(rule => rule.ranges));
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const { of, put } = this.#list;
        const before = of(sheet);
        const after = this.#next(before);
        return new SheetStep(sheet, put(sheet, after), s => put(s, before), s => put(s, after));
    }
}

/** The Sheet's Annotations changed: undone by the ones it had, redone by the ones it got (ADR-0776). */
class AnnotationsEdit extends SheetEdit {
    readonly #next: (now: Annotations) => Annotations;
    readonly #given: readonly CellAddress[];

    /** `given`: the cells the caller puts one on, judged against the Workbook's size, and none of them covered (ADR-0877). */
    constructor(next: (now: Annotations) => Annotations, given: readonly CellAddress[]) {
        super();
        this.#next = next;
        this.#given = given;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.pastSize(this.#given.map(address => new CellRange(address, address))) ?? sheet.coveredRefusal(this.#given);
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const before = sheet.rules.annotations;
        const after = this.#next(before);
        return new SheetStep(sheet, sheet.putAnnotations(after), s => s.putAnnotations(before), s => s.putAnnotations(after));
    }
}

/** A sort, planned against the Sheet as it stands when it is checked or done (ADR-0732). */
class SortEdit extends SheetEdit {
    readonly range: CellRange;

    readonly levels: readonly SortLevel[];

    readonly options: Required<SortOptions>;

    override get movesCells(): boolean {
        return true;
    }

    constructor(range: CellRange, levels: readonly SortLevel[], options: Required<SortOptions>) {
        super();
        this.range = range;
        this.levels = levels;
        this.options = options;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.planSort(this.range, this.levels, this.options).refusal;
    }

    // A Protected Sheet refuses sorting whatever the range, as Excel's does unless the sheet allows it (ADR-0732).
    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.sortProtectedRefusal();
    }

    override get ranges(): readonly CellRange[] {
        return [this.range];
    }

    apply(sheet: Sheet): SheetStep {
        const plan = sheet.planSort(this.range, this.levels, this.options);
        if (plan.refusal !== undefined) throw new SheetRefusedError(plan.refusal);
        const settled = sheet.settle(plan.states);
        // An Annotation goes with its row (ADR-0776 section 2).
        const { rules } = sheet;
        const annotations = rules.annotations.moved(address => {
            const row = this.range.contains(address) ? plan.rows.get(address.row) : undefined;
            return row === undefined ? address : new CellAddress(row, address.column);
        });
        return withRules(new CellsEdit(settled.map(p => p.address), s => s.restore(settled)).apply(sheet), { ...rules, annotations });
    }
}

/** A fill, planned against the Sheet as it stands when it is checked or done. */
class FillEdit extends SheetEdit {
    readonly source: CellRange;

    readonly target: CellRange;

    readonly direction: FillDirection;

    readonly copyOnly: boolean;

    /** The rows the fill passes over (ADR-0733 section 5). */
    readonly leftOut: HiddenPositions;

    constructor(source: CellRange, target: CellRange, direction: FillDirection, copyOnly: boolean, leftOut = HiddenPositions.none) {
        super();
        this.source = source;
        this.target = target;
        this.direction = direction;
        this.copyOnly = copyOnly;
        this.leftOut = leftOut;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.planFill(this.source, this.target, this.direction, this.copyOnly, this.leftOut).refusal;
    }

    // Judged on the cells the fill writes, never on its source (ADR-0035, ADR-0650).
    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        const target = Sheet.fillTargetOf(this.source, this.target, this.direction);
        return sheet.lockedRefusal(this.leftOut.isEmpty ? [target] : this.leftOut.shownRowsOf(target));
    }

    // The source and what it was extended over, as Excel's fill leaves them selected.
    override get ranges(): readonly CellRange[] {
        const { source, target } = this;
        return [new CellRange(
            new CellAddress(Math.min(source.first.row, target.first.row), Math.min(source.first.column, target.first.column)),
            new CellAddress(Math.max(source.last.row, target.last.row), Math.max(source.last.column, target.last.column)))];
    }

    apply(sheet: Sheet): SheetStep {
        const plan = sheet.planFill(this.source, this.target, this.direction, this.copyOnly, this.leftOut);
        if (plan.refusal !== undefined) throw new SheetRefusedError(plan.refusal);
        const over = Sheet.fillTargetOf(this.source, this.target, this.direction);
        const written = this.leftOut.shownRowsOf(over);
        const rules = {
            formats: rulesAfterFill(sheet.conditionalFormats, this.source, over, written), validations: rulesAfterFill(sheet.dataValidations, this.source, over, written),
            annotations: sheet.rules.annotations,
        };
        // From whole columns or whole rows: the target's own formats, then its cells.
        if (plan.levels !== undefined) return withRules(withMerged(sheet, plan.merged, sheet.doFillWithLevels(plan)), rules);
        const settled = sheet.settle(plan.states);
        return withRules(withMerged(sheet, plan.merged, new CellsEdit(settled.map(s => s.address), s => s.restore(settled)).apply(sheet)), rules);
    }
}

/** Every Entry inside ranges cleared: undone by the Entries put back. Judged on every cell the ranges cover (ADR-0650). */
class ClearEdit extends SheetEdit {
    readonly #ranges: readonly CellRange[];

    constructor(ranges: readonly CellRange[]) {
        super();
        this.#ranges = ranges;
    }

    override get ranges(): readonly CellRange[] {
        return this.#ranges;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.lockedRefusal(this.#ranges);
    }

    apply(sheet: Sheet): SheetStep {
        // The cells that hold an Entry now are the ones it clears, and the ones its undo puts back.
        return new CellsEdit(sheet.entriesIn(this.#ranges), s => s.clearEntries(this.#ranges), { ranges: this.#ranges }).apply(sheet);
    }
}

/** A change set on a range: undone by the row and column levels and the cells it touched put back exactly, redone by setting it again. */
class CellFormatEdit extends SheetEdit {
    readonly range: CellRange;

    readonly change: CellFormatChange;

    constructor(range: CellRange, change: CellFormatChange) {
        super();
        this.range = range;
        this.change = change;
    }

    override get ranges(): readonly CellRange[] {
        return [this.range];
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const outcome = sheet.applyCellFormat(this.range, this.change);
        return new SheetStep(sheet, outcome.change, s => s.undoCellFormat(outcome), s => s.applyCellFormat(this.range, this.change).change);
    }
}

/** A change set on several ranges: undone by every range's part undone in reverse, redone by setting it again. */
class CellFormatsEdit extends SheetEdit {
    readonly #ranges: readonly CellRange[];

    readonly change: CellFormatChange;

    constructor(ranges: readonly CellRange[], change: CellFormatChange) {
        super();
        this.change = change;
        this.#ranges = ranges;
    }

    override get ranges(): readonly CellRange[] {
        return this.#ranges;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const outcome = sheet.applyCellFormats(this.#ranges, this.change);
        return new SheetStep(sheet, outcome.change, s => s.undoCellFormats(outcome), s => s.applyCellFormats(this.#ranges, this.change).change);
    }
}

/** A width set on columns: undone by every column's width put back, redone by the widths it left. */
class ColumnWidthEdit extends SheetEdit {
    readonly columns: CellRange;

    readonly width: SheetColumnWidth | undefined;

    constructor(columns: CellRange, width: SheetColumnWidth | undefined) {
        super();
        this.columns = columns;
        this.width = width;
    }

    override get ranges(): readonly CellRange[] {
        return [this.columns];
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const { change, before } = sheet.applyColumnWidth(this.columns, this.width);
        const after = sheet.columnWidthsNow();
        return new SheetStep(sheet, change, s => s.restoreColumnWidths(before), s => s.restoreColumnWidths(after));
    }
}

/** A Sheet made to record what a document does (ADR-0804), undone by what each part it changed recorded before. */
class ReviseEdit extends SheetEdit {
    readonly #document: SheetDocument;

    constructor(document: SheetDocument) {
        super();
        this.#document = document;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        // A Merged Cell a user made goes where the document writes under it: nothing is hidden there (ADR-0877 section 1).
        const merged = sheet.mergedCells;
        const written = this.#document.cells.filter(({ address, entry }) => entry !== undefined && merged.isCovered(address))
            .flatMap(({ address }) => merged.touching(new CellRange(address, address)));
        return withMerged(sheet, merged.without(written), sheet.revise(this.#document));
    }
}

/** Heights set by hand on rows: undone by every row's height put back (ADR-0873). */
class RowHeightEdit extends SheetEdit {
    readonly rows: readonly CellRange[];

    readonly height: number | undefined;

    constructor(rows: readonly CellRange[], height: number | undefined) {
        super();
        this.rows = rows;
        this.height = height;
    }

    override get ranges(): readonly CellRange[] {
        return this.rows;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const before = sheet.rowHeights;
        const change = SheetChange.merge(this.rows.map(rows => sheet.setRowHeight(rows, this.height)));
        const after = sheet.rowHeights;
        return new SheetStep(sheet, change, s => s.putRowHeights(before), s => s.putRowHeights(after));
    }
}

/** Ranges merged (ADR-0877): their Cell Formats, then their Entries, then the Merged Cells, undone in the reverse order. */
class MergeEdit extends SheetEdit {
    readonly #ranges: readonly CellRange[];

    readonly options: MergeOptions;

    constructor(ranges: readonly CellRange[], options: MergeOptions) {
        super();
        this.#ranges = ranges;
        this.options = options;
    }

    override get ranges(): readonly CellRange[] {
        return this.#ranges;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.planMerge(this.#ranges, this.options).refusal;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const plan = sheet.planMerge(this.#ranges, this.options);
        if (plan.refusal !== undefined) throw new SheetRefusedError(plan.refusal);
        const steps = [
            ...plan.formats.map(({ range, change }) => new CellFormatEdit(range, change).apply(sheet)),
            new CellsEdit(plan.entries.map(([address]) => address), s => s.setEntries(plan.entries)).apply(sheet),
        ];
        return withRules(withMerged(sheet, plan.merged, new SheetStep(sheet, SheetChange.merge(steps.map(step => step.change)),
            () => SheetChange.merge(steps.toReversed().map(step => step.undo())),
            () => SheetChange.merge(steps.map(step => step.redo())))), { ...sheet.rules, annotations: plan.annotations });
    }
}

/** The Merged Cells that touch ranges made cells again (ADR-0877). */
class UnmergeEdit extends SheetEdit {
    readonly #ranges: readonly CellRange[];

    constructor(ranges: readonly CellRange[]) {
        super();
        this.#ranges = ranges;
    }

    override get ranges(): readonly CellRange[] {
        return this.#ranges;
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    apply(sheet: Sheet): SheetStep {
        const before = sheet.mergedCells;
        const after = before.without(this.#ranges);
        return new SheetStep(sheet, sheet.putMergedCells(after), s => s.putMergedCells(before), s => s.putMergedCells(after));
    }
}

/** A rename: undone by the old name and the Formulas it rewrote put back. */
class RenameEdit extends SheetEdit {
    readonly name: string;

    override get movesCells(): boolean {
        return true;
    }

    constructor(name: string) {
        super();
        this.name = name;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.workbook.nameTaken(this.name, sheet);
    }

    apply(sheet: Sheet): SheetStep {
        const outcome = sheet.applyRename(this.name);
        return new SheetStep(sheet, outcome.change, s => s.undoRename(outcome), s => s.applyRename(this.name).change);
    }
}

/** What a Workbook operation changed on the Sheet it names, and how to undo and redo it. @internal */
export interface WorkbookEditDone {
    readonly sheet: Sheet;
    readonly change: SheetChange;
    readonly undo: () => SheetChange;
    readonly redo: () => SheetChange;
}

/** An operation on the Workbook's Sheets rather than on one Sheet's cells (ADR-0331). @internal */
export abstract class WorkbookEdit extends SheetEdit {
    abstract checkIn(workbook: Workbook, sheet: Sheet): SheetRefusal | undefined;

    abstract applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone;

    override check(sheet: Sheet): SheetRefusal | undefined {
        return this.checkIn(sheet.workbook, sheet);
    }

    apply(sheet: Sheet): SheetStep {
        const done = this.applyIn(sheet.workbook, sheet);
        return new SheetStep(done.sheet, done.change, () => done.undo(), () => done.redo());
    }

    /**
     * A new Sheet's step, an insertion's or a copy's: undone, the Sheet is taken out and the count of Sheets made put
     * back; redone, it is put back and counted again.
     */
    protected static counted(workbook: Workbook, made: Sheet, index: number, numbered: number | undefined, counted: number, change: SheetChange, namesBefore: HeldNames): WorkbookEditDone {
        const namesAfter = workbook.heldNames;
        return {
            sheet: made,
            change,
            undo: () => {
                workbook.holdNames(namesBefore);
                workbook.uncountSheetMade(counted);
                return workbook.takeOut(made, false, { entries: [], rules: [] });
            },
            redo: () => {
                workbook.holdNames(namesAfter);
                workbook.countSheetMade(numbered);
                return workbook.reinsert(made, index);
            },
        };
    }

    protected static checkIndex(index: number, count: number): number {
        if (index > count - 1) throw new RangeError(`${String(index)} is past the last place in the order, ${String(count - 1)}.`);
        return index;
    }
}

class InsertSheetEdit extends WorkbookEdit {
    readonly name: string | undefined;

    readonly before: boolean;

    constructor(name: string | undefined, before: boolean) {
        super();
        this.name = name;
        this.before = before;
    }

    checkIn(workbook: Workbook): SheetRefusal | undefined {
        return this.name === undefined ? undefined : workbook.nameTaken(this.name, undefined);
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const index = workbook.indexOf(sheet) + (this.before ? 0 : 1);
        const numbered = this.name === undefined ? workbook.nextSheetNumber() : undefined;
        const counted = workbook.countSheetMade(numbered);
        const name = this.name ?? workbook.sheetName(defined(numbered, 'the next number'));
        const { sheet: inserted, change } = workbook.insertSheet(index, name);
        return WorkbookEdit.counted(workbook, inserted, index, numbered, counted, change, workbook.heldNames);
    }
}

class DeleteSheetEdit extends WorkbookEdit {
    checkIn(workbook: Workbook, sheet: Sheet): SheetRefusal | undefined {
        if (workbook.sheets.length === 1) return new SheetRefusal('lastSheet', `'${sheet.name}' is the Workbook's only Sheet, and a Workbook holds at least one.`);
        // Every other Sheet hidden, it is the only one shown, and a Workbook shows one (ADR-0735).
        return !sheet.isHidden && workbook.sheets.every(other => other === sheet || other.isHidden)
            ? new SheetRefusal('lastSheet', `'${sheet.name}' is the only Sheet shown, and a Workbook shows at least one.`)
            : undefined;
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const index = workbook.indexOf(sheet);
        const shown = workbook.shown === sheet;
        let rewritten: Rewritten = { entries: [], rules: [] };
        const names = workbook.heldNames;
        const change = workbook.takeOut(sheet, true, rewritten);
        return {
            sheet,
            change,
            undo: () => {
                workbook.holdNames(names);
                return workbook.putBack(sheet, index, rewritten, shown);
            },
            redo: () => {
                rewritten = { entries: [], rules: [] };
                return workbook.takeOut(sheet, true, rewritten);
            },
        };
    }
}

class MoveSheetEdit extends WorkbookEdit {
    readonly index: number;

    constructor(index: number) {
        super();
        this.index = index;
    }

    checkIn(): SheetRefusal | undefined {
        return undefined;
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const to = WorkbookEdit.checkIndex(this.index, workbook.sheets.length);
        const from = workbook.indexOf(sheet);
        if (from === to) return { sheet, change: SheetChange.none, undo: () => SheetChange.none, redo: () => SheetChange.none };
        let rewritten: Rewritten = { entries: [], rules: [] };
        const names = workbook.heldNames;
        const change = workbook.move(sheet, to, rewritten);
        return {
            sheet,
            change,
            undo: () => {
                workbook.holdNames(names);
                return workbook.moveBack(sheet, from, rewritten);
            },
            redo: () => {
                rewritten = { entries: [], rules: [] };
                return workbook.move(sheet, to, rewritten);
            },
        };
    }
}

class CopySheetEdit extends WorkbookEdit {
    readonly index: number | undefined;

    constructor(index: number | undefined) {
        super();
        this.index = index;
    }

    checkIn(): SheetRefusal | undefined {
        return undefined;
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const at = this.index === undefined ? workbook.indexOf(sheet) + 1 : WorkbookEdit.checkIndex(this.index, workbook.sheets.length + 1);
        const counted = workbook.countSheetMade(undefined);
        const names = workbook.heldNames;
        const { sheet: copy, change } = workbook.copy(sheet, at, workbook.copyName(sheet.name));
        return WorkbookEdit.counted(workbook, copy, at, undefined, counted, change, names);
    }
}

/** A Defined Name defined, given another meaning or deleted (ADR-0832). */
class NameEdit extends WorkbookEdit {
    readonly name: string;

    readonly refersTo: Entry | undefined;

    readonly ofSheet: boolean;

    constructor(name: string, refersTo: Entry | undefined, ofSheet: boolean) {
        super();
        this.name = name;
        this.refersTo = refersTo;
        this.ofSheet = ofSheet;
    }

    checkIn(workbook: Workbook, sheet: Sheet): SheetRefusal | undefined {
        const scope = this.ofSheet ? sheet : undefined;
        if (this.refersTo === undefined) {
            if (!workbook.heldNames.names.some(n => n.scope === scope && equalsIgnoreCase(n.name, this.name))) {
                return new SheetRefusal('nameNotDefined', `${this.ofSheet ? `The Sheet '${sheet.name}'` : 'The Workbook'} defines no name '${this.name}'.`);
            }
            const whyNot = workbook.whyNotWithout(this.name, scope);
            return whyNot === undefined ? undefined : new SheetRefusal('nameCannotBeDefined', whyNot);
        }
        const why = workbook.whyNotAName(this.name, scope, workbook.qualified(this.refersTo, sheet));
        return why === undefined ? undefined : new SheetRefusal('nameCannotBeDefined', why);
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const before = workbook.heldNames;
        const after = workbook.namesWith(this.name, this.ofSheet ? sheet : undefined, this.refersTo === undefined ? undefined : workbook.qualified(this.refersTo, sheet));
        const set = (names: HeldNames): SheetChange => {
            sheet.countChange();
            return workbook.setNames(sheet, names);
        };
        return { sheet, change: set(after), undo: () => set(before), redo: () => set(after) };
    }
}

/** What `SheetEdit.defineTable` may say of a table. */
export interface SheetTableOptions {
    /** Whether the range's first row is the header; it is, where left out. Without one its columns are `Column1` and on. */
    readonly hasHeaders?: boolean;
    /** Whether the range's last row is the totals row; it is not, where left out. */
    readonly hasTotals?: boolean;
    /** The look a file gives it, which ExSheet keeps and does not draw. */
    readonly style?: SheetTableStyle;
}

/** A Sheet Table defined, renamed or made a range again (ADR-0833). */
class TableEdit extends WorkbookEdit {
    readonly name: string;

    readonly to: { readonly range?: CellRange; readonly options?: SheetTableOptions; readonly newName?: string };

    constructor(name: string, to: { readonly range?: CellRange; readonly options?: SheetTableOptions; readonly newName?: string }) {
        super();
        this.name = name;
        this.to = to;
    }

    checkIn(workbook: Workbook, sheet: Sheet): SheetRefusal | undefined {
        const was = this.#held(workbook);
        if (this.to.range === undefined && was === undefined) return new SheetRefusal('tableNotDefined', `The Workbook has no table named '${this.name}'.`);
        const table = this.#table(sheet, was);
        const why = table === undefined ? undefined : workbook.whyNotTable(table, this.to.range === undefined ? was : undefined);
        return why === undefined ? undefined : new SheetRefusal('tableCannotBeDefined', why);
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    applyIn(workbook: Workbook, sheet: Sheet): WorkbookEditDone {
        const was = this.to.range === undefined ? this.#held(workbook) : undefined;
        const table = this.#table(sheet, was);
        return { sheet, ...workbook.setTable(sheet, was, table) };
    }

    #held(workbook: Workbook): HeldTable | undefined {
        return workbook.heldNames.tables.find(t => equalsIgnoreCase(t.name, this.name));
    }

    #table(sheet: Sheet, was: HeldTable | undefined): HeldTable | undefined {
        const { range, options = {}, newName } = this.to;
        if (range === undefined) return was === undefined || newName === undefined ? undefined : { ...was, name: newName };
        const { hasHeaders = true, hasTotals = false, style } = options;
        const { first } = range;
        const columns = range.isWholeRows ? []
            : Array.from({ length: range.columnCount }, (_, i) => (hasHeaders ? sheet.headerText(new CellAddress(first.row, first.column + i)) : undefined));
        return { id: Symbol(this.name), name: this.name, sheet, range, columns: namedByHeader(columns, []), hasHeaders, hasTotals, ...(style === undefined ? {} : { style }) };
    }
}

/** An operation refused before anything was computed for it. */
class RefusedEdit extends SheetEdit {
    readonly refusal: SheetRefusal;

    constructor(refusal: SheetRefusal) {
        super();
        this.refusal = refusal;
    }

    override check(): SheetRefusal | undefined {
        return this.refusal;
    }

    apply(): SheetStep {
        throw new SheetRefusedError(this.refusal);
    }
}

/**
 * An insertion or deletion: undone by the inverse edit, then putting back the Formulas it rewrote and the cells it
 * dropped, exactly as they were — the inverse alone does not restore a range a deletion shrank, nor a Reference it
 * made `#REF!`.
 */
class StructureEdit extends SheetEdit {
    readonly edit: StructuralEdit;

    override get movesCells(): boolean {
        return true;
    }

    constructor(edit: StructuralEdit) {
        super();
        this.edit = edit;
    }

    override check(sheet: Sheet): SheetRefusal | undefined {
        return sheet.checkStructural(this.edit);
    }

    override checkProtected(sheet: Sheet): SheetRefusal | undefined {
        return sheet.protectedRefusal();
    }

    override get insertedRows(): readonly [number, number] | undefined {
        const { axis, start, count, isInsert } = this.edit;
        return isInsert && axis === 'rows' ? [start, start + count - 1] : undefined;
    }

    // The whole rows or columns inserted, or deleted.
    override get ranges(): readonly CellRange[] {
        const { axis, start, count } = this.edit;
        return [axis === 'rows' ? CellRange.wholeRows(start, start + count - 1) : CellRange.wholeColumns(start, start + count - 1)];
    }

    apply(sheet: Sheet): SheetStep {
        const outcome = sheet.restructure(this.edit);
        return new SheetStep(sheet, outcome.change, s => s.unrestructure(this.edit, outcome), s => s.restructure(this.edit).change);
    }
}

