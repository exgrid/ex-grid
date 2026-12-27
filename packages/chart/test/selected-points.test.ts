// ADR-0935: which points a click and a box choose of the data, and where a selection goes when the names under it move.
import { describe, expect, it } from 'vitest';
import { ChartDefinition } from '../src/definition';
import { interpolateLinear } from '../src/interpolation';
import type { AxisValues, ChartPoint, ChartSeriesOptions } from '../src/model';
import { elementAt } from '../src/must';
import type { ChartScene, PanelScene } from '../src/scene';
import { buildScene } from '../src/whole-scene';
import {
    carriedPoints, carriedRows, chosenIn, hasPoints, noPoints, pointsAt, pointsInBox, pointsOfCell, pointsOfMark, samePoints, selectedOf, withoutPoints, withPoints,
    type ChosenPoints, type PointBox,
} from '../src/selected-points';

const letters = (text: string): number => text.length;
const metrics = { width: 600, height: 300, textWidth: letters };
const ys = (values: readonly (number | null)[]): ChartPoint[] => values.map((y, x) => ({ x, y }));
const numbers = (...series: ChartSeriesOptions[]): ChartDefinition => new ChartDefinition({ axis: { values: 'numbers' }, series });
const names = (labels: readonly string[], values: AxisValues = 'labels'): ChartDefinition['axis'] =>
    new ChartDefinition({ axis: { values, ...(values === 'labels' ? { labels } : {}) }, series: [] }).axis;
const chosen = (held: Record<string, number[]>): ChosenPoints => new Map(Object.entries(held).map(([id, own]) => [id, new Set(own)]));
const of = (held: ChosenPoints): Record<string, number[]> => Object.fromEntries([...held].map(([id, own]) => [id, [...own].toSorted((a, b) => a - b)]));

const only = (scene: ChartScene): PanelScene => elementAt(scene.panels, 0);

// Where a value stands on the left axis of the first panel.
function heightIn(scene: ChartScene): (value: number) => number {
    const { plot, left } = only(scene);
    if (left === null) {
        throw new Error('The panel has no left axis.');
    }
    const { min, max } = left;
    return value => plot.y + plot.height * (max - value) / (max - min);
}

// All of the first panel's plot, or the share of it from `from` to `to` along the positions.
function box(definition: ChartDefinition, from = 0, to = 1): PointBox {
    const { plot } = only(buildScene(definition, metrics));
    return { from: plot.x + from * plot.width, to: plot.x + to * plot.width, top: plot.y, foot: plot.y + plot.height };
}

// A whole of one branch, and flows out of one name, each part or flow by its name, its value and the Row Key where it has one.
const parts = (...held: (readonly [name: string, value: number, row?: string])[]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Desk', 'Trade'] },
    series: [{ id: 's', name: 'Rates', kind: 'part', parts: held.map(([name, value, row]) => ({ path: [name], value, ...(row === undefined ? {} : { row }) })) }],
});
const flows = (...held: (readonly [to: string, value: number, row?: string])[]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Revenue', 'Costs', 'Profit'] },
    series: [{ id: 's', name: 'Year', kind: 'flow', flows: held.map(([to, value, row]) => ({ from: 'Revenue', to, value, ...(row === undefined ? {} : { row }) })) }],
});

describe('the points chosen', () => {
    it('ADR-0935: are found by Row Key where one is given, by position otherwise, in the order of the definition, and one it does not hold is passed over', () => {
        const definition = numbers(
            { id: 'a', name: 'A', kind: 'level', points: ys([1, null, 3]) },
            { id: 'o', name: 'O', kind: 'observation', points: [{ x: 4, y: 1, row: 'first' }, { x: 4, y: 2, row: 'second' }, { x: 5, y: 2, row: 'third' }] },
        );
        const found = chosenIn(definition, [{ seriesId: 'o', position: 4, row: 'second' }, { seriesId: 'a', position: 2 }, { seriesId: 'a', position: 1 }, { seriesId: 'gone', position: 0 }]);
        expect(of(found)).toEqual({ a: [2], o: [1] });
        expect(selectedOf(definition, found)).toEqual([{ seriesId: 'a', position: 2 }, { seriesId: 'o', position: 4, row: 'second' }]);
        // Without a Row Key two points at one position are one selected point.
        expect(of(chosenIn(definition, [{ seriesId: 'o', position: 4 }]))).toEqual({ o: [0, 1] });
    });

    it('ADR-0944: on a tread of a held Level are the point whose value holds there, and stand where it does in a Stack', () => {
        const at = (held: 'following' | 'preceding', position: number): Record<string, number[]> => {
            const definition = numbers({ id: 'r', name: 'Rate', kind: 'level', held, points: [{ x: 0, y: 4 }, { x: 10, y: 3 }, { x: 20, y: 2 }] }, { id: 'y', name: 'Yield', kind: 'level', points: ys([1, 2]) });
            return of(pointsAt(definition, buildScene(definition, metrics), 0, 'r', position));
        };
        expect([at('following', 7), at('preceding', 7), at('following', 10), at('following', 25)]).toEqual([{ r: [0] }, { r: [1] }, { r: [1] }, {}]);
        // Its height in the Stack is the one at its own position, whatever the others come to further on.
        const stacked = numbers(
            { id: 'a', name: 'A', kind: 'level', stack: 'S', held: 'following', points: [{ x: 0, y: 1 }, { x: 4, y: 1 }] },
            { id: 'b', name: 'B', kind: 'level', stack: 'S', held: 'following', points: [{ x: 0, y: 2 }, { x: 4, y: 2 }] },
            { id: 'c', name: 'C', kind: 'level', stack: 'S', held: 'following', points: [{ x: 0, y: 1 }, { x: 2, y: 1 }, { x: 4, y: 1 }] },
        );
        const scene = buildScene(stacked, metrics);
        const [plot, height] = [only(scene).plot, heightIn(scene)];
        const around = (x: number, y: number): PointBox => ({ from: plot.x + plot.width * x / 4 - 1, to: plot.x + plot.width * x / 4 + 1, top: height(y) - 1, foot: height(y) + 1 });
        expect(of(pointsInBox(stacked, scene, 0, around(0, 3)))).toEqual({ b: [0] });
        expect(of(pointsInBox(stacked, scene, 0, around(2, 3)))).toEqual({});
        expect(of(pointsInBox(stacked, scene, 0, around(2, 4)))).toEqual({ c: [1] });
    });

    it('ADR-0935: are added, taken away and compared by what is chosen, not by how it was', () => {
        const held = chosen({ a: [1, 2], b: [0] });
        expect(of(withPoints(held, chosen({ a: [3], c: [4] })))).toEqual({ a: [1, 2, 3], b: [0], c: [4] });
        expect(of(withoutPoints(held, chosen({ a: [1], b: [0] })))).toEqual({ a: [2] });
        expect([hasPoints(held, chosen({ a: [2] })), hasPoints(held, chosen({ a: [2, 3] })), hasPoints(held, noPoints)]).toEqual([true, false, true]);
        expect([samePoints(held, chosen({ b: [0], a: [2, 1] })), samePoints(held, chosen({ a: [1, 2] }))]).toEqual([true, false]);
    });

    it('ADR-0935: follow their names to where these now stand, and one that is gone or that two places share is let go', () => {
        const selected = [{ seriesId: 's', position: 0 }, { seriesId: 's', position: 1 }, { seriesId: 's', position: 2 }, { seriesId: 's', position: 1, row: 7 }];
        const before = names(['Rates', 'Credit', 'FX']);
        expect(carriedPoints(before, names(['FX', 'Equities', 'Rates']), selected)).toEqual([
            { seriesId: 's', position: 2 }, { seriesId: 's', position: 0 }, { seriesId: 's', position: 1, row: 7 },
        ]);
        expect(carriedPoints(before, names(['Rates', 'Rates', 'FX']), selected.slice(0, 1))).toEqual([]);
        // The same names, and an axis whose positions are the values themselves, leave it as it is.
        expect(carriedPoints(before, names(['Rates', 'Credit', 'FX']), selected)).toBe(selected);
        expect(carriedPoints(names([], 'numbers'), names([], 'numbers'), selected)).toBe(selected);
    });

    it('ADR-0950, ADR-0951: of a part and a flow are found again as the data change, by the Row Key where one is given and by their names where the same are still there', () => {
        for (const [definition, first, second] of [[parts, 'USD 10Y', 'EUR 5Y'], [flows, 'Costs', 'Profit']] as const) {
            const keyed = definition([first, 4, 'a'], [second, 2, 'b']);
            const held = [{ seriesId: 's', position: 1, row: 'b' }];
            const turned = definition([second, 3, 'b'], [first, 5, 'a']);
            expect(selectedOf(turned, chosenIn(turned, carriedRows(keyed, turned, held)))).toEqual([{ seriesId: 's', position: 0, row: 'b' }]);
            // Known by its place alone, another value leaves it what it is, and another name there does not.
            const places = [{ seriesId: 's', position: 0 }, { seriesId: 's', position: 1 }];
            expect(carriedRows(definition([first, 4], [second, 2]), definition([first, 9]), places)).toEqual(places.slice(0, 1));
            expect(carriedRows(definition([first, 4], [second, 2]), definition([second, 2], [first, 4]), places)).toEqual([]);
        }
    });
});

describe('a box', () => {
    it('ADR-0935: holds every point of a line that stands inside it, from the data and not from the pixels it was thinned to', () => {
        const definition = numbers({ id: 's', name: 'S', kind: 'level', points: ys(Array.from({ length: 20_001 }, (_, i) => Math.sin(i / 50))) });
        const scene = buildScene(definition, metrics);
        expect(elementAt(only(scene).series, 0).thinned.length).toBeGreaterThan(0);
        const held = pointsInBox(definition, scene, 0, box(definition, 0.25, 0.5)).get('s');
        if (held === undefined) {
            throw new Error('The box holds nothing.');
        }
        expect(Math.min(...held)).toBeCloseTo(5000, -1);
        expect(Math.max(...held)).toBeCloseTo(10_000, -1);
        expect(held.size).toBe(Math.max(...held) - Math.min(...held) + 1);
    });

    it('ADR-0935, ADR-0253: holds an amount per period where it is drawn, at its amount a year', () => {
        const definition = new ChartDefinition({ axis: { values: 'dates', daysPerYear: 365 }, series: [{ id: 's', name: 'S', kind: 'amountPerPeriod', points: [0, 73, 146, 219].map(x => ({ x, y: x === 0 ? null : x === 146 ? 4 : 2 })) }] });
        const scene = buildScene(definition, metrics);
        // Four in a fifth of a year is twenty a year, two is ten: a box over the upper half of the plot holds the first alone, and none by its amount.
        const at = heightIn(scene);
        const whole = box(definition);
        expect(of(pointsInBox(definition, scene, 0, { ...whole, foot: at(15) }))).toEqual({ s: [2] });
        expect(of(pointsInBox(definition, scene, 0, whole))).toEqual({ s: [1, 2, 3] });
    });

    it('ADR-0935: takes a bar it touches, and a line only where its corner stands inside', () => {
        const definition = numbers(
            { id: 'bars', name: 'Bars', kind: 'amount', points: ys([10, 10, 10, 10]) },
            { id: 'line', name: 'Line', kind: 'level', points: ys([1, 9, 1, 9]) },
        );
        const scene = buildScene(definition, metrics);
        const heightOf = heightIn(scene);
        expect(of(pointsInBox(definition, scene, 0, { ...box(definition), top: heightOf(4), foot: heightOf(3) }))).toEqual({ bars: [0, 1, 2, 3] });
        expect(of(pointsInBox(definition, scene, 0, { ...box(definition), top: heightOf(9.5), foot: heightOf(8.5) }))).toEqual({ bars: [0, 1, 2, 3], line: [1, 3] });
    });

    it('ADR-0935: reads a stacked area where it stands, on those under it', () => {
        const definition = numbers(
            { id: 'low', name: 'Low', kind: 'level', stack: 's', points: ys([5, 5, 5]) },
            { id: 'high', name: 'High', kind: 'level', stack: 's', points: ys([1, 1, 1]) },
        );
        const scene = buildScene(definition, metrics);
        const heightOf = heightIn(scene);
        // `high` is worth 1 and drawn at 6.
        expect(of(pointsInBox(definition, scene, 0, { ...box(definition), top: heightOf(6.4), foot: heightOf(5.6) }))).toEqual({ high: [0, 1, 2] });
        expect(of(pointsInBox(definition, scene, 0, { ...box(definition), top: heightOf(1.4), foot: heightOf(0.6) }))).toEqual({});
    });

    it('ADR-0935: takes the cells of a heat map it touches, a missing one apart', () => {
        const definition = new ChartDefinition({
            axis: { values: 'labels', labels: ['Q1', 'Q2', 'Q3'] }, heatMap: { centre: 0 },
            series: [{ id: 'rates', name: 'Rates', kind: 'amount', points: ys([4, -2, 8]) }, { id: 'credit', name: 'Credit', kind: 'amount', points: ys([-8, null, 4]) }],
        });
        const scene = buildScene(definition, metrics);
        if (scene.heatMap === null) {
            throw new Error('The chart is no heat map.');
        }
        const { rows, columns } = scene.heatMap;
        const [second, third] = [elementAt(columns, 1), elementAt(columns, 2)];
        expect(of(pointsInBox(definition, scene, 0, { from: second.x + 1, to: third.x + 1, top: elementAt(rows, 0).y + 1, foot: elementAt(rows, 1).y + 1 }))).toEqual({ rates: [1, 2], credit: [2] });
        expect(of(pointsOfCell(definition, scene, 5))).toEqual({ credit: [2] });
        expect(of(pointsOfCell(definition, scene, 4))).toEqual({});
    });
});

describe('a mark for several points', () => {
    it('ADR-0935: is all of them, a bar of several positions and marks on one device pixel alike', () => {
        const bars = numbers({ id: 's', name: 'S', kind: 'amount', points: ys(Array.from({ length: 5000 }, (_, i) => i % 7)) });
        const scene = buildScene(bars, metrics);
        const bar = elementAt(elementAt(only(scene).series, 0).bars, 3);
        expect(bar.to).toBeGreaterThan(bar.from);
        expect(of(pointsAt(bars, scene, 0, 's', bar.from))).toEqual({ s: Array.from({ length: bar.to - bar.from + 1 }, (_, i) => bar.from + i) });

        const scatter = numbers({ id: 'o', name: 'O', kind: 'observation', points: [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 5 }, { x: 0, y: 0 }] });
        const marks = buildScene(scatter, metrics);
        expect(marks.marks.map(m => of(pointsOfMark(scatter, marks, marks.marks.indexOf(m), 1)))).toContainEqual({ o: [0, 1] });
    });

    it('ADR-0935: a function has no points, so none of it is chosen', () => {
        const definition = numbers({ id: 'f', name: 'F', kind: 'level', points: ys([1, 2]) }, { id: 'curve', name: 'Curve', kind: 'level', interpolated: true, sampler: interpolateLinear([0, 1], [0, 1]) });
        const scene = buildScene(definition, metrics);
        expect(of(pointsAt(definition, scene, 0, 'curve', 0.5))).toEqual({});
        expect(of(pointsInBox(definition, scene, 0, box(definition)))).toEqual({ f: [0, 1] });
    });
});
