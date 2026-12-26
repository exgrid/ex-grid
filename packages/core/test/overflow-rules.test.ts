// What the shared cases of the Overflow decision (tests/cases/columns/overflow.json) cannot say: a value read
// back at the width it asked for, a value the default faces paint wider than its digits, and a run of # past the
// lengths kept (ADR-0016, ADR-0027 P5).
import { describe, expect, it } from 'vitest';
import { AutoWidth } from '../src/columns/auto-width';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import { ColumnWidth, ColumnWidthSpec } from '../src/columns/column-width';
import { decideOverflow } from '../src/columns/overflow-rules';
import { GridMetrics } from '../src/grid-metrics';

// Digit 7px, padding 4px per side.
const uniform = new CellTextMetrics({ digitWidthPx: 7, cellHorizontalPaddingPx: 4 });

describe('the Overflow decision', () => {
    it('ADR-0016: an Auto column shows the value it grew for, and so does one fitted to its widest value', () => {
        const spec = new ColumnWidthSpec({ width: ColumnWidth.auto, minWidthPx: 40, maxWidthPx: 400 });
        const value = '1,234,567.89';
        const required = uniform.estimatePx(value);

        const grown = spec.resolveWidthPx(AutoWidth.of(spec).observe(required));
        expect(decideOverflow('number', value, grown, uniform)).toEqual({ isHashed: false, displayText: value });
        const fitted = spec.sizeToFit(required).fixedPx;
        expect(decideOverflow('number', value, fitted, uniform)).toEqual({ isHashed: false, displayText: value });
    });

    it('ADR-0016, principle 1: a time is #### where charging its letters as digits would have cut it', () => {
        const metrics = GridMetrics.resolve({ density: 'compact' }).cellMetrics;
        const time = '11:11 AM';
        // DejaVu Sans Bold at 14px paints it 74.2188px wide (tests/GlyphWidths/dejavu-sans.macos.json, weight 600).
        const paintedPx = 74.2188;
        const lettersAsDigits = metrics.for('text');
        expect(lettersAsDigits.textWidthPx(time)).toBeLessThan(paintedPx);
        expect(metrics.textWidthPx(time)).toBeGreaterThanOrEqual(paintedPx);

        expect(decideOverflow('date', time, lettersAsDigits.estimatePx(time), metrics).isHashed).toBe(true);
        expect(decideOverflow('date', time, metrics.estimatePx(time), metrics).isHashed).toBe(false);
    });

    it('ADR-0027 P5: a run of # past the lengths kept is made for its cell alone, and is as long as the cell needs', () => {
        const { isHashed, displayText } = decideOverflow('number', '9'.repeat(10_000), 35_000, uniform);

        // Half a digit each over the 34,992px of content.
        expect([isHashed, displayText.length, /^#+$/u.test(displayText)]).toEqual([true, 9_998, true]);
    });
});
