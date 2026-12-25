// Layer 1 (ADR-0938): how a chart is known to come of another by its updates, and which of its points came or changed. Where an update's points go in is
// shared with the C# engine (tests/cases/chart/updates.json).
import { describe, expect, it } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartPoint, ChartUpdate } from '../src/model';
import { defined } from '../src/must';
import { updatedPoints } from '../src/updates';

const line = (points: readonly ChartPoint[], more: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'level', points }, { id: 'b', name: 'B', kind: 'level', points: [{ x: 0, y: 5 }] }], ...more,
});
const start = line([{ x: 0, y: 1 }, { x: 1, y: 2 }]);
const tick = (x: number, y: number | null, more: ChartUpdate = {}): ChartUpdate => ({ points: { a: [{ x, y }] }, ...more });
// What came or changed from one to the other, as [index, what stood there].
const changed = (before: ChartDefinition, after: ChartDefinition): Record<string, unknown> => Object.fromEntries(
    [...updatedPoints(before.series, after.series, defined(after.updatesSince(before), 'the updates between them'))].map(([id, points]) => [id, [...points]]));

describe('how a chart came of another (ADR-0938)', () => {
    it('ADR-0938: an updated chart is known by what it was made from, however many updates back', () => {
        const one = start.updated(tick(2, 3));
        const two = one.updated(tick(3, 4));
        expect([one.updatesSince(start)?.length, two.updatesSince(one)?.length, two.updatesSince(start)?.length]).toEqual([1, 1, 2]);
        expect([start.updatesSince(start), one.updatesSince(two), line([{ x: 0, y: 1 }]).updatesSince(start)]).toEqual([undefined, undefined, undefined]);
    });

    it('ADR-0938: two updates of one chart are of each other\'s making in neither way', () => {
        const [one, other] = [start.updated(tick(2, 3)), start.updated(tick(2, 4))];
        expect([one.updatesSince(start)?.length, other.updatesSince(start)?.length, one.updatesSince(other), other.updatesSince(one)]).toEqual([1, 1, undefined, undefined]);
    });

    it('ADR-0938: a stream forgets where it began, and never what it lately was', () => {
        const all = [start];
        for (let i = 0; i < 1200; i++) {
            all.push(defined(all.at(-1), 'the last').updated(tick(2 + i, i)));
        }
        const last = defined(all.at(-1), 'the last');
        const known = all.map(d => last.updatesSince(d)?.length);
        expect(known.slice(-257, -1)).toEqual(Array.from({ length: 256 }, (_, i) => 256 - i));
        expect([known[0], known[400]]).toEqual([undefined, undefined]);
    });

    it('ADR-0938: what the Consumer does with its lists afterwards changes neither the chart nor what is known of it', () => {
        const points = [{ x: 2, y: 3 }];
        const next = start.updated({ points: { a: points } });
        points.push({ x: 3, y: 4 });
        defined(points[0], 'the first').y = 9;
        expect(next.series[0]?.points).toHaveLength(3);
        expect(changed(start, next)).toEqual({ a: [[2, undefined]] });
        expect(next.series[0]?.points[2]?.y).toBe(3);
    });
});

describe('what an update brought or changed (ADR-0938)', () => {
    it('ADR-0938: a point that came has nothing in its place, a changed one says what stood there, and one sent again as it was is neither', () => {
        expect(changed(start, start.updated(tick(2, 3)))).toEqual({ a: [[2, undefined]] });
        expect(changed(start, start.updated(tick(1, 2.5)))).toEqual({ a: [[1, 2]] });
        expect(changed(start, start.updated(tick(1, 2)))).toEqual({});
        expect(changed(start, start.updated(tick(1, null)))).toEqual({ a: [[1, 2]] });
    });

    it('ADR-0938: a gap that was filled says there was one, and a gap that came is nothing to see', () => {
        const gap = start.updated(tick(2, null));
        expect(changed(start, gap)).toEqual({});
        expect(changed(gap, gap.updated(tick(2, 3)))).toEqual({ a: [[2, null]] });
    });

    it('ADR-0938: several updates drawn at once are one, from what was drawn to what is', () => {
        const last = start.updated(tick(1, 2.5)).updated(tick(1, 3)).updated(tick(2, 4)).updated(tick(2, 5, { from: 1 }));
        expect(changed(start, last)).toEqual({ a: [[0, 2], [1, undefined]] });
    });

    it('ADR-0938: a candle changed where any of its prices or its volume did', () => {
        const candles = new ChartDefinition({ axis: { values: 'dates' }, series: [{ id: 'i', name: 'I', kind: 'priceRange', bars: [{ x: 1, open: 10, high: 12, low: 9, close: 11, volume: 5 }] }] });
        const sent = (high: number, volume: number): ChartDefinition => candles.updated({ bars: { i: [{ x: 1, open: 10, high, low: 9, close: 11, volume }] } });
        expect([changed(candles, sent(13, 5)), changed(candles, sent(12, 6)), changed(candles, sent(12, 5))]).toEqual([{ i: [[0, 11]] }, { i: [[0, 11]] }, {}]);
    });

    it('ADR-0938: an Observation\'s are the ones added, less those let go of', () => {
        const trades = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 't', name: 'T', kind: 'observation', points: [{ x: 3, y: 1 }, { x: 5, y: 1 }] }] });
        const last = trades.updated({ points: { t: [{ x: 1, y: 2 }, { x: 5, y: 1 }] } }).updated({ points: { t: [{ x: 6, y: 1 }] }, from: 4 });
        expect(last.series[0]?.points.map(p => p.x)).toEqual([5, 5, 6]);
        expect(changed(trades, last)).toEqual({ t: [[1, undefined], [2, undefined]] });
    });

    it('ADR-0938: a series may be named as every object has a member', () => {
        const odd = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'constructor', name: 'C', kind: 'level', points: [] }, { id: 'a', name: 'A', kind: 'level', points: [] }] });
        const next = odd.updated(tick(1, 1));
        expect([next.series[0]?.points, changed(odd, next)]).toEqual([[], { a: [[0, undefined]] }]);
    });
});
