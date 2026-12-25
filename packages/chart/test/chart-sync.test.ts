// @vitest-environment happy-dom
// Layer 2 (ADR-0932): charts that share a Chart Sync are read and narrowed together, each in its own terms.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { ChartSync } from '../src/dom/chart-sync';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPoint } from '../src/model';
import { defined, elementAt } from '../src/must';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle }

function mount(definition: ChartDefinition, options: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const chart = createChart(root, { definition, ...options });
    mounted.push(chart);
    return { root, chart };
}

const found = (root: ParentNode, selector: string): HTMLElement => {
    const element = root.querySelector(selector);
    if (!(element instanceof HTMLElement)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
};

// One series over positions, or over names.
const line = (points: readonly ChartPoint[], options: Partial<ChartDefinitionOptions> = {}): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'dates' }, series: [{ id: 's', name: 'S', kind: 'level', points }], ...options });
const day = (d: number): number => datePosition(`2026-12-${String(d).padStart(2, '0')}`);
const days = (list: readonly number[]): ChartDefinition => line(list.map(d => ({ x: day(d), y: d })));
const names = (labels: readonly string[], down = false): ChartDefinition =>
    line(labels.map((_, x) => ({ x, y: x + 1 })), { axis: { values: 'labels', labels, down }, series: [{ id: 's', name: 'S', kind: 'amount', points: labels.map((_, x) => ({ x, y: x + 1 })) }] });

// The pointer at a share of a plot's width and height, as the browser reports it.
function point(root: HTMLElement, type: string, across: number, down = 0.5, init: PointerEventInit = {}): void {
    const layer = found(root, '.ex-chart-hit');
    const offsets = { offsetX: parseFloat(layer.style.width) * across, offsetY: parseFloat(layer.style.height) * down };
    layer.dispatchEvent(new PointerEvent(type, { button: 0, bubbles: true, pointerId: 1, clientX: 1000 * across, clientY: 1000 * down, ...offsets, ...init }));
}

const leave = (root: HTMLElement): void => { root.dispatchEvent(new PointerEvent('pointerleave')); };
const drag = (root: HTMLElement, from: number, to: number, down = 0.5, toDown = 0.5): void => {
    point(root, 'pointermove', from, down);
    point(root, 'pointerdown', from, down);
    point(root, 'pointermove', to, toDown);
    point(root, 'pointerup', to, toDown);
};
const reader = (root: HTMLElement): HTMLElement => found(root, '.ex-chart-reader');
const strike = (key: string, target: EventTarget): void => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); };

// The position the tooltip names, or null while none stands; and whether the guide does.
const read = (root: HTMLElement): string | null => {
    const at = root.querySelector('.ex-chart-tooltip-position');
    return at === null ? null : at.textContent;
};
const guided = (root: HTMLElement): boolean => root.querySelector('.ex-chart-guide') !== null;

const heard = (): { readonly ranges: (ChartRange | null)[]; readonly onRangeChanged: (range: ChartRange | null) => void } => {
    const ranges: (ChartRange | null)[] = [];
    return { ranges, onRangeChanged: range => { ranges.push(range); } };
};
const reset = (root: HTMLElement): void => { found(root, '.ex-chart-hit').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); };
const lastRange = (ranges: readonly (ChartRange | null)[]): ChartRange => {
    const range = elementAt(ranges, ranges.length - 1);
    if (range === null) {
        throw new Error('The chart last raised the whole range.');
    }
    return range;
};

const month = (first: number, count: number): number[] => Array.from({ length: count }, (_, i) => first + i);

describe('one reading (ADR-0932)', () => {
    it('ADR-0932, CH-66: what the pointer reads on one is read on the others at the same date, and goes when it leaves', () => {
        const sync = new ChartSync();
        const a = mount(days(month(1, 21)), { sync, width: 900 });
        const b = mount(days(month(1, 21)), { sync, width: 400 });
        const alone = mount(days(month(1, 21)));
        point(a.root, 'pointermove', 0.5);
        expect([read(a.root), read(b.root), read(alone.root)]).toEqual(['2026-12-11', '2026-12-11', null]);
        expect([guided(b.root), guided(alone.root)]).toEqual([true, false]);
        point(a.root, 'pointermove', 1);
        expect(read(b.root)).toBe('2026-12-21');
        leave(a.root);
        expect([read(a.root), read(b.root), guided(b.root)]).toEqual([null, null, false]);
    });

    it('ADR-0932: a chart with no point there reads its nearest and names it, and past its first or last position nothing', () => {
        const sync = new ChartSync();
        const a = mount(days(month(1, 21)), { sync });
        const weekly = mount(days([5, 12]), { sync });
        const readAt = (across: number): string | null => {
            point(a.root, 'pointermove', across);
            return read(weekly.root);
        };
        expect([0.1, 0.2, 0.3, 0.45, 0.55, 0.6].map(readAt)).toEqual([null, '2026-12-05', '2026-12-05', '2026-12-12', '2026-12-12', null]);
        expect([read(a.root), guided(weekly.root)]).toEqual(['2026-12-13', false]);
    });

    it('ADR-0932, ADR-0816: a day read among moments is its last, and a moment read among days is its day', () => {
        const sync = new ChartSync();
        const daily = mount(days([20, 21, 22]), { sync });
        const intraday = mount(line([20, 21, 22].flatMap(d => [9.5, 12, 16].map(hour => ({ x: day(d) + hour / 24, y: hour })))), { sync });
        point(daily.root, 'pointermove', 0.5);
        expect(read(intraday.root)).toBe('2026-12-21 16:00');
        point(daily.root, 'pointermove', 1);
        expect(read(intraday.root)).toBe('2026-12-22 16:00');
        leave(daily.root);
        point(intraday.root, 'pointermove', 1);
        expect([read(intraday.root), read(daily.root)]).toEqual(['2026-12-22 16:00', '2026-12-22']);
    });

    it('ADR-0932: on an axis of names it is the name, wherever it stands, and a name that is missing or stands twice is not read', () => {
        const sync = new ChartSync();
        const a = mount(names(['Rates', 'Credit', 'FX', 'Equities']), { sync });
        const b = mount(names(['Equities', 'FX', 'Rates', 'FX'], true), { sync });
        const readAt = (index: number): string | null => {
            point(a.root, 'pointermove', (index + 0.5) / 4);
            return read(b.root);
        };
        expect([0, 1, 2, 3].map(readAt)).toEqual(['Rates', null, null, 'Equities']);
        // Nor is one of two read elsewhere, whose name says not which it is.
        point(b.root, 'pointermove', 0.5, 0.9);
        expect([read(b.root), read(a.root)]).toEqual(['FX', null]);
    });

    it('ADR-0932, ADR-0930: the last to read holds the reading, whether by a key, a tap or the pointer', () => {
        const sync = new ChartSync();
        const a = mount(days(month(1, 21)), { sync });
        const b = mount(days(month(1, 21)), { sync });
        reader(a.root).focus();
        strike('ArrowRight', reader(a.root));
        expect([read(a.root), read(b.root)]).toEqual(['2026-12-02', '2026-12-02']);
        point(b.root, 'pointermove', 0.5);
        expect([read(a.root), read(b.root)]).toEqual(['2026-12-11', '2026-12-11']);
        // The next key goes on from what is shown, as it does from the pointer's own reading.
        strike('ArrowRight', reader(a.root));
        expect([read(a.root), read(b.root)]).toEqual(['2026-12-12', '2026-12-12']);
        // The keyboard leaves, and the pointer still rests over the other: it is read again, on both.
        reader(a.root).blur();
        expect([read(a.root), read(b.root)]).toEqual(['2026-12-11', '2026-12-11']);
        leave(b.root);
        expect([read(a.root), read(b.root)]).toEqual([null, null]);
        point(b.root, 'pointerdown', 0, 0.5, { pointerType: 'touch' });
        point(b.root, 'pointerup', 0, 0.5, { pointerType: 'touch' });
        expect([read(a.root), read(b.root)]).toEqual(['2026-12-01', '2026-12-01']);
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        expect([read(a.root), read(b.root)]).toEqual([null, null]);
    });

    it('ADR-0932, ADR-0930: what is read elsewhere says nothing to a screen reader, names no current series and offers no click', () => {
        const sync = new ChartSync();
        const opening = line([], { axis: { values: 'labels', labels: ['Rates', 'Credit'], opens: [0, 1] }, series: ['Actual', 'Budget'].map((name, i) => ({
            id: name, name, kind: 'amount', points: [{ x: 0, y: 1 + i }, { x: 1, y: 4 - i }],
        })) });
        const a = mount(opening, { sync, onOpenedChanged: () => undefined });
        const b = mount(opening, { sync, onOpenedChanged: () => undefined });
        const before = reader(b.root).getAttribute('aria-valuetext');
        reader(a.root).focus();
        strike('ArrowRight', reader(a.root));
        expect(reader(a.root).getAttribute('aria-valuetext')).toBe('Credit: Budget 3, Press Enter to open');
        expect(reader(b.root).getAttribute('aria-valuetext')).toBe(before);
        expect([a, b].map(({ root }) => root.querySelectorAll('.ex-chart-tooltip-current').length)).toEqual([1, 0]);
        expect([a, b].map(({ root }) => root.querySelector('.ex-chart-tooltip-hint') !== null)).toEqual([true, false]);
    });

    it('ADR-0932, ADR-0583: Escape dismisses every tooltip, and the next position brings them back', () => {
        const sync = new ChartSync();
        const a = mount(days(month(1, 21)), { sync });
        const weekly = mount(days([1, 12, 21]), { sync });
        point(a.root, 'pointermove', 0.5);
        strike('Escape', document.body);
        expect([read(a.root), read(weekly.root), guided(a.root), guided(weekly.root)]).toEqual([null, null, true, true]);
        point(a.root, 'pointermove', 0.55);
        expect([read(a.root), read(weekly.root)]).toEqual(['2026-12-12', '2026-12-12']);
    });

    it('ADR-0932: a chart drawn anew, or handed the Chart Sync while the others are read, reads there too, and one that leaves lets go', () => {
        const sync = new ChartSync();
        const a = mount(days(month(1, 21)), { sync });
        const b = mount(days(month(1, 21)), { sync });
        point(a.root, 'pointermove', 0.5);
        b.chart.update({ definition: days([1, 9, 21]), sync });
        expect(read(b.root)).toBe('2026-12-09');
        const late = mount(days(month(1, 21)), { sync });
        expect(read(late.root)).toBe('2026-12-11');
        b.chart.update({ definition: days([1, 9, 21]) });
        expect([read(b.root), read(late.root)]).toEqual([null, '2026-12-11']);
        a.chart.destroy();
        expect(read(late.root)).toBeNull();
    });

    it('ADR-0932: axes that hold other values, and a scatter, hear nothing of each other', () => {
        const sync = new ChartSync();
        const dates = mount(days(month(1, 21)), { sync });
        const numbers = mount(line([{ x: 1, y: 1 }, { x: 2, y: 3 }], { axis: { values: 'numbers' } }), { sync });
        const scatter = mount(line([], { series: [{ id: 'o', name: 'O', kind: 'observation', points: month(1, 21).map(d => ({ x: day(d), y: d, row: d })) }] }), { sync });
        point(numbers.root, 'pointermove', 0);
        point(dates.root, 'pointermove', 0.5);
        expect([read(numbers.root), read(dates.root), read(scatter.root)]).toEqual(['1', '2026-12-11', null]);
        leave(numbers.root);
        expect([read(numbers.root), read(dates.root)]).toEqual([null, '2026-12-11']);
    });

    it('ADR-0932, ADR-0815: what happened, read in the strip of one, is read on the others at its date', () => {
        const sync = new ChartSync();
        const a = mount(new ChartDefinition({ axis: { values: 'dates' }, eventMarks: [{ at: day(9), text: 'The committee held', name: 'FOMC' }],
            series: [{ id: 's', name: 'S', kind: 'level', points: month(1, 21).map(d => ({ x: day(d), y: d })) }] }), { sync });
        const b = mount(days([1, 8, 15, 21]), { sync });
        reader(a.root).focus();
        ['PageDown', 'PageDown', 'PageDown', 'PageDown', 'ArrowUp'].forEach(key => { strike(key, reader(a.root)); });
        expect(a.root.querySelector('.ex-chart-tooltip-event')).not.toBeNull();
        expect(read(b.root)).toBe('2026-12-08');
    });

    it('ADR-0932: what is no ChartSync is refused by name', () => {
        // @ts-expect-error an untyped caller's
        expect(() => mount(days([1, 2]), { sync: 'desks' })).toThrow('An ExChart\'s sync is a ChartSync, the same one as the charts it is read and narrowed with (ADR-0932).');
    });
});

describe('one range (ADR-0932)', () => {
    it('ADR-0932, CH-67: a range narrowed on one narrows the others, each raising it as its own, and one returned to the whole returns them all', () => {
        const sync = new ChartSync();
        const [ha, hb] = [heard(), heard()];
        const a = mount(days(month(1, 21)), { sync, onRangeChanged: ha.onRangeChanged });
        const b = mount(days(month(1, 21)), { sync, onRangeChanged: hb.onRangeChanged, width: 400 });
        drag(a.root, 0.25, 0.75);
        const range = { from: day(6), to: day(16) };
        expect([ha.ranges, hb.ranges]).toEqual([[range], [range]]);
        point(b.root, 'pointermove', 0);
        expect(read(b.root)).toBe('2026-12-06');
        reset(b.root);
        expect([ha.ranges, hb.ranges]).toEqual([[range, null], [range, null]]);
    });

    it('ADR-0932: a page that holds one range for both hears it from each, and hands it back', () => {
        const sync = new ChartSync();
        const heardRange = vi.fn<(range: ChartRange | null) => void>();
        const definition = days(month(1, 21));
        let range: ChartRange | null = null;
        const charts: Mounted[] = [];
        const options = (): Partial<ChartOptions> => ({ sync, range, onRangeChanged: next => {
            heardRange(next);
            range = next;
            charts.forEach(({ chart }) => { chart.update({ definition, ...options() }); });
        } });
        charts.push(mount(definition, options()), mount(definition, options()));
        const [first] = charts;
        drag(defined(first, 'the first chart').root, 0.25, 0.75);
        // The other had it already, from the page, so nothing was left to raise.
        expect(heardRange.mock.calls).toEqual([[{ from: day(6), to: day(16) }]]);
        charts.forEach(({ root }) => {
            point(root, 'pointermove', 1);
            expect(read(root)).toBe('2026-12-16');
        });
    });

    it('ADR-0932: names are narrowed to as names, and a chart that does not hold them in a row keeps its range', () => {
        const sync = new ChartSync();
        const [hb, hc] = [heard(), heard()];
        const a = mount(names(['Rates', 'Credit', 'FX', 'Equities']), { sync });
        mount(names(['Total', 'Rates', 'Credit', 'FX']), { sync, onRangeChanged: hb.onRangeChanged });
        mount(names(['Credit', 'Total', 'FX']), { sync, onRangeChanged: hc.onRangeChanged });
        drag(a.root, 0.4, 0.6);
        expect([hb.ranges, hc.ranges]).toEqual([[{ from: 2, to: 3 }], []]);
    });

    it('ADR-0932, ADR-0816: days narrowed to are whole among moments, and moments narrow to the days they are in', () => {
        const sync = new ChartSync();
        const [ha, hb] = [heard(), heard()];
        const daily = mount(days([20, 21, 22, 23]), { sync, onRangeChanged: ha.onRangeChanged });
        const intraday = mount(line([20, 21, 22, 23].flatMap(d => [9.5, 12, 16].map(hour => ({ x: day(d) + hour / 24, y: hour })))), { sync, onRangeChanged: hb.onRangeChanged });
        drag(daily.root, 1 / 3, 2 / 3);
        expect(hb.ranges).toEqual([{ from: day(21), to: day(22) + 1439 / 1440 }]);
        reset(daily.root);
        drag(intraday.root, 0.35, 0.7);
        expect(lastRange(ha.ranges)).toEqual({ from: day(21), to: day(22) });
    });

    it('ADR-0932, ADR-0290: a scatter gives and takes the range along, and keeps its own up', () => {
        const sync = new ChartSync();
        const [ha, hb] = [heard(), heard()];
        const level = mount(line(points21(), { axis: { values: 'numbers' } }), { sync, onRangeChanged: ha.onRangeChanged });
        const scatter = mount(line([], { axis: { values: 'numbers' }, series: [{ id: 'o', name: 'O', kind: 'observation', points: points21() }] }), { sync, onRangeChanged: hb.onRangeChanged });
        drag(scatter.root, 0.2, 0.6, 0.2, 0.8);
        const drawn = lastRange(hb.ranges);
        expect(ha.ranges).toEqual([{ from: drawn.from, to: drawn.to }]);
        expect(drawn.yFrom).toBeTypeOf('number');
        drag(level.root, 0.25, 0.75);
        const { from, to } = lastRange(ha.ranges);
        expect(hb.ranges.at(-1)).toEqual({ from, to, yFrom: drawn.yFrom, yTo: drawn.yTo });
        reset(level.root);
        expect(hb.ranges.at(-1)).toBeNull();
    });

    it('ADR-0932, ADR-0272: a range the page hands one chart is its own, and a narrowing the host refused returns them all', () => {
        const sync = new ChartSync();
        const [ha, hb] = [heard(), heard()];
        const a = mount(days(month(1, 21)), { sync, onRangeChanged: ha.onRangeChanged });
        const b = mount(days(month(1, 21)), { sync, onRangeChanged: hb.onRangeChanged });
        b.chart.update({ definition: days(month(1, 21)), sync, onRangeChanged: hb.onRangeChanged, range: { from: day(3), to: day(4) } });
        point(a.root, 'pointermove', 0);
        expect([read(a.root), read(b.root), ha.ranges]).toEqual(['2026-12-01', null, []]);
        drag(a.root, 0.25, 0.75);
        a.chart.dropRange();
        expect([ha.ranges, hb.ranges]).toEqual([[{ from: day(6), to: day(16) }], [{ from: day(6), to: day(16) }, null]]);
    });
});

function points21(): ChartPoint[] {
    return Array.from({ length: 21 }, (_, i) => ({ x: i, y: Math.abs(10 - i) }));
}
