// A font's glyph widths as the browser lays them out (ADR-0630): what a grid given a `font` judges `####` by. The
// reading is the browser's (BrowserReports.readFont); the rules that turn it into Cell Metrics are here, free of
// any DOM, so layer 1 holds them.

import { isFullWidth } from '../../../shared/src/east-asian-width';
import { CellTextMetrics, classGlyphs, isDigitClass, isPictograph, pictograph } from './cell-text-metrics';
import { GlyphWidthTable } from './glyph-width-table';
import { defined, itemAt } from '../must';

/**
 * The font a grid paints its cells in, beating its Wrapper's and the preset's per part (ADR-0630, ADR-0028). A grid
 * given one has the browser measure the font's glyphs once per document, so any size and any family is judged by
 * what it paints.
 */
export interface GridFont {
    /** The cell text's size in CSS pixels: a finite, positive number. The preset's unless given. */
    readonly sizePx?: number;
    /** A CSS `font-family` list. The Wrapper's family unless given, then the stylesheet's `system-ui, sans-serif`. */
    readonly family?: string;
}

/** A font as a grid resolves it: the size and the family it paints and measures (ADR-0630). */
export interface FontKey {
    /** The size in CSS pixels. */
    readonly sizePx: number;
    /** The `font-family` list, as written. */
    readonly family: string;
}

/** The family the core's stylesheet paints in when nothing sets `--ex-font-family`. */
export const stylesheetFontFamily = 'system-ui, sans-serif';

/** `font` as a Grid Font, refusing a part that is not one, by name (ADR-0630). */
export function checkedGridFont(font: unknown): GridFont | undefined {
    if (font === undefined) return undefined;
    if (typeof font !== 'object' || font === null) {
        throw new TypeError(`font is an object with sizePx and family, each optional, not ${typeof font} (ADR-0630).`);
    }
    const unknown = Object.keys(font).filter(name => name !== 'sizePx' && name !== 'family');
    if (unknown.length > 0) {
        throw new TypeError(`font takes sizePx and family, not ${unknown.join(', ')} (ADR-0630).`);
    }
    const { sizePx, family }: { readonly sizePx?: unknown; readonly family?: unknown } = font;
    if (sizePx !== undefined && (typeof sizePx !== 'number' || !Number.isFinite(sizePx) || sizePx <= 0)) {
        throw new RangeError(`font.sizePx is a finite, positive number of pixels, not ${typeof sizePx === 'number' ? String(sizePx) : typeof sizePx} (ADR-0630).`);
    }
    return Object.freeze({
        ...(sizePx === undefined ? {} : { sizePx }),
        ...(family === undefined ? {} : { family: checkedFontFamily(family, 'font.family') }),
    });
}

/** `family` as a CSS `font-family` list the grid may write on its root, refused by `name` where it is blank or holds a
 * character that would end the declaration it is written in (ADR-0630). */
export function checkedFontFamily(family: unknown, name: string): string {
    if (typeof family !== 'string' || family.trim() === '' || /[;{}<>\\\p{Cc}]/u.test(family)) {
        throw new RangeError(`${name} is a CSS font-family list, not ${JSON.stringify(family)} (ADR-0630).`);
    }
    return family;
}

/** The text a Font Key is told apart by: two keys with the same text are one font. */
export function fontKeyText(key: FontKey): string {
    return `${String(key.sizePx)}px ${key.family}`;
}

/** The family names a `font-family` list holds, unquoted and in lower case: what a loaded face's family is matched
 * against (ADR-0630 section 4). */
export function familyNames(family: string): readonly string[] {
    return family.split(',').map(name => name.trim().replace(/^(["'])(.*)\1$/u, '$2').trim().toLowerCase()).filter(name => name !== '');
}

/** The pictographs {@link pictograph} is measured by, from the blocks isPictograph names: each painted from the emoji
 * face wherever there is one. */
const pictographs = glyphsOf('🌀😀🚀🧠🪐✅⭐⏰');
/** What the full-width class is measured by: ideographs from the first to a late one, Hangul and the fullwidth forms.
 * The em is their advance in nearly every face, and a face that draws them wider is charged what it draws. */
const ideographs = glyphsOf('一国決鬱龍가힣！０Ｗ￥');
/** The halfwidth katakana, which a face draws on one advance, and the few that are measured for all of them. */
const halfwidthKana = { glyphs: range(0xFF61, 0xFF9F), by: glyphsOf('｡ｰｱﾝﾟ') } as const;

/**
 * The glyphs a Measured Font measures (ADR-0630 section 2): the ones the offline records measure — the Latin, Greek
 * and Cyrillic letters and the currency signs a table may charge on their own (`tests/GlyphWidths/measure.mjs`), the
 * letters of the corpus's names, and every glyph a class names — and, since a line is broken by them (ADR-0872), the
 * typographic punctuation, and the kana and the CJK punctuation, which many Japanese faces draw narrower than the em
 * and some fallbacks wider, with a few glyphs of each group a face draws on one advance. A sign a text face often
 * lacks (an arrow, `※`, a circled number) is not here: which fallback paints it depends on the text beside it, so it
 * is charged the other class, which is never under the em.
 *
 * @internal
 */
export const measuredGlyphs: readonly string[] = Object.freeze([...new Set([
    ...range(0x20, 0x7E), ...range(0xA0, 0x17F).filter(isPrinted),
    ...range(0x386, 0x3CE).filter(isPrinted), ...range(0x400, 0x45F),
    ...glyphsOf('¢¤ƒ֏؋৳฿៛₡₦₩₪₫₭₮₱₲₴₵₸₹₺₼₽₾₿€−'),
    // The Hebrew and Thai letters of the month and day names `tests/GlyphWidths/corpus.json` holds: the widest of them
    // stand in the other class.
    ...glyphsOf('אבגדוטילמנספץצקר׳กคงจฎตถธนพภมยรฤลวศษสหัาิีุเ์'),
    ...glyphsOf('‐‑‒–—‘’‚“”„†‡•…‰‹›™'),
    ...glyphsOf('　、。〃々〆〇〈〉《》「」『』【】〒〓〔〕〖〗〜'), ...range(0x3041, 0x3096), ...range(0x309B, 0x309F), ...range(0x30A0, 0x30FF),
    ...ideographs, ...pictographs, ...halfwidthKana.by,
    ...glyphsOf(classGlyphs.wide), ...glyphsOf(classGlyphs.narrow), ...glyphsOf(classGlyphs.digit),
])].toSorted((a, b) => codePointOf(a) - codePointOf(b)));

/** What a Measured Font is read under (ADR-0630 section 2): browser-reports.ts's readFont sets these on what it lays out, and
 * they are written on the root of a grid given a font, and on a cell given one of its own (ADR-0875), so that the text judged
 * by the reading is painted under the same: a page's letter spacing would stand in the cell and in no width. */
export const measuredTextStyle = 'letter-spacing: normal; word-spacing: normal; font-stretch: normal; font-feature-settings: normal; '
    + 'font-variation-settings: normal; font-kerning: normal; text-transform: none; text-autospace: no-autospace';

/** The weights a Measured Font reads: the regular ones a cell paints at (400 to 600; 500 lies between) and bold. */
export const measuredWeights = Object.freeze({ regular: Object.freeze([400, 600] as const), bold: 700 } as const);

/** The weight a cell's text is painted in, as a font of the cell's own is read for it (ADR-0875). */
export type CellWeight = 'regular' | 'bold';

/** A font read and heard: at every weight a grid paints, or at `weight` alone, for the cells that name it (ADR-0875). */
export interface HeardFont {
    readonly key: FontKey;
    readonly weight?: CellWeight;
}

/** What a reading of `key` at `weight` is told by: two are of one name where they read the same widths. */
export const fontReadName = (key: FontKey, weight: CellWeight | undefined): string => (weight === undefined ? fontKeyText(key) : `${weight} ${fontKeyText(key)}`);

/** The weights read for a cell's weight. */
export function weightsOf(weight: CellWeight | undefined): readonly number[] {
    const { regular, bold } = measuredWeights;
    return weight === undefined ? [...regular, bold] : weight === 'bold' ? [bold] : regular;
}

/** How many of a glyph stand in the run read beside it alone (ADR-0630 section 2). */
export const runLength = 10;

/** The browser's reading of one weight: each of {@link measuredGlyphs}' widths alone and as {@link runLength} in a
 * row, in CSS pixels, in that order. */
export interface WeightReading {
    /** The weight read. */
    readonly weight: number;
    /** Each glyph alone. */
    readonly alone: readonly number[];
    /** Each glyph {@link runLength} times in a row: the run's width, not divided. */
    readonly run: readonly number[];
}

/** What the browser read for a Font Key: one reading per weight of {@link measuredWeights}. */
export interface FontReading {
    readonly weights: readonly WeightReading[];
}

/** The class widths of a Measured Font, regular and bold. */
interface ClassWidths {
    readonly wide: number;
    readonly digit: number;
    readonly narrow: number;
    readonly other: number;
}

/** A width rounded up to the next 1/64px: a layout box is measured in 64ths, so a rounding never charges less than
 * is painted. */
function up64(px: number): number {
    return Math.ceil(px * 64 - 1e-9) / 64;
}

/**
 * A font's glyph widths as the browser lays them out, at one size (ADR-0630 section 2): a glyph table measured at
 * that size and the class widths taken from it. Immutable; a document's grids of one Font Key share one.
 */
export class MeasuredFont {
    /** The font measured. */
    readonly key: FontKey;
    /** The letters and currency signs at their own widths, measured at {@link FontKey.sizePx}. */
    readonly glyphWidths: GlyphWidthTable;
    readonly #regular: ClassWidths;
    readonly #bold: ClassWidths;
    readonly #fullWidthPx: number;
    // Each glyph as it is painted at the weight of a cell's text and at bold, no class and no wider weight charged for it.
    readonly #painted: ReadonlyMap<number, readonly [regularPx: number, boldPx: number]>;
    readonly #text: string;

    private constructor(
        key: FontKey, glyphWidths: GlyphWidthTable, regular: ClassWidths, bold: ClassWidths, fullWidthPx: number,
        painted: ReadonlyMap<number, readonly [regularPx: number, boldPx: number]>, text: string,
    ) {
        this.key = key;
        this.glyphWidths = glyphWidths;
        this.#regular = regular;
        this.#bold = bold;
        this.#fullWidthPx = fullWidthPx;
        this.#painted = painted;
        this.#text = text;
    }

    /**
     * The Measured Font a reading gives: each glyph the wider of alone and a tenth of its run, the widest of the
     * regular weights, rounded up to 1/64px; each class the widest of its glyphs. Refuses a reading that is not one
     * of every glyph at every weight, or holds a width that is not a finite number of at least 0.
     */
    static of(key: FontKey, reading: FontReading): MeasuredFont {
        const at = (weight: number): readonly number[] => {
            const found = reading.weights.filter(w => w.weight === weight);
            if (found.length !== 1) throw new RangeError(`A font reading holds weight ${String(weight)} once, not ${String(found.length)} times (ADR-0630).`);
            const { alone, run } = itemAt(found, 0);
            if (alone.length !== measuredGlyphs.length || run.length !== measuredGlyphs.length) {
                throw new RangeError(`A font reading holds ${String(measuredGlyphs.length)} glyphs at weight ${String(weight)}, not ${String(alone.length)} alone and ${String(run.length)} in a row (ADR-0630).`);
            }
            return alone.map((px, i) => {
                const inRun = itemAt(run, i);
                if (!Number.isFinite(px) || px < 0 || !Number.isFinite(inRun) || inRun < 0) {
                    throw new RangeError(`'${itemAt(measuredGlyphs, i)}' read ${String(px)} alone and ${String(inRun)} in a row at weight ${String(weight)}: a width is a finite number of at least 0 (ADR-0630).`);
                }
                return up64(Math.max(px, inRun / runLength));
            });
        };
        const regulars = measuredWeights.regular.map(at);
        const regular = measuredGlyphs.map((_, i) => Math.max(...regulars.map(widths => itemAt(widths, i))));
        const bold = at(measuredWeights.bold);
        const rows: [string, number, number][] = [];
        measuredGlyphs.forEach((glyph, i) => {
            const point = codePointOf(glyph);
            if (isClassed(point) || grouped.has(point)) return;
            const r = itemAt(regular, i);
            const b = itemAt(bold, i);
            // A glyph the face paints as nothing (a control or a format character) is charged its class: a table
            // holds widths a glyph paints.
            if (r > 0 && b > 0) rows.push([glyph, r, b]);
        });
        const widestOf = (widths: readonly number[], test: (point: number) => boolean): number =>
            Math.max(0, ...measuredGlyphs.flatMap((glyph, i) => (test(codePointOf(glyph)) ? [itemAt(widths, i)] : [])));
        const widestBy = (by: readonly string[], widths: readonly number[]): number => widestOf(widths, point => by.includes(String.fromCodePoint(point)));
        const kana = [widestBy(halfwidthKana.by, regular), widestBy(halfwidthKana.by, bold)] as const;
        if (kana[0] > 0 && kana[1] > 0) rows.push(...halfwidthKana.glyphs.map((glyph): [string, number, number] => [glyph, ...kana]));
        rows.push([String.fromCodePoint(pictograph), Math.max(key.sizePx, widestBy(pictographs, regular)), Math.max(key.sizePx, widestBy(pictographs, bold))]);
        const table = new GlyphWidthTable(key.sizePx, rows);
        const classes = (widths: readonly number[]): ClassWidths => {
            const widest = (test: (point: number) => boolean): number => widestOf(widths, test);
            // The orders CellTextMetrics holds (a separator no wider than a digit, a wide glyph and any other no
            // narrower): where a family breaks one, the class it would undercharge takes the wider width, so `####`
            // comes early, never late (ADR-0630 section 2).
            const narrow = widest(point => narrowPoints.has(point));
            const digit = Math.max(widest(isDigitClass), narrow);
            if (digit === 0) throw new RangeError(`${fontKeyText(key)} paints its digits at no width (ADR-0630).`);
            return {
                digit,
                narrow: narrow === 0 ? digit : narrow,
                wide: Math.max(widest(point => widePoints.has(point)), digit),
                // A glyph not measured is as a rule one the face lacks, painted from a fallback on the em square.
                other: Math.max(widest(point => !isClassed(point) && !isFullWidth(point) && !isPictograph(point)), digit, key.sizePx),
            };
        };
        const r = classes(regular);
        const b = classes(bold);
        const full = Math.max(key.sizePx, r.digit, b.digit, widestBy(ideographs, regular), widestBy(ideographs, bold));
        const normal = itemAt(regulars, 0);
        const painted = new Map(measuredGlyphs.map((glyph, i): [number, [number, number]] => [codePointOf(glyph), [itemAt(normal, i), itemAt(bold, i)]]));
        return new MeasuredFont(Object.freeze({ sizePx: key.sizePx, family: key.family }), table, r, b, full, painted,
            JSON.stringify([fontKeyText(key), regular, bold, normal]));
    }

    /** The Measured Font of a font a cell names, from a reading of the weights of `weight` alone (ADR-0875): its cells are
     * all of that weight, so both the widths and the bold widths of what it answers are that weight's. */
    static ofWeight(key: FontKey, weight: CellWeight, reading: FontReading): MeasuredFont {
        const { regular, bold } = measuredWeights;
        const taken = (from: number, as: number): WeightReading[] => reading.weights.filter(read => read.weight === from).map(read => ({ ...read, weight: as }));
        const widest = itemAt(regular, regular.length - 1);
        return MeasuredFont.of(key, {
            weights: weight === 'bold' ? [...regular, bold].flatMap(as => taken(bold, as)) : [...regular.flatMap(as => taken(as, as)), ...taken(widest, bold)],
        });
    }

    /** The Cell Metrics this font gives a cell of `cellHorizontalPaddingPx` padding: the class widths, the
     * full-width class at the em or what an ideograph is drawn at where that is wider, and the glyph table at scale 1. */
    cellMetrics(cellHorizontalPaddingPx: number): CellTextMetrics {
        const r = this.#regular;
        const b = this.#bold;
        return new CellTextMetrics({
            wideWidthPx: r.wide, digitWidthPx: r.digit, narrowWidthPx: r.narrow,
            fullWidthPx: this.#fullWidthPx, cellHorizontalPaddingPx,
            boldWideWidthPx: b.wide, boldDigitWidthPx: b.digit, boldNarrowWidthPx: b.narrow,
            otherWidthPx: r.other, boldOtherWidthPx: b.other,
        }).withGlyphWidths(this.glyphWidths, this.key.sizePx);
    }

    /**
     * How wide `text` is painted on one line at a cell's normal weight, or bold: every glyph at its own width, kerning aside.
     * {@link cellMetrics} never charges less than is painted at any weight up to 600, which is what a fit is judged by, and
     * comes out some 8% over a line of text; this says where the text ends on screen (ADR-0874). A glyph that was not
     * measured is charged as {@link cellMetrics} charges it.
     */
    paintedWidthPx(text: string, bold: boolean): number {
        let px = 0;
        let unmeasured = '';
        for (const character of text) {
            const own = this.#painted.get(codePointOf(character));
            if (own === undefined) unmeasured += character;
            else px += own[bold ? 1 : 0];
        }
        if (unmeasured === '') return px;
        const metrics = this.cellMetrics(0);
        return px + (bold ? metrics.bold : metrics).textWidthPx(unmeasured);
    }

    /** Whether `other` is the same font read to the same widths: a reading again that moved nothing changes nothing. */
    equals(other: MeasuredFont): boolean {
        return other === this || other.#text === this.#text;
    }
}

const widePoints: ReadonlySet<number> = new Set(Array.from(classGlyphs.wide, codePointOf));
/** The glyphs measured for a group, whose table entries, where they have any, are the group's. */
const grouped: ReadonlySet<number> = new Set([...ideographs, ...pictographs, ...halfwidthKana.by].map(codePointOf));
const narrowPoints: ReadonlySet<number> = new Set(Array.from(classGlyphs.narrow, codePointOf));

function isClassed(point: number): boolean {
    return widePoints.has(point) || narrowPoints.has(point) || isDigitClass(point);
}

function codePointOf(glyph: string): number {
    return defined(glyph.codePointAt(0), 'a glyph\'s code point');
}

/** A string's glyphs, one code point each: every string here is single code points, none of them joined. */
function glyphsOf(text: string): string[] {
    return Array.from(text);
}

function range(from: number, to: number): string[] {
    return Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
}

function isPrinted(glyph: string): boolean {
    return /[\p{L}\p{N}\p{P}\p{S}\p{Zs}]/u.test(glyph);
}
