// Layer 1 (ADR-0933): what a window of an axis is, and the range it is told as.
import { describe, expect, it } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartMetrics, ChartView } from '../src/metrics';
import { buildScene } from '../src/whole-scene';
import { rangeIn, runOf, sharesAt, windowIn, windowOn, zoomAxesOf, type Stretch, type ZoomAxes, type ZoomAxis } from '../src/zoom';

const metrics: ChartMetrics = { width: 800, height: 400, devicePixelRatio: 2, lineHeight: 18, padding: 8, panelGap: 14, textWidth: s => s.length * 7 };
// A value that may be null, which is there.
function there<T>(value: T | null | undefined, what: string): T {
    if (value === null || value === undefined) {
        throw new Error(`There is no ${what.replace(/^(the|a) /, '')}.`);
    }
    return value;
}

const axesOf = (options: ChartDefinitionOptions, view: ChartView = {}, seen: Stretch | null = null): ZoomAxes | null => {
    const definition = new ChartDefinition(options);
    return zoomAxesOf(definition, view, buildScene(definition, metrics, { view }), seen);
};
const along = (options: ChartDefinitionOptions, view: ChartView = {}, seen: Stretch | null = null): ZoomAxis => there(axesOf(options, view, seen), 'the axes').along;
const line = (xs: readonly number[], axis: ChartDefinitionOptions['axis'] = { values: 'numbers' }): ChartDefinitionOptions =>
    ({ axis, series: [{ id: 's', name: 'S', kind: 'level', points: xs.map(x => ({ x, y: x })) }] });
const scatter = (points: readonly (readonly [number, number])[], axis: ChartDefinitionOptions['axis'] = { values: 'numbers' }): ChartDefinitionOptions =>
    ({ axis, series: [{ id: 'o', name: 'O', kind: 'observation', points: points.map(([x, y]) => ({ x, y })) }] });
const bars = (labels: readonly string[]): ChartDefinitionOptions =>
    ({ axis: { values: 'labels', labels }, series: [{ id: 's', name: 'S', kind: 'amount', points: labels.map((_, x) => ({ x, y: x + 1 })) }] });
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const names = (count: number): string[] => upTo(count).map(i => `Desk ${String(i + 1)}`);
// The range `axis` shows after a step, from a range.
const after = (axis: ZoomAxis, from: number | undefined, to: number | undefined, step: (window: Stretch) => Stretch): Stretch | null => axis.rangeOf(step(axis.windowOf(from, to)));

describe('a line (ADR-0933)', () => {
    it('ADR-0933, CH-68: is zoomed about a place, which stays where it is, and its ends stand on positions', () => {
        const axis = along(line(upTo(101)));
        const window = axis.zoomed(axis.whole, 0.25, 0.5);
        expect(window).toEqual({ from: 12.5, to: 62.5 });
        expect(axis.at(window, 0.25)).toBe(25);
        expect(axis.rangeOf(window)).toEqual({ from: 13, to: 63 });
    });

    it('ADR-0933, CH-68: goes as far by ten small steps as by one large one', () => {
        const axis = along(line(upTo(101)));
        let window = axis.whole;
        for (let i = 0; i < 10; i++) {
            window = axis.zoomed(window, 0.5, 0.5 ** 0.1);
        }
        expect(axis.rangeOf(window)).toEqual(axis.rangeOf(axis.zoomed(axis.whole, 0.5, 0.5)));
        expect(axis.rangeOf(window)).toEqual({ from: 25, to: 75 });
    });

    it('ADR-0933, CH-68: narrows to two positions and no further, those on either side of what is pointed at', () => {
        const axis = along(line([0, 1, 2, 30, 31, 32]));
        expect(after(axis, 0, 32, w => axis.placed(16, 0.5, w.to * 1e-6))).toEqual({ from: 2, to: 30 });
        // From there it widens at once: the window is what is shown.
        expect(axis.settled(axis.placed(16, 0.5, 0))).toEqual({ from: 2, to: 30 });
        expect(after(axis, 1, 2, w => axis.zoomed(w, 0, 0.5))).toEqual({ from: 1, to: 2 });
    });

    it('ADR-0933, CH-68: a small step in is not undone, whatever the ends it is rounded to', () => {
        const axis = along(line(upTo(11)));
        let window = axis.whole;
        for (let i = 0; i < 40; i++) {
            window = axis.settled(axis.zoomed(window, 0.5, 0.97));
        }
        expect(there(axis.rangeOf(window), 'a range')).toEqual({ from: 4, to: 6 });
    });

    it('ADR-0933, CH-68: moves by a share of its width, and never past what there is', () => {
        const axis = along(line(upTo(101)));
        expect(after(axis, 40, 60, w => axis.moved(w, 0.5))).toEqual({ from: 50, to: 70 });
        expect(after(axis, 40, 60, w => axis.moved(w, -9))).toEqual({ from: 0, to: 20 });
        expect(after(axis, 40, 60, w => axis.moved(w, 9))).toEqual({ from: 80, to: 100 });
        expect(axis.moved(axis.whole, 1)).toEqual(axis.whole);
    });

    it('ADR-0933, CH-68: zoomed out to everything, it has no range', () => {
        const axis = along(line(upTo(101)));
        expect(after(axis, 40, 60, w => axis.zoomed(w, 0.5, 100))).toBeNull();
        // Everything but what is less than half a step away is everything.
        expect(axis.rangeOf({ from: 0.4, to: 99.7 })).toBeNull();
    });

    it('ADR-0933, CH-68: of a logarithmic axis, is even in its logarithm', () => {
        const axis = along(line([1, 10, 100, 1000, 10_000]), { scale: 'logarithmic' });
        expect(after(axis, undefined, undefined, w => axis.zoomed(w, 0.5, 0.5))).toEqual({ from: 10, to: 1000 });
    });

    it('ADR-0933, CH-68: with two positions, or one, it has nothing to zoom', () => {
        expect(axesOf(line([1, 2]))).toBeNull();
        expect(axesOf(line([1]))).toBeNull();
        expect(axesOf({ axis: { values: 'labels', labels: ['A'] }, series: [{ id: 's', name: 'S', kind: 'amount', points: [{ x: 0, y: 1 }] }] })).toBeNull();
    });
});

describe('what takes room (ADR-0933)', () => {
    it('ADR-0933, CH-68: names are whole, down to one', () => {
        const axis = along(bars(names(10)));
        expect(axis.isOfCells).toBe(true);
        expect(after(axis, undefined, undefined, w => axis.zoomed(w, 0, 0.5))).toEqual({ from: 0, to: 4 });
        expect(after(axis, undefined, undefined, w => axis.zoomed(w, 0.55, 1e-6))).toEqual({ from: 5, to: 5 });
        expect(after(axis, 5, 5, w => axis.zoomed(w, 0.5, 3))).toEqual({ from: 4, to: 6 });
    });

    it('ADR-0933, CH-68: as many names are shown as it is moved, whatever its window was cut to', () => {
        const axis = along(bars(names(20)));
        const window = axis.zoomed(axis.whole, 0.3, 0.17);
        const widths = upTo(30).map(i => {
            const range = there(axis.rangeOf(axis.moved(window, i / 7)), 'a range');
            return range.to - range.from;
        });
        expect(new Set(widths).size).toBe(1);
    });

    it('ADR-0933, CH-68: a bin is whole, and one that only touches the range is not in it', () => {
        const options: ChartDefinitionOptions = {
            axis: { values: 'numbers', binWidth: 10 }, series: [{ id: 's', name: 'S', kind: 'amount', points: [5, 15, 25, 35, 45].map(x => ({ x, y: 1 })) }],
        };
        const axis = along(options);
        expect(after(axis, 10, 40, w => w)).toEqual({ from: 10, to: 40 });
        expect(after(axis, 10, 40, w => axis.moved(w, 1 / 3))).toEqual({ from: 20, to: 50 });
        expect(after(axis, 10, 40, w => axis.zoomed(w, 0.5, 5))).toBeNull();
    });

    it('ADR-0933, CH-68: a column of a heat map is whole, and the days nobody traded are no room', () => {
        const heat = along({
            axis: { values: 'numbers' }, heatMap: {}, series: ['a', 'b'].map(id => ({ id, name: id, kind: 'level', points: upTo(12).map(x => ({ x, y: x })) })),
        });
        expect(after(heat, undefined, undefined, w => heat.zoomed(w, 0, 0.25))).toEqual({ from: 0, to: 2 });
        const monday = datePosition('2026-12-07');
        const traded = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map(d => monday + d);
        const packed = along({
            axis: { values: 'dates', packed: true },
            series: [{ id: 's', name: 'S', kind: 'priceRange', bars: traded.map(x => ({ x, open: 1, high: 3, low: 1, close: 2 })) }],
        });
        expect(after(packed, monday + 3, monday + 7, w => packed.moved(w, 1 / 3))).toEqual({ from: monday + 4, to: monday + 8 });
    });
});

describe('what stands on no position (ADR-0933)', () => {
    it('ADR-0933, CH-68: a scatter in one panel is zoomed on both axes, its ends rounded to a thousandth of what is shown', () => {
        const axes = there(axesOf(scatter([[0, 0], [100, 50], [33, 20]])), 'the axes');
        const up = there(axes.up, 'the axis up');
        expect(axes.along.rangeOf(axes.along.zoomed(axes.along.whole, 1 / 3, 1 / 7))).toEqual({ from: 28.57, to: 42.86 });
        const range = there(rangeIn(axes, { along: axes.along.zoomed(axes.along.whole, 0.5, 0.5), up: up.zoomed(up.whole, 0.5, 0.5) }, null), 'a range');
        expect(Object.keys(range)).toEqual(['from', 'to', 'yFrom', 'yTo']);
        expect(rangeIn(axes, { along: axes.along.whole, up: up.whole }, range)).toBeNull();
    });

    it('ADR-0933, CH-68: an end at a date is a day', () => {
        const [a, b] = [datePosition('2026-01-01'), datePosition('2026-12-31')];
        const axis = along(scatter([[a, 1], [b, 2]], { values: 'dates' }));
        expect(after(axis, undefined, undefined, w => axis.zoomed(w, 0.4, 0.3))).toEqual({ from: datePosition('2026-04-13'), to: datePosition('2026-07-31') });
    });

    it('ADR-0933, CH-68: a chart that holds its range alone goes out as far as it was seen to reach', () => {
        // Read through a Chart Source for 40 to 60, of what reached from 0 to 100.
        const axis = along(line(upTo(21).map(i => 40 + i)), {}, { from: 0, to: 100 });
        expect(axis.beyond).toEqual({ from: 0, to: 100 });
        expect(after(axis, 40, 60, w => axis.zoomed(w, 0.5, 2))).toEqual({ from: 30, to: 70 });
        expect(after(axis, 40, 60, w => axis.moved(w, 0.5))).toEqual({ from: 50, to: 70 });
        expect(after(axis, 40, 60, w => axis.zoomed(w, 0.5, 9))).toBeNull();
        expect(along(line(upTo(101)), {}, { from: 0, to: 100 }).beyond).toBeNull();
    });

    it('ADR-0933, CH-68: circles have no axis', () => {
        expect(axesOf({ ...bars(names(4)), series: names(4).map((name, i) => ({ id: name, name, kind: 'amount', stack: 'all', share: true, points: [{ x: 0, y: i + 1 }] })), axis: { values: 'labels', labels: ['All'] }, round: 'pie' })).toBeNull();
    });
});

describe('a chart as drawn (ADR-0933)', () => {
    it('ADR-0933, CH-68: a pixel is a share of what is shown, within the room bars leave, and to the edge of a name\'s own', () => {
        for (const options of [line(upTo(11)), bars(names(11)), { ...line(upTo(11)), series: [{ id: 's', name: 'S', kind: 'amount' as const, points: upTo(11).map(x => ({ x, y: x })) }] }]) {
            const definition = new ChartDefinition(options);
            const scene = buildScene(definition, metrics);
            const axes = there(zoomAxesOf(definition, {}, scene, null), 'the axes');
            for (const [i, [, x]] of scene.positions.entries()) {
                const at = axes.along.at(axes.along.whole, sharesAt(axes, scene, { x, y: 100 }).along);
                expect(at).toBeCloseTo(axes.along.isOfCells ? i + 0.5 : i, 9);
            }
            expect(sharesAt(axes, scene, { x: -50, y: 0 }).along).toBe(0);
            expect(sharesAt(axes, scene, { x: 5000, y: 0 }).along).toBe(1);
        }
    });

    it('ADR-0933, CH-68: numbers that rise up a chart rise in its shares, and it runs against its pixels', () => {
        const definition = new ChartDefinition({ axis: { values: 'numbers', down: true }, series: [{ id: 's', name: 'S', kind: 'level', points: upTo(11).map(x => ({ x, y: x })) }] });
        const scene = buildScene(definition, metrics);
        const axes = there(zoomAxesOf(definition, {}, scene, null), 'the axes');
        for (const [i, [x, y]] of scene.positions.entries()) {
            expect(sharesAt(axes, scene, { x: 100, y }).along, String(i)).toBeCloseTo(x / 10, 9);
        }
        expect(runOf(axes, scene).way).toBe(-1);
    });

    it('ADR-0933, CH-68: an axis up nobody narrowed is stretched from what fits the positions shown', () => {
        const definition = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'o', name: 'O', kind: 'observation', points: upTo(101).map(x => ({ x, y: x * x })) }] });
        const axes = there(zoomAxesOf(definition, {}, buildScene(definition, metrics), null), 'the axes');
        const range = { from: 0, to: 10 };
        const scene = buildScene(definition, metrics, { view: range });
        const left = there(scene.panels[0]?.left, 'the left axis');
        expect(left.max).toBeLessThan(500);
        expect(windowIn(axes, range, scene).up).toEqual({ from: left.min, to: left.max });
    });
});

describe('the ends of a window, one at a time (ADR-0934)', () => {
    it('ADR-0934: an end goes where it is brought, no nearer to the other than two positions or one name, and no further than the data', () => {
        const axis = along(line(upTo(101)));
        const window = axis.windowOf(20, 40);
        expect(axis.rangeOf(axis.stretched(window, 'to', 71.4))).toEqual({ from: 20, to: 71 });
        expect(axis.rangeOf(axis.stretched(window, 'from', 90))).toEqual({ from: 39, to: 40 });
        expect(axis.rangeOf(axis.stretched(window, 'to', -3))).toEqual({ from: 20, to: 21 });
        expect(axis.rangeOf(axis.stretched(window, 'to', 400))).toEqual({ from: 20, to: 100 });
        const desks = along(bars(names(20)));
        expect(desks.rangeOf(desks.stretched(desks.windowOf(4, 8), 'from', 19))).toEqual({ from: 8, to: 8 });
    });

    it('ADR-0934: of positions unevenly apart an end takes the nearest, and keeps the other where it is', () => {
        const axis = along(line([0, 1, 2, 30, 31, 60]));
        expect(axis.rangeOf(axis.stretched(axis.windowOf(0, 31), 'from', 30.9))).toEqual({ from: 30, to: 31 });
        expect(axis.rangeOf(axis.stretched(axis.windowOf(2, 60), 'to', 2.5))).toEqual({ from: 2, to: 30 });
        expect(axis.shown({ from: 3, to: 58 })).toEqual({ from: 2, to: 60 });
    });

    it('ADR-0934: an end is stepped by positions, up to where it meets the other', () => {
        const axis = along(line([0, 1, 2, 30, 31, 60]));
        const window = axis.windowOf(1, 31);
        expect(axis.rangeOf(axis.stepped(window, 'from', 1))).toEqual({ from: 2, to: 31 });
        expect(axis.rangeOf(axis.stepped(window, 'from', 9))).toEqual({ from: 30, to: 31 });
        expect(axis.rangeOf(axis.stepped(window, 'to', -9))).toEqual({ from: 1, to: 2 });
        expect(axis.rangeOf(axis.stepped(window, 'to', 1))).toEqual({ from: 1, to: 60 });
        expect(axis.steps).toBe(6);
        const desks = along(bars(names(20)));
        expect(desks.rangeOf(desks.stepped(desks.windowOf(4, 8), 'to', -9))).toEqual({ from: 4, to: 4 });
        expect(desks.rangeOf(desks.stepped(desks.windowOf(4, 8), 'to', 2))).toEqual({ from: 4, to: 10 });
    });

    it('ADR-0934: where no positions are to be counted a step is a hundredth of the whole', () => {
        const axis = along(scatter([[0, 1], [50, 2], [200, 3]]));
        expect(axis.steps).toBe(100);
        expect(axis.rangeOf(axis.stepped(axis.windowOf(20, 40), 'to', 3))).toEqual({ from: 20, to: 46 });
        // Of a chart that holds a part, past what it holds.
        const part = along(line([20, 30, 40]), {}, { from: 0, to: 100 });
        expect(part.rangeOf(part.stepped(part.windowOf(20, 40), 'from', 1))).toEqual({ from: 30, to: 40 });
        expect(part.rangeOf(part.stepped(part.windowOf(20, 40), 'to', 1))).toEqual({ from: 20, to: 41 });
        expect(part.rangeOf(part.stepped(part.windowOf(20, 40), 'from', -5))).toEqual({ from: 15, to: 40 });
    });

    it('ADR-0934: says what its ends are where everything is shown too', () => {
        expect(along(line([3, 4, 9])).valuesOf(along(line([3, 4, 9])).whole)).toEqual({ from: 3, to: 9 });
        const desks = along(bars(names(5)));
        expect([desks.valuesOf(desks.whole), desks.valuesOf(desks.windowOf(1, 2))]).toEqual([{ from: 0, to: 4 }, { from: 1, to: 2 }]);
    });
});

const cells = (xs: readonly number[]): ChartDefinitionOptions => ({ ...line(xs), heatMap: {} });
const bins = (xs: readonly number[]): ChartDefinitionOptions =>
    ({ axis: { values: 'numbers', binWidth: 1 }, series: [{ id: 's', name: 'S', kind: 'amount', points: xs.map(x => ({ x, y: 1 })) }] });

describe('an axis that goes on (ADR-0938)', () => {
    it('ADR-0938: a window on names, bins and columns stands while more come after them, or the first go', () => {
        for (const of of [cells, bins]) {
            const axis = along(of([1.5, 2.5, 3.5, 4.5]));
            expect([along(of([1.5, 2.5, 3.5, 4.5, 5.5])), along(of([2.5, 3.5, 4.5])), along(of([1.5, 2.5, 3.5]))].map(other => axis.isLike(other))).toEqual([true, true, false]);
        }
        const three = along(bars(names(3)));
        expect([along(bars(names(4))), along(bars(names(2))), along(line([0, 1, 2]))].map(other => three.isLike(other))).toEqual([true, false, false]);
        // A column whose neighbours come nearer is another width.
        expect(along(cells([1, 2, 3])).isLike(along(cells([1, 2, 3, 3.5])))).toBe(false);
    });

    it('ADR-0933: a window on an axis of numbers is none on one of their logarithms', () => {
        const logarithmic: ChartDefinitionOptions['axis'] = { values: 'numbers', scale: 'logarithmic' };
        const [even, log] = [along(line([1, 10, 100])), along(line([1, 10, 100], logarithmic))];
        expect([even.isLike(log), log.isLike(even), log.isLike(along(line([1, 10, 100, 1000], logarithmic)))]).toEqual([false, false, true]);
    });

    it('ADR-0938: an end the range leaves to the data follows it, and one that stands stays', () => {
        const [before, now] = [axesOf(line(upTo(101))), axesOf(line(upTo(111)))].map(a => there(a, 'the axes'));
        const [came, axes] = [there(before, 'the axes before'), there(now, 'the axes now')];
        const window = { along: { from: 0.4, to: 99.7 }, up: null };
        const on = (range: { from?: number; to?: number } | null): Stretch => {
            const { from, to } = windowOn(axes, { axes: came, window }, range).along;
            return { from: Number(from.toFixed(9)), to: Number(to.toFixed(9)) };
        };
        expect([on(null), on({ from: 0 }), on({ from: 0, to: 100 })]).toEqual([{ from: 0.4, to: 109.7 }, { from: 0.4, to: 109.7 }, { from: 0.4, to: 99.7 }]);
    });
});
