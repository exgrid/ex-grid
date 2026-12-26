// @vitest-environment happy-dom
// Layer 2 (ADR-0934): the strip under a chart's plots that draws the whole, and the frame on it that is moved and stretched.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import { distributionOf } from '../src/distributions';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { ChartSync } from '../src/dom/chart-sync';
import { japaneseChartWords } from '../src/dom/chart-words';
import { createChart, type ChartHandle } from '../src/dom/create-chart';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
    vi.useRealTimers();
});

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle; readonly raised: (ChartRange | null)[]; readonly options: ChartOptions }

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const raised: (ChartRange | null)[] = [];
    const options: ChartOptions = { definition, width: 800, height: 300, onRangeChanged: range => { raised.push(range); }, ...more };
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, chart, raised, options };
}

const found = (root: ParentNode, selector: string): HTMLElement => {
    const element = root.querySelector(selector);
    if (!(element instanceof HTMLElement)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
};

const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
// A line of a hundred and one positions, 0 to 100.
const line = (options: Partial<ChartDefinitionOptions> = {}, xs: readonly number[] = upTo(101)): ChartDefinition => new ChartDefinition({
    axis: { values: 'numbers', navigator: true },
    series: [{ id: 'a', name: 'A', kind: 'level', points: xs.map(x => ({ x, y: 10 + (x % 7) })) }], ...options,
});
// The first days of `count` months from January 2024, whose ticks stand in their years (ADR-0946).
const months = (count: number): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates', grouped: true, navigator: true },
    series: [{ id: 'n', name: 'NAV', kind: 'level', points: upTo(count).map(i => ({ x: datePosition(new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10)), y: i % 5 })) }],
});
const written = (definition: ChartDefinition): (string | null)[] => [...mount(definition, { width: 700 }).root.querySelectorAll('.ex-chart-navigator .ex-chart-tick')].map(text => text.textContent);
const names = (count: number): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: upTo(count).map(i => `Desk ${String(i + 1)}`), navigator: true },
    series: [{ id: 'p', name: 'P&L', kind: 'amount', points: upTo(count).map(x => ({ x, y: x + 1 })) }],
});

// A run of boxes that began `day` days after a Monday (ADR-0943).
const run = (day: number, open: number, close: number): { x: number; open: number; high: number; low: number; close: number } =>
    ({ x: datePosition('2026-01-05') + day, open, high: Math.max(open, close), low: Math.min(open, close), close });

const hit = (root: HTMLElement): HTMLElement => found(root, '.ex-chart-navigator-hit');
const frame = (root: HTMLElement): HTMLElement => found(root, '.ex-chart-navigator-frame');
const handle = (root: HTMLElement, end: 'from' | 'to'): HTMLElement => found(root, `.ex-chart-navigator-${end}`);
const left = (layer: HTMLElement): number => parseFloat(layer.style.left);
const width = (layer: HTMLElement): number => parseFloat(layer.style.width);
const spoken = (root: HTMLElement): (string | null)[] => [handle(root, 'from'), handle(root, 'to')].map(end => end.getAttribute('aria-valuetext'));

// A pointer over `target`, where `share` of the axis lies: the browser says it against the element the event is on.
function point(root: HTMLElement, type: string, target: HTMLElement, share: number, more: Partial<PointerEventInit> = {}): void {
    const x = left(hit(root)) + share * width(hit(root));
    const offsets = { offsetX: x - left(target), offsetY: 10 };
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: 10, ...more, ...offsets }));
}

// A press on `target` at `from`, moves as far as `to`, and a lift: once pressed, the strip hears it.
function drag(root: HTMLElement, target: HTMLElement, from: number, to: readonly number[], more: Partial<PointerEventInit> = {}): void {
    point(root, 'pointerdown', target, from, more);
    to.forEach(share => { point(root, 'pointermove', hit(root), share, more); });
    const last = to.at(-1);
    point(root, 'pointerup', hit(root), last === undefined ? from : last, more);
}

const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
};

describe('the strip (ADR-0934)', () => {
    it('ADR-0947, CH-95: draws the outlines of a Distribution and none of its dots, which have no room there', () => {
        const { root } = mount(new ChartDefinition({
            axis: { values: 'numbers', navigator: true },
            series: [{
                id: 'p', name: 'P&L', kind: 'distribution',
                distribution: distributionOf(upTo(4).map(x => ({ x, values: upTo(40).map(i => 10 * x + (i * 7) % 20) })), { outline: true, dots: true }),
            }],
        }));
        const paths = (within: string): number[] => ['outlines', 'dots'].map(part => root.querySelectorAll(`${within} .ex-chart-box-${part}`).length);
        expect(paths('.ex-chart-stage')).toEqual([1, 1]);
        expect(paths('.ex-chart-navigator')).toEqual([1, 0]);
    });

    it('ADR-0934, CH-72: stands under the plots, named, with the whole on it however far the chart is narrowed, and its frame round what is shown', () => {
        const { root, chart, options } = mount(line(), { range: { from: 20, to: 40 } });
        const strip = found(root, '.ex-chart-navigator');
        expect(found(root, '.ex-chart-stage').nextElementSibling).toBe(strip);
        expect([strip.getAttribute('role'), strip.getAttribute('aria-label')]).toEqual(['group', 'Range shown']);
        expect(strip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
        expect((left(frame(root)) - left(hit(root))) / width(hit(root))).toBeCloseTo(0.2, 3);
        expect(width(frame(root)) / width(hit(root))).toBeCloseTo(0.2, 3);

        // What is drawn of the whole is not drawn again as the window moves.
        const marks = strip.querySelector('.ex-chart-navigator-marks');
        expect(marks?.querySelectorAll('path').length).toBeGreaterThan(0);
        chart.update({ ...options, range: { from: 60, to: 80 } });
        expect(strip.querySelector('.ex-chart-navigator-marks')).toBe(marks);
        expect((left(frame(root)) - left(hit(root))) / width(hit(root))).toBeCloseTo(0.6, 3);

        // It goes with its data.
        chart.update({ ...options, definition: line({}, upTo(51)), range: null });
        expect(strip.querySelector('.ex-chart-navigator-marks')).not.toBe(marks);
        expect([frame(root).hidden, spoken(root)]).toEqual([true, ['0', '50']]);
    });

    it('ADR-0934: holds the bars at its ends whole, as the plots do, and reaches the edges of the strip where everything is shown', () => {
        const bars = line({ series: [{ id: 'p', name: 'P&L', kind: 'amount', points: upTo(21).map(x => ({ x, y: x + 1 })) }] });
        const { root, chart, options } = mount(bars, { range: { from: 5, to: 10 } });
        const ends = (): [number, number] => [left(frame(root)) - left(hit(root)), left(frame(root)) + width(frame(root)) - left(hit(root))];
        // The room of one bar: twenty steps, and half a bar at either edge.
        const bar = width(hit(root)) / 21;
        expect([ends()[0] / bar, ends()[1] / bar]).toEqual([expect.closeTo(5, 1), expect.closeTo(11, 1)]);
        chart.update({ ...options, range: { from: 0, to: 19 } });
        expect([ends()[0] / bar, ends()[1] / bar]).toEqual([expect.closeTo(0, 1), expect.closeTo(20, 1)]);
    });

    it('ADR-0934: is there only where the axis asks for it and there is something to narrow, and goes when it does not', () => {
        const { root, chart, options } = mount(line());
        expect(root.querySelector('.ex-chart-navigator')).not.toBeNull();
        chart.update({ ...options, definition: line({ axis: { values: 'numbers' } }) });
        expect(root.querySelector('.ex-chart-navigator')).toBeNull();
        chart.update({ ...options, definition: line({}, [0, 1]) });
        expect(root.querySelector('.ex-chart-navigator')).toBeNull();
        chart.update({ ...options, definition: line({ notes: ['Said under it.'] }) });
        // The notes stay under it.
        expect(found(root, '.ex-chart-navigator').nextElementSibling).toBe(found(root, '.ex-chart-notes'));
    });

    it('ADR-0934: writes the dates or the numbers of the whole under it, and no name twice', () => {
        expect(mount(line()).root.querySelectorAll('.ex-chart-navigator .ex-chart-tick').length).toBeGreaterThan(1);
        expect(mount(names(12)).root.querySelectorAll('.ex-chart-navigator .ex-chart-tick')).toHaveLength(0);
    });

    it('ADR-0946: names the years the months stand in, and the months themselves where there is one year', () => {
        expect(written(months(37))).toEqual(['2024', '2025', '2026']);
        expect(written(months(12))).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    });

    it('ADR-0934: hides in the strip what the legend hid in the plots, and draws a mark of a scatter as a dot', () => {
        const { root, chart, options } = mount(line({
            series: [{ id: 'a', name: 'A', kind: 'level', points: upTo(9).map(x => ({ x, y: x })) }, { id: 'b', name: 'B', kind: 'level', points: upTo(9).map(x => ({ x, y: 9 - x })) }],
        }));
        const drawn = (): (string | null)[] => [...root.querySelectorAll('.ex-chart-navigator [data-series]')].map(s => s.getAttribute('data-series'));
        expect(drawn()).toEqual(['a', 'b']);
        chart.update({ ...options, hiddenSeries: ['a'] });
        expect(drawn()).toEqual(['b']);

        const scatter = mount(line({ series: [{ id: 'o', name: 'O', kind: 'observation', points: upTo(9).map(x => ({ x, y: x })) }] })).root;
        expect(scatter.querySelectorAll('.ex-chart-navigator .ex-chart-markers')).toHaveLength(2);
        expect([...scatter.querySelectorAll('.ex-chart-navigator .ex-chart-markers')].map(m => m.getAttribute('d'))).toEqual(['', '']);
        expect(found(scatter, '.ex-chart-navigator').querySelector('.ex-chart-navigator-dots')?.getAttribute('d')?.match(/h0/g)).toHaveLength(9);
    });

    it('ADR-0943: draws a column of X or O as a bar in the strip, hollow or filled, where the plot draws its marks', () => {
        const { root } = mount(new ChartDefinition({
            axis: { values: 'dates', packed: true, navigator: true },
            series: [{ id: 'p', name: 'Price', kind: 'priceRange', bars: [run(0, 10, 14), run(3, 13, 10), run(9, 11, 16)], inBoxes: { size: 1, as: 'columns' } }],
        }));
        const pieces = (from: string, look: string): number => [...found(root, from).querySelectorAll(`${look}[d]`)].reduce((sum, p) => sum + String(p.getAttribute('d')).split('M').length - 1, 0);
        expect([pieces('.ex-chart-stage', '.ex-chart-columns-rise') > 0, pieces('.ex-chart-navigator', '.ex-chart-columns')]).toEqual([true, 0]);
        expect([pieces('.ex-chart-navigator', '.ex-chart-rising'), pieces('.ex-chart-navigator', '.ex-chart-falling')]).toEqual([2, 1]);
    });

    it('ADR-0934: says its words in the page\'s language', () => {
        const { root } = mount(line(), { label: japaneseChartWords });
        expect([found(root, '.ex-chart-navigator'), handle(root, 'from'), handle(root, 'to')].map(e => e.getAttribute('aria-label'))).toEqual(['表示している範囲', '開始', '終了']);
    });
});

describe('the frame by a pointer (ADR-0934)', () => {
    it('ADR-0934, CH-72: is moved by its middle at its width, the plots with it, and the page is told once, when it is let go', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        point(root, 'pointerdown', frame(root), 0.25);
        expect(spoken(root)).toEqual(['20', '40']);
        [0.3, 0.41, 0.55].forEach(share => { point(root, 'pointermove', hit(root), share); });
        expect([spoken(root), raised]).toEqual([['50', '70'], []]);
        point(root, 'pointerup', hit(root), 0.55);
        expect(raised).toEqual([{ from: 50, to: 70 }]);
    });

    it('ADR-0934: goes no further than the data, and comes back with the pointer at once', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        drag(root, frame(root), 0.3, [1, 0.95]);
        expect(raised).toEqual([{ from: 80, to: 100 }]);
        drag(root, frame(root), 0.9, [1, 0.8]);
        expect(raised.at(-1)).toEqual({ from: 70, to: 90 });
    });

    it('ADR-0934, CH-72: a handle moves its own end, and stops two positions from the other', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        drag(root, handle(root, 'to'), 0.4, [0.62]);
        expect(raised).toEqual([{ from: 20, to: 62 }]);
        drag(root, handle(root, 'from'), 0.2, [0.5, 0.95]);
        expect(raised.at(-1)).toEqual({ from: 61, to: 62 });
        drag(root, handle(root, 'to'), 0.62, [0.1]);
        expect(raised.at(-1)).toEqual({ from: 61, to: 62 });
        // To both ends it is the whole again.
        drag(root, handle(root, 'to'), 0.62, [1]);
        drag(root, handle(root, 'from'), 0.61, [0]);
        expect(raised.at(-1)).toBeNull();
    });

    it('ADR-0934, CH-72: a frame has its middle to be moved by however narrow it is, at the edges of the chart too', () => {
        for (const range of [{ from: 98, to: 100 }, { from: 0, to: 2 }, { from: 50, to: 52 }, { from: 60, to: 100 }]) {
            const { root } = mount(line(), { range });
            const [start, wide] = [left(frame(root)), width(frame(root))];
            const [from, to] = [handle(root, 'from'), handle(root, 'to')];
            expect(left(from) + width(from)).toBeLessThanOrEqual(start + wide / 3 + 0.01);
            expect(left(to)).toBeGreaterThanOrEqual(start + 2 * wide / 3 - 0.01);
            expect([left(from) >= 0, left(to) + width(to) <= 800.01]).toEqual([true, true]);
        }
        // Where the frame has the room, a handle at the edge is as wide as a finger needs.
        const wide = mount(line(), { range: { from: 60, to: 100 } }).root;
        expect([width(handle(wide, 'from')), width(handle(wide, 'to'))]).toEqual([24, 24]);
    });

    it('ADR-0934: does not jump to a pointer that took a handle beside its middle', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        drag(root, handle(root, 'to'), 0.41, [0.51]);
        expect(raised).toEqual([{ from: 20, to: 50 }]);
    });

    it('ADR-0934, CH-72: a press beside it brings it there, its middle under the pointer, and a drag goes on from there', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        point(root, 'pointerdown', hit(root), 0.7);
        expect([spoken(root), raised]).toEqual([['60', '80'], []]);
        point(root, 'pointermove', hit(root), 0.75);
        point(root, 'pointerup', hit(root), 0.75);
        expect(raised).toEqual([{ from: 65, to: 85 }]);
        // Near the end it stops there.
        drag(root, hit(root), 0.02, []);
        expect(raised.at(-1)).toEqual({ from: 0, to: 20 });
    });

    it('ADR-0934: while everything is shown a drag across draws it, a press alone does nothing, and a double click returns the whole', () => {
        const { root, raised } = mount(line());
        drag(root, hit(root), 0.5, []);
        drag(root, hit(root), 0.5, [0.503]);
        expect(raised).toEqual([]);
        drag(root, hit(root), 0.5, [0.45, 0.3]);
        expect(raised).toEqual([{ from: 30, to: 50 }]);
        frame(root).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        expect([raised.at(-1), frame(root).hidden]).toEqual([null, true]);
    });

    it('ADR-0934: of names it holds as many as it did, and one at the least', () => {
        const { root, raised } = mount(names(20), { range: { from: 2, to: 6 } });
        expect(spoken(root)).toEqual(['Desk 3', 'Desk 7']);
        drag(root, frame(root), 0.2, [0.33]);
        expect(raised).toEqual([{ from: 5, to: 9 }]);
        drag(root, handle(root, 'from'), 0.25, [0.9]);
        expect(raised.at(-1)).toEqual({ from: 9, to: 9 });
    });

    it('ADR-0934: narrows a scatter along its axis alone, and leaves what was narrowed up it', () => {
        const scatter = line({ series: [{ id: 'o', name: 'O', kind: 'observation', points: upTo(101).map(x => ({ x, y: x })) }] });
        const free = mount(scatter, { range: { from: 20, to: 40 } });
        drag(free.root, frame(free.root), 0.3, [0.4]);
        expect(free.raised.map(range => range !== null && ['yFrom', 'yTo'].some(key => key in range))).toEqual([false]);
        const held = mount(scatter, { range: { from: 20, to: 40, yFrom: 10, yTo: 60 } });
        drag(held.root, frame(held.root), 0.3, [0.4]);
        expect(held.raised[0]).toMatchObject({ yFrom: 10, yTo: 60 });
    });

    it('ADR-0934: a finger beside it that goes on to scroll the page changes nothing, and one lifted there brings it', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        const touch = { pointerType: 'touch' };
        point(root, 'pointerdown', hit(root), 0.7, touch);
        point(root, 'pointercancel', hit(root), 0.7, touch);
        expect([spoken(root), raised]).toEqual([['20', '40'], []]);
        drag(root, hit(root), 0.7, [], touch);
        expect(raised).toEqual([{ from: 60, to: 80 }]);
        drag(root, hit(root), 0.3, [0.2], touch);
        expect(raised.at(-1)).toEqual({ from: 10, to: 30 });
    });

    it('ADR-0934: another pointer changes nothing while one holds it', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        point(root, 'pointerdown', frame(root), 0.3);
        point(root, 'pointerdown', hit(root), 0.9, { pointerId: 2 });
        point(root, 'pointermove', hit(root), 0.95, { pointerId: 2 });
        point(root, 'pointermove', hit(root), 0.4);
        point(root, 'pointerup', hit(root), 0.95, { pointerId: 2 });
        expect([spoken(root), raised]).toEqual([['30', '50'], []]);
        point(root, 'pointerup', hit(root), 0.4);
        expect(raised).toEqual([{ from: 30, to: 50 }]);
    });

    it('ADR-0934, spine rule 6: tells what a drag came to when the page takes the strip away under it', () => {
        const { root, chart, raised, options } = mount(line(), { range: { from: 20, to: 40 } });
        point(root, 'pointerdown', frame(root), 0.3);
        point(root, 'pointermove', hit(root), 0.4);
        chart.update({ ...options, definition: line({ axis: { values: 'numbers' } }) });
        expect(raised).toEqual([{ from: 30, to: 50 }]);
    });

    it('ADR-0934: moves the charts it is read together with, which are told with it', () => {
        const sync = new ChartSync();
        const one = mount(line(), { sync, range: { from: 20, to: 40 } });
        const two = mount(line(), { sync, range: { from: 20, to: 40 } });
        point(one.root, 'pointerdown', frame(one.root), 0.3);
        point(one.root, 'pointermove', hit(one.root), 0.4);
        expect(spoken(two.root)).toEqual(['30', '50']);
        point(one.root, 'pointerup', hit(one.root), 0.4);
        expect([one.raised, two.raised]).toEqual([[{ from: 30, to: 50 }], [{ from: 30, to: 50 }]]);
    });
});

describe('the frame by the keyboard (ADR-0934)', () => {
    it('ADR-0934, CH-73: each handle is a slider that says where it stands, and is stepped by a position, a tenth of them, or as far as it goes', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        const [from, to] = [handle(root, 'from'), handle(root, 'to')];
        expect([from, to].map(h => ['role', 'tabindex', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map(a => h.getAttribute(a))))
            .toEqual([['slider', '0', 'Start', '0', '100', '20', '20'], ['slider', '0', 'End', '0', '100', '40', '40']]);
        const steps: readonly (readonly [HTMLElement, string, readonly [string, string]])[] = [
            [from, 'ArrowRight', ['21', '40']], [from, 'ArrowUp', ['22', '40']], [from, 'ArrowLeft', ['21', '40']], [from, 'ArrowDown', ['20', '40']],
            [from, 'PageDown', ['10', '40']], [from, 'PageDown', ['0', '40']], [from, 'PageUp', ['10', '40']], [from, 'End', ['39', '40']], [from, 'ArrowRight', ['39', '40']],
            [to, 'PageUp', ['39', '50']], [to, 'End', ['39', '100']], [to, 'Home', ['39', '40']], [from, 'Home', ['0', '40']],
        ];
        for (const [end, key, shown] of steps) {
            end.focus();
            press(end, key);
            expect([key, spoken(root)]).toEqual([key, shown]);
            expect(document.activeElement).toBe(end);
        }
        // Told as each key is let go, and not where it changed nothing.
        expect(raised).toHaveLength(steps.length - 1);
    });

    it('ADR-0934, CH-73: a key held on a handle steps it as it repeats, and the page is told once, when it is let go', () => {
        vi.useFakeTimers();
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        const to = handle(root, 'to');
        to.focus();
        for (const waited of [1000, 500, 500]) {
            to.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, repeat: waited < 1000 }));
            vi.advanceTimersByTime(waited);
        }
        expect([spoken(root), raised]).toEqual([['20', '43'], []]);
        to.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
        expect(raised).toEqual([{ from: 20, to: 43 }]);
    });

    it('ADR-0934: leaves every other key, and one held with Ctrl, to the page', () => {
        const { root, raised } = mount(line(), { range: { from: 20, to: 40 } });
        const from = handle(root, 'from');
        for (const [key, init] of [['a', {}], ['Tab', {}], ['ArrowRight', { ctrlKey: true }], ['ArrowRight', { altKey: true }]] as const) {
            const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
            from.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);
        }
        expect(raised).toEqual([]);
    });
});

const at = (date: string): number => datePosition(date);
const closes = (from: number, to: number, options: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates', navigator: true, periods: ['1 month', '1 year'] },
    series: [{ id: 'c', name: 'Close', kind: 'level', points: upTo(to - from + 1).map(i => ({ x: from + i, y: 100 + ((from + i) % 5) })) }], ...options,
});

describe('a chart that holds a part (ADR-0934, ADR-0344)', () => {
    const [first, last] = [at('2026-01-01'), at('2026-12-24')];

    it('ADR-0934, CH-73: draws the whole it is a part of, moves its window over that, and counts its periods in it', () => {
        const range = { from: at('2026-06-01'), to: at('2026-06-30') };
        const whole = closes(first, last);
        const { root, raised } = mount(closes(range.from, range.to, { whole }), { range });
        expect(spoken(root)).toEqual(['2026-06-01', '2026-06-30']);
        expect(left(frame(root))).toBeGreaterThan(left(hit(root)) + 100);
        // The year asked for is longer than what the whole holds, and the month is not.
        const buttons = [...root.querySelectorAll('.ex-chart-periods button')];
        expect(buttons.map(b => [b.textContent, b.hasAttribute('disabled')])).toEqual([['1M', false], ['1Y', true]]);
        drag(root, handle(root, 'to'), (range.to - first) / (last - first), [1]);
        expect(raised.at(-1)).toMatchObject({ from: range.from, to: last });
    });

    it('ADR-0934: with no whole named, what it holds stands where it lies in what was seen, and is not stretched over the strip', () => {
        const { root, chart, options } = mount(closes(first, last));
        const range = { from: at('2026-06-01'), to: at('2026-06-30') };
        chart.update({ ...options, definition: closes(range.from, range.to), range });
        const transform = found(root, '.ex-chart-navigator').querySelector('.ex-chart-navigator-marks')?.getAttribute('transform');
        const share = Number(/^matrix\((\S+) /.exec(String(transform))?.[1]);
        expect(share).toBeCloseTo((range.to - range.from) / (last - first), 5);
        // The ticks are those of its own stretch, which has no room there.
        expect(root.querySelectorAll('.ex-chart-navigator .ex-chart-tick')).toHaveLength(0);
    });
});
