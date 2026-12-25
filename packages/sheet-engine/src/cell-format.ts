// A cell's Cell Format and the parts it is made of (C#'s CellColour.cs, CellFormat.cs, CellBorders.cs and
// CellDisplay.cs; CONTEXT.md; ADR-0047, ADR-0071). Each part is an immutable value with `equals`, and a `key` where
// a Map or a Set must tell two equal parts apart from two different ones.
import { equalsIgnoreCase, hex } from './dotnet';
import type { NumberFormat, NumberFormatColour, NumberFormatFill } from './number-format';

/**
 * A colour a Cell Format records (ADR-0071): `automatic`, or an RGB value. A colour picked from the theme part of a
 * palette is recorded as its RGB value. Automatic is not a recorded colour: a Font's Automatic is the Ink.
 */
export class CellColour {
    // -1 is Automatic, so 0x000000 stays black.
    readonly #value: number;

    private constructor(value: number) {
        this.#value = value;
    }

    /** Automatic: no colour recorded, so what is painted is decided where it is painted. */
    static readonly automatic = new CellColour(-1);

    /** An RGB colour, as `0xRRGGBB`. Throws a RangeError for a value outside `0x000000` to `0xFFFFFF`. */
    static fromRgb(rgb: number): CellColour {
        if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xFFFFFF) throw new RangeError(`An RGB colour is 0x000000 to 0xFFFFFF, not ${String(rgb)}.`);
        return new CellColour(rgb);
    }

    /** An RGB colour, from its red, green and blue, each 0 to 255. */
    static fromParts(red: number, green: number, blue: number): CellColour {
        for (const part of [red, green, blue])
            if (!Number.isInteger(part) || part < 0 || part > 255) throw new RangeError(`A colour's part is 0 to 255, not ${String(part)}.`);
        return new CellColour((red << 16) | (green << 8) | blue);
    }

    /** A colour written `#RRGGBB`, in either case, or `undefined` for any other text. @internal */
    static fromHex(text: string | undefined): CellColour | undefined {
        if (text === undefined || !/^#[0-9A-Fa-f]{6}$/u.test(text)) return undefined;
        return CellColour.fromRgb(Number.parseInt(text.slice(1), 16));
    }

    /** Whether the colour is Automatic. */
    get isAutomatic(): boolean {
        return this.#value < 0;
    }

    /** The RGB value, as `0xRRGGBB`. Throws for Automatic, which records no RGB value. */
    get rgb(): number {
        if (this.isAutomatic) throw new Error('An Automatic colour records no RGB value.');
        return this.#value;
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): number {
        return this.#value;
    }

    /** Whether `other` is the same colour. */
    equals(other: CellColour): boolean {
        return this.#value === other.#value;
    }

    /** `Automatic`, or the RGB value as `#RRGGBB`. */
    toString(): string {
        return this.isAutomatic ? 'Automatic' : `#${hex(this.#value, 6)}`;
    }
}

/** A cell's horizontal alignment, settable per cell as in Excel (ADR-0046). `general` is Excel's default: numbers to the right, text to the left, booleans and Error Values centred.
 * `centerAcross` is Excel's Center Across Selection (ADR-0874): a cell that holds something is centred over itself and the empty cells after it that are aligned so too. */
export type HorizontalAlignment = 'general' | 'left' | 'center' | 'right' | 'centerAcross';

/** Every horizontal alignment, in Excel's order. @internal */
export const horizontalAlignments: readonly HorizontalAlignment[] = Object.freeze(['general', 'left', 'center', 'right', 'centerAcross']);

/** Where a cell's text stands in the height of its row (ADR-0873), as Excel names it: `bottom` where no level records one. */
export type VerticalAlignment = 'top' | 'center' | 'bottom';

/** The most steps a cell's text is indented by, Excel's own (ADR-0873). */
export const maxIndent = 250;

/** The parts of a Text Placement, each its default unless given. */
export interface TextPlacementParts {
    /** Where the text stands in the height of its row; `bottom` unless given. */
    readonly verticalAlignment?: VerticalAlignment | undefined;
    /** Whether text too long for its column goes on over more lines; not unless `true`. */
    readonly wrap?: boolean | undefined;
    /** How many steps the text stands in from the side it is aligned to, 0 to 250; none unless given. */
    readonly indent?: number | undefined;
}

const verticalAlignments: readonly VerticalAlignment[] = ['top', 'center', 'bottom'];

/**
 * A cell's Text Placement (CONTEXT.md; ADR-0873): where its text stands in the height of its row, whether it wraps, and
 * how far it is indented. Text wraps; a number, a date, a boolean and an Error Value never do. An indent moves text
 * aligned left or right, and nothing else.
 */
export class TextPlacement {
    /** Where the text stands in the height of its row. */
    readonly verticalAlignment: VerticalAlignment;
    /** Whether text too long for its column goes on over more lines. */
    readonly wrap: boolean;
    /** How many steps the text stands in from the side it is aligned to: a step is three spaces of the font, as in Excel's file. */
    readonly indent: number;

    /** Throws a RangeError for a vertical alignment that is not one, or an indent that is not a whole number from 0 to 250. */
    constructor(parts: TextPlacementParts = {}) {
        const { verticalAlignment = 'bottom', wrap = false, indent = 0 } = parts;
        if (!verticalAlignments.includes(verticalAlignment)) throw new RangeError(`Not a vertical alignment: ${verticalAlignment}.`);
        if (!Number.isInteger(indent) || indent < 0 || indent > maxIndent) throw new RangeError(`An indent is a whole number from 0 to ${String(maxIndent)}, not ${String(indent)}.`);
        this.verticalAlignment = verticalAlignment;
        this.wrap = wrap;
        this.indent = indent;
    }

    /** Where a cell's text stands where no level records it: at the bottom, on one line, not indented. */
    static readonly default = new TextPlacement();

    /** This placement with the parts given replaced. */
    with(parts: TextPlacementParts): TextPlacement {
        return new TextPlacement({
            verticalAlignment: parts.verticalAlignment ?? this.verticalAlignment,
            wrap: parts.wrap ?? this.wrap,
            indent: parts.indent ?? this.indent,
        });
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): string {
        return `${this.verticalAlignment}${this.wrap ? 'w' : ''}${String(this.indent)}`;
    }

    /** Whether `other` is the same placement. */
    equals(other: TextPlacement): boolean {
        return this.verticalAlignment === other.verticalAlignment && this.wrap === other.wrap && this.indent === other.indent;
    }
}

/** The smallest and the largest size a Font has, in points, as in Excel (ADR-0875). @internal */
export const leastFontSize = 1;
/** @internal */
export const largestFontSize = 409;
/** The longest name a Font has, as in Excel (ADR-0875). @internal */
export const longestFontName = 31;

/** Why `name` is not a typeface's name, or `undefined` where it is one (ADR-0875). @internal */
export function whyNotAFontName(name: string): string | undefined {
    if (/^[ \u3000]*$/u.test(name)) return 'it is blank.';
    if (name.length > longestFontName) return `it is longer than ${String(longestFontName)} characters.`;
    return /[\p{Cc}\p{Cs}]/u.test(name) ? 'it holds a character a name cannot.' : undefined;
}

/** Whether `name` can be a typeface's name (ADR-0875): one to 31 characters, not all of them spaces and none a control character. */
export function isFontName(name: string): boolean {
    return whyNotAFontName(name) === undefined;
}

/** Whether `size` is a size a Font has, in points: from 1 to 409, as in Excel (ADR-0875). */
export function isFontSize(size: number): boolean {
    return size >= leastFontSize && size <= largestFontSize;
}

function checkedFontName(name: string | undefined): string | undefined {
    const why = name === undefined ? undefined : whyNotAFontName(name);
    if (why !== undefined) throw new RangeError(`'${String(name)}' is not a typeface's name: ${why}`);
    return name;
}

function checkedFontSize(size: number | undefined): number | undefined {
    if (size !== undefined && !isFontSize(size)) throw new RangeError(`A Font's size is from ${String(leastFontSize)} to ${String(largestFontSize)} points, not ${String(size)}.`);
    return size;
}

/**
 * The typeface and the size of text whose Font names neither (CONTEXT.md, Normal Font; ADR-0875): a Workbook has one,
 * Calibri 11 unless its document or its file says otherwise.
 */
export class NormalFont {
    /** The typeface's name. */
    readonly name: string;
    /** The size, in points. */
    readonly size: number;

    /** Throws a RangeError for a name that is blank, longer than 31 characters or holds a control character, and for a size that is not from 1 to 409. */
    constructor(name: string, size: number) {
        checkedFontName(name);
        checkedFontSize(size);
        this.name = name;
        this.size = size;
    }

    /** Excel's own: Calibri 11. */
    static readonly default = new NormalFont('Calibri', 11);

    /** Whether `other` is the same typeface in the same size. */
    equals(other: NormalFont): boolean {
        return equalsIgnoreCase(this.name, other.name) && this.size === other.size;
    }
}

const fontSizes: readonly number[] = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

/** The sizes Excel's Font Size box lists, in points, which Increase and Decrease Font Size step along (ADR-0875). */
export function listedFontSizes(): readonly number[] {
    return fontSizes;
}

/**
 * `size` stepped `steps` times along the sizes Excel lists, up, or down where it is negative: to the next whole number
 * below 8 and to the next ten above 72, never past 1 or 409 (ADR-0875). @internal
 */
export function steppedFontSize(size: number, steps: number): number {
    let at = size;
    for (let i = 0; i < Math.abs(steps); i++) at = steps > 0 ? nextFontSize(at) : previousFontSize(at);
    return at;
}

function nextFontSize(size: number): number {
    if (size < 8) return Math.floor(size) + 1;
    return fontSizes.find(listed => listed > size) ?? Math.min(largestFontSize, (Math.floor(size / 10) + 1) * 10);
}

function previousFontSize(size: number): number {
    if (size > 80) return (Math.ceil(size / 10) - 1) * 10;
    return fontSizes.findLast(listed => listed < size) ?? Math.max(leastFontSize, Math.ceil(size) - 1);
}

/** The parts of a Font. */
export interface CellFontParts {
    /** The text's colour; Automatic is the Ink. */
    readonly colour?: CellColour | undefined;
    /** Bold. */
    readonly bold?: boolean | undefined;
    /** Italic. */
    readonly italic?: boolean | undefined;
    /** A single underline. */
    readonly underline?: boolean | undefined;
    /** Strikethrough. */
    readonly strikethrough?: boolean | undefined;
    /** The typeface's name, 1 to 31 characters (ADR-0875). */
    readonly name?: string | undefined;
    /** The size in points, from 1 to 409 (ADR-0875). */
    readonly size?: number | undefined;
}

/**
 * A cell's Font (CONTEXT.md; ADR-0071): the colour and emphasis of its text, and its typeface and size where they are not
 * the Workbook's Normal Font's (ADR-0875).
 */
export class CellFont {
    /** The text's colour; Automatic is the Ink. */
    readonly colour: CellColour;
    /** Bold. */
    readonly bold: boolean;
    /** Italic. */
    readonly italic: boolean;
    /** A single underline. */
    readonly underline: boolean;
    /** Strikethrough. */
    readonly strikethrough: boolean;
    /** The typeface's name; `undefined` for the Normal Font's (ADR-0875). */
    readonly name: string | undefined;
    /** The size in points; `undefined` for the Normal Font's (ADR-0875). */
    readonly size: number | undefined;

    /** Throws a RangeError for a name that is blank, longer than 31 characters or holds a control character, and for a size that is not from 1 to 409. */
    constructor(parts: CellFontParts = {}) {
        this.colour = parts.colour ?? CellColour.automatic;
        this.bold = parts.bold === true;
        this.italic = parts.italic === true;
        this.underline = parts.underline === true;
        this.strikethrough = parts.strikethrough === true;
        this.name = checkedFontName(parts.name);
        this.size = checkedFontSize(parts.size);
    }

    /** What a cell's text shows where no level records a Font: Automatic, with no emphasis, in the Normal Font. */
    static readonly default = new CellFont();

    /** This Font with the parts given replaced. */
    with(parts: CellFontParts): CellFont {
        return new CellFont({
            colour: parts.colour ?? this.colour,
            bold: parts.bold ?? this.bold,
            italic: parts.italic ?? this.italic,
            underline: parts.underline ?? this.underline,
            strikethrough: parts.strikethrough ?? this.strikethrough,
            name: parts.name ?? this.name,
            size: parts.size ?? this.size,
        });
    }

    /** This Font in a Workbook whose Normal Font is `normal`: it names neither that typeface nor that size (ADR-0875). @internal */
    under(normal: NormalFont): CellFont {
        const { name, size } = this;
        const named = name !== undefined && !equalsIgnoreCase(name, normal.name);
        const sized = size !== undefined && size !== normal.size;
        if (named === (name !== undefined) && sized === (size !== undefined)) return this;
        const { colour, bold, italic, underline, strikethrough } = this;
        return new CellFont({ colour, bold, italic, underline, strikethrough, ...(named ? { name } : {}), ...(sized ? { size } : {}) });
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): string {
        return `${String(this.colour.key)}${this.bold ? 'b' : ''}${this.italic ? 'i' : ''}${this.underline ? 'u' : ''}${this.strikethrough ? 's' : ''}`
            + `${this.size === undefined ? '' : `@${String(this.size)}`}${this.name === undefined ? '' : `"${this.name}"`}`;
    }

    /** Whether `other` is the same Font. */
    equals(other: CellFont): boolean {
        return this.colour.equals(other.colour) && this.bold === other.bold && this.italic === other.italic
            && this.underline === other.underline && this.strikethrough === other.strikethrough && this.name === other.name && this.size === other.size;
    }
}

/**
 * A cell's Fill (CONTEXT.md; ADR-0071): the one solid colour behind its text, or `none`, where the Paper shows. No
 * patterns and no gradients.
 */
export class CellFill {
    /** The Fill's colour, always an RGB value; `undefined` for `none`. */
    readonly colour: CellColour | undefined;

    private constructor(colour: CellColour | undefined) {
        this.colour = colour;
    }

    /** No Fill: the Paper shows. Recorded on a cell, it hides a Fill its row or column records. */
    static readonly none = new CellFill(undefined);

    /**
     * A solid Fill in `colour`. Throws for Automatic: Excel's Fill offers No Color and colours, never Automatic, so
     * there is nothing an Automatic Fill would mean.
     */
    static solid(colour: CellColour): CellFill {
        if (colour.isAutomatic) throw new RangeError("A Fill's colour is an RGB value, not Automatic.");
        return new CellFill(colour);
    }

    /** Whether this is `none`. */
    get isNone(): boolean {
        return this.colour === undefined;
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): number {
        return this.colour === undefined ? -2 : this.colour.key;
    }

    /** Whether `other` is the same Fill. */
    equals(other: CellFill): boolean {
        return this.key === other.key;
    }
}

/** Excel's thirteen line styles for a Border (ADR-0071), and `none`. No diagonals. */
export type BorderLineStyle = 'none' | 'hair' | 'thin' | 'medium' | 'thick' | 'double' | 'dotted' | 'dashed' | 'dashDot' | 'dashDotDot'
    | 'mediumDashed' | 'mediumDashDot' | 'mediumDashDotDot' | 'slantedDashDot';

/** The line styles in C#'s enum order, which Sheet Documents and keys rely on. @internal */
export const borderLineStyles: readonly BorderLineStyle[] = ['none', 'hair', 'thin', 'medium', 'thick', 'double', 'dotted', 'dashed', 'dashDot',
    'dashDotDot', 'mediumDashed', 'mediumDashDot', 'mediumDashDotDot', 'slantedDashDot'];

/** A Border (CONTEXT.md; ADR-0071): the line on one side of a cell, in one of Excel's thirteen line styles and a colour, or `none`. */
export class BorderLine {
    /** The line style; `none` for no line. */
    readonly style: BorderLineStyle;
    /** The line's colour; Automatic for no line. */
    readonly colour: CellColour;

    /** A line in `style` and `colour`. `none` is no line, and has no colour. Throws a RangeError for a style that is not one. */
    constructor(style: BorderLineStyle, colour: CellColour = CellColour.automatic) {
        if (!borderLineStyles.includes(style)) throw new RangeError(`Not a line style: ${style}.`);
        this.style = style;
        this.colour = style === 'none' ? CellColour.automatic : colour;
    }

    /** No line. */
    static readonly none = new BorderLine('none');

    /** Whether this is no line. */
    get isNone(): boolean {
        return this.style === 'none';
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): string {
        return `${this.style}:${String(this.colour.key)}`;
    }

    /** Whether `other` is the same line. */
    equals(other: BorderLine): boolean {
        return this.style === other.style && this.colour.equals(other.colour);
    }
}

/**
 * A cell's Borders (ADR-0071): the line on each of its four sides. Each cell records its own four sides, as Excel's
 * files do, and the edge two cells share shows one line from either side: the upper cell's, or the left cell's for
 * a vertical edge, where both record one, and otherwise whichever does (the twelfth Windows run). A border command
 * records the edge on the cells it sets and clears the neighbour's record of it, so the later setting wins from
 * either side (the eleventh run, case 7).
 */
export class CellBorders {
    /** The line on the cell's top side. */
    readonly top: BorderLine;
    /** The line on the cell's bottom side. */
    readonly bottom: BorderLine;
    /** The line on the cell's left side. */
    readonly left: BorderLine;
    /** The line on the cell's right side. */
    readonly right: BorderLine;

    constructor(sides: { top?: BorderLine; bottom?: BorderLine; left?: BorderLine; right?: BorderLine } = {}) {
        this.top = sides.top ?? BorderLine.none;
        this.bottom = sides.bottom ?? BorderLine.none;
        this.left = sides.left ?? BorderLine.none;
        this.right = sides.right ?? BorderLine.none;
    }

    /** No line on any side. */
    static readonly none = new CellBorders();

    /** These Borders with the sides given replaced. */
    with(sides: { top?: BorderLine; bottom?: BorderLine; left?: BorderLine; right?: BorderLine }): CellBorders {
        return new CellBorders({
            top: sides.top ?? this.top,
            bottom: sides.bottom ?? this.bottom,
            left: sides.left ?? this.left,
            right: sides.right ?? this.right,
        });
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): string {
        return `${this.top.key}|${this.bottom.key}|${this.left.key}|${this.right.key}`;
    }

    /** Whether `other` is the same Borders. */
    equals(other: CellBorders): boolean {
        return this.top.equals(other.top) && this.bottom.equals(other.bottom) && this.left.equals(other.left) && this.right.equals(other.right);
    }
}

/**
 * The lines drawn along a range's four outer edges, each line once per edge (`Sheet.getEdgeLines`): what Format
 * Cells shows on a range's outline (ADR-0071; the fourteenth Windows run, case 13). Each list holds distinct lines,
 * in the order met.
 */
export interface RangeEdgeLines {
    /** The lines along the range's top edge. */
    readonly top: readonly BorderLine[];
    /** The lines along the range's bottom edge. */
    readonly bottom: readonly BorderLine[];
    /** The lines along the range's left edge. */
    readonly left: readonly BorderLine[];
    /** The lines along the range's right edge. */
    readonly right: readonly BorderLine[];
}

/**
 * A cell's Cell Format as it shows (CONTEXT.md; ADR-0047, ADR-0071, ADR-0650): each part from the level that records
 * it, cell over row over column, and the part's default where no level does.
 */
export class CellFormat {
    /** The Number Format. */
    readonly numberFormat: NumberFormat;
    /** The horizontal alignment. */
    readonly alignment: HorizontalAlignment;
    /** The Font. */
    readonly font: CellFont;
    /** The Fill. */
    readonly fill: CellFill;
    /** The Borders. */
    readonly borders: CellBorders;
    /**
     * Whether the cell is Locked (CONTEXT.md; ADR-0650): a Protected Sheet refuses a write that covers it. `true`
     * where no level records it, as in Excel. It changes nothing while the Sheet is not protected.
     */
    readonly locked: boolean;
    /** Where the cell's text stands in its row's height, whether it wraps, and its indent (ADR-0873). */
    readonly placement: TextPlacement;

    constructor(
        numberFormat: NumberFormat,
        alignment: HorizontalAlignment,
        font: CellFont,
        fill: CellFill,
        borders: CellBorders,
        locked = true,
        placement: TextPlacement = TextPlacement.default,
    ) {
        this.numberFormat = numberFormat;
        this.alignment = alignment;
        this.font = font;
        this.fill = fill;
        this.borders = borders;
        this.locked = locked;
        this.placement = placement;
    }

    /** A value equal ones share, to key a map by. @internal */
    get key(): string {
        return `${this.numberFormat.code}\u0000${this.alignment}\u0000${this.font.key}\u0000${String(this.fill.key)}\u0000${this.borders.key}\u0000${this.locked ? 'l' : 'u'}\u0000${this.placement.key}`;
    }

    /** Whether `other` is the same Cell Format. */
    equals(other: CellFormat): boolean {
        return this.numberFormat.equals(other.numberFormat) && this.alignment === other.alignment && this.font.equals(other.font)
            && this.fill.equals(other.fill) && this.borders.equals(other.borders) && this.locked === other.locked
            && this.placement.equals(other.placement);
    }
}

/**
 * What a cell shows: its Value formatted by the cell's number format under the Sheet's culture, and where it sits.
 * Whether it fits its column is the grid's to decide (ADR-0016): a number that does not fit becomes `####`, never a
 * shorter number.
 */
export interface CellDisplay {
    /** The formatted text; empty for a blank cell, and empty when `cannotShow` is set. */
    readonly text: string;
    /** The alignment resolved from the cell's setting: never `general`. */
    readonly alignment: Exclude<HorizontalAlignment, 'general'>;
    /** Whether the Value is a number (a date included). A number too wide for its column is shown as `####`; text is not (ADR-0016). */
    readonly isNumber: boolean;
    /**
     * The number cannot be shown in its format at any width — a negative date, or a date after 31 December 9999 —
     * or, from `Sheet.getDisplay` with a width, not in the width asked, and the cell shows `####`, as Excel's does.
     */
    readonly cannotShow: boolean;
    /**
     * The colour the Number Format names for the section that showed the Value, kept where the number cannot be
     * shown; `undefined` where that section names none, or where no section showed it (ADR-0071, SH-40). It takes
     * precedence over the cell's Font colour, as Excel's does.
     */
    readonly colour: NumberFormatColour | undefined;
    /**
     * Where the Number Format's `*` fills the column, and with what (ADR-0830), or `undefined` where the section that
     * showed the Value has none. `text` holds none of the characters repeated: how many fit is the column's.
     */
    readonly fill: NumberFormatFill | undefined;
}
