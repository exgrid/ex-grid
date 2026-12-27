// @vitest-environment happy-dom
// ADR-0963: a chart on its way from the values it had to those it has. Whether every frame is a chart of values between the two on the scales of the one it goes to, whatever
// the chart, and in a DOM emulation with a clock the test holds what is written, when it is over, and who never sees it.
import { densityText } from '@ex-grid/core';
import { afterEach, beforeEach, describe, expect, it, vi, beforeAll } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import { drawingParts, type DrawingPart } from '../src/dom/chart-drawing';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { isMark, partsBetween, partsUncovered } from '../src/dom/chart-motion';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartView } from '../src/metrics';
import type { ChartSeriesOptions } from '../src/model';
import { passage, type ChartMotion } from '../src/motion';
import { defined, elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { yOf, type ChartScene } from '../src/scene';
import { buildScene } from '../src/whole-scene';
import { ownDrawingOf, takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const measured = densityText('standard');
const lineHeight = Math.ceil(measured.fontSizePx * 1.4);

// Laid out as the element lays it out, at its default density.
function sceneOf(definition: ChartDefinition, { width = 700, height = 360, view = {}, towards }: {
    readonly width?: number; readonly height?: number; readonly view?: ChartView; readonly towards?: { readonly definition: ChartDefinition; readonly scene: ChartScene };
} = {}): ChartScene {
    const font = measured.fontSizePx;
    return buildScene(definition, {
        width, height, devicePixelRatio: 2, lineHeight, padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: s => measured.textWidthPx(s),
    }, { view, ...(towards === undefined ? {} : { towards }) });
}

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

const names = ['Rates', 'Credit', 'Equities', 'FX', 'Commodities'];
const day = (i: number): number => datePosition('2026-01-05') + i;

type Made = (value: () => number) => ChartDefinitionOptions;

const amounts = (value: () => number, count: number, more: Partial<ChartSeriesOptions> = {}): readonly ChartSeriesOptions[] => Array.from({ length: count }, (_, s) => (
    { id: `s${String(s)}`, name: `S${String(s)}`, kind: 'amount', points: names.map((_n, x) => ({ x, y: value() })), ...more }));
const levels = (value: () => number, count: number, more: Partial<ChartSeriesOptions> = {}): readonly ChartSeriesOptions[] => Array.from({ length: count }, (_, s) => (
    { id: `s${String(s)}`, name: `S${String(s)}`, kind: 'level', points: Array.from({ length: 60 }, (_p, x) => ({ x: day(x), y: x % 17 === 9 ? null : value() })), ...more }));
const above = (value: () => number) => (): number => Math.abs(value()) + 0.01;
const labels = { values: 'labels', labels: names } as const;

// A chart of every kind that moves, on every kind of scale one stands on.
const charts: Readonly<Record<string, { readonly make: Made; readonly view?: ChartView }>> = {
    'bars side by side': { make: value => ({ axis: labels, series: amounts(value, 2) }) },
    'bars that lie': { make: value => ({ axis: { ...labels, down: true }, series: amounts(value, 2, { pointLabels: { at: ['all'] } }) }) },
    'a Stack with its totals': { make: value => ({ axis: labels, series: amounts(value, 3, { stack: 'all' }), stackLabels: { at: ['all'] } }) },
    'shares of a Stack': { make: value => ({ axis: labels, series: amounts(above(value), 3, { stack: 'all', share: true }) }) },
    'bars against a target': { make: value => ({ axis: labels, series: amounts(value, 1).map(s => ({ ...s, target: { name: 'Limit', values: names.map((_n, x) => ({ x, value: value() })) } })) }) },
    'bars back to back': { make: value => ({ axis: { ...labels, down: true }, series: amounts(above(value), 2).map((s, i) => ({ ...s, mirrored: i === 0 })) }) },
    'bins': { make: value => ({ axis: { values: 'numbers', binWidth: 10 }, series: [{ id: 'n', name: 'Count', kind: 'amount', points: [5, 15, 25, 35].map(x => ({ x, y: above(value)() })) }] }) },
    'a walk': { make: value => ({ axis: labels, series: [{ id: 'w', name: 'P&L', kind: 'change', points: names.map((_n, x) => (x === 0 ? { x, y: value(), part: 'total' } : x === 4 ? { x, y: null, part: 'sum' } : { x, y: value() })) }] }) },
    'lines with gaps': { make: value => ({ axis: { values: 'dates' }, series: levels(value, 3, { pointLabels: { at: ['last'], text: ['series', 'value'] } }) }) },
    'lines on two axes and a limit': { make: value => ({ axis: { values: 'dates' }, series: levels(value, 2).map((s, i) => ({ ...s, axis: i === 0 ? 'left' : 'right' })), referenceLines: [{ name: 'Limit', at: 40 }] }) },
    'lines on a logarithmic scale': { make: value => ({ axis: { values: 'dates' }, series: levels(above(value), 2) }), view: { yScale: 'logarithmic' } },
    'lines over a break': { make: value => ({ axis: { values: 'dates' }, axisBreaks: [{}], series: levels(value, 1) }) },
    'stacked areas': { make: value => ({ axis: { values: 'dates' }, series: levels(above(value), 3, { stack: 'all' }).map(s => ({ ...s, points: defined(s.points, 'points').map(p => ({ ...p, y: p.y === null ? 1 : p.y })) })) }) },
    'a band': { make: value => ({ axis: { values: 'dates' }, series: levels(value, 1).map(s => ({ ...s, interval: { meaning: '95% CI', style: 'band', bounds: defined(s.points, 'points').map(p => ({ x: p.x, lower: p.y === null ? null : Number(p.y) - 3, upper: p.y === null ? null : Number(p.y) + 4 })) } })) }) },
    'steps': { make: value => ({ axis: { values: 'dates' }, series: levels(value, 1, { kind: 'rateOverInterval' }) }) },
    'candles and their volumes': {
        make: value => ({
            axis: { values: 'dates' }, series: [{
                id: 'p', name: 'Price', kind: 'priceRange', bars: Array.from({ length: 40 }, (_, i) => {
                    const [open, close] = [100 + value(), 100 + value()];
                    return { x: day(i), open, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, close, volume: above(value)() };
                }),
            }],
        }),
    },
    'spans': { make: value => ({ axis: labels, series: [{ id: 'r', name: 'Range', kind: 'span', spans: names.map((_n, x) => { const from = value(); return { x, from, to: from + above(value)() }; }) }] }) },
    'a dumbbell': { make: value => ({ axis: { ...labels, down: true }, series: [{ id: 'r', name: 'Range', kind: 'span', ends: { from: '2025', to: '2026' }, spans: names.map((_n, x) => ({ x, from: value(), to: value() })) }] }) },
    'donuts': { make: value => ({ axis: { values: 'labels', labels: ['USD', 'EUR'] }, round: 'donut', series: [0, 1, 2].map(s => ({ id: `s${String(s)}`, name: `S${String(s)}`, kind: 'amount', stack: 'all', share: true, points: [0, 1].map(x => ({ x, y: above(value)() })), pointLabels: { at: ['all'] } })) }) },
    'dials': { make: value => ({ axis: labels, gauge: { as: 'dials' }, series: amounts(above(value), 1) }) },
    'rings against a target': { make: value => ({ axis: labels, gauge: { as: 'rings' }, series: amounts(above(value), 1).map(s => ({ ...s, target: { name: 'Limit', values: names.map((_n, x) => ({ x, value: 50 })) } })) }) },
    'shapes around a middle': { make: value => ({ axis: labels, polar: { fill: true }, series: levels(value, 2).map(s => ({ ...s, points: names.map((_n, x) => ({ x, y: value() })) })) }) },
    'bars around a middle': { make: value => ({ axis: labels, polar: {}, series: amounts(above(value), 2, { stack: 'all' }) }) },
    'a funnel': { make: value => ({ axis: { ...labels, down: true }, stages: { as: 'funnel' }, series: [{ id: 'f', name: 'Orders', kind: 'stage', points: names.map((_n, x) => ({ x, y: above(value)() })) }] }) },
    'a funnel that lies': { make: value => ({ axis: labels, stages: { as: 'funnel' }, series: [{ id: 'f', name: 'Orders', kind: 'stage', points: names.map((_n, x) => ({ x, y: above(value)() })) }] }) },
};

// A chart and what became of it, its values up to a thousand times as large or as small.
function pairOf(make: Made, seed: number): readonly [from: ChartDefinition, to: ChartDefinition] {
    const next = numbers(seed);
    const values = (scale: number) => (): number => Math.round((next() - 0.3) * scale * 1000) / 1000;
    const [one, other] = seed % 2 === 0 ? [10, 10 ** (seed % 5)] : [10 ** (seed % 5), 10];
    return [new ChartDefinition(make(values(one))), new ChartDefinition(make(values(other)))];
}

const seeds = Array.from({ length: 24 }, (_, i) => i + 1);
const marksOf = (parts: readonly DrawingPart[]): readonly DrawingPart[] => parts.filter(isMark);

// The numbers a path's data stands at, down or across.
const placesIn = (markup: string): readonly number[] => [...markup.matchAll(/ d="([^"]*)"/g)].flatMap(([, d = '']) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(([digits]) => Number(digits)));

describe.each(Object.entries(charts))('%s', (_name, { make, view = {} }) => {
    it('ADR-0963: is drawn in the room and on the scales of the chart it goes to at every share of the way, and is that chart at its end', () => {
        for (const seed of seeds) {
            const [from, to] = pairOf(make, seed);
            const size = { width: 420 + (seed * 97) % 600, height: 280 + (seed * 61) % 260, view };
            const scene = sceneOf(to, size);
            const way = present(passage(from, to, view.yScale === 'logarithmic'), 'the way');
            for (const share of [0, 0.03, 0.5, 0.97, 1]) {
                const between = sceneOf(way(share), { ...size, towards: { definition: to, scene } });
                expect(between.panels.map(p => p.plot)).toEqual(scene.panels.map(p => p.plot));
                expect(between.panels.map(p => [p.left, p.right])).toEqual(scene.panels.map(p => [p.left, p.right]));
                expect(between.circles.map(c => [c.x, c.y, c.radius, c.hole])).toEqual(scene.circles.map(c => [c.x, c.y, c.radius, c.hole]));
                const [own, last] = [between, scene].map(s => drawingParts(s, lineHeight, ownDrawingOf(to)));
                const isOnAxes = scene.panels.some(p => p.left !== null);
                const [clip, ...shown] = [...(isOnAxes ? [] : [null]), ...partsBetween(defined(last, 'the parts of the chart'), defined(own, 'the parts between'), scene, 'own', lineHeight / 2)];
                expect(shown.map(p => p?.key)).toEqual(last?.map(p => p.key));
                // A mark on axes is cut where they end, and one that is not is within the chart however far off its scale the old value was.
                const marks = marksOf(shown.filter(p => p !== null)).filter(p => p.markup !== '');
                expect(marks.every(p => p.markup.startsWith('<g clip-path="url(#own)">'))).toBe(isOnAxes);
                expect(clip === null).toBe(!isOnAxes);
                expect(marks.flatMap(p => placesIn(p.markup)).every(place => Number.isFinite(place) && (isOnAxes || Math.abs(place) <= Math.max(size.width, size.height) + 1))).toBe(true);
                if (share === 1) {
                    expect(own).toEqual(last);
                }
            }
        }
    });

    it('ADR-0963: moves without a jump: between two near shares nothing goes further than between the ends', () => {
        const [from, to] = pairOf(make, 2);
        const scene = sceneOf(to, { view });
        const way = present(passage(from, to, view.yScale === 'logarithmic'), 'the way');
        const at = (share: number): readonly (readonly number[])[] => marksOf(drawingParts(sceneOf(way(share), { view, towards: { definition: to, scene } }), lineHeight, ownDrawingOf(to))).map(p => placesIn(p.markup));
        const [near, nearer] = [at(0.4), at(0.4001)];
        // A path of as many places is the same marks; one that crosses zero or the plot's edge has others, and is judged by its picture (layer 3).
        near.forEach((places, i) => {
            const other = elementAt(nearer, i);
            if (places.length === other.length) {
                expect(Math.max(0, ...places.map((p, k) => Math.abs(p - elementAt(other, k))))).toBeLessThan(6);
            }
        });
    });
});

const bars = (values: readonly (number | null)[], more: Partial<ChartSeriesOptions> = {}, axis: ChartDefinitionOptions['axis'] = labels): ChartDefinition =>
    new ChartDefinition({ axis, series: [{ id: 'a', name: 'Position', kind: 'amount', points: values.map((y, x) => ({ x, y })), ...more }] });
const halfway = (from: ChartDefinition, to: ChartDefinition): readonly (number | null)[] | null => {
    const way = passage(from, to, false);
    return way === null ? null : elementAt(way(0.5).series, 0).points.map(p => (p.y === null ? null : Number(p.y)));
};

// An axis of names, in their groups where it has any.
const at = (names_: readonly string[], groups?: readonly (readonly string[])[]): ChartDefinitionOptions['axis'] => ({ values: 'labels', labels: names_, ...(groups === undefined ? {} : { groups }) });

// Values with a bound of 1 around so many of them.
const banded = (ys: readonly number[], bounded: number): ChartDefinition => bars(ys, { kind: 'level', interval: { meaning: 'CI', bounds: ys.slice(0, bounded).map((y, x) => ({ x, lower: y - 1, upper: y + 1 })) } });

const dots = (y: number): ChartDefinition => new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'o', name: 'Funds', kind: 'observation', points: [{ x: 1, y }, { x: 1, y: y + 1 }] }] });
const heat = (y: number): ChartDefinition => new ChartDefinition({ axis: labels, heatMap: {}, series: [{ id: 'h', name: 'Desk', kind: 'level', points: names.map((_n, x) => ({ x, y: y + x })) }] });
const curve = (y: number): ChartDefinition => new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'c', name: 'Curve', kind: 'level', sampler: { from: 0, to: 1, valueAt: x => x + y } }] });
const long = (count: number, y: number): ChartDefinition => new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'l', name: 'Long', kind: 'level', points: Array.from({ length: count }, (_, x) => ({ x, y: y + x })) }] });

describe('what moves', () => {
    it('ADR-0963: a value goes from what it was to what it is, one that came, was missing or went is at once at its place, and equal ones stay', () => {
        expect(halfway(bars([10, null, 30, 40, 5]), bars([20, 8, null, 40, 7]))).toEqual([15, 8, null, 40, 6]);
        expect(halfway(bars([1, 2, 3]), bars([3, 2, 1, 9, 9]))).toEqual([2, 2, 2, 9, 9]);
        expect(halfway(bars([1, 2, 3]), bars([1, 2, 3]))).toBeNull();
        expect(halfway(bars([1, 2, 3]), bars([]))).toBeNull();
    });

    it('ADR-0963: a bar half of the way stands at the value halfway on the axis the chart has now', () => {
        const [from, to] = [bars([10, 100, 30, 40, 5]), bars([20, 8, 6, 4, 7])];
        const scene = sceneOf(to);
        const between = sceneOf(present(passage(from, to, false), 'the way')(0.5), { towards: { definition: to, scene } });
        const [{ left, plot }] = [elementAt(scene.panels, 0)];
        const axis = present(left, 'the left axis');
        const ends = elementAt(elementAt(between.panels, 0).series, 0).bars.map(b => b.endY);
        expect(elementAt(ends, 0)).toBeCloseTo(yOf(axis, 15, plot), 9);
        // Beyond the axis, which ends at 20, it reaches the plot's edge.
        expect(elementAt(ends, 1)).toBe(plot.y);
        expect(elementAt(ends, 4)).toBeCloseTo(yOf(axis, 6, plot), 9);
    });

    it('ADR-0963: a value goes with its name wherever that stands now, and one whose name stands twice does not say which it was', () => {
        expect(halfway(bars([10, 20, 30], {}, at(['A', 'B', 'C'])), bars([50, 12, 20], {}, at(['C', 'A', 'New'])))).toEqual([40, 11, 20]);
        expect(halfway(bars([10, 20, 30], {}, at(['A', 'A', 'C'])), bars([50, 12, 20], {}, at(['A', 'B', 'C'])))).toEqual([50, 12, 25]);
        const years = [['2025'], ['2025'], ['2026'], ['2026']];
        expect(halfway(bars([10, 20, 30, 40], {}, at(['Q1', 'Q2', 'Q1', 'Q2'], years)), bars([30, 20, 10, 40], {}, at(['Q1', 'Q2', 'Q1', 'Q2'], years)))).toEqual([20, 20, 20, 40]);
    });

    it('ADR-0963: a series that says another thing now is at once at its place', () => {
        const from = bars([10, 20, 30]);
        expect(halfway(from, bars([20, 20, 20], { name: 'Limit' }))).toBeNull();
        expect(halfway(from, bars([20, 20, 20], { formatCode: '0%' }))).toBeNull();
        expect(halfway(from, bars([20, 20, 20], { id: 'b' }))).toBeNull();
        expect(halfway(from, bars([20, 20, 20], { kind: 'level' }))).toBeNull();
        expect(halfway(from, bars([20, 20, 20], {}, { values: 'numbers' }))).toBeNull();
    });

    it('ADR-0963: a value and its bounds go together or not at all', () => {
        const way = present(passage(banded([10, 20, 30], 2), banded([20, 30, 40], 3), false), 'the way')(0.5);
        const [s] = way.series;
        expect(s?.points.map(p => p.y)).toEqual([15, 25, 40]);
        expect(s?.interval?.bounds.map(b => [b.lower, b.upper])).toEqual([[14, 16], [24, 26], [39, 41]]);
    });

    it('ADR-0963: an Observation, a Distribution, a function and a heat map stand at once, and so do more than 2,000 points', () => {
        for (const make of [dots, heat, curve]) {
            expect(passage(make(1), make(5), false)).toBeNull();
        }
        expect(passage(long(2001, 1), long(2001, 5), false)).toBeNull();
        expect(passage(long(2000, 1), long(2000, 5), false)).not.toBeNull();
    });

    it('ADR-0963: a value a logarithmic scale cannot place was nowhere on it', () => {
        expect(passage(bars([-1, 0, 5], { kind: 'level' }), bars([1, 2, 10], { kind: 'level' }), true)?.(0.5).series[0]?.points.map(p => p.y)).toEqual([1, 2, 7.5]);
    });
});

describe('the first drawing', () => {
    it('ADR-0963: is uncovered along the axis, every mark in its place, and the frame it stands on is there at once', () => {
        const uncovered = (make: Made, share: number): { readonly outline: string; readonly parts: readonly DrawingPart[]; readonly last: readonly DrawingPart[] } => {
            const definition = elementAt(pairOf(make, 3), 1);
            const scene = sceneOf(definition);
            const last = drawingParts(scene, lineHeight, ownDrawingOf(definition));
            const [clip, ...parts] = partsUncovered(last, scene, share, 'own', { width: 700, height: 360 });
            return { outline: elementAt(present(/ d="([^"]*)"/.exec(defined(clip, 'the clip').markup), 'its outline'), 1), parts, last };
        };
        for (const { make } of Object.values(charts)) {
            const { parts, last } = uncovered(make, 0.5);
            parts.forEach((part, i) => {
                const own = elementAt(last, i);
                expect(part.key).toBe(own.key);
                expect([own.markup, `<g clip-path="url(#own)">${own.markup}</g>`]).toContain(part.markup);
                expect(isMark(own) && part.markup === own.markup).toBe(false);
            });
            expect(parts.filter(p => /^(?:axes|legend|circles|dials|rings|references):/.test(p.key)).every(p => !p.markup.startsWith('<g clip-path'))).toBe(true);
        }
        const across = elementAt(sceneOf(elementAt(pairOf(defined(charts['bars side by side'], 'bars').make, 3), 1)).panels, 0).plot;
        expect(uncovered(defined(charts['bars side by side'], 'bars').make, 0.5).outline).toBe(`M0,0H${String(Math.round((across.x + across.width / 2) * 100) / 100)}V360H0Z`);
        expect(uncovered(defined(charts['bars that lie'], 'bars').make, 0.5).outline).toMatch(/^M0,0H700V[\d.]+H0Z$/);
        expect(uncovered(defined(charts['donuts'], 'donuts').make, 0.5).outline).toMatch(/^(?:M[^M]*A[^M]*Z){2}$/);
    });
});

const size = { width: 700, height: 360 };
const said = (values: readonly number[]): ChartDefinition => new ChartDefinition({
    axis: labels, series: [{ id: 'a', name: 'Position', kind: 'amount', points: values.map((y, x) => ({ x, y })), pointLabels: { at: ['all'] } }], referenceLines: [{ name: 'Limit', at: 25 }],
});
const barsIn = (root: HTMLElement): string => present(present(root.querySelector('.ex-chart-bars'), 'the bars').getAttribute('d'), 'their outline');
const textsIn = (root: HTMLElement): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-svg text')].map(t => t.textContent);
const isMoving = (root: HTMLElement): boolean => root.classList.contains('ex-chart-moving');

// Two level lines, each at one height.
const crossing = (a: number, b: number): ChartDefinition => new ChartDefinition({
    axis: labels, series: [['a', a] as const, ['b', b] as const].map(([id, y]) => ({ id, name: id, kind: 'level', points: names.map((_n, x) => ({ x, y })) })),
});

describe('the element', () => {
    const mounted: ChartHandle[] = [];
    // The frames asked for and not yet given, the time they are given, and what the reader asked for.
    let frames = new Map<number, FrameRequestCallback>();
    let asked = 0;
    let isLess = false;

    beforeEach(() => {
        [frames, asked, isLess] = [new Map<number, FrameRequestCallback>(), 0, false];
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++asked, callback); return asked; });
        vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
        vi.spyOn(window, 'matchMedia').mockImplementation(media => Object.assign(new EventTarget(), {
            matches: isLess && media === '(prefers-reduced-motion: reduce)', media, onchange: null, addListener: () => undefined, removeListener: () => undefined,
        }));
    });

    afterEach(() => {
        mounted.splice(0).forEach(chart => { chart.destroy(); });
        document.body.replaceChildren();
        vi.restoreAllMocks();
    });

    const frameAt = (now: number): void => {
        const given = [...frames.values()];
        frames.clear();
        given.forEach(callback => { callback(now); });
    };

    function mount(options: ChartOptions): { readonly root: HTMLElement; readonly chart: ChartHandle; readonly svg: () => string } {
        const root = document.createElement('div');
        document.body.append(root);
        const chart = createChart(root, { ...size, ...options });
        mounted.push(chart);
        // Each chart's own identities are not what is compared.
        return { root, chart, svg: () => present(root.querySelector('.ex-chart-svg'), 'the drawing').innerHTML.replaceAll(/(?:id|for)="[^"]*"/g, '') };
    }
    const still = (definition: ChartDefinition): ReturnType<typeof mount> => mount({ definition });

    const [first, second, third] = [said([10, 20, 30, 40, 5]), said([20, 8, 6, 24, 7]), said([1, 2, 3, 4, 5])];

    it('ADR-0963: nothing moves unless it is asked for, and no frame is asked for either', () => {
        const { root, chart, svg } = mount({ definition: first });
        chart.update({ ...size, definition: second });
        expect([isMoving(root), asked, svg()]).toEqual([false, 0, still(second).svg()]);
    });

    it('ADR-0963: what is written is what the chart now says from the first frame, and only its marks are on their way', () => {
        const { root, chart, svg } = mount({ definition: first, motion: {} });
        expect([isMoving(root), asked]).toEqual([false, 0]);
        const before = barsIn(root);
        chart.update({ ...size, definition: second, motion: {} });
        const last = still(second);
        expect(isMoving(root)).toBe(true);
        expect(textsIn(root)).toEqual(textsIn(last.root));
        expect(root.querySelector('.ex-chart-svg title')?.textContent).toBe(last.root.querySelector('.ex-chart-svg title')?.textContent);
        const seen = [barsIn(root)];
        for (const now of [1000, 1100, 1200, 1300, 1350]) {
            frameAt(now);
            seen.push(barsIn(root));
            expect(textsIn(root)).toEqual(textsIn(last.root));
        }
        // The first is the old values on the new axis, which stands from the first frame, so neither chart's.
        expect(new Set([before, ...seen, barsIn(last.root)]).size).toBe(7);
        expect(seen[0]).toBe(seen[1]);
        frameAt(1400);
        expect([isMoving(root), frames.size, svg()]).toEqual([false, 0, last.svg()]);
    });

    it('ADR-0963: a change that comes while one is under way starts from what is shown', () => {
        const { root, chart, svg } = mount({ definition: first, motion: { duration: 100 } });
        chart.update({ ...size, definition: second, motion: { duration: 100 } });
        frameAt(0);
        frameAt(50);
        chart.update({ ...size, definition: third, motion: { duration: 100 } });
        const from = present(passage(first, second, false), 'the way')(0.5);
        const scene = sceneOf(third);
        const between = drawingParts(sceneOf(present(passage(from, third, false), 'the way on')(0), { towards: { definition: third, scene } }), lineHeight, undefined);
        expect(defined(between.find(p => p.key === 'series:a'), 'the bars').markup).toContain(barsIn(root));
        frameAt(200);
        expect(isMoving(root)).toBe(true);
        frameAt(300);
        expect([isMoving(root), svg()]).toEqual([false, still(third).svg()]);
    });

    it('ADR-0963: a chart handed again with the values it is on its way to goes on as it was', () => {
        const { root, chart, svg } = mount({ definition: first, motion: { duration: 100 } });
        chart.update({ ...size, definition: second, motion: { duration: 100 } });
        frameAt(0);
        for (const now of [30, 60, 90]) {
            chart.update({ ...size, definition: said([20, 8, 6, 24, 7]), motion: { duration: 100 } });
            frameAt(now);
            expect(isMoving(root)).toBe(true);
        }
        frameAt(100);
        expect([isMoving(root), svg()]).toEqual([false, still(second).svg()]);
    });

    it('ADR-0963: another size, and a pointer on the chart, are drawn between two frames, at the share the last was at', () => {
        const { root, chart } = mount({ definition: first, motion: { duration: 100 } });
        chart.update({ ...size, definition: second, motion: { duration: 100 } });
        frameAt(0);
        frameAt(50);
        const wide = { width: 900, height: 360 };
        chart.update({ ...wide, definition: second, motion: { duration: 100 } });
        const scene = sceneOf(second, wide);
        const half = drawingParts(sceneOf(present(passage(first, second, false), 'the way')(0.5), { ...wide, towards: { definition: second, scene } }), lineHeight, undefined);
        expect(isMoving(root)).toBe(true);
        expect(defined(half.find(p => p.key === 'series:a'), 'the bars').markup).toContain(barsIn(root));
        const [{ plot }] = [elementAt(scene.panels, 0)];
        const layer = present(root.querySelector('.ex-chart-hit'), 'the hit layer');
        const told = { bubbles: true, offsetX: plot.width / 10, offsetY: plot.height / 2 };
        layer.dispatchEvent(new PointerEvent('pointermove', told));
        expect(root.querySelector('.ex-chart-tooltip')?.textContent).toContain('20');
        expect(defined(half.find(p => p.key === 'series:a'), 'the bars').markup).toContain(barsIn(root));
    });

    it('ADR-0963: a file saved on the way is the new chart\'s', async () => {
        const saved: Blob[] = [];
        vi.spyOn(URL, 'createObjectURL').mockImplementation(made => {
            if (made instanceof Blob) {
                saved.push(made);
            }
            return 'blob:chart';
        });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
        const { root, chart } = mount({ definition: first, motion: {} });
        chart.update({ ...size, definition: second, motion: {} });
        frameAt(0);
        frameAt(100);
        expect(isMoving(root)).toBe(true);
        const last = still(second);
        for (const format of ['svg', 'csv'] as const) {
            expect([await chart.download(format), await last.chart.download(format)]).toEqual([true, true]);
        }
        const [svg, csv, lastSvg, lastCsv] = await Promise.all([saved[0], saved[2], saved[1], saved[3]].map(async blob => await defined(blob, 'a saved file').text()));
        expect([svg, csv]).toEqual([lastSvg, lastCsv]);
    });

    it('ADR-0963: a click on the way is on what the chart now says there, whatever is still painted there', () => {
        const clicked = vi.fn<(click: ChartPointClick) => void>();
        const { root, chart } = mount({ definition: crossing(10, 30), motion: {}, onPointClick: clicked });
        chart.update({ ...size, definition: crossing(30, 10), motion: {}, onPointClick: clicked });
        frameAt(0);
        frameAt(20);
        expect(isMoving(root)).toBe(true);
        const { plot, left } = elementAt(sceneOf(crossing(30, 10)).panels, 0);
        const there = { button: 0, bubbles: true, pointerId: 1, offsetX: plot.width / 2, offsetY: yOf(present(left, 'the left axis'), 30, plot) - plot.y };
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) {
            present(root.querySelector('.ex-chart-hit'), 'the layer the pointer is over').dispatchEvent(new PointerEvent(type, there));
        }
        expect(clicked.mock.calls).toEqual([[{ seriesId: 'a', position: 2 }]]);
    });

    it('ADR-0963: a reader who asked for less motion sees none, and neither does a hidden page', () => {
        isLess = true;
        const less = mount({ definition: first, motion: { opening: true } });
        less.chart.update({ ...size, definition: second, motion: { opening: true } });
        expect([isMoving(less.root), asked, less.svg()]).toEqual([false, 0, still(second).svg()]);
        isLess = false;
        const { root, chart, svg } = mount({ definition: first, motion: {} });
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        chart.update({ ...size, definition: second, motion: {} });
        expect([isMoving(root), asked, svg()]).toEqual([false, 0, still(second).svg()]);
    });

    it('ADR-0963: a page that is printed shows the chart as it is', () => {
        const { root, chart, svg } = mount({ definition: first, motion: {} });
        chart.update({ ...size, definition: second, motion: {} });
        frameAt(0);
        window.dispatchEvent(new Event('beforeprint'));
        expect([isMoving(root), frames.size, svg()]).toEqual([false, 0, still(second).svg()]);
    });

    it('ADR-0963: a chart let go of asks for no frame more, and hears no printing', () => {
        const { root, chart } = mount({ definition: first, motion: {} });
        chart.update({ ...size, definition: second, motion: {} });
        chart.destroy();
        window.dispatchEvent(new Event('beforeprint'));
        expect([frames.size, isMoving(root), root.childElementCount]).toEqual([0, false, 0]);
    });

    it('ADR-0963: the first drawing is uncovered where it is asked for, once there is something to draw, and once', () => {
        const motion = { duration: 100, opening: true };
        const { root, chart, svg } = mount({ definition: said([]), motion });
        expect(isMoving(root)).toBe(false);
        chart.update({ ...size, definition: first, motion });
        expect(isMoving(root)).toBe(true);
        expect(barsIn(root)).toBe(barsIn(still(first).root));
        const clip = (): string | null | undefined => root.querySelector('clipPath path')?.getAttribute('d');
        frameAt(0);
        const begun = clip();
        frameAt(50);
        expect(clip()).not.toBe(begun);
        // New values while it is uncovered stand at once behind it.
        chart.update({ ...size, definition: second, motion });
        expect([isMoving(root), barsIn(root)]).toEqual([true, barsIn(still(second).root)]);
        frameAt(100);
        expect([isMoving(root), root.querySelector('clipPath'), svg()]).toEqual([false, null, still(second).svg()]);
        // What changes after it moves: its bars set out from where they are, where uncovering would have them at their new places.
        chart.update({ ...size, definition: first, motion });
        expect([isMoving(root), barsIn(root) === barsIn(still(first).root)]).toEqual([true, false]);
    });

    it('ADR-0963: how long is above 0 and at most 5,000 ms, and what is no motion is refused', () => {
        for (const duration of [0, -1, 5001, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(() => mount({ definition: first, motion: { duration } })).toThrow('above 0 and at most 5000 ms (ADR-0963)');
        }
        expect(() => mount({ definition: first, motion: { duration: 5000 } })).not.toThrow();
        // What a page without types can hand it.
        expect(() => mount({ definition: first, motion: true as unknown as ChartMotion })).toThrow('An ExChart\'s motion is an object');
        expect(() => mount({ definition: first, motion: { opening: 'yes' } as unknown as ChartMotion })).toThrow('opening is true or false');
    });
});
