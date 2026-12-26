// What a Consumer has drawn in a cell beside its text: a Cell Bar behind it and a Cell Icon at its left (ADR-0771), a Cell
// Sparkline behind it (ADR-0956), and a Cell Mark in its corner (ADR-0775). Data, as a Fill is: the grid draws each and knows
// what none means.

/** The dashed line a Cell Bar grows from (ADR-0771), from the top of the cell to its bottom. */
export interface CellBarAxis {
    /** Where it stands, as a share of the cell's width from its left edge, 0 to 1. */
    readonly at: number;
    /** Its colour as `0xRRGGBB`. */
    readonly colour: number;
}

/**
 * A Cell Bar (`CONTEXT.md`; ADR-0771): a band behind one cell's text, from one share of the cell's width to another. It
 * lies over the cell's Fill and beneath its text, and takes no room from the text.
 */
export interface CellBar {
    /** Where it begins, as a share of the cell's width from its left edge, 0 to 1. */
    readonly from: number;
    /** Where it ends, as `from` is given and at least `from`; equal to it, the bar has no length and only its axis is drawn. */
    readonly to: number;
    /** Its colour as `0xRRGGBB`. */
    readonly colour: number;
    /** The end towards which its colour thins out into the cell's ground; one solid colour unless given. */
    readonly fade?: 'left' | 'right';
    /** Its outline's colour as `0xRRGGBB`; none unless given. */
    readonly borderColour?: number;
    /** The line it grows from; none unless given. */
    readonly axis?: CellBarAxis;
}

/** One shape of a Cell Icon (ADR-0771), in a box of 16 by 16, or of a Cell Sparkline (ADR-0956), in its box of 100 by 100. */
export interface CellIconPath {
    /** The shape, as an SVG path's `d`. */
    readonly d: string;
    /** The colour inside it as `0xRRGGBB`. With neither this nor `stroke` it is filled in the text's colour. */
    readonly fill?: number;
    /** The colour of its line as `0xRRGGBB`; no line unless given. */
    readonly stroke?: number;
    /** How thick its line is, in the box's units, and in a Cell Sparkline in CSS pixels; 1 unless given. */
    readonly strokeWidth?: number;
}

/**
 * A Cell Icon (`CONTEXT.md`; ADR-0771): a small drawing at the left of one cell's text, which keeps out from under it. A
 * cell that paints no text shows it where the text would stand.
 */
export interface CellIcon {
    /** What it says, in the Consumer's words: a reader is told it after the cell's value. Never empty. */
    readonly label: string;
    /** Its shapes, drawn in their order. */
    readonly paths: readonly CellIconPath[];
}

/**
 * A Cell Sparkline (`CONTEXT.md`; ADR-0956): a small chart in one cell, over its Fill and its Cell Bar: stretched over the whole
 * cell, behind its text, or in a width of its own at the cell's left, where the text keeps out from under it.
 * `cellSparkline` makes one from numbers.
 */
export interface CellSparkline {
    /** What it says, in the Consumer's words: a reader is told it after the cell's value. Never empty. */
    readonly label: string;
    /** Its shapes, drawn in their order in a box of 100 by 100 that is stretched over its place in the cell. A line keeps its
     * thickness however the box is stretched, and has round ends, so one of no length is a round dot. */
    readonly paths: readonly CellIconPath[];
    /** Its width in CSS pixels, greater than 0, which the cell's text keeps out of and an Auto width gives room; unless given,
     * it is stretched over the cell and takes no room. */
    readonly widthPx?: number;
}

/**
 * A Cell Mark (`CONTEXT.md`; ADR-0775): a small triangle in the top-right corner of one cell, which says that there is more to
 * be known about the cell than it shows. It takes no room from the text. What it is about is not the grid's: `cellMessage`
 * answers a sentence for it, as for any cell.
 */
export interface CellMark {
    /** Its colour as `0xRRGGBB`. */
    readonly colour: number;
    /** What it says, in the Consumer's words: a reader is told it after the cell's value. Never empty. */
    readonly label: string;
}

const isRgb = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffff;

const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

/** Refuses a bar an untyped Consumer answered that the grid could only draw as something else. */
export function checkBar(bar: CellBar): void {
    const given: unknown = bar;
    if (typeof given !== 'object' || given === null) throw new TypeError('A Cell Bar is { from, to, colour } (ADR-0771).');
    const { from, to, colour, fade, borderColour, axis }: { readonly from?: unknown; readonly to?: unknown; readonly colour?: unknown; readonly fade?: unknown; readonly borderColour?: unknown; readonly axis?: unknown } = given;
    if (!isShare(from) || !isShare(to) || from > to) throw new RangeError('A Cell Bar runs from one share of the cell\'s width to another, 0 to 1, the first no greater than the second (ADR-0771).');
    if (!isRgb(colour) || (borderColour !== undefined && !isRgb(borderColour))) throw new RangeError('A Cell Bar\'s colours are RGB numbers, 0x000000 to 0xFFFFFF (ADR-0771).');
    if (fade !== undefined && fade !== 'left' && fade !== 'right') throw new RangeError('A Cell Bar fades towards \'left\' or \'right\' (ADR-0771).');
    if (axis === undefined) return;
    if (typeof axis !== 'object' || axis === null) throw new TypeError('A Cell Bar\'s axis is { at, colour } (ADR-0771).');
    const line: { readonly at?: unknown; readonly colour?: unknown } = axis;
    if (!isShare(line.at)) throw new RangeError('A Cell Bar\'s axis stands at a share of the cell\'s width, 0 to 1 (ADR-0771).');
    if (!isRgb(line.colour)) throw new RangeError('A Cell Bar\'s colours are RGB numbers, 0x000000 to 0xFFFFFF (ADR-0771).');
}

/** Refuses an icon an untyped Consumer answered that would be drawn as nothing, or told as nothing. */
export function checkIcon(icon: CellIcon): void {
    const given: unknown = icon;
    if (typeof given !== 'object' || given === null) throw new TypeError('A Cell Icon is { label, paths } (ADR-0771).');
    checkDrawn('Icon', 'ADR-0771', given);
}

// The words and the shapes of a drawing, an icon's or a sparkline's.
function checkDrawn(what: 'Icon' | 'Sparkline', adr: string, { label, paths }: { readonly label?: unknown; readonly paths?: unknown }): void {
    if (typeof label !== 'string' || label.trim() === '') throw new TypeError(`A Cell ${what} says what it shows in the Consumer's words: its label is not empty (ADR-0033, ${adr}).`);
    if (!Array.isArray(paths) || paths.length === 0) throw new TypeError(`A Cell ${what} has a path at least (${adr}).`);
    for (const path of paths as readonly unknown[]) {
        if (typeof path !== 'object' || path === null) throw new TypeError(`A Cell ${what}'s path is { d, fill, stroke, strokeWidth } (${adr}).`);
        const { d, fill, stroke, strokeWidth }: { readonly d?: unknown; readonly fill?: unknown; readonly stroke?: unknown; readonly strokeWidth?: unknown } = path;
        if (typeof d !== 'string' || d.trim() === '') throw new TypeError(`A Cell ${what}'s path names its shape, an SVG path's d (${adr}).`);
        if ((fill !== undefined && !isRgb(fill)) || (stroke !== undefined && !isRgb(stroke))) throw new RangeError(`A Cell ${what}'s colours are RGB numbers, 0x000000 to 0xFFFFFF (${adr}).`);
        if (strokeWidth !== undefined && (typeof strokeWidth !== 'number' || !Number.isFinite(strokeWidth) || strokeWidth <= 0)) throw new RangeError(`A Cell ${what}'s line is thicker than nothing (${adr}).`);
    }
}

/** Refuses a sparkline an untyped Consumer answered that would be drawn as something else, or told as nothing. */
export function checkSparkline(sparkline: CellSparkline): void {
    const given: unknown = sparkline;
    if (typeof given !== 'object' || given === null) throw new TypeError('A Cell Sparkline is { label, paths, widthPx } (ADR-0956).');
    checkDrawn('Sparkline', 'ADR-0956', given);
    const { widthPx }: { readonly widthPx?: unknown } = given;
    if (widthPx !== undefined && !(typeof widthPx === 'number' && Number.isFinite(widthPx) && widthPx > 0)) {
        throw new RangeError('A Cell Sparkline\'s own width is a number of pixels greater than 0; without one it is as wide as its cell (ADR-0956).');
    }
}

// What stands between a sparkline of a width of its own and the text beside it.
const sparklineGapPx = 8;

/** The room `icon` and `sparkline` take from their cell's text at its left, where an icon takes `iconRoomPx` (ADR-0771 section 3,
 * ADR-0956). */
export function drawnRoomPx(drawn: { readonly icon?: CellIcon | undefined; readonly sparkline?: CellSparkline | undefined } | undefined, iconRoomPx: number): number {
    const widthPx = drawn?.sparkline?.widthPx;
    return (drawn?.icon === undefined ? 0 : iconRoomPx) + (widthPx === undefined ? 0 : widthPx + sparklineGapPx);
}

/** Refuses a mark an untyped Consumer answered that would be drawn as something else, or told as nothing. */
export function checkMark(mark: CellMark): void {
    const given: unknown = mark;
    if (typeof given !== 'object' || given === null) throw new TypeError('A Cell Mark is { colour, label } (ADR-0775).');
    const { colour, label }: { readonly colour?: unknown; readonly label?: unknown } = given;
    if (!isRgb(colour)) throw new RangeError('A Cell Mark\'s colour is an RGB number, 0x000000 to 0xFFFFFF (ADR-0775).');
    if (typeof label !== 'string' || label.trim() === '') throw new TypeError('A Cell Mark says what it is about in the Consumer\'s words: its label is not empty (ADR-0033, ADR-0775).');
}

const pathKey = ({ d, fill, stroke, strokeWidth }: CellIconPath): readonly unknown[] => [d, fill, stroke, strokeWidth];

/** What a bar, an icon, a mark and a sparkline paint, as one text: two cells of the same key paint the same. */
export function drawingKey(bar: CellBar | undefined, icon: CellIcon | undefined, mark: CellMark | undefined, sparkline: CellSparkline | undefined): string | undefined {
    if (bar === undefined && icon === undefined && mark === undefined && sparkline === undefined) return undefined;
    return JSON.stringify([
        bar === undefined ? null : [bar.from, bar.to, bar.colour, bar.fade, bar.borderColour, bar.axis?.at, bar.axis?.colour],
        icon === undefined ? null : [icon.label, icon.paths.map(pathKey)],
        mark === undefined ? null : [mark.colour, mark.label],
        sparkline === undefined ? null : [sparkline.label, sparkline.widthPx, sparkline.paths.map(pathKey)],
    ]);
}
