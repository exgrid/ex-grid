// The Sheet's columns A … XFD as ExGrid takes them (ADR-0046): Text columns whose cells declare their own kind,
// alignment, painted text and appearance (ADR-0050), never queryable, since a Sheet's rows are places and sorting
// them would move what the References name. Their widths are the Sheet's, in Excel's characters, converted to
// the grid's pixels as the painted text converts them (ADR-0047, third round).

import type { CellAlign, CellAppearance, CellState, CellTextMeasure, ColumnType, EditVerdict, FilledText, GridCellLayout, GridColumn } from '@ex-grid/core';
import { CellAddress, Sheet, type CellFont, type CellRange, type HiddenPositions, type SheetAutoFilter } from '@ex-grid/sheet-engine';
import type { SheetFonts } from './sheet-fonts';
import { charactersIn, type SheetCellText, type SheetRow } from './sheet-row';
import { elementAt } from './must';
import type { SheetMarks } from './sheet-annotations';
import type { SheetIcons } from './sheet-icons';
import { SheetPlaces } from './sheet-places';
import type { SheetWords } from './sheet-words';

/** The narrowest a drag makes a column, as the grid's own default is, unless the Sheet's is narrower. */
const defaultMinWidthPx = 40;

/** The widest, in characters, a column is made to show what its cells hold. */
const widestFitted = 60;

/** A column's width in pixels from its width in characters (ADR-0047, third round). */
export function pxOf(characters: number, metrics: CellTextMeasure): number {
    return Math.round((characters * metrics.digitWidthPx + 2 * metrics.cellHorizontalPaddingPx) * 1e6) / 1e6;
}

/** A column's width in characters from its width in pixels, at most the Sheet's widest; `undefined` for a
 * width that holds no character, which the Sheet does not record (a hidden column is not supported). */
export function charactersOfColumn(columnWidthPx: number, metrics: CellTextMeasure): number | undefined {
    const characters = charactersIn(metrics.contentWidthPx(columnWidthPx), metrics);
    return characters > 0 ? Math.min(characters, Sheet.maxColumnWidth) : undefined;
}

/** What a Sheet's cells ask of its columns. */
export interface ColumnFit {
    /** The columns to widen, each with its width in characters, by column. */
    readonly widths: readonly (readonly [number, number])[];
    /** The fonts the cells were charged by, each once: a face of one that is still to load moves the answer (ADR-0875). */
    readonly fonts: readonly CellFont[];
}

/** The widths one pass over a Sheet's cells charges them, each font asked for once. */
class FontCharges {
    readonly #sheet: Sheet;
    readonly #fonts: SheetFonts;
    readonly #charged = new Map<string, { readonly font: CellFont; readonly measure: CellTextMeasure }>();

    constructor(sheet: Sheet, fonts: SheetFonts) {
        this.#sheet = sheet;
        this.#fonts = fonts;
    }

    /** The column `text` takes in the cell at `address`: its width in the cell's font, and the cell's padding on both sides. */
    columnPxOf(address: CellAddress, text: string): number {
        const font = this.#sheet.getFont(address);
        const name = `${String(font.bold)} ${String(font.size)} ${String(font.name)}`;
        let charged = this.#charged.get(name);
        if (charged === undefined) {
            charged = { font, measure: this.#fonts.measureOf(font, this.#sheet.workbook.normalFont) };
            this.#charged.set(name, charged);
        }
        const { measure } = charged;
        return Math.ceil(measure.textWidthPx(text) + 2 * measure.cellHorizontalPaddingPx);
    }

    get fonts(): readonly CellFont[] {
        return [...this.#charged.values()].map(({ font }) => font);
    }
}

// Each column's index, recorded as the column is made, so a cell's declarations never parse its name again.
const indices = new WeakMap<GridColumn<SheetRow>, number>();
// A column beside hidden columns as its heading marks them (ADR-0731), by the column it marks.
const gappedColumns = new WeakMap<GridColumn<SheetRow>, GridColumn<SheetRow>>();

/** The column's index on the Sheet from its name. */
export function indexOf(column: GridColumn<SheetRow>): number {
    const recorded = indices.get(column);
    if (recorded !== undefined) return recorded;
    const index = CellAddress.tryParseColumn(column.name);
    if (index === undefined) throw new RangeError(`'${column.name}' is not one of the Sheet's columns.`);
    return index;
}

/** The Sheet's cell the grid asks about by its row and its column. */
export function addressOf(row: SheetRow, column: GridColumn<SheetRow>): CellAddress {
    return new CellAddress(row.index, indexOf(column));
}

const formatText = (value: unknown): string => {
    // The grid formats only what a column's `value` answered, which is a cell's text or a blank.
    if (typeof value !== 'object' || value === null || !('text' in value) || typeof value.text !== 'string') {
        throw new TypeError('A Sheet column formats only the text of one of its cells.');
    }
    return value.text;
};

/** The per-cell declarations the grid asks of a Sheet's rows, one instance each, so they are the same functions
 * on every update (ADR-0003). */
export const sheetCellPaint = Object.freeze({
    cellType: (row: SheetRow, column: GridColumn<SheetRow>): ColumnType => {
        const shown = row.at(indexOf(column));
        return shown === undefined ? 'text' : shown.type;
    },
    cellAlign: (row: SheetRow, column: GridColumn<SheetRow>): CellAlign => {
        const shown = row.at(indexOf(column));
        return shown === undefined ? 'auto' : shown.align;
    },
    paintedText: (row: SheetRow, column: GridColumn<SheetRow>, contentWidthPx: number, metrics: CellTextMeasure): string | FilledText | undefined =>
        row.paintedAt(indexOf(column), contentWidthPx, metrics),
    editorText: (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => row.entryTextAt(indexOf(column)),
    // A cell an array spills into holds no Entry: the bar shows its Anchor's Formula, dimmed (ADR-0125).
    formulaBarBorrowedText: (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => row.spilledFormulaAt(indexOf(column)),
});

/** The Cell State of a Sheet's cells (ADR-0835), given to the grid once its Workbook has held something unread. */
export function unreadState(row: SheetRow, column: GridColumn<SheetRow>): CellState {
    return row.stateAt(indexOf(column));
}

/** Why a cell wears the state `unreadState` answers, in `words` (ADR-0835, ADR-0034). */
export function unreadMessage(words: SheetWords): (row: SheetRow, column: GridColumn<SheetRow>) => string | undefined {
    return (row, column) => {
        const index = indexOf(column);
        const mark = row.unreadMarkAt(index);
        return mark === undefined ? undefined : words.unreadMark(mark, row.lacksSavedValueAt(index));
    };
}

/** The appearance lookup for one reading of the Sheet's formatting: a new function, so every row is asked again,
 * when a change reaches cells the engine names no row of (ADR-0071) or `fonts` paint them otherwise (ADR-0875). */
export function appearanceLookup(reading: number, icons: SheetIcons, marks: SheetMarks, fonts: SheetFonts): (row: SheetRow, column: GridColumn<SheetRow>) => CellAppearance {
    return (row, column) => row.appearanceAt(indexOf(column), reading, icons, marks, fonts);
}

/** The look of the Cell Editor over a cell, under `fonts`. */
export function editorAppearanceLookup(fonts: SheetFonts): (row: SheetRow, column: GridColumn<SheetRow>) => CellAppearance {
    return (row, column) => row.editorAppearanceAt(indexOf(column), fonts);
}

/** The verdict on what is entered in a cell of a row (ADR-0034): `signal` aborts where the answer is awaited no longer (ADR-0380). */
export type SheetEntryJudge = (row: SheetRow, column: number, typed: string, signal: AbortSignal) => EditVerdict | Promise<EditVerdict>;

/** Where each cell's text stands (ADR-0873), in a grid whose text `metrics` charge: an indent is three spaces a step, and
 * moves text aligned left or right only. One centred across the cells after it names the last of them the grid shows, which
 * `hiddenColumns` leaves out (ADR-0874). */
export function layoutLookup(metrics: CellTextMeasure, hiddenColumns: () => HiddenPositions): (row: SheetRow, column: GridColumn<SheetRow>) => GridCellLayout {
    const indentStepPx = 3 * metrics.textWidthPx(' ');
    return (row, column) => {
        const at = indexOf(column);
        const layout = row.layoutAt(at, indentStepPx);
        let last = row.centeredTo(at);
        if (last === undefined) return layout;
        const hidden = hiddenColumns();
        while (hidden.has(last)) last -= 1;
        return { ...layout, centerTo: CellAddress.columnName(last) };
    };
}

/** Which cell of a row is the nearest that holds something (ADR-0874), among the columns `hiddenColumns` leaves shown. The
 * header cells of the AutoFilter `filter` hold their buttons. */
export function heldLookup(hiddenColumns: HiddenPositions, filter: SheetAutoFilter | undefined): (row: SheetRow, column: GridColumn<SheetRow>, toward: 'left' | 'right') => string | undefined {
    const nearest = (row: SheetRow, at: number, toward: 'left' | 'right'): number | undefined => {
        const held = row.heldAt(at, toward);
        if (filter === undefined || row.index !== filter.headerRow) return held;
        const first = filter.range.first.column;
        const last = filter.range.last.column;
        // Where no cell holds a Value, the button is the nearest.
        if (toward === 'right') return at > last ? held : Math.min(Math.max(at, first), held ?? last);
        return at < first ? held : Math.max(Math.min(at, last), held ?? first);
    };
    return (row, column, toward) => {
        const step = toward === 'left' ? -1 : 1;
        for (let at = nearest(row, indexOf(column), toward); at !== undefined; at = nearest(row, at + step, toward)) {
            if (!hiddenColumns.has(at)) return CellAddress.columnName(at);
        }
        return undefined;
    };
}

/**
 * The Sheet's columns, each as wide as the Sheet records it. A column object is kept while its width is the
 * same, so an update after an edit hands the grid the same columns.
 */
export class SheetColumns {
    readonly #metrics: CellTextMeasure;
    readonly #judge: SheetEntryJudge;
    readonly #defaultWidthPx: number;
    // Each column's object at its width: kept while the width holds, replaced when it moves.
    readonly #byIndex = new Map<number, GridColumn<SheetRow>>();
    // Every column of the Sheet, hidden or not, by its index; and those the grid is shown (ADR-0731 section 3).
    #columns: readonly GridColumn<SheetRow>[] = [];
    #shown: readonly GridColumn<SheetRow>[] = [];
    #places: SheetPlaces | undefined;
    #sheet: Sheet | undefined;
    // Whether the Sheet read last was protected then: its columns that hold a Locked cell ask the row (ADR-0650).
    #protected = false;

    /** @param metrics The Cell Metrics the grid paints with: its density's, or a Wrapper's widths at it (ADR-0030). */
    constructor(metrics: CellTextMeasure, judge: SheetEntryJudge) {
        this.#metrics = metrics;
        this.#judge = judge;
        // Excel's default column: 8.43 of the grid's digits and the cell's padding on both sides, in whole pixels.
        this.#defaultWidthPx = Math.ceil(pxOf(Sheet.defaultColumnWidth, this.#metrics));
    }

    /** The metrics the columns are sized by. */
    get metrics(): CellTextMeasure { return this.#metrics; }

    /** The columns the grid is shown, those the Sheet does not hide, as the Sheet now records their widths. */
    get all(): readonly GridColumn<SheetRow>[] { return this.#shown; }

    /** Reads every column's width from `sheet`, or only `changed` where it is the Sheet read last; answers
     * whether any column changed. */
    read(sheet: Sheet, changed?: readonly number[]): boolean {
        // `A` to `XFD`, or as many as the Sheet Size holds (ADR-0460).
        const count = sheet.workbook.size.columns;
        const places = SheetPlaces.of(sheet);
        // A Protected Sheet's formats do not change (ADR-0650 section 4), so which columns ask is read when the Sheet
        // or its protection is, and holds until then. Columns hidden or shown are read again whole: their neighbours'
        // headings mark them (ADR-0731).
        if (sheet !== this.#sheet || changed === undefined || this.#columns.length !== count || sheet.isProtected !== this.#protected
            || this.#places === undefined || !this.#places.hiddenColumns.equals(places.hiddenColumns)) {
            this.#sheet = sheet;
            this.#protected = sheet.isProtected;
            this.#places = places;
            const unlocked = sheet.isProtected ? sheet.unlockedColumns() : undefined;
            this.#columns = Array.from({ length: count }, (_, index) => this.#column(index, this.#widthPx(sheet, index), unlocked?.has(index) === false));
            this.#shown = this.#shownOf(places);
            return true;
        }
        const columns = [...this.#columns];
        let moved = false;
        for (const index of changed) {
            if (index >= count) continue;
            const column = this.#column(index, this.#widthPx(sheet, index), typeof elementAt(columns, index).editable === 'function');
            if (column !== columns[index]) {
                columns[index] = column;
                moved = true;
            }
        }
        if (moved) {
            this.#columns = columns;
            this.#shown = this.#shownOf(places);
        }
        return moved;
    }

    // The columns the grid is shown: every one where nothing is hidden, else those not hidden, each beside a hidden run
    // wearing its mark (ADR-0731 section 3).
    #shownOf(places: SheetPlaces): readonly GridColumn<SheetRow>[] {
        if (places.hiddenColumns.isEmpty) return this.#columns;
        const shown: GridColumn<SheetRow>[] = [];
        this.#columns.forEach((column, index) => {
            if (places.hiddenColumns.has(index)) return;
            const gap = places.columnGap(index);
            if (gap === undefined) {
                shown.push(column);
                return;
            }
            // Kept while the column and its gap hold, so an update hands the grid the same column (ADR-0003).
            const kept = gappedColumns.get(column);
            if (kept?.headingGap === gap) {
                shown.push(kept);
                return;
            }
            const gapped: GridColumn<SheetRow> = Object.freeze({ ...column, headingGap: gap });
            indices.set(gapped, index);
            gappedColumns.set(column, gapped);
            shown.push(gapped);
        });
        return shown;
    }

    /** The column's width in pixels as last read. */
    widthPxOf(index: number): number {
        const column = this.#columns[index];
        if (column === undefined) throw new RangeError(`Internal: no column ${String(index)} has been read.`);
        const { width } = column;
        if (typeof width !== 'object' || !('px' in width)) throw new Error(`Internal: column ${column.name} is not Fixed.`);
        return width.px;
    }

    /**
     * The columns a number widens, as Excel's do (ADR-0047, second round; SH-20): for each cell of `cells` that
     * holds an Entry, in a column the user has not sized, the width its text takes at the width the engine fits it
     * to on entry, in the font `fonts` paint the cell in, where that is wider than the column. A Merged Cell's widens none
     * (ADR-0877 section 6). Answered in characters, widest per column, by column.
     */
    widenedBy(sheet: Sheet, cells: readonly CellRange[], fonts: SheetFonts): ColumnFit {
        const needed = new Map<number, number>();
        const charges = new FontCharges(sheet, fonts);
        for (const range of cells) {
            for (const address of sheet.entryAddressesIn(range)) {
                const { column } = address;
                if (sheet.getColumnWidth(column)?.isSetByUser === true || sheet.mergedCells.at(address) !== undefined) continue;
                const characters = sheet.getWidthOnEntry(address);
                if (characters === undefined) continue;
                // The column the text takes: its width and the cell's padding on both sides.
                const px = charges.columnPxOf(address, sheet.getDisplay(address, characters).text);
                const widest = needed.get(column);
                if (px > this.#widthPx(sheet, column) && (widest === undefined || px > widest)) needed.set(column, px);
            }
        }
        const widths: (readonly [number, number])[] = [];
        for (const [column, px] of [...needed].toSorted(([a], [b]) => a - b)) {
            const width = charactersOfColumn(px, this.#metrics);
            if (width !== undefined) widths.push([column, width]);
        }
        return { widths, fonts: charges.fonts };
    }

    /**
     * The columns narrower than what their cells show, each with the width in characters that shows it, by column: those
     * the user has not sized, at most {@link widestFitted} characters, each cell in the font `fonts` paint it in. Text counts
     * as numbers do, whatever stands beside it (ADR-0046), but for text that wraps, whose row grows to show it (ADR-0873),
     * and a Merged Cell's, which its other columns show too (ADR-0877 section 6).
     */
    fittedTo(sheet: Sheet, fonts: SheetFonts): ColumnFit {
        const needed = new Map<number, number>();
        const charges = new FontCharges(sheet, fonts);
        for (const address of sheet.valueAddresses) {
            const { column } = address;
            if (sheet.getColumnWidth(column)?.isSetByUser === true || sheet.mergedCells.at(address) !== undefined) continue;
            if (sheet.getValue(address)?.kind === 'text' && sheet.getTextPlacement(address).wrap) continue;
            const px = charges.columnPxOf(address, sheet.getDisplay(address, widestFitted).text);
            const widest = needed.get(column);
            if (widest === undefined || px > widest) needed.set(column, px);
        }
        const widths = [...needed].toSorted(([a], [b]) => a - b).flatMap(([column, px]) => {
            const width = px > this.#widthPx(sheet, column) ? charactersOfColumn(px, this.#metrics) : undefined;
            return width === undefined ? [] : [[column, Math.min(width, widestFitted)] as const];
        });
        return { widths, fonts: charges.fonts };
    }

    #widthPx(sheet: Sheet, index: number): number {
        const recorded = sheet.getColumnWidth(index);
        return recorded === undefined ? this.#defaultWidthPx : pxOf(recorded.width, this.#metrics);
    }

    // `asks`: the column holds a Locked cell of a Protected Sheet, so its Editable asks the row for its cell
    // (ADR-0650 section 6, ADR-0520). Every other column is Editable outright, and a write down it asks no rows.
    #column(index: number, widthPx: number, asks: boolean): GridColumn<SheetRow> {
        const kept = this.#byIndex.get(index);
        if (kept?.width !== undefined && typeof kept.width === 'object' && 'px' in kept.width && kept.width.px === widthPx
            && (typeof kept.editable === 'function') === asks) return kept;
        const name = CellAddress.columnName(index);
        const judge = this.#judge;
        const column: GridColumn<SheetRow> = Object.freeze({
            name,
            header: name,
            type: 'text',
            queryable: false,
            editable: asks ? (row: SheetRow): boolean => !row.sheet.getLocked(row.placeAt(index)) : true,
            headerAlign: 'center',
            width: Object.freeze({ px: widthPx, minPx: Math.min(defaultMinWidthPx, widthPx) }),
            value: (row: SheetRow): SheetCellText | undefined => row.at(index),
            format: formatText,
            validate: (row: SheetRow, typed: string, signal: AbortSignal) => judge(row, index, typed, signal),
        });
        this.#byIndex.set(index, column);
        indices.set(column, index);
        return column;
    }
}
