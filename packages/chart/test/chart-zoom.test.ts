// @vitest-environment happy-dom
// Layer 2 (ADR-0933): a chart is zoomed about the pointer and moved along its axis, and its page is told once, when the gesture is over.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { ChartSync } from '../src/dom/chart-sync';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { defined, elementAt } from '../src/must';

const mounted: ChartHandle[] = [];

beforeEach(() => { vi.useFakeTimers(); });

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
    vi.useRealTimers();
});

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle; readonly ranges: (ChartRange | null)[]; readonly options: ChartOptions }

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const ranges: (ChartRange | null)[] = [];
    const options: ChartOptions = { definition, onRangeChanged: range => { ranges.push(range); }, ...more };
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, chart, ranges, options };
}

const found = (root: ParentNode, selector: string): HTMLElement => {
    const element = root.querySelector(selector);
    if (!(element instanceof HTMLElement)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
};

// A value that may be null, which is there.
function there<T>(value: T | null | undefined, what: string): T {
    if (value === null || value === undefined) {
        throw new Error(`There is no ${what.replace(/^(the|a) /, '')}.`);
    }
    return value;
}

const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const line = (xs: readonly number[], more: Partial<ChartDefinitionOptions> = {}): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 's', name: 'S', kind: 'level', points: xs.map(x => ({ x, y: x })) }], ...more });
const bars = (count: number, down = false): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: upTo(count).map(i => `Desk ${String(i + 1)}`), down },
    series: [{ id: 's', name: 'S', kind: 'amount', points: upTo(count).map(x => ({ x, y: x + 1 })) }],
});
const days = (count: number): ChartDefinition => line(upTo(count).map(d => datePosition('2026-01-01') + d), { axis: { values: 'dates' } });
const scatter = (): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'o', name: 'O', kind: 'observation', points: upTo(101).map(x => ({ x, y: x })) }] });

const sizeOf = (layer: HTMLElement): { readonly width: number; readonly height: number } => ({ width: parseFloat(layer.style.width), height: parseFloat(layer.style.height) });

// An event at a share of a layer's width and height, as the browser reports it.
function at(layer: HTMLElement, across: number, down: number): { readonly offsetX: number; readonly offsetY: number } {
    const { width, height } = sizeOf(layer);
    return { offsetX: width * across, offsetY: height * down };
}

// happy-dom's WheelEvent is no MouseEvent, so it is one that says what a wheel turned.
function turn(root: HTMLElement, { deltaX = 0, deltaY = 0, deltaMode = 0, ...init }: WheelEventInit, across = 0.5): MouseEvent {
    const layer = found(root, '.ex-chart-hit');
    const event = new MouseEvent('wheel', { bubbles: true, cancelable: true, ...at(layer, across, 0.5), ...init });
    Object.defineProperties(event, { deltaX: { value: deltaX }, deltaY: { value: deltaY }, deltaMode: { value: deltaMode } });
    layer.dispatchEvent(event);
    return event;
}
const zoomIn = (root: HTMLElement, across = 0.5): MouseEvent => turn(root, { ctrlKey: true, deltaY: -100 }, across);
const zoomOut = (root: HTMLElement, across = 0.5): MouseEvent => turn(root, { ctrlKey: true, deltaY: 100 }, across);
const rest = (): void => { vi.advanceTimersByTime(200); };
const after = (milliseconds: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, milliseconds); });

// A finger at a share of the plot as it stood when the chart was made: a finger stands on the screen, and the plot moves under it as its labels change.
const stood = new WeakMap<HTMLElement, { readonly x: number; readonly y: number; readonly width: number; readonly height: number }>();
function finger(root: HTMLElement, type: string, pointerId: number, across: number, down = 0.5): void {
    const layer = found(root, '.ex-chart-hit');
    const [x, y] = [parseFloat(layer.style.left), parseFloat(layer.style.top)];
    const plot = stood.get(root) ?? { x, y, ...sizeOf(layer) };
    stood.set(root, plot);
    const offsets = { offsetX: plot.x + plot.width * across - x, offsetY: plot.y + plot.height * down - y };
    layer.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId, isPrimary: pointerId === 1, pointerType: 'touch', ...offsets }));
}

function mouse(layer: HTMLElement, type: string, across: number, down = 0.5): void {
    layer.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 9, isPrimary: true, pointerType: 'mouse', ...at(layer, across, down) }));
}

const reader = (root: HTMLElement): HTMLElement => found(root, '.ex-chart-reader');
function strike(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}
const release = (target: EventTarget, key: string): void => { target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true })); };
const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}): void => { strike(target, key, init); release(target, key); };

const last = (ranges: readonly (ChartRange | null)[]): ChartRange => there(elementAt(ranges, ranges.length - 1), 'a range');
const from = (range: ChartRange): number => defined(range.from, 'the range\'s from');
const to = (range: ChartRange): number => defined(range.to, 'the range\'s to');
const width = (range: ChartRange): number => to(range) - from(range);
// The names or numbers written under the plots, as the drawing shows them.
const shown = (root: HTMLElement): string => there(there(root.querySelector('.ex-chart-axes'), 'the axes').textContent, 'the text of the axes');

describe('the wheel (ADR-0933)', () => {
    it('ADR-0933, CH-68: with Ctrl held zooms about what is under the pointer, and is told once it has rested', () => {
        const { root, ranges } = mount(line(upTo(1001)));
        const before = shown(root);
        const event = zoomIn(root, 0.25);
        expect(event.defaultPrevented).toBe(true);
        expect(shown(root)).not.toBe(before);
        zoomIn(root, 0.25);
        zoomIn(root, 0.25);
        vi.advanceTimersByTime(199);
        expect(ranges).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(ranges).toHaveLength(1);
        const range = last(ranges);
        expect(width(range)).toBeCloseTo(1000 * Math.exp(-0.6), -1);
        expect((250 - from(range)) / width(range)).toBeCloseTo(0.25, 2);
    });

    it('ADR-0933, CH-68, spine rule 6: a turn made while the page was too busy to hear it is of the same gesture, told once', async () => {
        vi.useRealTimers();
        const { root, ranges } = mount(line(upTo(1001)));
        zoomIn(root);
        // Busy past the time a wheel rests for, and a turn made meanwhile is heard a frame after the timers that ran out.
        for (const until = performance.now() + 260; performance.now() < until;);
        await after(16);
        expect(ranges).toEqual([]);
        zoomIn(root);
        await after(400);
        expect(ranges).toHaveLength(1);
        expect(width(last(ranges))).toBeCloseTo(1000 * Math.exp(-0.4), -1);
    });

    it('ADR-0933, CH-68: zoomed out again to everything raises the whole range, and what was told already is not told again', () => {
        const { root, ranges } = mount(line(upTo(101)));
        zoomIn(root);
        zoomOut(root);
        rest();
        expect(ranges).toEqual([]);
        zoomIn(root);
        rest();
        zoomOut(root);
        zoomOut(root);
        rest();
        expect(ranges).toHaveLength(2);
        expect(ranges[1]).toBeNull();
        // All of it is shown: there is nothing to zoom out to, and the page is not zoomed instead.
        expect(zoomOut(root).defaultPrevented).toBe(true);
        rest();
        expect(ranges).toHaveLength(2);
    });

    it('ADR-0933, CH-69: a plain wheel is the page\'s, and one turned sideways too while there is nothing to move the chart to', () => {
        const { root, ranges } = mount(line(upTo(101)));
        for (const init of [{ deltaY: 100 }, { deltaX: 100 }, { deltaY: 100, shiftKey: true }]) {
            expect(turn(root, init).defaultPrevented).toBe(false);
        }
        zoomIn(root);
        rest();
        expect(turn(root, { deltaY: 100 }).defaultPrevented).toBe(false);
        rest();
        expect(ranges).toHaveLength(1);
    });

    it('ADR-0933, CH-68: turned sideways, or with Shift held, it moves a narrowed chart by the pixels turned, and never past its end', () => {
        const { root, ranges } = mount(line(upTo(101)), { range: { from: 40, to: 60 } });
        const plot = sizeOf(found(root, '.ex-chart-hit')).width;
        expect(turn(root, { deltaX: plot / 4 }).defaultPrevented).toBe(true);
        rest();
        expect(last(ranges)).toEqual({ from: 45, to: 65 });
        turn(root, { deltaY: -plot / 4, shiftKey: true });
        rest();
        expect(last(ranges)).toEqual({ from: 40, to: 60 });
        turn(root, { deltaX: plot * 40 });
        rest();
        expect(last(ranges)).toEqual({ from: 80, to: 100 });
        expect(turn(root, { deltaX: plot }).defaultPrevented).toBe(true);
    });

    it('ADR-0933, CH-68: a wheel that counts in lines turns as far as one that counts in pixels', () => {
        const [a, b] = [mount(line(upTo(1001)), { range: { from: 400, to: 600 } }), mount(line(upTo(1001)), { range: { from: 400, to: 600 } })];
        turn(a.root, { deltaX: 3, deltaMode: 1 });
        turn(b.root, { deltaX: 48 });
        rest();
        expect(last(a.ranges)).toEqual(last(b.ranges));
    });

    it('ADR-0933, CH-68: what is done next is done after the page was told, whatever it is done to', () => {
        const heard: string[] = [];
        const { root } = mount(line(upTo(101)), { onRangeChanged: () => { heard.push('range'); }, onSeriesVisibilityChanged: () => { heard.push('series'); } });
        const button = document.createElement('button');
        button.addEventListener('click', () => { heard.push('page'); });
        document.body.append(button);
        zoomIn(root);
        found(root, '.ex-chart-stage').querySelector('.ex-chart-legend-entry')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        zoomIn(root);
        button.click();
        // A key held to turn the wheel says nothing of it.
        zoomIn(root);
        strike(document.body, 'Control', { ctrlKey: true, repeat: true });
        heard.push('still');
        strike(document.body, 'Enter');
        heard.push('key');
        rest();
        expect(heard).toEqual(['range', 'series', 'range', 'page', 'still', 'range', 'key']);
    });

    it('ADR-0933, CH-69: zoom "wheel" takes the plain wheel too, "none" leaves the wheel and two fingers to the browser, and another value is refused', () => {
        const wheel = mount(line(upTo(101)), { zoom: 'wheel' });
        expect(turn(wheel.root, { deltaY: -100 }).defaultPrevented).toBe(true);
        rest();
        expect(width(last(wheel.ranges))).toBeLessThan(100);
        const none = mount(line(upTo(101)), { zoom: 'none', range: { from: 40, to: 60 } });
        expect(zoomIn(none.root).defaultPrevented).toBe(false);
        expect(turn(none.root, { deltaX: 100 }).defaultPrevented).toBe(false);
        finger(none.root, 'pointerdown', 1, 0.4);
        finger(none.root, 'pointerdown', 2, 0.6);
        const touch = new Event('touchmove', { bubbles: true, cancelable: true });
        found(none.root, '.ex-chart-hit').dispatchEvent(touch);
        expect(touch.defaultPrevented).toBe(false);
        rest();
        expect(none.ranges).toEqual([]);
        // The keys take nothing of the browser's.
        press(reader(none.root), '-');
        expect(none.ranges).toHaveLength(1);
        const untyped: Partial<ChartOptions> = {};
        Object.assign(untyped, { zoom: 'always' });
        expect(() => mount(line([1, 2, 3]), untyped)).toThrow(/'withCtrl', 'wheel' or 'none'/);
    });

    it('ADR-0933, CH-69: over circles, a chart of one position, and what has a use of its own, it is the browser\'s', () => {
        const pie = mount(new ChartDefinition({
            axis: { values: 'labels', labels: ['All'] }, round: 'pie',
            series: upTo(3).map(i => ({ id: String(i), name: `N${String(i)}`, kind: 'amount', stack: 'all', share: true, points: [{ x: 0, y: i + 1 }] })),
        }));
        expect(zoomIn(pie.root).defaultPrevented).toBe(false);
        expect(zoomIn(mount(line([5])).root).defaultPrevented).toBe(false);
    });

    it('ADR-0933, CH-69: while the page itself is zoomed by a pinch, the next one is the page\'s', () => {
        const { root, ranges } = mount(line(upTo(101)));
        const view = there(document.defaultView, 'the window');
        const own = Object.getOwnPropertyDescriptor(view, 'visualViewport');
        Object.defineProperty(view, 'visualViewport', { configurable: true, value: { scale: 2 } });
        try {
            expect(zoomIn(root).defaultPrevented).toBe(false);
            finger(root, 'pointerdown', 1, 0.4);
            finger(root, 'pointerdown', 2, 0.6);
            finger(root, 'pointermove', 2, 0.9);
            // The browser takes both.
            finger(root, 'pointercancel', 1, 0.4);
            finger(root, 'pointercancel', 2, 0.9);
            rest();
            expect(ranges).toEqual([]);
        } finally {
            if (own === undefined) {
                Reflect.deleteProperty(view, 'visualViewport');
            } else {
                Object.defineProperty(view, 'visualViewport', own);
            }
        }
    });
});

describe('what the page hands back (ADR-0933)', () => {
    it('ADR-0933, CH-68: the range last told, handed back while the next gesture goes on, undoes nothing', () => {
        const { root, ranges, chart, options } = mount(line(upTo(1001)));
        zoomIn(root);
        rest();
        zoomIn(root);
        const held = shown(root);
        chart.update({ ...options, range: last(ranges) });
        expect(shown(root)).toBe(held);
        rest();
        expect(ranges).toHaveLength(2);
        expect(width(last(ranges))).toBeLessThan(width(there(elementAt(ranges, 0), 'the first')));
    });

    it('ADR-0933, CH-68: a range of the page\'s own ends the gesture and stands', () => {
        const { root, ranges, chart, options } = mount(line(upTo(1001)));
        zoomIn(root);
        chart.update({ ...options, range: { from: 100, to: 200 } });
        rest();
        expect(ranges).toEqual([]);
        turn(root, { deltaX: sizeOf(found(root, '.ex-chart-hit')).width / 2 });
        rest();
        expect(ranges).toEqual([{ from: 150, to: 250 }]);
        // Told back to the whole, where the page never handed the range raised.
        chart.update({ ...options, range: null });
        press(reader(root), '-');
        expect(ranges).toHaveLength(1);
    });

    it('ADR-0933, CH-68: new values under the same positions leave the gesture as far as it came', () => {
        const { root, ranges, chart, options } = mount(line(upTo(101)));
        for (let i = 0; i < 20; i++) {
            turn(root, { ctrlKey: true, deltaY: -5 });
            chart.update({ ...options, definition: new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 's', name: 'S', kind: 'level', points: upTo(101).map(x => ({ x, y: x * i })) }] }) });
        }
        rest();
        expect(ranges).toHaveLength(1);
        expect(width(last(ranges))).toBeCloseTo(100 * Math.exp(-1), -0.5);
    });

    it('ADR-0933, CH-68: a chart read for its range alone goes out as far as it was seen to reach, shows nothing there, and asks once', () => {
        const { root, ranges, chart, options } = mount(line(upTo(1001)));
        chart.update({ ...options, range: { from: 400, to: 600 }, definition: line(upTo(201).map(i => 400 + i)) });
        zoomOut(root);
        zoomOut(root);
        rest();
        expect(ranges).toHaveLength(1);
        expect(last(ranges)).toEqual({ from: 350.8, to: 649.2 });
        for (let i = 0; i < 12; i++) {
            zoomOut(root);
        }
        // Until its page is asked, everything is shown as what it will be, and not what is held of it over the whole plot.
        expect(shown(root)).toMatch(/1000$/);
        rest();
        expect(ranges).toHaveLength(2);
        expect(ranges[1]).toBeNull();
    });

    it('ADR-0933, CH-68: a chart let go of in the middle of a gesture tells nobody', () => {
        const { root, ranges, chart } = mount(line(upTo(101)));
        zoomIn(root);
        chart.destroy();
        mounted.splice(0);
        document.body.click();
        rest();
        expect(ranges).toEqual([]);
    });
});

describe('two fingers (ADR-0933)', () => {
    it('ADR-0933, CH-68: apart they zoom about what is between them, together they move it, and lifting one tells it', () => {
        const { root, ranges } = mount(line(upTo(1001)));
        const layer = found(root, '.ex-chart-hit');
        finger(root, 'pointerdown', 1, 0.4);
        finger(root, 'pointerdown', 2, 0.6);
        const touch = new Event('touchmove', { bubbles: true, cancelable: true });
        layer.dispatchEvent(touch);
        expect(touch.defaultPrevented).toBe(true);
        finger(root, 'pointermove', 1, 0.3);
        finger(root, 'pointermove', 2, 0.7);
        // The plots moved under the fingers, on the layer they were put down on.
        expect(found(root, '.ex-chart-hit')).toBe(layer);
        expect(ranges).toEqual([]);
        finger(root, 'pointerup', 2, 0.7);
        expect(ranges).toHaveLength(1);
        // What stood between them is within the few pixels the plot moved as its labels changed.
        expect(width(last(ranges))).toBe(500);
        expect(Math.abs(from(last(ranges)) - 250)).toBeLessThan(6);
        // The finger left reads nothing, and taps nothing when it is lifted.
        finger(root, 'pointermove', 1, 0.8);
        finger(root, 'pointerup', 1, 0.8);
        expect(ranges).toHaveLength(1);
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        finger(root, 'pointerdown', 1, 0.4);
        finger(root, 'pointerdown', 2, 0.6);
        finger(root, 'pointermove', 1, 0.2);
        finger(root, 'pointermove', 2, 0.4);
        finger(root, 'pointerup', 1, 0.2);
        finger(root, 'pointerup', 2, 0.4);
        expect(ranges).toHaveLength(2);
        expect(width(last(ranges))).toBe(500);
        expect(Math.abs(from(last(ranges)) - from(there(ranges[0], 'the first')) - 100)).toBeLessThan(6);
    });

    it('ADR-0933, CH-68: a scatter is zoomed on both its axes', () => {
        const { root, ranges } = mount(scatter());
        finger(root, 'pointerdown', 1, 0.4, 0.4);
        finger(root, 'pointerdown', 2, 0.6, 0.6);
        finger(root, 'pointermove', 1, 0.3, 0.3);
        finger(root, 'pointermove', 2, 0.7, 0.7);
        finger(root, 'pointercancel', 1, 0.3, 0.3);
        finger(root, 'pointercancel', 2, 0.7, 0.7);
        const range = last(ranges);
        expect(width(range)).toBeCloseTo(50, 1);
        expect(Math.abs(from(range) - 25)).toBeLessThan(0.6);
        expect(defined(range.yTo, 'yTo') - defined(range.yFrom, 'yFrom')).toBeLessThan(60);
    });

    it('ADR-0933, CH-69: one finger does as it did, and a finger nobody saw lifted is not the first of two', () => {
        const { root, ranges } = mount(line(upTo(101)));
        finger(root, 'pointerdown', 1, 0.2);
        // Its lifting was heard nowhere. The next on the screen is the first.
        finger(root, 'pointerdown', 1, 0.5);
        finger(root, 'pointermove', 1, 0.8);
        finger(root, 'pointerup', 1, 0.8);
        expect(ranges).toEqual([{ from: 50, to: 80 }]);
    });
});

describe('the names under the plots (ADR-0933)', () => {
    it('ADR-0933, CH-68: are a handle while the chart is narrowed, and drag it along', () => {
        const { root, ranges, chart, options } = mount(line(upTo(101)));
        expect(root.querySelector('.ex-chart-along')).toBeNull();
        chart.update({ ...options, range: { from: 40, to: 60 } });
        const handle = found(root, '.ex-chart-along');
        const [plot, box] = [found(root, '.ex-chart-hit'), handle];
        expect(parseFloat(box.style.top)).toBe(parseFloat(plot.style.top) + parseFloat(plot.style.height));
        expect([box.style.left, box.style.width]).toEqual([plot.style.left, plot.style.width]);
        mouse(handle, 'pointerdown', 0.5);
        mouse(handle, 'pointermove', 0.4);
        expect(handle.classList.contains('ex-chart-along-held')).toBe(true);
        mouse(handle, 'pointermove', 0.25);
        expect(ranges).toEqual([]);
        mouse(handle, 'pointerup', 0.25);
        expect(ranges).toEqual([{ from: 45, to: 65 }]);
        expect(handle.classList.contains('ex-chart-along-held')).toBe(false);
        found(root, '.ex-chart-reset').click();
        expect(root.querySelector('.ex-chart-along')).toBeNull();
    });

    it('ADR-0933, CH-68: beside the plots where the names run down, and with them', () => {
        const { root, ranges } = mount(bars(20, true), { range: { from: 5, to: 8 } });
        const handle = found(root, '.ex-chart-along');
        expect(parseFloat(handle.style.left) + parseFloat(handle.style.width)).toBe(parseFloat(found(root, '.ex-chart-hit').style.left));
        mouse(handle, 'pointerdown', 0.5, 0.75);
        mouse(handle, 'pointermove', 0.5, 0.25);
        mouse(handle, 'pointerup', 0.5, 0.25);
        expect(ranges).toEqual([{ from: 7, to: 10 }]);
    });

    it('ADR-0933, CH-68: a legend under them is no part of the handle', () => {
        const { root } = mount(line(upTo(101)), { range: { from: 40, to: 60 }, legend: { position: 'bottom' } });
        const [handle, legend] = [found(root, '.ex-chart-along'), root.querySelector('.ex-chart-legend-hit')];
        expect(parseFloat(handle.style.top) + parseFloat(handle.style.height)).toBeLessThanOrEqual(Number(legend?.getAttribute('y')));
    });
});

describe('the keys (ADR-0933)', () => {
    it('ADR-0933, CH-68: plus and minus zoom about the position read, and Shift with an arrow moves the chart', () => {
        const { root, ranges } = mount(line(upTo(101)));
        reader(root).focus();
        press(reader(root), 'End');
        press(reader(root), '+');
        expect(ranges).toEqual([{ from: 33, to: 100 }]);
        press(reader(root), 'ArrowLeft', { shiftKey: true });
        expect(last(ranges)).toEqual({ from: 20, to: 87 });
        press(reader(root), 'ArrowRight', { shiftKey: true });
        expect(last(ranges)).toEqual({ from: 33, to: 100 });
        press(reader(root), '-');
        press(reader(root), '-');
        expect(ranges.at(-1)).toBeNull();
        expect(ranges).toHaveLength(4);
    });

    it('ADR-0933, CH-68: a press goes a position on at least, and one held is told when it is let go', () => {
        const { root, ranges } = mount(bars(30), { range: { from: 10, to: 11 } });
        reader(root).focus();
        press(reader(root), 'ArrowRight', { shiftKey: true });
        expect(ranges).toEqual([{ from: 11, to: 12 }]);
        press(reader(root), '+');
        expect(width(last(ranges))).toBe(0);
        for (let i = 0; i < 5; i++) {
            strike(reader(root), 'ArrowRight', { shiftKey: true, repeat: i > 0 });
        }
        expect(ranges).toHaveLength(2);
        release(reader(root), 'ArrowRight');
        expect(ranges).toHaveLength(3);
        expect(from(last(ranges))).toBe(from(there(elementAt(ranges, 1), 'the one before')) + 5);
    });

    it('ADR-0933, CH-68, spine rule 6: one held is told once, when it is let go, however long the keyboard waits before it repeats it', () => {
        const { root, ranges } = mount(line(upTo(101)), { range: { from: 40, to: 60 } });
        reader(root).focus();
        // A keyboard waits up to a second before a key repeats, and repeats it twice a second where it is set slowest.
        for (const waited of [1000, 500, 500]) {
            strike(reader(root), 'ArrowRight', { shiftKey: true, repeat: waited < 1000 });
            vi.advanceTimersByTime(waited);
        }
        expect(ranges).toEqual([]);
        release(reader(root), 'ArrowRight');
        expect(ranges).toEqual([{ from: 52, to: 72 }]);
    });

    it('ADR-0933, CH-68: one let go in another window, which this page is not told of, is over as its own window loses the keyboard', () => {
        const { root, ranges } = mount(line(upTo(101)));
        reader(root).focus();
        strike(reader(root), '+');
        // The keyboard going from one element of the page to another ends nothing: the key is still told here.
        found(root, '.ex-chart-hit').dispatchEvent(new FocusEvent('blur'));
        expect(ranges).toEqual([]);
        window.dispatchEvent(new FocusEvent('blur'));
        expect(ranges).toHaveLength(1);
        // Nothing is owed any more, and nothing is heard for it.
        window.dispatchEvent(new FocusEvent('blur'));
        release(document.body, '+');
        rest();
        expect(ranges).toHaveLength(1);
    });

    it('ADR-0933, CH-69: with Ctrl or Cmd held they are the browser\'s, which zooms the page', () => {
        const { root, ranges } = mount(line(upTo(101)));
        reader(root).focus();
        for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
            expect(strike(reader(root), '+', init).defaultPrevented).toBe(false);
            release(reader(root), '+');
        }
        expect(ranges).toEqual([]);
        expect(strike(reader(root), '+').defaultPrevented).toBe(true);
    });

    it('ADR-0933, CH-68: down a chart the arrows along its axis are up and down, and to where the next names stand', () => {
        const { root, ranges } = mount(bars(20, true), { range: { from: 5, to: 9 } });
        reader(root).focus();
        press(reader(root), 'ArrowDown', { shiftKey: true });
        expect(ranges).toEqual([{ from: 6, to: 10 }]);
        press(reader(root), 'ArrowRight', { shiftKey: true });
        expect(ranges).toHaveLength(1);
        const rising = mount(line(upTo(101), { axis: { values: 'numbers', down: true } }), { range: { from: 40, to: 60 } });
        reader(rising.root).focus();
        press(reader(rising.root), 'ArrowUp', { shiftKey: true });
        expect(rising.ranges).toEqual([{ from: 44, to: 64 }]);
    });
});

describe('with the charts it is narrowed together with (ADR-0932, ADR-0933)', () => {
    it('ADR-0933, CH-68: the others show the gesture as it moves, and each page is told once, the first its own', () => {
        const heard: string[] = [];
        const sync = new ChartSync();
        const say = (name: string) => (range: ChartRange | null): void => { heard.push(`${name} ${range === null ? 'whole' : String(width(range))}`); };
        const a = mount(days(101), { sync, onRangeChanged: say('a') });
        const b = mount(days(101), { sync, onRangeChanged: say('b') });
        const before = shown(b.root);
        zoomIn(a.root);
        expect(shown(b.root)).not.toBe(before);
        expect(shown(b.root)).toBe(shown(a.root));
        zoomIn(a.root);
        expect(heard).toEqual([]);
        rest();
        expect(heard).toEqual(['a 68', 'b 68']);
        // Then the other goes on from there, and what the first was not heard to finish is told before.
        zoomOut(a.root);
        zoomOut(b.root);
        expect(heard.slice(2)).toEqual(['a 82', 'b 82']);
        rest();
        expect(heard.slice(4)).toEqual(['b whole', 'a whole']);
    });

    it('ADR-0933, CH-68: a chart taken away in the middle of its gesture leaves the others where it brought them, and they say so', () => {
        const sync = new ChartSync();
        const a = mount(days(101), { sync });
        const b = mount(days(101), { sync });
        zoomIn(a.root);
        a.chart.destroy();
        mounted.splice(0, 1);
        expect(a.ranges).toEqual([]);
        expect(b.ranges).toHaveLength(1);
        rest();
        expect(b.ranges).toHaveLength(1);
    });
});
