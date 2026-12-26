// One row of a Sheet as ExGrid is handed it: a position, not a thing (ADR-0046). Row 5 stays row 5 whatever is
// put into it, so the grid's Row Sequence Version never moves; what changes is the instance. The Sheet hands the
// grid a new instance for every row a change to the Sheet names, and the same instance for every other row, so
// the others are not painted again (ADR-0003, SH-4).
//
// A row reads its cells from the Sheet the first time the grid asks for each one and keeps the answer. That is
// safe because an instance is retired the moment the Sheet reports a change on its row: while it is current,
// what it would read has not changed since it was made.

import type { CellAlign, CellAppearance, CellBar, CellBorder, CellState, CellTextMeasure, ColumnType, EditVerdict, FilledText, GridCellLayout } from '@ex-grid/core';
import {
    CellAddress, CellBorders, CellRange, Entry, FormulaSyntaxError, numberFormatColourRgb, Sheet, TextPlacement,
    type BorderLine, type CellColour, type CellDisplay, type CellFormat, type HorizontalAlignment, type NormalFont, type NumberFormatColour, type NumberFormatFill, type ShownDataBar, type UnreadMark, type Value,
} from '@ex-grid/sheet-engine';
import { unreachable } from './must';
import type { SheetMarks } from './sheet-annotations';
import type { SheetIcons } from './sheet-icons';
import type { SheetFonts } from './sheet-fonts';

/**
 * What a number shows when it cannot be shown in its format at any width: a run of `#` no column is wide enough
 * for, which ExGrid's rule for a number that does not fit turns into the `####` that fills the cell (ADR-0016).
 */
export const unshowable = '#'.repeat(256);

/**
 * What one cell hands ExGrid as its value: the engine's formatted text, its kind, the unformatted
 * Value as the engine writes it for its own copy, its alignment, and the colour its Number Format paints it in.
 */
export interface SheetCellText {
    readonly text: string;
    /** The Value unformatted, which the grid's own copy writes in its table, as `raw` is. */
    toString(): string;
    /** The kind of cell the grid paints: `text` for a text alone, which may wrap and run over the empty cells beside it
     * (ADR-0873, ADR-0874); `boolean` for an Error Value too, which like a boolean does neither. */
    readonly type: ColumnType;
    readonly raw: string;
    readonly align: CellAlign;
    /** Whether the cell is centred across the ones after it that are aligned so too and hold nothing (ADR-0874). */
    readonly across: boolean;
    readonly colour: NumberFormatColour | undefined;
    /** Where its Number Format's `*` fills the column (ADR-0830), or undefined where it fills nothing. */
    readonly fill: NumberFormatFill | undefined;
}

/**
 * The cell's alignment as the grid takes it (ADR-0050, item 7): a user's own setting as it is; General as `auto`,
 * so the cell's kind decides, except where the engine resolves General to the centre, which is Excel's place for
 * booleans and Error Values and one no kind gives.
 */
function alignOf(display: CellDisplay, setting: HorizontalAlignment): CellAlign {
    switch (setting) {
        case 'left': return 'left';
        case 'center':
        case 'centerAcross':
            return 'center';
        case 'right': return 'right';
        case 'general': return display.alignment === 'center' ? 'center' : 'auto';
        default: return unreachable(setting);
    }
}

/** The cell's text from the engine's display, Value and alignment setting, or undefined for a blank cell. A
 * `####` keeps its section's colour, as Excel's does (ADR-0071). */
function cellTextOf(display: CellDisplay, value: Value | undefined, setting: HorizontalAlignment): SheetCellText | undefined {
    const raw = value === undefined ? '' : value.toString();
    const align = alignOf(display, setting);
    const across = setting === 'centerAcross';
    const toString = (): string => raw;
    if (display.cannotShow) return Object.freeze({ text: unshowable, type: 'number', raw, align, across, colour: display.colour, fill: undefined, toString });
    if (display.text === '') return undefined;
    const type = display.isNumber ? 'number' : value?.kind === 'text' ? 'text' : 'boolean';
    return Object.freeze({ text: display.text, type, raw, align, across, colour: display.colour, fill: display.fill, toString });
}

/** The text the cell at `address` is shown with, a `####` included, or `''` for a blank cell: what Find searches
 * (ADR-0055), the engine's display, never the width-fitted text a column paints. */
export function shownTextOf(sheet: Sheet, address: CellAddress): string {
    return cellTextOf(sheet.getDisplay(address), sheet.getValue(address), sheet.getAlignment(address))?.text ?? ''; // oxlint-disable-line ex-grid/no-stand-in-default -- a blank cell shows no text, which matches nothing
}

/** A content width in pixels as Excel's column width: how many of the grid's digits fit in it. */
export function charactersIn(contentWidthPx: number, metrics: CellTextMeasure): number {
    return contentWidthPx <= 0 || metrics.digitWidthPx <= 0 ? 0 : contentWidthPx / metrics.digitWidthPx;
}

/** The words a refused Formula is rejected with in the editor (ADR-0034). */
export type FormulaUnreadableWords = (error: FormulaSyntaxError) => string;

// A cell whose Text Placement nothing records, which is nearly every cell: Excel's bottom, on one line (ADR-0873).
const plainLayout: GridCellLayout = Object.freeze({ verticalAlign: 'bottom', wrap: false });

/** One row of a Sheet. */
export class SheetRow {
    readonly #sheet: Sheet;
    readonly #index: number;
    readonly #cells = new Map<number, SheetCellText | undefined>();
    readonly #painted = new Map<number, { readonly widthPx: number; readonly metrics: CellTextMeasure; readonly text: string | FilledText | undefined; readonly fits: boolean; readonly hidden: boolean }>();
    #appearances = new Map<number, CellAppearance>();
    #appearancesRead = -1;
    // The runs of cells that hold nothing asked about so far, each from its first column to the next cell that holds
    // something, or none (ADR-0874): a row is walked once, however often the grid asks.
    readonly #blanks: { readonly first: number; readonly next: number | undefined }[] = [];
    // How many columns the row's Merged Cells reach, once asked.
    #mergedColumnCount: number | undefined;
    // The last column of each cell centred across others, since a whole row may be aligned so.
    readonly #centered = new Map<number, number>();

    constructor(sheet: Sheet, index: number) {
        this.#sheet = sheet;
        this.#index = index;
    }

    /** The Sheet the row is of: an edit committed while another Sheet is shown lands on it (ADR-0331 §5). */
    get sheet(): Sheet { return this.#sheet; }

    /** The row's position on the Sheet, from 0 (row `1` is 0). */
    get index(): number { return this.#index; }

    /** The cell the grid's cell in `column` stands for: its own, or, in a Merged Cell, the first of it, which holds what the
     * whole shows (ADR-0877). */
    placeAt(column: number): CellAddress {
        const address = new CellAddress(this.#index, column);
        const merged = this.#sheet.mergedCells.at(address);
        return merged === undefined ? address : merged.first;
    }

    /** What the cell in `column` shows, or undefined for a blank cell. */
    at(column: number): SheetCellText | undefined {
        if (this.#cells.has(column)) return this.#cells.get(column);
        const text = this.#read(column);
        this.#cells.set(column, text);
        return text;
    }

    #read(column: number): SheetCellText | undefined {
        const address = this.placeAt(column);
        return cellTextOf(this.#sheet.getDisplay(address), this.#sheet.getValue(address), this.#sheet.getAlignment(address));
    }

    /**
     * Whether a cell it has answered for would show another text now: a Conditional Format's Number Format come or gone
     * on a row the change does not name (ADR-0770 section 3), or a number a Data Bar or an Icon Set shows alone
     * (ADR-0772).
     */
    get showsAnotherText(): boolean {
        for (const [column, was] of this.#cells) {
            const now = this.#read(column);
            if (was?.text !== now?.text || was?.type !== now?.type || was?.align !== now?.align || was?.colour !== now?.colour
                || was?.fill?.at !== now?.fill?.at || was?.fill?.character !== now?.fill?.character) return true;
        }
        for (const [column, was] of this.#painted) if (was.fits !== this.#fitsNumbers(column) || was.hidden !== this.#isHidden(column)) return true;
        return false;
    }

    // Whether the cell's text holds General, which is fitted to the width: its Conditional Formats' Number Format over its own (ADR-0770).
    #fitsNumbers(column: number): boolean {
        const address = this.placeAt(column);
        return (this.#sheet.getLook(address).numberFormat ?? this.#sheet.getNumberFormat(address)).fitsNumbers;
    }

    // Whether a Data Bar or an Icon Set stands on the cell without its number (ADR-0772 section 4).
    #isHidden(column: number): boolean {
        return this.#sheet.getShownDrawing(this.placeAt(column))?.showsValue === false;
    }

    /**
     * What the cell paints in a column whose content is `contentWidthPx` wide (ADR-0047, third round; ADR-0050 item
     * 11; ticket 91): for a number in General, the widest text the engine fits to a width in characters that
     * `metrics` charge no wider than the content, so `=1/3` reads `0.333333` in a default column; or the run of `#`
     * that becomes `####` where not even the shortest form fits. General among a section's own text is fitted the same
     * way, and a text whose format fills the column is given in the parts it fills between (ADR-0830). Nothing where a Data Bar or an Icon Set stands without
     * its number (ADR-0772). Undefined where the cell paints its value's own text.
     */
    paintedAt(column: number, contentWidthPx: number, metrics: CellTextMeasure): string | FilledText | undefined {
        const shown = this.at(column);
        if (shown === undefined || shown.text === unshowable || (shown.type !== 'number' && shown.fill === undefined)) return undefined;
        const cached = this.#painted.get(column);
        if (cached?.widthPx === contentWidthPx && cached.metrics === metrics) return cached.text;
        const fits = this.#fitsNumbers(column);
        const hidden = this.#isHidden(column);
        const { text, fill } = shown.type === 'number' && fits && !hidden
            ? this.#fittedGeneral(this.placeAt(column), contentWidthPx, metrics)
            : shown;
        const painted = hidden ? ''
            : fill !== undefined ? Object.freeze({ before: text.slice(0, fill.at), repeated: fill.character, after: text.slice(fill.at) })
                : text === shown.text ? undefined : text;
        this.#painted.set(column, { widthPx: contentWidthPx, metrics, text: painted, fits, hidden });
        return painted;
    }

    // The widest text the engine writes for a General number at a width in characters that `metrics` charge no
    // wider than the content, each glyph at its own width (ADR-0016; ticket 91). The search starts one character
    // past the digits that fit: General's text holds at most one glyph narrower than a digit.
    #fittedGeneral(address: CellAddress, contentWidthPx: number, metrics: CellTextMeasure): { readonly text: string; readonly fill: NumberFormatFill | undefined } {
        const digits = Math.min(Sheet.maxColumnWidth, Math.max(0, charactersIn(contentWidthPx, metrics)));
        // The engine counts whole characters; a width that is 8 may arrive as 7.9999999.
        for (let characters = Math.floor(digits + 1e-9) + 1; characters > 0; characters--) {
            const display = this.#sheet.getDisplay(address, characters);
            if (!display.cannotShow && metrics.textWidthPx(display.text) <= contentWidthPx) return display;
        }
        return { text: unshowable, fill: undefined };
    }

    /** The cell's address on the Sheet, as `C3`. */
    addressAt(column: number): string {
        return new CellAddress(this.#index, column).toString();
    }

    /**
     * The cell's Font, Fill and Borders as the core paints them (ADR-0050 item 15, ADR-0071), its Conditional Formats'
     * looks over them (ADR-0770) and the Data Bar and the icon they show (ADR-0772), for one `reading` of the Sheet's formatting, `fonts` saying what a typeface and a size are painted as (ADR-0875). Within a reading the answer is kept: a change the engine names retires the row, and
     * a change that reaches rows the engine does not name starts a new reading. A cell with an Annotation wears its mark (ADR-0776).
     */
    appearanceAt(column: number, reading: number, icons: SheetIcons, marks: SheetMarks, fonts: SheetFonts): CellAppearance {
        if (this.#appearancesRead !== reading) {
            this.#appearances = new Map();
            this.#appearancesRead = reading;
        }
        const cached = this.#appearances.get(column);
        if (cached !== undefined) return cached;
        const address = this.placeAt(column);
        const looks = appearanceOf(this.#shownIn(column), this.at(column)?.colour, this.#sheet.workbook.normalFont, fonts);
        const drawing = this.#sheet.getShownDrawing(address);
        const annotation = this.#sheet.annotationAt(address);
        const appearance = drawing === undefined && annotation === undefined ? looks : Object.freeze({
            ...looks,
            ...(drawing?.bar === undefined ? {} : { bar: barOf(drawing.bar) }),
            ...(drawing?.icon === undefined ? {} : { icon: icons.of(drawing.icon) }),
            ...(annotation === undefined ? {} : { mark: marks.of(annotation) }),
        });
        this.#appearances.set(column, appearance);
        return appearance;
    }

    // What the grid's cell in `column` is shown under: its format, or, in a Merged Cell, the first cell's with the Borders of its
    // own that are on the Merged Cell's outer edge, since none is drawn inside it (ADR-0877 section 5).
    #shownIn(column: number): Pick<CellFormat, 'font' | 'fill' | 'borders'> {
        const place = new CellAddress(this.#index, column);
        const merged = this.#sheet.mergedCells.at(place);
        if (merged === undefined) return this.#sheet.getShownFormat(place);
        const { font, fill } = this.#sheet.getShownFormat(merged.first);
        return { font, fill, borders: outerBordersOf(this.#sheet.getShownFormat(place).borders, place, merged) };
    }

    /** The cell's Font and Fill as the Cell Editor takes them: the Font's own colour, never a Number Format's
     * (ticket 88), and the recorded ones, since what a rule shows is of the Value being replaced (ADR-0770). */
    editorAppearanceAt(column: number, fonts: SheetFonts): CellAppearance {
        return appearanceOf(this.#sheet.getCellFormat(this.placeAt(column)), undefined, this.#sheet.workbook.normalFont, fonts);
    }

    // A Merged Cell stands in the way of a text beside it whether or not it holds anything (ADR-0877).
    #holds(column: number): boolean {
        const address = new CellAddress(this.#index, column);
        return this.#sheet.mergedCells.at(address) !== undefined || this.#sheet.getValue(address) !== undefined;
    }

    // How many of the row's columns may hold something.
    #heldColumnCount(): number {
        const merged = this.#sheet.mergedCells;
        if (merged.isEmpty) return this.#sheet.valueColumnCount;
        this.#mergedColumnCount ??= merged.touching(CellRange.wholeRows(this.#index, this.#index)).reduce((most, range) => Math.max(most, range.last.column + 1), 0);
        return Math.max(this.#sheet.valueColumnCount, this.#mergedColumnCount);
    }

    /** The nearest column at `column`, or beyond it `toward` the left or the right, whose cell in the row holds a Value: what
     * stops a text running over the cells beside it (ADR-0874). A Formula that gives an empty text holds one. */
    heldAt(column: number, toward: 'left' | 'right'): number | undefined {
        const count = this.#heldColumnCount();
        if (column < 0 || (column >= count && toward === 'right')) return undefined;
        const from = Math.min(column, count - 1);
        if (from < 0) return undefined;
        if (this.#holds(from)) return from;
        let run = this.#blanks.find(({ first, next }) => first <= from && (next === undefined || from < next));
        if (run === undefined) {
            let first = from;
            while (first > 0 && !this.#holds(first - 1)) first -= 1;
            let next = from + 1;
            while (next < count && !this.#holds(next)) next += 1;
            run = { first, next: next < count ? next : undefined };
            this.#blanks.push(run);
        }
        return toward === 'right' ? run.next : run.first > 0 ? run.first - 1 : undefined;
    }

    /** The last column the cell in `column` is centred across, its own where no cell after it is aligned so and holds
     * nothing; undefined for a cell not aligned Center Across Selection (ADR-0874). */
    centeredTo(column: number): number | undefined {
        if (this.at(column)?.across !== true) return undefined;
        const known = this.#centered.get(column);
        if (known !== undefined) return known;
        const next = this.heldAt(column + 1, 'right');
        const end = next === undefined ? this.#sheet.workbook.size.columns : next;
        let last = column;
        while (last + 1 < end && this.#sheet.getAlignment(new CellAddress(this.#index, last + 1)) === 'centerAcross') last += 1;
        this.#centered.set(column, last);
        return last;
    }

    /** Where the cell's text stands in its row (ADR-0873): under General and Center an indent moves nothing. */
    layoutAt(column: number, indentStepPx: number): GridCellLayout {
        const address = this.placeAt(column);
        const placement = this.#sheet.getTextPlacement(address);
        if (placement === TextPlacement.default) return plainLayout;
        const { verticalAlignment, wrap, indent } = placement;
        const alignment = this.#sheet.getAlignment(address);
        return { verticalAlign: verticalAlignment, wrap, indentPx: alignment === 'left' || alignment === 'right' ? indent * indentStepPx : 0 };
    }

    /** The cell's Entry as the Cell Editor opens on it (ADR-0051). */
    entryTextAt(column: number): string {
        return this.#sheet.getEntryText(this.placeAt(column));
    }

    /** For a cell an array spills into, its Anchor's Formula, which the Formula Bar shows dimmed (ADR-0125). */
    spilledFormulaAt(column: number): string | undefined {
        const anchor = this.#sheet.spilledFrom(this.placeAt(column));
        return anchor === undefined ? undefined : this.#sheet.getEntryText(anchor);
    }

    /** What the cell in `column` shows that the engine did not compute, or could not show as its file does (ADR-0835). */
    unreadMarkAt(column: number): UnreadMark | undefined {
        return this.#sheet.unreadMark(new CellAddress(this.#index, column));
    }

    /**
     * The Cell State that marks what `unreadMarkAt` answers (ADR-0835): Stale over a Value that does not follow the cells
     * it reads, an Unread Cell's and those computed from it; Missing over one whose Number Format is not read.
     */
    stateAt(column: number): CellState {
        const mark = this.unreadMarkAt(column);
        if (mark === undefined) return 'normal';
        switch (mark.kind) {
            case 'formula':
            case 'dependent': return 'stale';
            case 'numberFormat': return 'missing';
            default: return unreachable(mark);
        }
    }

    /** Whether the cell in `column` holds an Unread Cell for which its file saved no Value, so that it shows a refusal. */
    lacksSavedValueAt(column: number): boolean {
        const value = this.#sheet.getValue(new CellAddress(this.#index, column));
        return value?.isError === true && value.isRefused;
    }

    /**
     * The verdict on a commit into the cell of this row in `column` (ADR-0034): a Formula the engine cannot read is rejected with the
     * engine's reason, and the editor holds the text so it can be corrected. Text with a leading `+` or `-` is read
     * as the engine reads it, since Excel may read it as a Formula. Anything else is a constant, which always reads. An Unread Cell's own text,
     * given back as it was, is accepted: the cell stays as it is (ADR-0835).
     */
    judge(typed: string, column: number, unreadable: FormulaUnreadableWords): EditVerdict {
        const first = typed.charAt(0);
        if (first !== '=' && first !== '+' && first !== '-') return { kind: 'accept' };
        if (this.#sheet.getEntry(new CellAddress(this.#index, column))?.unread !== undefined && this.entryTextAt(column) === typed) return { kind: 'accept' };
        try {
            Entry.parse(typed, this.#sheet.culture);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- an unreadable Formula is the verdict's answer (ADR-0034); anything else is rethrown
            if (error instanceof FormulaSyntaxError) return { kind: 'reject', message: unreadable(error) };
            throw error;
        }
        return { kind: 'accept' };
    }
}

/**
 * The appearance of a cell shown under `format`: its Font, Fill and Borders, with the colour of the Number Format's
 * section that shows its Value, where it names one, in place of the Font's colour (the eleventh Windows run, case 2).
 * Each side is the edge as shown from both cells, so the core is never left to draw one cell's record of it alone.
 */
function appearanceOf({ font, fill: { colour: fill }, borders }: Pick<CellFormat, 'font' | 'fill' | 'borders'>, numberFormatColour: NumberFormatColour | undefined, normalFont: NormalFont, fonts: SheetFonts): CellAppearance {
    const own = fonts.of(font, normalFont);
    const fontColour = numberFormatColour === undefined ? rgbOf(font.colour) : numberFormatColourRgb(numberFormatColour);
    const fillRgb = fill === undefined ? undefined : rgbOf(fill);
    return Object.freeze({
        ...(fontColour === undefined ? {} : { fontColour }),
        ...(font.bold ? { bold: true } : {}),
        ...(font.italic ? { italic: true } : {}),
        ...(font.underline ? { underline: true } : {}),
        ...(font.strikethrough ? { strikethrough: true } : {}),
        ...(own === undefined ? {} : { font: own }),
        ...(fillRgb === undefined ? {} : { fill: fillRgb }),
        ...sideOf('top', borders.top),
        ...sideOf('right', borders.right),
        ...sideOf('bottom', borders.bottom),
        ...sideOf('left', borders.left),
    });
}

/** A Data Bar on one cell as the core draws it: a Cell Bar (ADR-0771). */
function barOf({ from, to, colour, fade, borderColour, axis }: ShownDataBar): CellBar {
    return {
        from, to, colour: colour.rgb,
        ...(fade === undefined ? {} : { fade }),
        ...(borderColour === undefined ? {} : { borderColour: borderColour.rgb }),
        ...(axis === undefined ? {} : { axis: { at: axis.at, colour: axis.colour.rgb } }),
    };
}

/** The sides of `borders`, the cell at `place`'s, that are on the outer edge of the Merged Cell `merged` it is in. */
function outerBordersOf(borders: CellBorders, place: CellAddress, merged: CellRange): CellBorders {
    return new CellBorders({
        ...(place.row === merged.first.row ? { top: borders.top } : {}),
        ...(place.column === merged.last.column ? { right: borders.right } : {}),
        ...(place.row === merged.last.row ? { bottom: borders.bottom } : {}),
        ...(place.column === merged.first.column ? { left: borders.left } : {}),
    });
}

/** A recorded colour as the core paints it; undefined for Automatic. */
function rgbOf(colour: CellColour): number | undefined {
    return colour.isAutomatic ? undefined : colour.rgb;
}

/** A Border side as the core draws it: Automatic is Excel's black. */
function sideOf(side: 'top' | 'right' | 'bottom' | 'left', line: BorderLine): Partial<Record<typeof side, CellBorder>> {
    if (line.isNone) return {};
    return { [side]: { style: line.style, colour: line.colour.isAutomatic ? 0x00_00_00 : line.colour.rgb } };
}
