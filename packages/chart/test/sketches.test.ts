// Layer 1 (ADR-0942): what the user draws on a chart, where it stands on a scene, and what a place on one is in the data's terms. The Script Core's alone: the C# engine draws none.
import { describe, expect, it } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import { atMoment, dayNumber } from '../src/day-numbers';
import type { ChartMetrics, ChartView } from '../src/metrics';
import type { ChartSeriesOptions } from '../src/model';
import { defined, elementAt } from '../src/must';
import { pixelAt, yOf, type ChartScene } from '../src/scene';
import { buildScene } from '../src/whole-scene';
import {
    endAt, movedSketch, placeSketches, sketchAt, sketchSpace, type PlacedSketch, type PlacedSketches, type SketchPart, type SketchShift, type SketchWords,
} from '../src/sketch-layout';
import { checkSketches, nextSketchId, sketchKinds, type Sketch } from '../src/sketches';

const metrics: ChartMetrics = { width: 600, height: 300, lineHeight: 16, textWidth: text => text.length * 8 };
const words: SketchWords = {
    kinds: { line: 'Line', arrow: 'Arrow', level: 'Level', upright: 'Upright', area: 'Area', measure: 'Measure', retracement: 'Retracement', note: 'Note' },
    over: d => `over ${d}`, days: c => `${c} days`, hours: c => `${c} h`, minutes: c => `${c} min`, seconds: c => `${c} s`,
    at: (kind, end) => `${kind} at ${end}`, between: (kind, from, to) => `${kind} from ${from} to ${to}`,
};
const level = (id: string, ys: readonly (number | null)[], more: Partial<ChartSeriesOptions> = {}, x = (i: number): number => i): ChartSeriesOptions =>
    ({ id, name: id, kind: 'level', points: ys.map((y, i) => ({ x: x(i), y })), ...more });

interface Laid {
    readonly scene: ChartScene;
    readonly place: (...sketches: Sketch[]) => PlacedSketches;
    readonly one: (sketch: Sketch) => PlacedSketch;
    readonly end: (x: number, y: number, how?: Parameters<typeof endAt>[3], panel?: number) => ReturnType<typeof endAt>;
    readonly move: (sketch: Sketch, shift: SketchShift, part?: SketchPart) => Sketch | undefined;
    readonly x: (at: number) => number;
    readonly y: (value: number, side?: 'left' | 'right') => number;
}

function laid(options: ChartDefinitionOptions, view: ChartView = {}): Laid {
    const definition = new ChartDefinition(options);
    const scene = buildScene(definition, metrics, { view });
    const space = sketchSpace(definition, scene, metrics, view);
    const place = (...sketches: Sketch[]): PlacedSketches => placeSketches(space, sketches, words);
    return {
        scene, place, one: sketch => elementAt(place(sketch).placed, 0),
        end: (x, y, how, panel = 0) => endAt(space, panel, { x, y }, how),
        move: (sketch, shift, part = 'whole') => movedSketch(space, sketch, part, shift),
        x: at => definition.axis.values === 'labels' || definition.axis.effectiveScale === 'categories' ? defined(scene.positions.find(p => p[0] === at), 'the position')[1] : pixelAt(scene, at),
        y: (value, side = 'left') => {
            const panel = elementAt(scene.panels, 0);
            const axis = panel[side];
            if (axis === null) {
                throw new Error(`No ${side} axis.`);
            }
            return yOf(axis, value, panel.plot);
        },
    };
}

const near = (value: number): unknown => expect.closeTo(value, 6);
const line = (from: Sketch['from'], to: Sketch['from'], more: Partial<Sketch> = {}): Sketch => ({ id: '1', kind: 'line', from, to, ...more });

const measure = (from: Sketch['from'], to: Sketch['from'], more: Partial<Sketch> = {}): Sketch => line(from, to, { kind: 'measure', ...more });
const levelAt = (value: number, more: Partial<Sketch> = {}): Sketch => ({ id: 'l', kind: 'level', from: { value }, ...more });
const uprightAt = (at: number): Sketch => ({ id: 'u', kind: 'upright', from: { at } });
const ids = (...own: string[]): Sketch[] => own.map(id => levelAt(1, { id }));

function refused(change: Record<string, unknown>, saying: string): void {
    expect(() => { checkSketches([{ ...line({ at: 1, value: 2 }, { at: 2, value: 3 }), ...change }]); }).toThrow(saying);
}

const march = dayNumber(2026, 3, 2);
const days: ChartDefinitionOptions = { axis: { values: 'dates' }, series: [level('p', [100, 104.37, 98, 110, 106], { fromZero: false }, i => march + i)] };
const desks = (labels: readonly string[], ys: readonly number[], down = false): ChartDefinitionOptions =>
    ({ axis: { values: 'labels', labels, ...(down ? { down } : {}) }, series: [level('n', ys, { kind: 'amount' })] });

describe('what a Sketch is (ADR-0942)', () => {
    it('ADR-0942, CH-81: is refused by its place in the list where it is none, and what is right passes as it is', () => {
        const good: readonly Sketch[] = [
            line({ at: 1, value: 2 }, { name: 'Rates', value: 3 }), { id: '2', kind: 'level', from: { value: 4 }, tone: 'negative' }, { id: '3', kind: 'upright', from: { at: 4 } },
            { id: '4', kind: 'note', from: { at: 4, value: 1 }, text: 'Why?', panel: 'RSI', axis: 'right' },
        ];
        expect(() => { checkSketches(good); }).not.toThrow();
        refused({ id: '' }, 'sketches[0] has no id');
        refused({ kind: 'circle' }, 'none of line, arrow, level');
        refused({ to: undefined }, 'two ends, line, and has no to');
        refused({ kind: 'level' }, 'one end, level, and has a to');
        refused({ from: { value: 1 } }, 'has no at, the position it stands at, in its from');
        refused({ to: { at: 1 } }, 'has no value, in its to');
        refused({ to: { at: Infinity, value: 1 } }, 'no finite number');
        refused({ kind: 'level', to: undefined, from: { at: 1, value: 1 } }, 'stands at no position');
        refused({ kind: 'upright', to: undefined, from: { at: 1, value: 1 } }, 'has no value, and has one');
        refused({ kind: 'note', to: undefined, text: ' ' }, 'a note with no text');
        refused({ tone: 'red' }, 'neither negative nor positive');
        refused({ axis: 'top' }, 'neither left nor right');
        refused({ panel: 1 }, 'names its panel');
        refused({ text: 1 }, 'has a text that is none');
        expect(() => { checkSketches([good[1], good[1]]); }).toThrow("sketches[1] has the id '2', as one before it has");
        expect(() => { checkSketches('all'); }).toThrow('is a list');
    });

    it('ADR-0942: a new one takes the first number no other has', () => {
        expect([nextSketchId([]), nextSketchId(ids('1', '3', 'mine')), nextSketchId(ids('2'))]).toEqual(['1', '2', '1']);
    });
});

describe('where a Sketch stands (ADR-0942)', () => {
    it('ADR-0942, CH-81: at its ends\' positions and values, at every size and range, and cut to the plot', () => {
        const sketch = line({ at: march, value: 100 }, { at: march + 4, value: 108 });
        const whole = laid(days);
        expect(whole.one(sketch).lines).toEqual([{ x1: near(whole.x(march)), y1: near(whole.y(100)), x2: near(whole.x(march + 4)), y2: near(whole.y(108)) }]);
        // Narrowed to the last two days, it runs through where it would be: at 106 on the fourth day.
        const part = laid(days, { from: march + 3, to: march + 4 });
        const own = elementAt(part.one(sketch).lines, 0);
        expect(own.x2).toBeCloseTo(part.x(march + 4), 6);
        expect(own.y1 + (own.y2 - own.y1) * (part.x(march + 3) - own.x1) / (own.x2 - own.x1)).toBeCloseTo(part.y(106), 6);
        expect(own.x1).toBeGreaterThanOrEqual(elementAt(part.scene.panels, 0).plot.x - 1);
        // One outside the range is not drawn, and is not missing.
        expect(part.place(line({ at: march, value: 100 }, { at: march + 1, value: 100 }))).toEqual({ placed: [], missing: 0 });
    });

    it('ADR-0942, CH-81: on an axis of names by the name, wherever it has gone; one that is gone is counted', () => {
        const note: Sketch = { id: 'n', kind: 'note', from: { at: 0, name: 'Rates', value: 5 }, text: 'Hedged since May' };
        const [before, after] = [laid(desks(['Rates', 'FX', 'Credit'], [5, 7, 3])), laid(desks(['FX', 'Rates', 'Credit'], [7, 5, 3]))];
        expect(before.one(note).dot).toEqual({ x: near(before.x(0)), y: near(before.y(5)) });
        expect(after.one(note).dot).toEqual({ x: near(after.x(1)), y: near(after.y(5)) });
        expect(laid(desks(['FX', 'Credit'], [7, 3])).place(note)).toEqual({ placed: [], missing: 1 });
        // Of a name that several places share, the one it was at, or none.
        const twice = laid(desks(['FX', 'Rates', 'Rates'], [7, 5, 3]));
        expect(twice.one({ ...note, from: { ...note.from, at: 2 } }).dot).toMatchObject({ x: near(twice.x(2)) });
        expect(twice.place(note).missing).toBe(1);
        // A name on an axis of dates is of another chart.
        expect(laid(days).place(note).missing).toBe(1);
    });

    it('ADR-0942, CH-81: a panel, an axis or a scale that has no place for it is counted, and so is every one on circles', () => {
        const chart = laid({ axis: { values: 'numbers' }, series: [level('n', [1, 10, 100])] });
        expect([chart.place(levelAt(5, { panel: 'RSI' })).missing, chart.place(levelAt(5, { axis: 'right' })).missing, chart.place(levelAt(5)).missing]).toEqual([1, 1, 0]);
        const logarithmic = laid({ axis: { values: 'numbers' }, series: [level('n', [1, 10, 100])] }, { yScale: 'logarithmic' });
        expect([logarithmic.place(levelAt(-5)).missing, logarithmic.place(levelAt(5)).missing]).toEqual([1, 0]);
        const pie = laid({ axis: { values: 'labels', labels: ['a'] }, round: 'pie', series: [level('n', [1], { kind: 'amount', stack: 's', share: true })] });
        expect(pie.place(levelAt(5), levelAt(6))).toEqual({ placed: [], missing: 2 });
    });

    it('ADR-0942, CH-81: on dates spaced evenly between the sessions it lies between, and before the first or after the last nowhere', () => {
        const weekdays = [0, 1, 2, 3, 4, 7, 8, 9].map(d => march + d);
        const chart = laid({
            axis: { values: 'dates', scale: 'categories', named: weekdays.map(d => [d, String(d)] as const) },
            series: [level('p', weekdays.map((_, i) => 100 + i), {}, i => elementAt(weekdays, i))],
        });
        expect(elementAt(chart.one(uprightAt(march + 7)).lines, 0).x1).toBeCloseTo(chart.x(march + 7), 6);
        // Saturday, a third of the way from Friday to Monday.
        expect(elementAt(chart.one(uprightAt(march + 5)).lines, 0).x1).toBeCloseTo(chart.x(march + 4) + (chart.x(march + 7) - chart.x(march + 4)) / 3, 6);
        expect([chart.place(uprightAt(march - 1)).missing, chart.place(uprightAt(march + 10)).missing]).toEqual([1, 1]);
        // Narrowed, a line from before what is shown still slopes as it did: seven sessions, half of them out of sight.
        const shown = laid({
            axis: { values: 'dates', scale: 'categories', named: weekdays.map(d => [d, String(d)] as const) },
            series: [level('p', weekdays.map((_, i) => 100 + i), {}, i => elementAt(weekdays, i))],
        }, { from: march + 4, to: march + 9 });
        const own = elementAt(shown.one(line({ at: march, value: 100 }, { at: march + 9, value: 107 })).lines, 0);
        expect(own.y1 + (own.y2 - own.y1) * (shown.x(march + 7) - own.x1) / (own.x2 - own.x1)).toBeCloseTo(shown.y(105), 6);
    });

    it('ADR-0942: turned with a chart whose positions run down', () => {
        const chart = laid(desks(['Rates', 'FX', 'Credit'], [5, 7, 3], true));
        const { plot } = elementAt(chart.scene.panels, 0);
        const own = chart.one({ id: 'l', kind: 'level', from: { value: 5 }, text: 'Floor' });
        const across = chart.y(5);
        expect(own.lines).toEqual([{ x1: near(across), y1: near(plot.y), x2: near(across), y2: near(plot.y + plot.height) }]);
        expect(own.handles).toEqual([{ part: 'whole', x: near(across), y: near(plot.y + plot.height / 2) }]);
        expect(chart.one({ id: 'n', kind: 'note', from: { at: 1, name: 'FX', value: 7 }, text: 'Best' }).dot).toEqual({ x: near(chart.y(7)), y: near(chart.x(1)) });
    });
});

describe('what a Sketch says (ADR-0942)', () => {
    const chart = laid(days);
    const texts = (sketch: Sketch, of = chart): readonly string[] => of.one(sketch).texts.flatMap(t => t.lines.map(l => l.text));

    it('ADR-0942, CH-82: a level and an upright on the axis, in its own writing', () => {
        const written = (sketch: Sketch): readonly string[] => chart.one(sketch).readings.map(r => r.text);
        expect(written({ id: 'l', kind: 'level', from: { value: 104.37 } })).toEqual(['104.37']);
        expect(written({ id: 'u', kind: 'upright', from: { at: march + 2 } })).toEqual(['2026-03-04']);
        expect(chart.one({ id: 'l', kind: 'level', from: { value: 104.37 }, text: 'Limit' }).says).toBe('Level at 104.37: Limit');
        expect(chart.one(line({ at: march, value: 100 }, { at: march + 3, value: 110 })).says).toBe('Line from 2026-03-02, 100 to 2026-03-05, 110');
    });

    it('ADR-0942, CH-82: a measure the change, its percent of a first value above zero, and how far apart its ends are', () => {
        expect(texts(measure({ at: march, value: 100 }, { at: march + 3, value: 110 }))).toEqual(['+10 (+10%)', 'over 3 days']);
        expect(texts(measure({ at: march + 3, value: 110 }, { at: march, value: 104.37 }, { text: 'The fall' }))).toEqual(['The fall', '-5.63 (-5.1%)', 'over 3 days']);
        const signed = laid({ axis: { values: 'numbers' }, series: [level('n', [-4, 0, 6])] });
        expect(texts(measure({ at: 0, value: -4 }, { at: 1.5, value: 6 }), signed)).toEqual(['+10', 'over 1.5']);
        const names = laid(desks(['Rates', 'FX'], [5, 7]));
        expect(texts(measure({ at: 0, name: 'Rates', value: 5 }, { at: 1, name: 'FX', value: 7 }), names)).toEqual(['+2 (+40%)']);
        const shares = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0.1, 0.4], { formatCode: '0.0%' })] });
        expect(texts(measure({ at: 0, name: 'a', value: 0.1 }, { at: 1, name: 'b', value: 0.4 }), shares)).toEqual(['+30.0%']);
        const clock = [9.5, 10, 15.75].map(h => atMoment(march, h * 3_600_000));
        const timed = laid({ axis: { values: 'dates' }, series: [level('p', [1, 2, 3], {}, i => elementAt(clock, i))] });
        expect(texts(measure({ at: elementAt(clock, 0), value: 1 }, { at: elementAt(clock, 2) + 1, value: 1 }), timed)).toEqual(['0 (0%)', 'over 1 days 6 h 15 min']);
    });

    it('ADR-0955: back to back, lengths on either side of zero, the change between two of one side, and none between the sides', () => {
        const chain = laid({ axis: { values: 'labels', labels: ['95', '100'] }, series: [level('c', [340, 900], { kind: 'amount' }), level('p', [1500, 800], { kind: 'amount', mirrored: true })] });
        const from = { at: 0, name: '95' };
        const to = { at: 1, name: '100' };
        expect(chain.one(levelAt(-1200)).readings.map(r => r.text)).toEqual(['1200']);
        expect(chain.one(levelAt(-1200)).says).toBe('Level at 1200');
        expect(texts(measure({ ...from, value: -1500 }, { ...to, value: -800 }), chain)).toEqual(['-700 (-46.7%)']);
        expect(texts(measure({ ...from, value: 340 }, { ...to, value: 900 }), chain)).toEqual(['+560 (+164.7%)']);
        const across = chain.one(measure({ ...from, value: 340 }, { ...to, value: -800 }, { text: 'Both sides' }));
        expect(across.texts.flatMap(t => t.lines.map(l => l.text))).toEqual(['Both sides']);
        expect(chain.one(measure({ ...from, value: 340 }, { ...to, value: -800 })).texts).toEqual([]);
        // The end of a mirrored bar is where its value is taken from, below zero, which says the side.
        expect(chain.end(chain.x(0), chain.y(-1500))?.end.value).toBe(-1500);
    });

    it('ADR-0942, CH-82: a retracement its seven levels back from its end, by value on either scale, and writes those with room for it', () => {
        const move = line({ at: march, value: 98 }, { at: march + 3, value: 110 }, { kind: 'retracement' });
        const own = chart.one(move);
        expect(own.lines.map(l => l.y1)).toEqual([110, 98, 107.168, 105.416, 104, 102.584, 100.568].map(v => near(chart.y(v))));
        expect(texts(move)).toEqual(['0%  110', '100%  98', '23.6%  107.17', '38.2%  105.42', '50%  104', '61.8%  102.58', '78.6%  100.57']);
        const low = line({ at: march, value: 98 }, { at: march + 3, value: 99.5 }, { kind: 'retracement' });
        expect(chart.one(low).lines).toHaveLength(7);
        expect(texts(low)).toEqual(['0%  99.5', '100%  98']);
    });

    it('ADR-0942: a note in lines that fit, inside the plot and clear of its point', () => {
        const { plot } = elementAt(chart.scene.panels, 0);
        for (const at of [march, march + 4]) {
            const own = elementAt(chart.one({ id: 'n', kind: 'note', from: { at, value: 110 }, text: 'Sold half of it here, and the rest a day later\n\nAsk Sato' }).texts, 0);
            const ground = own.ground === null ? { x: NaN, y: NaN, width: NaN, height: NaN } : own.ground;
            expect(own.lines.map(l => l.text)).toEqual(['Sold half of it here, and', 'the rest a day later', '', 'Ask Sato']);
            expect(ground.x).toBeGreaterThanOrEqual(plot.x);
            expect(ground.x + ground.width).toBeLessThanOrEqual(plot.x + plot.width);
            expect(ground.y).toBeGreaterThanOrEqual(plot.y);
        }
    });

    it('ADR-0942: an arrow has its head at the end it points at, where that is in sight', () => {
        const arrow = line({ at: march, value: 100 }, { at: march + 3, value: 110 }, { kind: 'arrow' });
        expect(elementAt(chart.one(arrow).head, 0)).toEqual([near(chart.x(march + 3)), near(chart.y(110))]);
        expect(laid(days, { from: march, to: march + 2 }).one(arrow).head).toEqual([]);
    });
});

describe('what a place on the plot is (ADR-0942)', () => {
    it('ADR-0942, CH-81: the nearest position and the drawn value that is near, as the data has it; elsewhere a value rounded to what a pixel tells', () => {
        const chart = laid(days);
        const [x, y] = [chart.x(march + 1), chart.y(104.37)];
        expect(chart.end(x + 9, y - 6)).toEqual({ end: { at: march + 1, value: 104.37 }, axis: 'left' });
        // A pixel is some 0.06, and so the step 0.1; with Alt nothing draws it.
        expect(chart.end(x, chart.y(102.04))).toEqual({ end: { at: march + 1, value: 102 }, axis: 'left' });
        expect(chart.end(x, y, { free: true })).toEqual({ end: { at: march + 1, value: 104.4 }, axis: 'left' });
    });

    it('ADR-0942, CH-81: a candle\'s four prices, and the axis of the series whose value it takes', () => {
        const chart = laid({
            axis: { values: 'dates' }, series: [
                { id: 'c', name: 'C', kind: 'priceRange', bars: [0, 1, 2].map(i => ({ x: march + i, open: 100 + i, high: 109.13, low: 95.5, close: 104 + i })) },
                level('r', [1, 2.25, 3], { axis: 'right' }, i => march + i),
            ],
        });
        const x = chart.x(march + 1);
        expect([109.13, 95.5, 101, 105].map(v => chart.end(x, chart.y(v) + 2)?.end.value)).toEqual([109.13, 95.5, 101, 105]);
        expect(chart.end(x, chart.y(2.25, 'right'))).toEqual({ end: { at: march + 1, value: 2.25 }, axis: 'right' });
        // An end of a Sketch that has an axis stays on it.
        expect(chart.end(x, chart.y(2.25, 'right'), { on: 'left' })?.axis).toBe('left');
    });

    it('ADR-0942, CH-81: a name with its place, a rounded place on an axis of numbers, a mark of a scatter whole, and nothing without an axis', () => {
        const names = laid(desks(['Rates', 'FX', 'Credit'], [5, 7, 3]));
        expect(names.end(names.x(1) - 20, names.y(7) + 3)).toEqual({ end: { at: 1, name: 'FX', value: 7 }, axis: 'left' });
        const numbers = laid({ axis: { values: 'numbers' }, series: [level('n', [1, 10, 100], {}, i => i * 10)] });
        expect(numbers.end(numbers.x(7.03), numbers.y(50))?.end).toEqual({ at: 7.05, value: 50 });
        expect(numbers.end(numbers.x(10) + 3, numbers.y(50))?.end.at).toBe(10);
        const scatter = laid({ axis: { values: 'numbers' }, series: [{ id: 'o', name: 'O', kind: 'observation', points: [{ x: 1.234, y: 5.678 }, { x: 9, y: 9 }] }] });
        const mark = elementAt(scatter.scene.marks, 0);
        expect(scatter.end(mark.x + 4, mark.y - 4)?.end).toEqual({ at: 1.234, value: 5.678 });
        expect(laid({ axis: { values: 'dates' }, series: [] }).end(300, 100)).toBeUndefined();
    });

    it('ADR-0942, CH-85: the nearest Sketch within reach, the later of two as near, by its strokes and its texts\' ground and never by the inside of a box', () => {
        const chart = laid(days);
        const { placed } = chart.place(
            line({ at: march, value: 98 }, { at: march + 4, value: 110 }, { id: 'box', kind: 'area' }), { id: 'low', kind: 'level', from: { value: 100 } }, { id: 'same', kind: 'level', from: { value: 100 } },
        );
        const at = (x: number, y: number): string | undefined => sketchAt(placed, 0, x, y, 6)?.sketch.id;
        expect([at(300, chart.y(100) + 5), at(300, chart.y(105)), at(300, chart.y(110) - 1), at(300, chart.y(103))]).toEqual(['same', undefined, 'box', undefined]);
        expect(sketchAt(placed, 1, 300, chart.y(100), 6)).toBeUndefined();
        const note = chart.place({ id: 'n', kind: 'note', from: { at: march + 2, value: 104 }, text: 'Here' }).placed;
        const ground = elementAt(elementAt(note, 0).texts, 0).ground;
        expect(ground === null ? undefined : sketchAt(note, 0, ground.x + 3, ground.y + 3, 6)?.sketch.id).toBe('n');
    });
});

describe('a Sketch moved (ADR-0942)', () => {
    it('ADR-0942, CH-81: goes whole, by as many positions and as much in value, and stops at the ends of the axis', () => {
        const chart = laid(days);
        const sketch = line({ at: march, value: 98 }, { at: march + 2, value: 104.37 });
        const slot = chart.x(march + 1) - chart.x(march);
        expect(chart.move(sketch, { x: slot * 1.2, y: chart.y(105) - chart.y(100) })).toEqual(line({ at: march + 1, value: 103 }, { at: march + 3, value: 109.37 }));
        expect(chart.move(sketch, { x: slot * 9, y: 0 })).toEqual(line({ at: march + 2, value: 98 }, { at: march + 4, value: 104.37 }));
        expect(chart.move(sketch, { x: 0, y: 0, steps: -1 })).toEqual(sketch);
        expect(chart.move(sketch, { x: 0, y: 0, steps: 1 }, 'to')).toEqual(line({ at: march, value: 98 }, { at: march + 3, value: 104.37 }));
        expect(chart.move({ ...sketch, panel: 'gone' }, { x: 9, y: 9 })).toBeUndefined();
    });

    it('ADR-0942, CH-81: from name to name, along numbers by a rounded step, and on a logarithmic axis by as many times', () => {
        const names = laid(desks(['Rates', 'FX', 'Credit'], [5, 7, 3]));
        const note: Sketch = { id: 'n', kind: 'note', from: { at: 0, name: 'Rates', value: 5 }, text: 'x' };
        expect(names.move(note, { x: 0, y: 0, steps: 5 })?.from).toEqual({ at: 2, name: 'Credit', value: 5 });
        const numbers = laid({ axis: { values: 'numbers' }, series: [level('n', [1, 10, 100], {}, i => i * 10)] }, { yScale: 'logarithmic' });
        const moved = numbers.move(line({ at: 2, value: 10 }, { at: 4.5, value: 20 }), { x: numbers.x(5) - numbers.x(2), y: numbers.y(30) - numbers.y(10) });
        expect(moved?.from).toEqual({ at: 5, value: near(30) });
        expect(moved?.to).toEqual({ at: 7.5, value: near(60) });
        expect(numbers.move({ id: 'l', kind: 'level', from: { value: 10 } }, { x: 50, y: 0 })?.from).toEqual({ value: 10 });
    });
});

it('ADR-0942: every kind draws something where it stands in the middle of a plot', () => {
    const chart = laid(days);
    for (const kind of sketchKinds) {
        const [from, to] = kind === 'level' ? [{ value: 101 }] : kind === 'upright' ? [{ at: march + 1 }] : kind === 'note' ? [{ at: march + 1, value: 101 }] : [{ at: march + 1, value: 101 }, { at: march + 3, value: 107 }];
        const sketch: Sketch = { id: kind, kind, from: defined(from, 'its first end'), ...(to === undefined ? {} : { to }), text: 'Said' };
        expect(() => { checkSketches([sketch]); }).not.toThrow();
        const own = chart.one(sketch);
        expect([kind, own.lines.length + own.thin.length > 0, own.handles.some(h => h.part === 'whole'), own.says.endsWith(': Said')]).toEqual([kind, true, true, true]);
        expect(own.texts.flatMap(t => t.lines.map(l => l.text))).toContain('Said');
    }
});
