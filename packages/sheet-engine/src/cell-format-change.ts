// What a formatting command sets, and what a row, a column or a cell records of a Cell Format (C#'s
// CellFormatChange.cs, the AxisFormat of Sheet.CellFormat.cs and the CellState of Sheet.State.cs; ADR-0047,
// ADR-0071).
import { CellAddress, columnCount, rowCount } from './cell-address';
import { BorderLine, CellBorders, CellFill, CellFont, CellFormat, steppedFontSize, TextPlacement, maxIndent, type CellColour, type NormalFont, type HorizontalAlignment, type VerticalAlignment } from './cell-format';
import { CellRange } from './cell-range';
import type { Entry } from './entry';
import { NumberFormat } from './number-format';
import type { Value } from './value';

/** What a cell shows where no level records anything: General, General alignment, the default Font, no Fill, no Borders, Locked (ADR-0650), and text on one line at the bottom, not indented (ADR-0873). */
export const defaultCellFormat = new CellFormat(NumberFormat.general, 'general', CellFont.default, CellFill.none, CellBorders.none, true, TextPlacement.default);

/** The most steps one change moves a Font's size by: past every size there is, from either end. */
const mostFontSteps = 100;

/** A part of a Cell Format: what `own` compares. */
type Part = NumberFormat | CellFont | CellFill | CellBorders | BorderLine | TextPlacement;

/** Whether two parts, recorded or not, are the same. @internal */
export function samePart<T extends Part | HorizontalAlignment | boolean>(a: T | undefined, b: T | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    if (typeof a === 'string' || typeof b === 'string' || typeof a === 'boolean' || typeof b === 'boolean') return a === b;
    return a.equals(b as never); // oxlint-disable-line typescript/no-unsafe-type-assertion -- both are the same kind of part, which T says
}

/** `value`, or `undefined` where it equals what shows under it anyway. @internal */
export function own<T extends Part | HorizontalAlignment | boolean>(value: T, under: T): T | undefined {
    return samePart(value, under) ? undefined : value;
}

/** The parts of a Cell Format recorded on a whole row or a whole column: `undefined` where that level records nothing. @internal */
export class AxisFormat {
    readonly numberFormat: NumberFormat | undefined;

    readonly alignment: HorizontalAlignment | undefined;

    readonly font: CellFont | undefined;

    readonly fill: CellFill | undefined;

    readonly borders: CellBorders | undefined;

    /** Locked (ADR-0650): `true` or `false` where the level records it. */
    readonly locked: boolean | undefined;

    /** The Text Placement the level records (ADR-0873). */
    readonly placement: TextPlacement | undefined;

    constructor(
        numberFormat: NumberFormat | undefined,
        alignment: HorizontalAlignment | undefined,
        font: CellFont | undefined,
        fill: CellFill | undefined,
        borders: CellBorders | undefined,
        locked: boolean | undefined,
        placement: TextPlacement | undefined,
    ) {
        this.numberFormat = numberFormat;
        this.alignment = alignment;
        this.font = font;
        this.fill = fill;
        this.borders = borders;
        this.locked = locked;
        this.placement = placement;
    }

    /** The level that records nothing. */
    static readonly empty = new AxisFormat(undefined, undefined, undefined, undefined, undefined, undefined, undefined);

    get isEmpty(): boolean {
        return this.numberFormat === undefined && this.alignment === undefined && this.font === undefined && this.fill === undefined && this.borders === undefined
            && this.locked === undefined && this.placement === undefined;
    }

    /** What the level shows over `under`: each part it records, else `under`'s. */
    over(under: CellFormat): CellFormat {
        return new CellFormat(this.numberFormat ?? under.numberFormat, this.alignment ?? under.alignment, this.font ?? under.font,
            this.fill ?? under.fill, this.borders ?? under.borders, this.locked ?? under.locked, this.placement ?? under.placement);
    }

    /** The level with each part `change` sets taken from `next`, and recorded as nothing where it equals what shows under the level anyway. */
    with(change: CellFormatChange, next: CellFormat, under: CellFormat): AxisFormat {
        return new AxisFormat(
            change.numberFormat === undefined ? this.numberFormat : own(next.numberFormat, under.numberFormat),
            change.setsAlignment ? own(next.alignment, under.alignment) : this.alignment,
            change.setsFont ? own(next.font, under.font) : this.font,
            change.fill === undefined ? this.fill : own(next.fill, under.fill),
            change.setsBorders ? own(next.borders, under.borders) : this.borders,
            change.locked === undefined ? this.locked : own(next.locked, under.locked),
            change.setsPlacement ? own(next.placement, under.placement) : this.placement);
    }

    /** This level with the parts given replaced; a part given as `undefined` records nothing. */
    replacing(parts: { numberFormat?: NumberFormat | undefined; alignment?: HorizontalAlignment | undefined; font?: CellFont | undefined; fill?: CellFill | undefined; borders?: CellBorders | undefined; locked?: boolean | undefined }): AxisFormat {
        return new AxisFormat(
            'numberFormat' in parts ? parts.numberFormat : this.numberFormat,
            'alignment' in parts ? parts.alignment : this.alignment,
            'font' in parts ? parts.font : this.font,
            'fill' in parts ? parts.fill : this.fill,
            'borders' in parts ? parts.borders : this.borders,
            'locked' in parts ? parts.locked : this.locked,
            this.placement);
    }

    /** A key two equal levels share and two different ones do not. */
    get key(): string {
        return `${this.numberFormat === undefined ? '-' : `n${this.numberFormat.code}`}\u0000${this.alignment ?? '-'}\u0000${this.font?.key ?? '-'}\u0000${this.fill === undefined ? '-' : String(this.fill.key)}\u0000${this.borders?.key ?? '-'}\u0000${this.locked === undefined ? '-' : this.locked ? 'l' : 'u'}\u0000${this.placement?.key ?? '-'}`; // oxlint-disable-line ex-grid/no-stand-in-default -- '-' writes a part not recorded in the key
    }

    equals(other: AxisFormat): boolean {
        return samePart(this.numberFormat, other.numberFormat) && this.alignment === other.alignment && samePart(this.font, other.font)
            && samePart(this.fill, other.fill) && samePart(this.borders, other.borders) && this.locked === other.locked
            && samePart(this.placement, other.placement);
    }
}

/** The parts a Cell Format change may set. */
export interface CellFormatChangeParts {
    /** The Number Format to set; `NumberFormat.general` sets General. */
    readonly numberFormat?: NumberFormat | undefined;
    /** The horizontal alignment to set; `general` sets General. */
    readonly alignment?: HorizontalAlignment | undefined;
    /** The Font colour to set; Automatic sets the Ink. */
    readonly fontColour?: CellColour | undefined;
/** Bold set on, or off. */
    readonly bold?: boolean | undefined;
/** Italic set on, or off. */
    readonly italic?: boolean | undefined;
    /** A single underline set on, or off. */
    readonly underline?: boolean | undefined;
/** Strikethrough set on, or off. */
    readonly strikethrough?: boolean | undefined;
    /** The typeface to set, by its name (ADR-0875); the Normal Font's own name sets the Normal Font's. */
    readonly fontName?: string | undefined;
    /** The size to set, in points from 1 to 409 (ADR-0875); the Normal Font's own size sets the Normal Font's. */
    readonly fontSize?: number | undefined;
    /**
     * Steps each cell's own size by this many along the sizes Excel lists (`listedFontSizes`), as Excel's Increase and Decrease Font Size do (ADR-0875):
     * a whole number from -100 to 100. Never given with `fontSize`.
     */
    readonly fontSizeBy?: number | undefined;
    /** The Fill to set; `CellFill.none` takes it away. */
    readonly fill?: CellFill | undefined;
    /** The Borders to set, relative to each range the change is set on. */
    readonly borders?: BorderChange | undefined;
    /** Locked set on, or off (ADR-0650). */
    readonly locked?: boolean | undefined;
    /** The vertical alignment to set; `bottom` sets the default (ADR-0873). */
    readonly verticalAlignment?: VerticalAlignment | undefined;
    /** Wrapping set on, or off (ADR-0873). */
    readonly wrap?: boolean | undefined;
    /** The indent to set, a whole number from 0 to 250 (ADR-0873). Above 0 it also sets Left where a cell is aligned neither left nor right, under which it
     * would move nothing, unless `alignment` is given. */
    readonly indent?: number | undefined;
    /**
     * Steps each cell's own indent by this many, never under 0 or over 250, as Excel's Increase and Decrease Indent do (ADR-0873): cells of different
     * indents keep their difference. A step up also sets Left where a cell is aligned neither left nor right, unless `alignment` is given. Never given with
     * `indent`.
     */
    readonly indentBy?: number | undefined;
}

/**
 * What a formatting command sets on the Cell Format of ranges (ADR-0071): every part that is given, each Font
 * emphasis on its own, and every other part left as each cell has it. Its `borders` are relative to each range it
 * is set on, so several ranges each get their own outline, as in Excel.
 */
export class CellFormatChange implements CellFormatChangeParts {
/** {@inheritDoc CellFormatChangeParts.numberFormat} */
    readonly numberFormat: NumberFormat | undefined;
/** {@inheritDoc CellFormatChangeParts.alignment} */
    readonly alignment: HorizontalAlignment | undefined;
/** {@inheritDoc CellFormatChangeParts.fontColour} */
    readonly fontColour: CellColour | undefined;
/** {@inheritDoc CellFormatChangeParts.bold} */
    readonly bold: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.italic} */
    readonly italic: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.underline} */
    readonly underline: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.strikethrough} */
    readonly strikethrough: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.fontName} */
    readonly fontName: string | undefined;
/** {@inheritDoc CellFormatChangeParts.fontSize} */
    readonly fontSize: number | undefined;
/** {@inheritDoc CellFormatChangeParts.fontSizeBy} */
    readonly fontSizeBy: number | undefined;
/** {@inheritDoc CellFormatChangeParts.fill} */
    readonly fill: CellFill | undefined;
/** {@inheritDoc CellFormatChangeParts.borders} */
    readonly borders: BorderChange | undefined;
/** {@inheritDoc CellFormatChangeParts.locked} */
    readonly locked: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.verticalAlignment} */
    readonly verticalAlignment: VerticalAlignment | undefined;
/** {@inheritDoc CellFormatChangeParts.wrap} */
    readonly wrap: boolean | undefined;
/** {@inheritDoc CellFormatChangeParts.indent} */
    readonly indent: number | undefined;
/** {@inheritDoc CellFormatChangeParts.indentBy} */
    readonly indentBy: number | undefined;

    /**
     * Throws a RangeError for a vertical alignment that is not one, an indent that is not a whole number from 0 to 250, a step of one that is not a whole
     * number from -250 to 250, a font's name or size a Font does not have, a step of its size that is not a whole number from -100 to 100, and an indent
     * or a size given with a step of it.
     */
    constructor(parts: CellFormatChangeParts) {
        this.numberFormat = parts.numberFormat;
        this.alignment = parts.alignment;
        this.fontColour = parts.fontColour;
        this.bold = parts.bold;
        this.italic = parts.italic;
        this.underline = parts.underline;
        this.strikethrough = parts.strikethrough;
        // Checked where they are named, as the Font they make would be (ADR-0875).
        CellFont.default.with({ name: parts.fontName, size: parts.fontSize });
        this.fontName = parts.fontName;
        this.fontSize = parts.fontSize;
        if (parts.fontSizeBy !== undefined) {
            if (!Number.isInteger(parts.fontSizeBy) || Math.abs(parts.fontSizeBy) > mostFontSteps) throw new RangeError(`A Font's size is stepped by a whole number from -${String(mostFontSteps)} to ${String(mostFontSteps)}, not ${String(parts.fontSizeBy)}.`);
            if (parts.fontSize !== undefined) throw new RangeError('A change sets a Font\'s size or steps it, never both.');
        }
        this.fontSizeBy = parts.fontSizeBy;
        this.fill = parts.fill;
        this.borders = parts.borders;
        this.locked = parts.locked;
        // Checked where they are named, as the placement they make would be (ADR-0873).
        TextPlacement.default.with(parts);
        this.verticalAlignment = parts.verticalAlignment;
        this.wrap = parts.wrap;
        this.indent = parts.indent;
        if (parts.indentBy !== undefined) {
            if (!Number.isInteger(parts.indentBy) || Math.abs(parts.indentBy) > maxIndent) throw new RangeError(`An indent is stepped by a whole number from -${String(maxIndent)} to ${String(maxIndent)}, not ${String(parts.indentBy)}.`);
            if (parts.indent !== undefined) throw new RangeError('A change sets an indent or steps it, never both.');
        }
        this.indentBy = parts.indentBy;
    }

    /** This change with its Borders replaced. @internal */
    withBorders(borders: BorderChange): CellFormatChange {
        return new CellFormatChange({ ...this.#parts(), borders });
    }

    #parts(): CellFormatChangeParts {
        return {
            numberFormat: this.numberFormat, alignment: this.alignment, fontColour: this.fontColour, bold: this.bold, italic: this.italic,
            underline: this.underline, strikethrough: this.strikethrough, fontName: this.fontName, fontSize: this.fontSize, fontSizeBy: this.fontSizeBy, fill: this.fill, borders: this.borders, locked: this.locked,
            verticalAlignment: this.verticalAlignment, wrap: this.wrap, indent: this.indent, indentBy: this.indentBy,
        };
    }

    /** Whether the change sets no part at all. */
    get isEmpty(): boolean {
        return this.numberFormat === undefined && !this.setsAlignment && !this.setsFont && this.fill === undefined && !this.setsBorders && this.locked === undefined
            && !this.setsPlacement;
    }

    /** Whether the change sets any part of the Font. @internal */
    get setsFont(): boolean {
        return this.fontColour !== undefined || this.bold !== undefined || this.italic !== undefined || this.underline !== undefined || this.strikethrough !== undefined
            || this.fontName !== undefined || this.fontSize !== undefined || this.fontSizeBy !== undefined;
    }

    /** Whether the change sets Left on a cell aligned neither left nor right, under which the indent it sets or steps up would move nothing. @internal */
    get turnsLeft(): boolean {
        const indented = this.indent ?? this.indentBy;
        return this.alignment === undefined && indented !== undefined && indented > 0;
    }

    /** Whether the change may set the horizontal alignment. @internal */
    get setsAlignment(): boolean {
        return this.alignment !== undefined || this.turnsLeft;
    }

    /** Whether the change sets any part of the Text Placement. @internal */
    get setsPlacement(): boolean {
        return this.verticalAlignment !== undefined || this.wrap !== undefined || this.indent !== undefined || this.indentBy !== undefined;
    }

    /** Whether the change sets any side. @internal */
    get setsBorders(): boolean {
        return this.borders !== undefined && !this.borders.isEmpty;
    }

    /** Whether the change sets a part that `level` records. @internal */
    touches(level: AxisFormat): boolean {
        return (this.numberFormat !== undefined && level.numberFormat !== undefined)
            || (this.setsAlignment && level.alignment !== undefined)
            || (this.setsFont && level.font !== undefined)
            || (this.fill !== undefined && level.fill !== undefined)
            || (this.setsBorders && level.borders !== undefined)
            || (this.locked !== undefined && level.locked !== undefined)
            || (this.setsPlacement && level.placement !== undefined);
    }

    /** What a cell that showed `shown` shows once the change is set on it, at `place` in its range, in a Workbook whose Normal Font is `normal`. @internal */
    applyTo(shown: CellFormat, place: PlaceInRange, normal: NormalFont): CellFormat {
        return new CellFormat(
            this.numberFormat ?? shown.numberFormat,
            this.applyToAlignment(shown.alignment),
            this.applyToFont(shown.font, normal),
            this.fill ?? shown.fill,
            this.borders === undefined ? shown.borders : this.borders.applyTo(shown.borders, place),
            this.locked ?? shown.locked,
            this.applyToPlacement(shown.placement));
    }

    /** `placement` with the parts the change sets. @internal */
    applyToPlacement(placement: TextPlacement): TextPlacement {
        if (!this.setsPlacement) return placement;
        if (this.indentBy === undefined) return placement.with(this);
        return placement.with({ verticalAlignment: this.verticalAlignment, wrap: this.wrap, indent: Math.min(maxIndent, Math.max(0, placement.indent + this.indentBy)) });
    }

    /** `alignment` with what the change sets. @internal */
    applyToAlignment(alignment: HorizontalAlignment): HorizontalAlignment {
        return this.alignment ?? (this.turnsLeft && alignment !== 'right' ? 'left' : alignment);
    }

    /** `font` with the parts of it the change sets, in a Workbook whose Normal Font is `normal`, whose own name and size a Font does not record (ADR-0875). @internal */
    applyToFont(font: CellFont, normal: NormalFont): CellFont {
        const size = this.fontSizeBy === undefined ? this.fontSize ?? font.size : steppedFontSize(font.size ?? normal.size, this.fontSizeBy);
        return new CellFont({
            colour: this.fontColour ?? font.colour,
            bold: this.bold ?? font.bold,
            italic: this.italic ?? font.italic,
            underline: this.underline ?? font.underline,
            strikethrough: this.strikethrough ?? font.strikethrough,
            name: this.fontName ?? font.name,
            size,
        }).under(normal);
    }
}

/** The edges a Border change may set. */
export interface BorderChangeParts {
    /** The range's top edge: the top side of its first row's cells. The cells above them lose their record of it. */
    readonly top?: BorderLine | undefined;
    /** The range's bottom edge: the bottom side of its last row's cells. The cells below them lose their record of it. */
    readonly bottom?: BorderLine | undefined;
    /** The range's left edge: the left side of its first column's cells. The cells to their left lose their record of it. */
    readonly left?: BorderLine | undefined;
    /** The range's right edge: the right side of its last column's cells. The cells to their right lose their record of it. */
    readonly right?: BorderLine | undefined;
    /** Every edge between two of the range's rows: the bottom side of the upper cell and the top side of the lower. */
    readonly insideHorizontal?: BorderLine | undefined;
    /** Every edge between two of the range's columns: the right side of the left cell and the left side of the right. */
    readonly insideVertical?: BorderLine | undefined;
}

/**
 * The Borders a change sets, relative to each range it is set on (ADR-0071), as Excel's Format Cells sets them:
 * each edge given is set — to a line, or to `BorderLine.none` to take the line away — and every other edge is left
 * as each cell has it. `outline`, `inside` and `none` are Excel's presets. As Excel keeps the line between two
 * cells (the twelfth Windows run): an outer edge is recorded on the range's own cells, and the cells beside it lose
 * their record of the same edge.
 */
export class BorderChange implements BorderChangeParts {
/** {@inheritDoc BorderChangeParts.top} */
    readonly top: BorderLine | undefined;
/** {@inheritDoc BorderChangeParts.bottom} */
    readonly bottom: BorderLine | undefined;
/** {@inheritDoc BorderChangeParts.left} */
    readonly left: BorderLine | undefined;
/** {@inheritDoc BorderChangeParts.right} */
    readonly right: BorderLine | undefined;
/** {@inheritDoc BorderChangeParts.insideHorizontal} */
    readonly insideHorizontal: BorderLine | undefined;
/** {@inheritDoc BorderChangeParts.insideVertical} */
    readonly insideVertical: BorderLine | undefined;

    constructor(parts: BorderChangeParts) {
        this.top = parts.top;
        this.bottom = parts.bottom;
        this.left = parts.left;
        this.right = parts.right;
        this.insideHorizontal = parts.insideHorizontal;
        this.insideVertical = parts.insideVertical;
    }

    /** Excel's Outline: `line` on the range's four outer edges. */
    static outline(line: BorderLine): BorderChange {
        return new BorderChange({ top: line, bottom: line, left: line, right: line });
    }

    /** Excel's Inside: `line` on every edge inside the range. */
    static inside(line: BorderLine): BorderChange {
        return new BorderChange({ insideHorizontal: line, insideVertical: line });
    }

    /** Excel's None: every edge of the range, outer and inner, without a line. */
    static readonly none = new BorderChange({
        top: BorderLine.none, bottom: BorderLine.none, left: BorderLine.none, right: BorderLine.none,
        insideHorizontal: BorderLine.none, insideVertical: BorderLine.none,
    });

    /** Whether the change sets no edge. @internal */
    get isEmpty(): boolean {
        return this.top === undefined && this.bottom === undefined && this.left === undefined && this.right === undefined
            && this.insideHorizontal === undefined && this.insideVertical === undefined;
    }

    /** The four sides a cell at `place` in its range shows once the change is set, from `borders`. @internal */
    applyTo(borders: CellBorders, place: PlaceInRange): CellBorders {
        return new CellBorders({
            top: (place.firstRow ? this.top : this.insideHorizontal) ?? borders.top,
            bottom: (place.lastRow ? this.bottom : this.insideHorizontal) ?? borders.bottom,
            left: (place.firstColumn ? this.left : this.insideVertical) ?? borders.left,
            right: (place.lastColumn ? this.right : this.insideVertical) ?? borders.right,
        });
    }

    /**
     * The change as it is set on `range`. Over whole rows short of the whole Sheet, the left of column A is the
     * range's left edge, and where the change sets no left edge of its own it takes the inside vertical line (the
     * fourteenth Windows run, case 14). Over any other range the change is as it is. @internal
     */
    on(range: CellRange): BorderChange {
        return this.left === undefined && this.insideVertical !== undefined && range.isWholeRows && !range.isWholeColumns
            ? new BorderChange({ ...this.#parts(), left: this.insideVertical })
            : this;
    }

    #parts(): BorderChangeParts {
        return { top: this.top, bottom: this.bottom, left: this.left, right: this.right, insideHorizontal: this.insideHorizontal, insideVertical: this.insideVertical };
    }

    /**
     * The cells beside `range` across each outer edge the change sets, with the change that clears their record of
     * it (the twelfth Windows run). An edge on the Sheet's outer edge has none. @internal
     */
    *beside(range: CellRange): Generator<{ range: CellRange; borders: BorderChange }> {
        const { first, last } = range;
        if (this.top !== undefined && first.row > 0) {
            yield { range: new CellRange(new CellAddress(first.row - 1, first.column), new CellAddress(first.row - 1, last.column)), borders: new BorderChange({ bottom: BorderLine.none }) };
        }
        if (this.bottom !== undefined && last.row < rowCount - 1) {
            yield { range: new CellRange(new CellAddress(last.row + 1, first.column), new CellAddress(last.row + 1, last.column)), borders: new BorderChange({ top: BorderLine.none }) };
        }
        if (this.left !== undefined && first.column > 0) {
            yield { range: new CellRange(new CellAddress(first.row, first.column - 1), new CellAddress(last.row, first.column - 1)), borders: new BorderChange({ right: BorderLine.none }) };
        }
        if (this.right !== undefined && last.column < columnCount - 1) {
            yield { range: new CellRange(new CellAddress(first.row, last.column + 1), new CellAddress(last.row, last.column + 1)), borders: new BorderChange({ left: BorderLine.none }) };
        }
    }
}

/** Where a cell lies in a range a change is set on: which of the range's outer edges its sides are. @internal */
export class PlaceInRange {
    readonly firstRow: boolean;

    readonly lastRow: boolean;

    readonly firstColumn: boolean;

    readonly lastColumn: boolean;

    constructor(firstRow: boolean, lastRow: boolean, firstColumn: boolean, lastColumn: boolean) {
        this.firstRow = firstRow;
        this.lastRow = lastRow;
        this.firstColumn = firstColumn;
        this.lastColumn = lastColumn;
    }

    /** A cell set on its own: all four sides are outer edges. */
    static readonly alone = new PlaceInRange(true, true, true, true);

    /** A cell none of whose sides is an outer edge. */
    static readonly inside = new PlaceInRange(false, false, false, false);

    /**
     * Where `at` lies in `range`, as Excel places an outline: whole columns have no top or bottom edge, whole rows
     * no right edge, and the whole Sheet no outer edge (the eleventh and twelfth Windows runs).
     */
    static of(range: CellRange, at: CellAddress): PlaceInRange {
        const columns = range.isWholeColumns;
        const rows = range.isWholeRows;
        return new PlaceInRange(
            !columns && at.row === range.first.row,
            !columns && at.row === range.last.row,
            !(columns && rows) && at.column === range.first.column,
            !rows && at.column === range.last.column);
    }
}

/**
 * What one cell holds and shows, compared before and after an operation. The parts of its Cell Format are the
 * cell's own; `undefined` takes the row's or the column's (ADR-0047, ADR-0071). @internal
 */
export class CellState {
    readonly entry: Entry | undefined;

    readonly value: Value | undefined;

    readonly numberFormat: NumberFormat | undefined;

    readonly alignment: HorizontalAlignment | undefined;

    readonly font: CellFont | undefined;

    readonly fill: CellFill | undefined;

    readonly borders: CellBorders | undefined;

    readonly locked: boolean | undefined;

    readonly placement: TextPlacement | undefined;

    constructor(
        entry: Entry | undefined,
        value: Value | undefined,
        numberFormat: NumberFormat | undefined,
        alignment: HorizontalAlignment | undefined,
        font: CellFont | undefined,
        fill: CellFill | undefined,
        borders: CellBorders | undefined,
        locked: boolean | undefined,
        placement: TextPlacement | undefined,
    ) {
        this.entry = entry;
        this.value = value;
        this.numberFormat = numberFormat;
        this.alignment = alignment;
        this.font = font;
        this.fill = fill;
        this.borders = borders;
        this.locked = locked;
        this.placement = placement;
    }

    static readonly blank = new CellState(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);

    /** The same cell as recorded: Entry and Cell Format, the Value left out. */
    get recorded(): CellState {
        return this.value === undefined ? this : new CellState(this.entry, undefined, this.numberFormat, this.alignment, this.font, this.fill, this.borders, this.locked, this.placement);
    }

    /** This state with its Entry replaced. */
    withEntry(entry: Entry | undefined): CellState {
        return new CellState(entry, this.value, this.numberFormat, this.alignment, this.font, this.fill, this.borders, this.locked, this.placement);
    }

    /** This state with its Cell Format replaced, part by part. */
    withFormat(format: { numberFormat: NumberFormat | undefined; alignment: HorizontalAlignment | undefined; font: CellFont | undefined; fill: CellFill | undefined; borders: CellBorders | undefined; locked: boolean | undefined; placement: TextPlacement | undefined }): CellState {
        return new CellState(this.entry, this.value, format.numberFormat, format.alignment, format.font, format.fill, format.borders, format.locked, format.placement);
    }

    /** This state with its own record of Locked replaced (ADR-0650). */
    withLocked(locked: boolean | undefined): CellState {
        return new CellState(this.entry, this.value, this.numberFormat, this.alignment, this.font, this.fill, this.borders, locked, this.placement);
    }

    sameRecord(other: CellState): boolean {
        return sameEntry(this.entry, other.entry) && this.sameFormat(other);
    }

    /** Whether the two record the same Cell Format of their own. */
    sameFormat(other: { numberFormat: NumberFormat | undefined; alignment: HorizontalAlignment | undefined; font: CellFont | undefined; fill: CellFill | undefined; borders: CellBorders | undefined; locked: boolean | undefined; placement: TextPlacement | undefined }): boolean {
        return samePart(this.numberFormat, other.numberFormat) && this.alignment === other.alignment && samePart(this.font, other.font)
            && samePart(this.fill, other.fill) && samePart(this.borders, other.borders) && this.locked === other.locked
            && samePart(this.placement, other.placement);
    }

    /** The Cell Format the state shows, where it records nothing of a part, the part's default. */
    get cellFormat(): CellFormat {
        return new CellFormat(
            this.numberFormat ?? NumberFormat.general,
            this.alignment ?? 'general', // oxlint-disable-line ex-grid/no-stand-in-default -- a part recorded nowhere shows its default
            this.font ?? CellFont.default,
            this.fill ?? CellFill.none,
            this.borders ?? CellBorders.none,
            this.locked ?? true, // oxlint-disable-line ex-grid/no-stand-in-default -- a cell no level records as unlocked is Locked (ADR-0650)
            this.placement ?? TextPlacement.default);
    }
}

function sameEntry(a: Entry | undefined, b: Entry | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.equals(b);
}
