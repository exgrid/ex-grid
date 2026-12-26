// @vitest-environment happy-dom
// Layer 2 (ADR-0938): what an update brought is marked and said, and what the user has a hold of while it comes stays held.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { japaneseChartWords } from '../src/dom/chart-words';
import type { ChartPoint } from '../src/model';
import { elementAt } from '../src/must';

const mounted: ChartHandle[] = [];

beforeEach(() => { vi.useFakeTimers(); });

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
    vi.useRealTimers();
});

interface Mounted {
    readonly root: HTMLElement;
    readonly ranges: unknown[];
    readonly clicks: unknown[];
    readonly selections: unknown[];
    /** Hands the chart another definition, with everything else as it was. */
    readonly show: (definition: ChartDefinition, more?: Partial<ChartOptions>) => void;
}

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const [ranges, clicks, selections]: [unknown[], unknown[], unknown[]] = [[], [], []];
    const options: ChartOptions = {
        definition, width: 800, height: 400, onRangeChanged: r => { ranges.push(r); }, onPointClick: c => { clicks.push(c); }, onSelectionChanged: s => { selections.push(s); }, ...more,
    };
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, ranges, clicks, selections, show: (next, other = {}) => { chart.update({ ...options, definition: next, ...other }); } };
}

function found<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T {
    const element = root.querySelector(selector);
    if (!(element instanceof kind)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
}

const at = (ys: readonly number[]): ChartPoint[] => ys.map((y, x) => ({ x, y }));
const line = (ys: readonly number[], more: Partial<ChartDefinitionOptions> = {}): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'level', points: at(ys) }], ...more });
const start = line([0, 4, 6, 8, 10]);

const hit = (root: HTMLElement, panel = 0): HTMLElement => found(root, `.ex-chart-hit[data-ex-panel="${String(panel)}"]`, HTMLElement);

// A pointer over the plot, at a share of its width and of its height from the top as they are now.
function over(root: HTMLElement, across: number, down: number, type = 'pointermove', more: PointerEventInit = {}): void {
    const layer = hit(root);
    pixel(root, across * parseFloat(layer.style.width), down * parseFloat(layer.style.height), type, more);
}

// What happy-dom takes for the place of an event in its element, which the DOM's own types leave out.
const offsets = (offsetX: number, offsetY: number): PointerEventInit => {
    const place = { offsetX, offsetY, clientX: offsetX, clientY: offsetY };
    return place;
};

function pixel(root: HTMLElement, x: number, y: number, type: string, more: PointerEventInit = {}): void {
    hit(root).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, ...more, ...offsets(x, y) }));
}

const marks = (root: HTMLElement): string[] => [...root.querySelectorAll('.ex-chart-updated-mark')].map(m => String(m.getAttribute('d')));
const tooltip = (root: HTMLElement): string => found(root, '.ex-chart-tooltip', HTMLElement).textContent;
const band = (root: HTMLElement): number => root.querySelectorAll('.ex-chart-band').length;

describe('the mark on what an update brought (ADR-0938)', () => {
    it('ADR-0938, CH-76: a chart handed one its last was updated to marks what came, until the next', () => {
        const { root, show } = mount(start);
        expect(marks(root)).toEqual([]);
        const one = start.updated({ points: { a: [{ x: 5, y: 9 }] } });
        show(one);
        const [first] = marks(root);
        expect(first).toMatch(/^M[\d.]+,[\d.]+h0$/u);
        // Drawn again as it is, for another reason, it stands.
        show(one, { title: 'Live' });
        expect(marks(root)).toHaveLength(1);
        const two = one.updated({ points: { a: [{ x: 6, y: 9 }, { x: 7, y: 7 }] } });
        show(two);
        expect(marks(root)).toHaveLength(1);
        expect(marks(root)[0]).toMatch(/^M[^M]+h0L[\d.]+,[\d.]+$/u);
        expect(found(root, '.ex-chart-updated', SVGElement).classList.contains('ex-chart-colour-0')).toBe(true);
    });

    it('ADR-0938: another definition that says the same marks nothing, nor does one sent again as it was', () => {
        const { root, show } = mount(start);
        show(line([0, 4, 6, 8, 10, 9]));
        expect(marks(root)).toEqual([]);
        const one = start.updated({ points: { a: [{ x: 5, y: 9 }] } });
        show(one);
        expect(marks(root)).toEqual([]);
        show(one.updated({ points: { a: [{ x: 5, y: 9 }] } }));
        expect(marks(root)).toEqual([]);
    });

    it('ADR-0938: updates the page let pass undrawn are marked together', () => {
        const { root, show } = mount(start);
        show(start.updated({ points: { a: [{ x: 5, y: 9 }] } }).updated({ points: { a: [{ x: 1, y: 5 }] } }));
        expect(elementAt(marks(root), 0).match(/M/gu)).toHaveLength(2);
    });

    it('ADR-0938: a page that wants no marks has none, and no word of what a value was', () => {
        const { root, show } = mount(start, { marksUpdates: false });
        show(start.updated({ points: { a: [{ x: 2, y: 9 }] } }));
        over(root, 0.5, 0.5);
        expect([marks(root), tooltip(root).includes('was')]).toEqual([[], false]);
        const wrong: unknown = 'yes';
        expect(() => mount(start, { marksUpdates: wrong as boolean })).toThrow('An ExChart\'s marksUpdates is true or false (ADR-0938).');
    });

    it('ADR-0938: the tooltip says what a changed value was, and of one that came nothing', () => {
        const { root, show } = mount(start);
        show(start.updated({ points: { a: [{ x: 2, y: 6.5 }, { x: 5, y: 9 }] } }));
        over(root, 0.4, 0.5);
        expect(tooltip(root)).toContain('was 6');
        over(root, 1, 0.5);
        expect(tooltip(root)).not.toContain('was');
        show(start.updated({ points: { a: [{ x: 2, y: 7 }] } }));
        over(root, 0.5, 0.5);
        expect(tooltip(root)).not.toContain('was');
    });

    it('ADR-0938: in the page\'s own words, and of a gap that was filled', () => {
        const gap = start.updated({ points: { a: [{ x: 2, y: null }] } });
        const { root, show } = mount(gap, { label: japaneseChartWords });
        show(gap.updated({ points: { a: [{ x: 2, y: 7 }] } }));
        over(root, 0.5, 0.5);
        expect(tooltip(root)).toContain('前は値なし');
        show(gap.updated({ points: { a: [{ x: 2, y: 7 }] } }).updated({ points: { a: [{ x: 2, y: 8 }] } }));
        expect(marks(root)).toEqual([]);
    });

    it.each([
        ['bars', { id: 'a', name: 'A', kind: 'amount', points: at([1, 2, 3]) }, 2, /^M[^Z]+Z$/u],
        ['steps', { id: 'a', name: 'A', kind: 'rateOverInterval', points: at([1, 2, 3]) }, 2, /^M[\d.]+,[\d.]+L[\d.]+,[\d.]+$/u],
        ['dots', { id: 'a', name: 'A', kind: 'observation', points: at([1, 2, 3]) }, 5, /^M[\d.]+,[\d.]+h0$/u],
    ] as const)('ADR-0938: %s are marked where they are drawn', (_, series, x, shape) => {
        const definition = new ChartDefinition({ axis: { values: 'numbers' }, series: [series] });
        const { root, show } = mount(definition);
        show(definition.updated({ points: { a: [{ x, y: 4 }] } }));
        expect(marks(root)).toHaveLength(1);
        expect(marks(root)[0]).toMatch(shape);
    });

    it('ADR-0938, ADR-0253: an amount per period is marked at the height it is drawn at, its amount a year', () => {
        const definition = new ChartDefinition({ axis: { values: 'dates' }, series: [{ id: 'a', name: 'A', kind: 'amountPerPeriod', points: [{ x: 0, y: null }, { x: 73.05, y: 1 }, { x: 146.1, y: 2 }] }] });
        const { root, show } = mount(definition);
        show(definition.updated({ points: { a: [{ x: 146.1, y: 2.5 }] } }));
        const y = Number(/,([\d.]+)L/u.exec(elementAt(marks(root), 0))?.[1]);
        const drawn = String(found(root, '.ex-chart-series .ex-chart-path', SVGElement).getAttribute('d'));
        expect(drawn).toContain(`,${String(y)}`);
        expect(y).toBeLessThan(200);
    });

    it('ADR-0938: a cell, a slice and a candle are marked by their outline', () => {
        const labels = { values: 'labels', labels: ['Rates', 'FX'] } as const;
        const amounts = [{ id: 'a', name: 'A', kind: 'amount', stack: 's', share: true, points: at([1, 2]) }, { id: 'b', name: 'B', kind: 'amount', stack: 's', share: true, points: at([2, 1]) }] as const;
        const levels = amounts.map(({ id, name, points }) => ({ id, name, points, kind: 'level' }) as const);
        const candles = [{ id: 'a', name: 'A', kind: 'priceRange', bars: [{ x: 1, open: 10, high: 12, low: 9, close: 11 }] }] as const;
        for (const [definition, update] of [
            [new ChartDefinition({ axis: labels, series: levels, heatMap: {} }), { points: { a: [{ x: 1, y: 5 }] } }],
            [new ChartDefinition({ axis: labels, series: amounts, round: 'pie' }), { points: { a: [{ x: 1, y: 5 }] } }],
            [new ChartDefinition({ axis: { values: 'dates' }, series: candles }), { bars: { a: [{ x: 1, open: 10, high: 13, low: 9, close: 12 }] } }],
        ] as const) {
            const { root, show } = mount(definition);
            show(definition.updated(update));
            expect(marks(root)).toHaveLength(1);
            expect(marks(root)[0]).toMatch(/^M[^M]+Z$/u);
        }
    });
});

describe('a gesture an update comes in the middle of (ADR-0938)', () => {
    const next = start.updated({ points: { a: [{ x: 5, y: 20 }] } });

    it('ADR-0938, CH-77, ADR-0273: a drag goes on from the position it was pressed at', () => {
        const { root, ranges, show } = mount(start);
        over(root, 0.25, 0.5);
        over(root, 0.25, 0.5, 'pointerdown');
        over(root, 0.5, 0.5);
        expect(band(root)).toBe(1);
        show(next);
        // Its band is drawn from there to where the pointer is, before the pointer moves again.
        expect(band(root)).toBe(1);
        over(root, 0.8, 0.5);
        show(next.updated({ points: { a: [{ x: 6, y: 20 }] } }));
        over(root, 5 / 6, 0.5);
        over(root, 5 / 6, 0.5, 'pointerup');
        expect(ranges).toEqual([{ from: 1, to: 5 }]);
    });

    it('ADR-0938, ADR-0272: a drag another definition comes in the middle of does nothing, as before', () => {
        const { root, ranges, show } = mount(start);
        over(root, 0.25, 0.5);
        over(root, 0.25, 0.5, 'pointerdown');
        over(root, 0.5, 0.5);
        show(line([0, 4, 6, 8, 10, 20]));
        over(root, 0.8, 0.5);
        over(root, 0.8, 0.5, 'pointerup');
        expect([ranges, band(root)]).toEqual([[], 0]);
    });

    it('ADR-0938, ADR-0258: a click is on what was pressed, though the data went from under the pointer', () => {
        const { root, clicks, ranges, selections, show } = mount(start);
        const [x, y] = [0.75 * parseFloat(hit(root).style.width), 0.2 * parseFloat(hit(root).style.height)];
        pixel(root, x, y, 'pointermove');
        pixel(root, x, y, 'pointerdown');
        // Position 3 stood at three quarters, and stands at three fifths now.
        show(next);
        expect(band(root)).toBe(0);
        pixel(root, x, y, 'pointerup');
        expect([clicks, ranges, selections]).toEqual([[{ seriesId: 'a', position: 3 }], [], [[{ seriesId: 'a', position: 3 }]]]);
    });

    it('ADR-0938: a press on what the update let go of does nothing', () => {
        const { root, clicks, ranges, show } = mount(start);
        over(root, 0.25, 0.5);
        over(root, 0.25, 0.5, 'pointerdown');
        show(start.updated({ from: 2 }));
        over(root, 0.9, 0.5);
        over(root, 0.9, 0.5, 'pointerup');
        expect([clicks, ranges]).toEqual([[], []]);
    });

    it('ADR-0938, ADR-0290: a rectangle over a scatter begins at the value it was pressed at', () => {
        const scatter = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'observation', points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }] });
        const { root, ranges, show } = mount(scatter);
        over(root, 0.5, 0.5);
        over(root, 0.5, 0.5, 'pointerdown');
        show(scatter.updated({ points: { a: [{ x: 20, y: 20 }] } }));
        over(root, 0.75, 0.25);
        expect(band(root)).toBe(1);
        over(root, 0.75, 0.25, 'pointerup');
        const [range] = ranges as { from: number; to: number; yFrom: number; yTo: number }[];
        // On the lattice of four pixels a rectangle is drawn on.
        expect(range?.from).toBeCloseTo(5, 0);
        expect(range?.to).toBeCloseTo(15, 0);
        expect(range?.yFrom).toBeCloseTo(5, 0);
        expect(range?.yTo).toBeCloseTo(15, 0);
    });

    it('ADR-0938, ADR-0290: a click on a mark is on that mark, wherever it went', () => {
        const scatter = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'observation', points: [{ x: 0, y: 0 }, { x: 5, y: 5, row: 'r5' }, { x: 10, y: 10 }] }] });
        const { root, clicks, show } = mount(scatter);
        over(root, 0.5, 0.5);
        const [x, y] = [0.5 * parseFloat(hit(root).style.width), 0.5 * parseFloat(hit(root).style.height)];
        pixel(root, x, y, 'pointerdown');
        show(scatter.updated({ points: { a: [{ x: 20, y: 20 }] }, from: 1 }));
        pixel(root, x, y, 'pointerup');
        expect(clicks).toEqual([{ seriesId: 'a', position: 5, row: 'r5' }]);
    });

    it('ADR-0938, ADR-0935: a box chooses what it is drawn round, from where it was begun', () => {
        const { root, selections, show } = mount(start);
        over(root, 0.2, 0, 'pointermove', { shiftKey: true });
        over(root, 0.2, 0, 'pointerdown', { shiftKey: true });
        over(root, 0.6, 1, 'pointermove', { shiftKey: true });
        show(start.updated({ points: { a: [{ x: 4, y: 9 }, { x: 5, y: 1 }] } }));
        expect(band(root)).toBe(1);
        // Position 0.8 is where it began, and 4.5 of the five there are now is where it ends.
        over(root, 0.9, 1, 'pointermove', { shiftKey: true });
        over(root, 0.9, 1, 'pointerup', { shiftKey: true });
        expect(selections).toEqual([[1, 2, 3, 4].map(position => ({ seriesId: 'a', position }))]);
    });

    it('ADR-0938, ADR-0906: a drag over the cells of a heat map goes on through its columns', () => {
        const cells = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'level', points: at([1, 2, 3, 4]) }], heatMap: {} });
        const { root, ranges, clicks, show } = mount(cells);
        over(root, 0.4, 0.5);
        over(root, 0.4, 0.5, 'pointerdown');
        show(cells.updated({ points: { a: [{ x: 4, y: 5 }] } }));
        over(root, 0.9, 0.5);
        over(root, 0.9, 0.5, 'pointerup');
        expect([ranges, clicks]).toEqual([[{ from: 1, to: 4 }], []]);
    });

    it('ADR-0938, ADR-0933: the chart is moved along by its names while more comes', () => {
        const { root, ranges, show } = mount(start, { range: { from: 0, to: 2 } });
        const names = found(root, '.ex-chart-along', HTMLElement);
        const width = parseFloat(hit(root).style.width);
        const drag = (type: string, by: number): void => {
            names.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, ...offsets(400 + by, 10) }));
        };
        drag('pointerdown', 0);
        drag('pointermove', -0.5 * width);
        show(next, { range: { from: 0, to: 2 } });
        drag('pointermove', -width);
        drag('pointerup', -width);
        expect(ranges).toEqual([{ from: 2, to: 4 }]);
    });

    it('ADR-0938, ADR-0933: small turns of a wheel add up, more coming between each of them', () => {
        const points = Array.from({ length: 101 }, (_, i) => i);
        const zoomed = (isUpdated: boolean): ChartRange[] => {
            const { root, ranges, show } = mount(line(points));
            let definition = line(points);
            show(definition);
            for (let i = 0; i < 40; i++) {
                const layer = hit(root);
                const event = new MouseEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, ...offsets(parseFloat(layer.style.width) / 2, 50) });
                Object.defineProperties(event, { deltaX: { value: 0 }, deltaY: { value: -0.2 }, deltaMode: { value: 0 } });
                layer.dispatchEvent(event);
                if (isUpdated && i < 10) {
                    // Before the wheel has narrowed anything the chart follows what comes, and once it has the range stands where it is.
                    definition = definition.updated({ points: { a: [{ x: 101 + i / 100, y: 0 }] } });
                    show(definition);
                }
            }
            vi.advanceTimersByTime(300);
            return ranges as ChartRange[];
        };
        const [still, live] = [zoomed(false), zoomed(true)];
        expect(still).toEqual([{ from: 4, to: 96 }]);
        expect(live).toHaveLength(1);
        expect(live[0]?.from).toBe(4);
        expect(live[0]?.to).toBeCloseTo(97, 0);
    });
});
