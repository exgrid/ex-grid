// Row heights (ADR-0870): the value a source hands, and the arithmetic over it held to the plain sum of every row's
// height, on results made at random from a seed.

import { describe, expect, it } from 'vitest';
import { defined, elementAt } from '../src/must';
import { PageGeometry } from '../src/viewport/page-geometry';
import { EvenRows, RowHeights } from '../src/viewport/row-heights';
import { ViewportGeometry } from '../src/viewport/viewport-geometry';

function random(seed: number): () => number {
    let state = seed;
    return () => {
        state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0;
        return ((state ^ (state >>> 13)) >>> 0) / 4_294_967_296;
    };
}

describe('RowHeights (ADR-0870)', () => {
    it('ADR-0870: names the rows of its runs, and no other', () => {
        const heights = RowHeights.of([{ row: 2, heightPx: 60 }, { row: 5, count: 2, heightPx: 30 }]);
        expect([0, 2, 3, 5, 6, 7, 1000].map(row => heights.heightOf(row))).toEqual([undefined, 60, undefined, 30, 30, undefined, undefined]);
        expect(heights.end).toBe(7);
        expect(heights.runs()).toEqual([{ row: 2, count: 1, heightPx: 60 }, { row: 5, count: 2, heightPx: 30 }]);
        expect(RowHeights.of([])).toBe(RowHeights.none);
    });

    it('ADR-0870: is the same value however it is made', () => {
        const runs = RowHeights.of([{ row: 0, count: 3, heightPx: 40 }, { row: 3, heightPx: 40 }, { row: 9, heightPx: 28.5 }]);
        const rows = RowHeights.ofRows(12, row => (row < 4 ? 40 : row === 9 ? 28.5 : undefined));
        expect(rows.equals(runs)).toBe(true);
        expect(rows.runs()).toEqual([{ row: 0, count: 4, heightPx: 40 }, { row: 9, count: 1, heightPx: 28.5 }]);
        expect(rows.equals(RowHeights.ofRows(12, row => (row < 4 ? 40 : undefined)))).toBe(false);
        expect(RowHeights.ofRows(50, () => undefined)).toBe(RowHeights.none);
    });

    it('ADR-0870: refuses by name a height that is none, a row that is none, and runs out of order', () => {
        expect(() => RowHeights.of([{ row: 0, heightPx: 0 }])).toThrow(/row 0 is at least 1px/u);
        expect(() => RowHeights.of([{ row: 0, heightPx: Number.NaN }])).toThrow(RangeError);
        expect(() => RowHeights.of([{ row: -1, heightPx: 20 }])).toThrow(RangeError);
        expect(() => RowHeights.of([{ row: 3, count: 2, heightPx: 20 }, { row: 4, heightPx: 20 }])).toThrow(/never overlap/u);
        expect(() => RowHeights.ofRows(3, () => -4)).toThrow(RangeError);
    });
});

describe('The arithmetic over them, against the sum of every height (ADR-0870)', () => {
    it.each([1, 2, 3, 4, 5, 6])('seed %i', seed => {
        const next = random(seed);
        const total = 40 + Math.floor(next() * 60);
        const base = elementAt([20, 24, 28.5], seed % 3);
        const own = Array.from({ length: total }, () => (next() < 0.4 ? 1 + (Math.floor(next() * 9000) / 64) : undefined));
        const tops = [0];
        for (const [row, height] of own.entries()) tops.push(elementAt(tops, row) + (height ?? base));
        const top = (row: number): number => elementAt(tops, row);
        const covering = (px: number): number => Math.max(0, tops.findLastIndex((from, row) => row < total && from <= px));
        const viewport = 150 + Math.floor(next() * 200);
        const geometry = new ViewportGeometry({ rowHeightPx: base, viewportHeightPx: viewport, totalRowCount: total, rowHeights: RowHeights.ofRows(total, row => own[row]) });
        const content = top(total);
        expect(geometry.contentHeightPx).toBe(content);
        for (let row = 0; row < total; row++) {
            expect(geometry.offsetPxOf(row)).toBe(top(row));
            expect(geometry.heightPxOf(row)).toBe(own[row] ?? base);
            expect([geometry.rowAt(top(row)), geometry.rowAt(top(row + 1) - 0.01)]).toEqual([row, row]);
        }
        for (let tried = 0; tried < 200; tried++) {
            const scroll = next() * Math.max(0, content - viewport);
            const slice = defined(geometry.sliceAt(scroll), 'the slice');
            expect([slice.start, slice.start + slice.count - 1]).toEqual([covering(scroll), covering(Math.min(scroll + viewport, content - 0.001))]);
            const row = Math.floor(next() * total);
            const shown = geometry.scrollTopToReveal(row, scroll);
            if (top(row + 1) - top(row) <= viewport) {
                // Whole in view, and moved no further than that takes.
                expect(top(row)).toBeGreaterThanOrEqual(shown - 1e-9);
                expect(top(row + 1)).toBeLessThanOrEqual(shown + viewport + 1e-9);
                expect(shown === scroll || Math.abs(shown - top(row)) < 1e-9 || Math.abs(shown - (top(row + 1) - viewport)) < 1e-9).toBe(true);
            }
            // The rows a page passes, and one more would not fit.
            const down = geometry.pageRowsFrom(row, 'down');
            if (down > 1) expect(top(row + down + 1) - top(row + 1)).toBeLessThanOrEqual(viewport);
            if (row + down + 2 <= total) expect(top(row + down + 2) - top(row + 1)).toBeGreaterThan(viewport);
            const up = geometry.pageRowsFrom(row, 'up');
            if (up > 1) expect(top(row) - top(row - up)).toBeLessThanOrEqual(viewport);
            if (row - up - 1 >= 0) expect(top(row) - top(row - up - 1)).toBeGreaterThan(viewport);
        }
    });

    it('ADR-0870 / ADR-0015: a page takes the heights of its own rows, named by position in the whole result', () => {
        const rowHeights = RowHeights.of([{ row: 3, heightPx: 80 }, { row: 12, heightPx: 50 }]);
        const page = new PageGeometry(10, { rowHeightPx: 20, viewportHeightPx: 60, totalRowCount: 10, rowHeights });
        expect(page.contentHeightPx).toBe(230);
        expect([page.offsetPxOf(12), page.offsetPxOf(13), page.heightPxOf(12), page.heightPxOf(13)]).toEqual([40, 90, 50, 20]);
        expect([page.rowAt(0), page.rowAt(41), page.rowAt(90)]).toEqual([10, 12, 13]);
        expect(page.rows.spanPx(12, 14)).toBe(70);
        expect(page.pageRowsFrom(10, 'down')).toBe(1);
    });
});

describe('Row Panels under the rows (ADR-0876)', () => {
    it.each([1, 2, 3, 4, 5, 6])('seed %i: a row\'s room is its cells\' height and its panel\'s, and only the first is its height', seed => {
        const next = random(seed * 7919);
        const total = 30 + Math.floor(next() * 60);
        const base = elementAt([20, 24, 28.5], seed % 3);
        const heights = (share: number): (number | undefined)[] => Array.from({ length: total }, () => (next() < share ? 1 + (Math.floor(next() * 9000) / 64) : undefined));
        const own = seed === 6 ? [] : heights(0.3);
        const panels = heights(0.25);
        const cells = (row: number): number => {
            const px = own[row];
            return px === undefined ? base : px;
        };
        const room = (row: number): number => {
            const px = panels[row];
            return px === undefined ? cells(row) : cells(row) + px;
        };
        const tops = [0];
        for (let row = 0; row < total; row++) tops.push(elementAt(tops, row) + room(row));
        const top = (row: number): number => elementAt(tops, row);
        const first = seed === 5 ? 7 : 0;
        const named = (of: readonly (number | undefined)[]): RowHeights => RowHeights.ofRows(first + total, row => (row < first ? 33 : of[row - first]));
        const geometry = new ViewportGeometry({
            rowHeightPx: base, viewportHeightPx: 200, totalRowCount: total, heightsFrom: first,
            rowHeights: own.length === 0 ? undefined : named(own), panelHeights: named(panels),
        });
        expect(geometry.contentHeightPx).toBe(top(total));
        for (let row = 0; row < total; row++) {
            expect([geometry.offsetPxOf(row), geometry.heightPxOf(row), geometry.roomPxOf(row)]).toEqual([top(row), cells(row), room(row)]);
            // A point in a panel is on the row it is open under.
            expect(geometry.rowAt(top(row + 1) - 0.01)).toBe(row);
            const from = Math.floor(next() * total);
            expect(geometry.rows.throughPx(from, row)).toBeCloseTo(top(row) + cells(row) - top(from), 9);
            expect(geometry.rows.spanPx(from, row)).toBe(top(row) - top(from));
            // Revealing a row reveals its cells, whatever stands under them.
            const scroll = next() * Math.max(0, top(total) - 200);
            const shown = geometry.scrollTopToReveal(row, scroll);
            if (cells(row) <= 200) {
                expect(top(row)).toBeGreaterThanOrEqual(shown - 1e-9);
                expect(top(row) + cells(row)).toBeLessThanOrEqual(shown + 200 + 1e-9);
            }
        }
    });

    it('ADR-0876: a grid with none open has the arithmetic of one that was told of none', () => {
        const none = new ViewportGeometry({ rowHeightPx: 24, viewportHeightPx: 240, totalRowCount: 100, panelHeights: RowHeights.none });
        expect(none.rows).toBeInstanceOf(EvenRows);
        expect(none.rows.throughPx(3, 5)).toBe(72);
    });
});
