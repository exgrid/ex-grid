// @vitest-environment happy-dom
// Layer 1 (ADR-0630): the rules that turn the browser's reading of a font into Cell Metrics, the ledger that measures
// once per Font Key and document, and the size a grid given a font is held to. Readings are written here by hand: no
// browser lays anything out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    checkedGridFont, familyNames, MeasuredFont, measuredGlyphs, measuredWeights, runLength, type FontKey, type FontReading,
} from '../src/columns/measured-font';
import { isFullWidth } from '../../shared/src/east-asian-width';
import { defined } from '../src/must';
import { FontLedger } from '../src/dom/font-ledger';
import { GridMetrics } from '../src/grid-metrics';

const key: FontKey = { sizePx: 13, family: 'Inter, sans-serif' };

/** A reading where every glyph is `px(glyph, weight)` alone and its run is ten times `run(glyph, weight)`. */
function reading(px: (glyph: string, weight: number) => number, run: (glyph: string, weight: number) => number = px): FontReading {
    return {
        weights: [...measuredWeights.regular, measuredWeights.bold].map(weight => ({
            weight,
            alone: measuredGlyphs.map(glyph => px(glyph, weight)),
            run: measuredGlyphs.map(glyph => run(glyph, weight) * runLength),
        })),
    };
}

const plain = reading((glyph, weight) => (/[0-9]/u.test(glyph) ? 7 : glyph === '.' ? 3 : glyph === '%' ? 10 : 6) + (weight === 700 ? 1 : 0));

/** A Japanese UI face with proportional kana, over an emoji fallback. */
function drawn(glyph: string): number {
    if (/[ぁ-ヿ]/u.test(glyph)) return 13.3;
    if (glyph === '、') return 6.5;
    if (glyph === '鬱') return 13.5;
    if (glyph === '🚀') return 16.25;
    return /[｡-ﾟ]/u.test(glyph) ? 6.75 : 6;
}

describe('a Measured Font', () => {
    it('ADR-0630 section 2: each class is the widest of its glyphs, and the table holds letters at scale 1', () => {
        const font = MeasuredFont.of(key, plain);
        const metrics = font.cellMetrics(8);
        expect(metrics.digitWidthPx).toBe(7);
        expect(metrics.wideWidthPx).toBe(10);
        // The narrow class holds the space and the brackets too, read at 6 here: the widest of the class.
        expect(metrics.narrowWidthPx).toBe(6);
        expect(metrics.bold.digitWidthPx).toBe(8);
        expect(metrics.fullWidthPx).toBe(13);
        expect(font.glyphWidths.measuredAtPx).toBe(13);
        expect(font.glyphWidths.widthPxOf(0x41, false)).toBe(6);
        expect(font.glyphWidths.widthPxOf(0x41, true)).toBe(7);
        // A classed glyph is charged its class, never a table entry.
        expect(font.glyphWidths.widthPxOf(0x30, false)).toBeUndefined();
        expect(metrics.estimatePx('A1')).toBe(6 + 7 + 16);
    });

    it('ADR-0630 section 2: a glyph is charged the wider of alone and a tenth of its run, at the widest regular weight, rounded up to 1/64px', () => {
        const font = MeasuredFont.of(key, reading(
            (glyph, weight) => (glyph === 'A' && weight === 600 ? 6.001 : 6),
            glyph => (glyph === 'B' ? 6.2 : 6)));
        expect(font.glyphWidths.widthPxOf(0x41, false)).toBe(6 + 1 / 64);
        expect(font.glyphWidths.widthPxOf(0x42, false)).toBe(Math.ceil(6.2 * 64) / 64);
        expect(font.glyphWidths.widthPxOf(0x43, false)).toBe(6);
    });

    it('ADR-0630 section 2: a family that breaks a class order is charged so that #### comes early, never late', () => {
        // Separators wider than digits, and a wide sign narrower than one.
        const font = MeasuredFont.of(key, reading(glyph => (/[0-9]/u.test(glyph) ? 5 : /[.,()/: ]/u.test(glyph) ? 8 : glyph === '%' ? 4 : 6)));
        const metrics = font.cellMetrics(0);
        expect(metrics.narrowWidthPx).toBe(8);
        expect(metrics.digitWidthPx).toBe(8);
        expect(metrics.wideWidthPx).toBeGreaterThanOrEqual(8);
        expect(metrics.estimatePx('1.5')).toBeGreaterThanOrEqual(5 + 8 + 5);
    });

    it('ADR-0630, note of 2026-12-24: kana are charged what they paint, ideographs and pictographs by the widest of a few, none under the em', () => {
        const metrics = MeasuredFont.of(key, reading(drawn)).cellMetrics(0);
        expect(metrics.textWidthPx('あン')).toBe(2 * Math.ceil(13.3 * 64) / 64);
        expect(metrics.textWidthPx('、')).toBe(6.5);
        expect(metrics.fullWidthPx).toBe(13.5);
        expect(metrics.textWidthPx('評힘Ａ')).toBe(3 * 13.5);
        // A katakana nobody measured is as wide as the ones that were.
        expect(metrics.textWidthPx('ｶﾞ')).toBe(2 * 6.75);
        expect(metrics.textWidthPx('🎉✨')).toBe(2 * 16.25);
        // A sign no text face is sure to hold is charged the em, however narrow the letters.
        expect(metrics.textWidthPx('※')).toBe(13);
        expect(MeasuredFont.of(key, plain).cellMetrics(0).textWidthPx('🎉評')).toBe(2 * 13);
    });

    it('ADR-0630 section 2: a reading that is not every glyph at every weight, or holds a width that is no width, is refused', () => {
        const short: FontReading = { weights: plain.weights.slice(1) };
        expect(() => MeasuredFont.of(key, short)).toThrow(/holds weight 400 once, not 0 times/u);
        const cut: FontReading = { weights: plain.weights.map(w => ({ ...w, alone: w.alone.slice(1) })) };
        expect(() => MeasuredFont.of(key, cut)).toThrow(/glyphs at weight/u);
        expect(() => MeasuredFont.of(key, reading(glyph => (glyph === 'A' ? Number.NaN : 6)))).toThrow(/'A' read NaN/u);
        expect(() => MeasuredFont.of(key, reading(() => 0))).toThrow(/digits at no width/u);
    });

    it('ADR-0630 section 2: it measures every glyph the offline records measure, short of the full-width ones', () => {
        const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/GlyphWidths');
        const records = fs.readdirSync(folder).filter(name => /^[a-z-]+\.[a-z-]+(\.[a-z]+)?\.json$/u.test(name));
        expect(records.length).toBeGreaterThan(5);
        const measured = new Set(measuredGlyphs);
        for (const name of records) {
            const record = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')) as { readonly glyphs: readonly string[] };
            expect(record.glyphs.filter(glyph => !measured.has(glyph) && !isFullWidth(defined(glyph.codePointAt(0), 'a code point'))), name).toEqual([]);
        }
    });

    it('ADR-0874: what a text is painted at is each glyph\'s own width at the cell\'s weight, where Cell Metrics charge the widest regular weight and the widest of a class', () => {
        const font = MeasuredFont.of(key, reading((glyph, weight) => (glyph === ' ' ? 4 : /[0-9.]/u.test(glyph) ? 7 : 6) * (weight === 400 ? 1 : weight === 600 ? 1.25 : 1.5)));
        expect([font.paintedWidthPx('ab 1', false), font.paintedWidthPx('ab 1', true)]).toEqual([6 + 6 + 4 + 7, 9 + 9 + 6 + 10.5]);
        expect(font.cellMetrics(0).textWidthPx('ab 1')).toBe(7.5 + 7.5 + 8.75 + 8.75);
        // A glyph the browser was not asked about is charged as Cell Metrics charge it: the em.
        expect(font.paintedWidthPx('a\u{10400}', false)).toBe(6 + font.cellMetrics(0).textWidthPx('\u{10400}'));
    });

    it('ADR-0630 section 4: the same reading again is the same font, and another is not', () => {
        expect(MeasuredFont.of(key, plain).equals(MeasuredFont.of(key, plain))).toBe(true);
        expect(MeasuredFont.of(key, plain).equals(MeasuredFont.of(key, reading(() => 7)))).toBe(false);
        // One that differs at the normal weight alone paints its text elsewhere (ADR-0874), though it is charged alike.
        const at400 = (px: number): MeasuredFont => MeasuredFont.of(key, reading((_, weight) => (weight === 400 ? px : 7)));
        expect(at400(6).equals(at400(5))).toBe(false);
    });
});

describe('a grid\'s font', () => {
    it('ADR-0630 section 1: a part that is not one is refused by name', () => {
        expect(checkedGridFont(undefined)).toBeUndefined();
        expect(checkedGridFont({ sizePx: 13 })).toEqual({ sizePx: 13 });
        expect(() => checkedGridFont({ sizePx: 0 })).toThrow(/font\.sizePx is a finite, positive number/u);
        expect(() => checkedGridFont({ sizePx: '13px' })).toThrow(/font\.sizePx/u);
        expect(() => checkedGridFont({ family: ' ' })).toThrow(/font\.family is a CSS font-family list/u);
        expect(() => checkedGridFont({ family: 'Inter; color: red' })).toThrow(/font\.family/u);
        expect(() => checkedGridFont({ size: 13 })).toThrow(/takes sizePx and family, not size/u);
        expect(() => checkedGridFont(13)).toThrow(TypeError);
    });

    it('ADR-0630 section 4: a family list is matched by its names, unquoted and in lower case', () => {
        expect(familyNames('"Inter Var", Inter, system-ui')).toEqual(['inter var', 'inter', 'system-ui']);
    });

    it('ADR-0630 section 5: a size whose line does not fit its row or its header is refused; one that fits is the Grid Metrics\'', () => {
        expect(GridMetrics.resolve({ density: 'compact', rowHeightPx: 26, fontSizePx: 13, measuredFont: MeasuredFont.of(key, plain) }).fontSizePx).toBe(13);
        // A size the recorded widths were not taken at, with nothing measured for it, has no widths to judge by.
        expect(() => GridMetrics.resolve({ density: 'compact', rowHeightPx: 26, fontSizePx: 13 })).toThrow(/A font of 13px has no widths/u);
        expect(() => GridMetrics.resolve({ density: 'compact', rowHeightPx: 20, fontSizePx: 20 })).toThrow(/24px tall, taller than the row \(20px\)/u);
        expect(() => GridMetrics.resolve({ density: 'compact', rowHeightPx: 40, headerHeightPx: 20, fontSizePx: 18 })).toThrow(/header \(20px\)/u);
        // A grid given no font keeps the preset's size, and is refused nothing new.
        expect(GridMetrics.resolve({ density: 'compact', rowHeightPx: 14 }).fontSizePx).toBe(14);
    });

    it('ADR-0630 section 2: a measured font beats a Wrapper\'s widths, and explicit Cell Metrics beat it', () => {
        const measuredFont = MeasuredFont.of(key, plain);
        const resolved = GridMetrics.resolve({ density: 'compact', rowHeightPx: 26, fontSizePx: 13, measuredFont });
        expect(resolved.digitWidthPx).toBe(7);
        expect(() => GridMetrics.resolve({ density: 'compact', rowHeightPx: 26, fontSizePx: 12, measuredFont })).toThrow(/Internal/u);
    });
});

const doc = (): Document => document.implementation.createHTMLDocument('fonts');
/** A document whose faces have all loaded. */
const loaded = (): boolean => true;

describe('a document\'s font ledger', () => {
    it('ADR-0630 section 2: a Font Key is read once per document, and each document reads its own', () => {
        const one = doc();
        let reads = 0;
        const read = (): FontReading => { reads += 1; return plain; };
        const first = FontLedger.of(one).measured(key, read, loaded);
        expect(FontLedger.of(one).measured({ ...key }, read, loaded)).toBe(first);
        expect(reads).toBe(1);
        FontLedger.of(one).measured({ ...key, sizePx: 16 }, read, loaded);
        expect(reads).toBe(2);
        FontLedger.of(doc()).measured(key, read, loaded);
        expect(reads).toBe(3);
    });

    it('ADR-0630 section 4: a report is read once however many grids ask, and the font held stays where nothing moved', () => {
        const ledger = FontLedger.of(doc());
        let current = plain;
        let reads = 0;
        const read = (): FontReading => { reads += 1; return current; };
        const first = ledger.measured(key, read, loaded);
        const report = {};
        expect(ledger.measuredAfter(key, report, read, loaded)).toBe(first);
        expect(ledger.measuredAfter(key, report, read, loaded)).toBe(first);
        expect(reads).toBe(2);
        current = reading(() => 9);
        expect(ledger.measuredAfter(key, report, read, loaded)).toBe(first);
        const moved = ledger.measuredAfter(key, {}, read, loaded);
        expect(moved).not.toBe(first);
        expect(moved.cellMetrics(0).digitWidthPx).toBe(9);
        expect(ledger.measured(key, read, loaded)).toBe(moved);
    });

    it('ADR-0630 section 4: a font read while a face was still to load is read again by the next grid once it has, though no grid heard it load', () => {
        const ledger = FontLedger.of(doc());
        let current = plain;
        let settled = false;
        let reads = 0;
        const read = (): FontReading => { reads += 1; return current; };
        const fallback = ledger.measured(key, read, () => settled);
        // Still loading: the reading held is the fallback's, and asking again reads nothing.
        expect(ledger.measured(key, read, () => settled)).toBe(fallback);
        expect(reads).toBe(1);
        // The face loaded while no grid of this font stood: the next to ask reads it, once.
        current = reading(() => 9);
        settled = true;
        const face = ledger.measured(key, read, () => settled);
        expect([face.cellMetrics(0).digitWidthPx, reads]).toEqual([9, 2]);
        expect(ledger.measured(key, read, () => settled)).toBe(face);
        expect(reads).toBe(2);
    });
});
