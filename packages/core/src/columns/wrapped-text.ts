// Text broken over lines (ADR-0872): where each line of a wrapped cell ends, and how tall a row stands to show them.
// Both are the core's arithmetic over the Cell Metrics, so the height of a row nobody has painted is known, and what is
// painted is broken where it was counted: nothing is measured from a layout. C#'s WrappedText breaks the same texts at
// the same places (tests/cases/columns/wrapped-text.json).

import { defined, numberAt } from '../must';
import { isFullWidth } from '../../../shared/src/east-asian-width';
import { roundHalfToEven } from '../../../shared/src/rounding';
import { finitePositive } from '../viewport/checks';
import type { CellTextMetrics } from './cell-text-metrics';

const space = 0x20;
const tab = 0x09;
const ideographicSpace = 0x3000;
const lineFeed = 0x0A;
const carriageReturn = 0x0D;
const hyphen = 0x2D;
const zeroWidthSpace = 0x200B;
const zeroWidthJoiner = 0x200D;

// What the walk asks of a character. Beside a character lines break `around`, `neverFirst` never starts a line and
// `neverLast` never ends one: the closing and the opening marks, the small kana, the iteration and the prolonged sound marks
// (JIS X 4051's basic set). One that `joins` is drawn into the character before it, and one that `hangs` goes past the end
// of a line rather than starting the next.
const around = 1;
const neverFirst = 2;
const neverLast = 4;
const joins = 8;
const hangs = 16;

const marks: ReadonlyMap<string, number> = new Map([
    ...Array.from('、。，．・：；？！゛゜ヽヾゝゞ々〻ー〜～…‥）］｝〕〉》」』】〙〗〟’”｠»ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ｡｣､･ｰﾞﾟｧｨｩｪｫｬｭｮｯ,.:;?!)]}%％℃', (glyph): [string, number] => [glyph, neverFirst]),
    ...Array.from('（［｛〔〈《「『【〘〖〝‘“｟«｢([{￥＄', (glyph): [string, number] => [glyph, neverLast]),
]);

function traitsOf(c: number): number {
    // Lines break between two characters of a text written without spaces, and beside a pictograph.
    const breaks = isFullWidth(c) || (c >= 0xFF61 && c <= 0xFF9F) || (c >= 0x1F300 && c <= 0x1FAFF);
    // A combining mark, a variation selector, a joiner, a skin tone.
    const joined = (c >= 0x300 && c <= 0x36F) || (c >= 0x20D0 && c <= 0x20FF) || c === 0x3099 || c === 0x309A
        || c === zeroWidthJoiner || (c >= 0xFE00 && c <= 0xFE0F) || (c >= 0x1F3FB && c <= 0x1F3FF);
    const mark = marks.get(String.fromCodePoint(c));
    return (breaks ? around : 0) | (mark === undefined ? 0 : mark) | (joined ? joins : 0) | (c === space || c === tab || c === ideographicSpace ? hangs : 0);
}

// The same few hundred characters are asked for once for every row of a result, so the ones a text writes in one code unit
// are read from a table, made once.
let traitTable: Uint8Array | undefined;
const traits = (): Uint8Array => (traitTable ??= Uint8Array.from({ length: 0x10000 }, (_, c) => traitsOf(c)));

// Each character's charge, kept beside the metrics that say it, since the same few hundred characters are charged once
// for every row of a result. NaN stands for one not asked yet.
const charged = new WeakMap<CellTextMetrics, Float64Array>();

function chargesOf(metrics: CellTextMetrics): Float64Array {
    const known = charged.get(metrics);
    if (known !== undefined) return known;
    const charges = new Float64Array(0x10000).fill(Number.NaN);
    charged.set(metrics, charges);
    return charges;
}

/**
 * Walks `text` line by line in `roomPx`, and tells `ended` of each line but the last: where it starts, where it ends,
 * and where the next one starts. Answers how many lines there are, or one more than `atMost` as soon as there are more
 * than that.
 *
 * A line breaks where the text says so, after a space, after a hyphen inside a word that no digit follows, and on
 * either side of a character of a script written without spaces, short of the marks that never start or end a line. A
 * word wider than the room breaks between two of its characters. Spaces at the end of a line hang.
 */
function walk(text: string, roomPx: number, metrics: CellTextMetrics, atMost: number,
    ended: ((start: number, end: number, next: number) => void) | undefined): number {
    const charges = chargesOf(metrics);
    const table = traits();
    let lines = 1;
    let start = 0;
    let x = 0;
    // The last place the line may break before, and how far the line reached there; none is -1.
    let breakAt = -1;
    let xAtBreak = 0;
    // What stands before, past what is joined to it, and its traits; none, at the start of a paragraph, is -1.
    let previous = -1;
    let previousTraits = 0;
    let hyphened = false;
    for (let i = 0; i < text.length;) {
        const unit = text.charCodeAt(i);
        const c = unit >= 0xD800 && unit <= 0xDBFF ? defined(text.codePointAt(i), 'the code point at a place in the text') : unit;
        let next = i + (c > 0xFFFF ? 2 : 1);
        if (c === lineFeed || c === carriageReturn) {
            if (c === carriageReturn && next < text.length && text.charCodeAt(next) === lineFeed) next += 1;
            ended?.(start, i, next);
            lines += 1;
            if (lines > atMost) return lines;
            start = next;
            x = 0;
            breakAt = -1;
            previous = -1;
            previousTraits = 0;
            hyphened = false;
            i = next;
            continue;
        }
        const own = c < 0x10000 ? numberAt(table, c) : traitsOf(c);
        const joined = (own & joins) !== 0 || previous === zeroWidthJoiner;
        let width = 0;
        if (!joined && c !== zeroWidthSpace) {
            const glyph = c === tab ? space : c;
            width = glyph < 0x10000 ? numberAt(charges, glyph) : Number.NaN;
            if (Number.isNaN(width)) {
                width = metrics.glyphWidthPx(glyph);
                if (glyph < 0x10000) charges[glyph] = width;
            }
        }
        const hanging = (own & hangs) !== 0;
        if (!joined && !hanging && i > start
            && ((previousTraits & hangs) !== 0 || previous === zeroWidthSpace || (hyphened && !(c >= 0x30 && c <= 0x39))
                || (((own | previousTraits) & around) !== 0 && (own & neverFirst) === 0 && (previousTraits & neverLast) === 0))) {
            breakAt = i;
            xAtBreak = x;
        }
        x += width;
        const room = hanging ? Number.POSITIVE_INFINITY : roomPx;
        while (x > room && i > start) {
            const at = breakAt > start ? breakAt : i;
            ended?.(start, at, at);
            lines += 1;
            if (lines > atMost) return lines;
            x = at === i ? width : x - xAtBreak;
            start = at;
            breakAt = -1;
        }
        // A hyphen joins two halves of a word; one that starts a word, a sign or a bullet, stays with what it stands before.
        hyphened = c === 0x2013 || c === 0x2014 || (c === hyphen && previous !== -1 && previous !== hyphen && (previousTraits & hangs) === 0);
        if (c === zeroWidthJoiner || (own & joins) === 0) {
            previous = c;
            previousTraits = own;
        }
        i = next;
    }
    return lines;
}

/**
 * How many lines `text` takes where `roomPx` is the width its lines are broken in, charged by `metrics`; more than
 * `atMost` answers one more than it.
 *
 * @internal
 */
export function lineCount(text: string, roomPx: number, metrics: CellTextMetrics, atMost: number): number {
    return walk(text, roomPx, metrics, atMost, undefined);
}

/** The lines of a wrapped cell as they are painted. @internal */
export interface PaintedLines {
    /** Each line, without the spaces that hang past its end. Where the text is cut, the last one goes on past the room to
     * the end of its paragraph, where the stylesheet's ellipsis cuts it, and says with one of its own that others follow. */
    readonly lines: readonly string[];
    /** Whether the text has more lines than were asked for. */
    readonly cut: boolean;
}

/**
 * The first `atMost` lines of `text` broken in `roomPx`, charged by `metrics`.
 *
 * @internal
 */
export function paintedLines(text: string, roomPx: number, metrics: CellTextMetrics, atMost: number): PaintedLines {
    const ended: { readonly start: number; readonly end: number; readonly next: number }[] = [];
    const cut = walk(text, roomPx, metrics, atMost, (start, end, next) => { ended.push({ start, end, next }); }) > atMost;
    const whole = cut ? ended.slice(0, -1) : ended;
    const lines = whole.map(({ start, end }) => shown(text, start, end));
    const from = whole.at(-1)?.next ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- with no line ended before it, the last line is the first
    if (!cut) return { lines: [...lines, shown(text, from, text.length)], cut };
    const paragraph = /[\r\n]/u.exec(text.slice(from));
    const end = paragraph === null ? text.length : from + paragraph.index;
    return { lines: [...lines, text.slice(end).trim() === '' ? shown(text, from, end) : `${shown(text, from, end)} …`], cut };
}

// A line without what hangs past its end, a tab painted as the space it is charged.
function shown(text: string, start: number, end: number): string {
    let last = end;
    while (last > start && (numberAt(traits(), text.charCodeAt(last - 1)) & hangs) !== 0) last -= 1;
    return text.slice(start, last).replaceAll('\t', ' ');
}

/**
 * How a row's height and the lines of its wrapped cells go together (ADR-0872), from the grid's row height and the size
 * its text is painted at. A row of the grid's height holds as many lines as fit it, one at every Density preset, and
 * one more line is one more pitch: so the first line of a wrapped cell stands level with the text beside it.
 *
 * @internal
 */
export class WrapGeometry {
    /** How far apart the lines stand: 1.4 of the text's size, a whole pixel, and never more than the row, unless the text
     * may be larger than a row holds. */
    readonly linePitchPx: number;
    /** How many lines a row of the grid's height holds: at least one, unless the text may be larger than a row holds. */
    readonly linesInRow: number;
    readonly #rowHeightPx: number;
    // What a row holds beside its lines, above and below them together.
    readonly #clearPx: number;

    /** @param larger Whether the text is in a font of its cell's own, larger than the grid's (ADR-0875): no line of it need
     * fit a row of the grid's height, as one of the grid's own font does. */
    constructor(rowHeightPx: number, fontSizePx: number, larger = false) {
        finitePositive(rowHeightPx, 'rowHeightPx', 'RowHeight is a finite, positive number of pixels (ADR-0013).');
        finitePositive(fontSizePx, 'fontSizePx', 'A font size is a finite, positive number of pixels (ADR-0630).');
        this.#rowHeightPx = rowHeightPx;
        const pitchPx = Math.max(1, roundHalfToEven(fontSizePx * 1.4));
        this.linePitchPx = larger ? pitchPx : Math.min(pitchPx, rowHeightPx);
        this.linesInRow = Math.max(larger ? 0 : 1, Math.floor((rowHeightPx - leastEdgePx) / this.linePitchPx));
        this.#clearPx = this.linesInRow === 0 ? leastEdgePx : rowHeightPx - (this.linesInRow * this.linePitchPx);
    }

    /** The height a row needs for `lines` lines: the grid's where they fit it. */
    heightPxFor(lines: number): number {
        return Math.max(this.#rowHeightPx, (lines * this.linePitchPx) + this.#clearPx);
    }

    /** How many lines a row of `heightPx` shows: at least one, however low it is. */
    linesIn(heightPx: number): number {
        // A height is held in 64ths of a pixel (ADR-0870), so one computed here may come back that much lower.
        return Math.max(1, Math.floor((heightPx - this.#clearPx + (1 / 64)) / this.linePitchPx));
    }

    /** How far below the row's top the first of `lines` lines starts: they are centred in a row of the grid's height
     * while they fit one, and longer text starts where the most that fit one do. In a taller row, text placed at the
     * bottom keeps the same room clear below it, and text placed in the middle stands between the two (ADR-0873). */
    topPxFor(lines: number, heightPx = this.#rowHeightPx, vertical: 'top' | 'center' | 'bottom' = 'top'): number {
        const clearPx = this.linesInRow === 0 ? this.#clearPx / 2 : (this.#rowHeightPx - (Math.min(lines, this.linesInRow) * this.linePitchPx)) / 2;
        if (vertical === 'top') return clearPx;
        const beneathPx = Math.max(heightPx, this.#rowHeightPx) - (lines * this.linePitchPx);
        return vertical === 'bottom' ? beneathPx - clearPx : beneathPx / 2;
    }
}

// The least a row keeps clear above and below its lines together before it takes another line at the grid's height.
const leastEdgePx = 4;
