// @vitest-environment happy-dom
// Layer 2 (ADR-0931): the series the user follows stands out from the others of its panel, whichever way it is followed, and the page is told which.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPoint } from '../src/model';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle; readonly told: (string | null)[]; readonly options: ChartOptions }

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const told: (string | null)[] = [];
    const options: ChartOptions = { definition, width: 800, height: 400, onFollowedSeriesChanged: series => { told.push(series); }, ...more };
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, chart, told, options };
}

function found<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T {
    const element = root.querySelector(selector);
    if (!(element instanceof kind)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
}

const at = (ys: readonly number[]): ChartPoint[] => ys.map((y, x) => ({ x, y }));
// Two flat lines of one panel, at 2 and 8 of an axis from 0 to 10, and one of another panel.
const flat = (options: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'numbers' },
    series: [
        { id: 'low', name: 'Low', kind: 'level', points: at([2, 2, 2, 2, 2]) }, { id: 'high', name: 'High', kind: 'level', points: at([8, 8, 8, 8, 8]) },
        { id: 'far', name: 'Far', kind: 'level', points: at([1, 1, 1, 1, 1]), panel: 'Other' }, { id: 'near', name: 'Near', kind: 'level', points: at([3, 3, 3, 3, 3]), panel: 'Other' },
    ],
    ...options,
});

const hit = (root: HTMLElement, panel = 0): HTMLElement => found(root, `.ex-chart-hit[data-ex-panel="${String(panel)}"]`, HTMLElement);

// A pointer over a plot, `across` of its width and at `value` of an axis that ends at `most`.
function over(root: HTMLElement, across: number, value: number, { type = 'pointermove', most = 8, panel = 0, ...more }: PointerEventInit & { readonly type?: string; readonly most?: number; readonly panel?: number } = {}): void {
    const layer = hit(root, panel);
    const [offsetX, offsetY] = [across * parseFloat(layer.style.width), (1 - value / most) * parseFloat(layer.style.height)];
    const offsets = { offsetX, offsetY, clientX: offsetX, clientY: offsetY };
    layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...more, ...offsets }));
}

const leave = (root: HTMLElement): void => { root.dispatchEvent(new PointerEvent('pointerleave')); };
const entry = (root: HTMLElement, id: string): SVGElement => found(root, `.ex-chart-legend-entry[data-series="${id}"]`, SVGElement);
const onEntry = (root: HTMLElement, id: string, init: PointerEventInit = {}): void => { entry(root, id).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, ...init })); };
// The series paled, by what is drawn of them.
const paled = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-chart-paler')].map(node => node.getAttribute('data-series') ?? node.getAttribute('class'));
const bold = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-chart-tooltip-current')].map(line => line.getAttribute('data-series'));

describe('the Followed Series (ADR-0931)', () => {
    it('ADR-0931, CH-74: pales the others of its panel while the pointer is on its legend entry, and no other panel\'s', () => {
        const { root, told } = mount(flat());
        const [low, high] = ['low', 'high'].map(id => found(root, `.ex-chart-series[data-series="${id}"]`, SVGElement));
        onEntry(root, 'low');
        expect(paled(root)).toEqual(['high']);
        onEntry(root, 'near');
        expect(paled(root)).toEqual(['far']);
        // The same elements, with a class more or less.
        expect(['low', 'high'].map(id => found(root, `.ex-chart-series[data-series="${id}"]`, SVGElement))).toEqual([low, high]);
        leave(root);
        expect(paled(root)).toEqual([]);
        expect(told).toEqual(['low', 'near', null]);
    });

    it('ADR-0931, CH-74: is the series the pointer is on in the plot, and none beside them all', () => {
        const { root, told } = mount(flat());
        over(root, 0.4, 2);
        expect([paled(root), bold(root)]).toEqual([['high'], ['low']]);
        expect(root.querySelectorAll('.ex-chart-dot')).toHaveLength(2);
        // Between the two: every series is read, and none is paled.
        over(root, 0.4, 5);
        expect([paled(root), bold(root), root.querySelectorAll('.ex-chart-tooltip-line').length]).toEqual([[], [], 2]);
        over(root, 0.4, 8);
        expect(paled(root)).toEqual(['low']);
        leave(root);
        expect([paled(root), told]).toEqual([[], ['low', null, 'high', null]]);
    });

    it('ADR-0931: goes by the line where it runs between two positions', () => {
        const steep = flat({ series: [{ id: 'up', name: 'Up', kind: 'level', points: [{ x: 0, y: 0 }, { x: 10, y: 8 }] }, { id: 'down', name: 'Down', kind: 'level', points: [{ x: 0, y: 8 }, { x: 10, y: 0 }] }] });
        const { root } = mount(steep);
        over(root, 0.25, 2);
        expect(bold(root)).toEqual(['up']);
        over(root, 0.25, 6);
        expect([bold(root), paled(root)]).toEqual([['down'], ['up']]);
    });

    it('ADR-0931: is followed by the keys as they go from one series to the next', () => {
        const { root, told } = mount(flat());
        const reader = found(root, '.ex-chart-reader', HTMLElement);
        reader.focus();
        reader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect([paled(root), told]).toEqual([['high'], ['high', 'low']]);
        reader.blur();
        expect([paled(root), told.at(-1)]).toEqual([[], null]);
    });

    it('ADR-0931: by a legend entry the keyboard reached, and not by one a press left the focus on', () => {
        const { root, told } = mount(flat());
        let byKeys = false;
        // What the browser says of an entry that has the focus: whether a key brought it there.
        vi.spyOn(entry(root, 'low'), 'matches').mockImplementation(() => byKeys);
        entry(root, 'low').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        expect(told).toEqual([]);
        byKeys = true;
        entry(root, 'low').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        expect(paled(root)).toEqual(['high']);
        // The pointer on another outranks it, and the entry the keyboard is on is followed again after.
        onEntry(root, 'high');
        expect(paled(root)).toEqual(['low']);
        leave(root);
        expect(paled(root)).toEqual(['high']);
        entry(root, 'low').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        expect(told).toEqual(['low', 'high', 'low', null]);
    });

    it('ADR-0931: by a tap on it, until a press elsewhere, and by no finger on the legend', () => {
        const { root, told } = mount(flat());
        const touch = { pointerType: 'touch' };
        onEntry(root, 'low', touch);
        expect(told).toEqual([]);
        over(root, 0.5, 8, { type: 'pointerdown', ...touch });
        over(root, 0.5, 8, { type: 'pointerup', ...touch });
        leave(root);
        expect([paled(root), told]).toEqual([['low'], ['high']]);
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, ...touch }));
        expect([paled(root), told]).toEqual([[], ['high', null]]);
    });

    it('ADR-0931: is none while a drag draws a range, and none that is hidden', () => {
        const { root, chart, told, options } = mount(flat());
        over(root, 0.2, 5, { type: 'pointerdown' });
        over(root, 0.5, 8);
        expect([paled(root), told]).toEqual([[], []]);
        over(root, 0.5, 8, { type: 'pointerup' });
        expect(told).toEqual(['high']);

        onEntry(root, 'low');
        chart.update({ ...options, hiddenSeries: ['low'] });
        // Hidden under the pointer, it is let go, and shown again it is followed again.
        expect([paled(root), told]).toEqual([[], ['high', 'low', null]]);
        chart.update({ ...options, hiddenSeries: [] });
        expect([paled(root), told.at(-1)]).toEqual([['high'], 'low']);
    });

    it('ADR-0931: pales bars, areas, a Stack\'s totals and the values written beside them, and is found in all their room', () => {
        const bars = mount(new ChartDefinition({
            axis: { values: 'labels', labels: ['A', 'B'] }, stackLabels: { at: ['all'] },
            series: [{ id: 'p', name: 'P', kind: 'amount', stack: 's', points: at([4, 4]), pointLabels: { at: ['all'] } }, { id: 'q', name: 'Q', kind: 'amount', stack: 's', points: at([4, 4]), pointLabels: { at: ['all'] } }],
        })).root;
        over(bars, 0.25, 2);
        expect([bold(bars), new Set(paled(bars))]).toEqual([['p'], new Set(['q', 'ex-chart-labels ex-chart-paler'])]);
        // The space between two bars is on none.
        over(bars, 0.5, 2);
        expect(paled(bars)).toEqual([]);

        const areas = mount(new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'p', name: 'P', kind: 'level', stack: 's', points: at([4, 4, 4]) }, { id: 'q', name: 'Q', kind: 'level', stack: 's', points: at([4, 4, 4]) }],
        })).root;
        over(areas, 0.4, 3.9);
        expect(bold(areas)).toEqual(['p']);
        over(areas, 0.4, 4.1);
        expect(bold(areas)).toEqual(['q']);
        expect(new Set(paled(areas))).toEqual(new Set(['p']));
    });

    it('ADR-0931, ADR-0270, CH-74: is listed where a position has more series than the tooltip has room for, and the pointer\'s height says which others are', () => {
        const crowd = new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                ...Array.from({ length: 12 }, (_, i) => ({ id: `s${String(i)}`, name: `S${String(i)}`, kind: 'level' as const, points: at([i, i]) })),
                { id: 'steep', name: 'Steep', kind: 'level', points: at([0, 11]) },
            ],
        });
        const { root } = mount(crowd, { height: 170 });
        // Its axis runs to 15: a plot this low has room for the labels of three steps (ADR-0941).
        const most = 15;
        const listed = (): (string | null)[] => [...root.querySelectorAll('.ex-chart-tooltip-line')].map(line => line.getAttribute('data-series'));
        over(root, 0, 11, { most });
        expect(listed()).toContain('s11');
        expect(listed()).not.toContain('s1');
        // Down the same position.
        over(root, 0, 1, { most });
        expect(listed()).toContain('s1');
        expect(listed()).not.toContain('s11');

        // On the steep line where it passes 4.4, read at the position before, where it is at 0.
        over(root, 0.4, 4.4, { most });
        expect(bold(root)).toEqual(['steep']);
        expect(listed()).toEqual(['s4', 'steep']);
        leave(root);
        over(root, 0.4, 4.4, { most, type: 'pointerdown', pointerType: 'touch' });
        over(root, 0.4, 4.4, { most, type: 'pointerup', pointerType: 'touch' });
        expect(bold(root)).toEqual(['steep']);
    });

    it('ADR-0931, ADR-0257: quotes and the curve through them are one, by the key of their entry', () => {
        const { root, told } = mount(flat({ series: [
            { id: 'quotes', name: 'USD', kind: 'observation', points: at([2, 2, 2]), keys: { colour: 'USD' } }, { id: 'curve', name: 'USD curve', kind: 'level', interpolated: true, points: at([2, 2, 2]), keys: { colour: 'USD' } },
            { id: 'eur', name: 'EUR', kind: 'level', points: at([8, 8, 8]) },
        ] }));
        onEntry(root, 'quotes');
        expect([paled(root), told]).toEqual([['eur'], ['quotes']]);
        leave(root);
        // On the curve, between two of the quotes.
        const line = found(root, '.ex-chart-series[data-series="curve"] .ex-chart-path', SVGElement).getAttribute('d');
        const height = parseFloat(hit(root).style.height);
        const down = Number(/^M[\d.]+,([\d.]+)/.exec(String(line))?.[1]) - parseFloat(hit(root).style.top);
        over(root, 0.25, height - down, { most: height });
        expect([paled(root), told]).toEqual([['eur'], ['quotes', null, 'quotes']]);
    });

    it('ADR-0931, CH-74: shows the page\'s while the user follows none, and raises nothing for it', () => {
        const { root, chart, told, options } = mount(flat(), { followedSeries: 'low' });
        expect([paled(root), told]).toEqual([['high'], []]);
        over(root, 0.4, 8);
        expect([paled(root), told]).toEqual([['low'], ['high']]);
        // Handed back what it raised, nothing changes; and one the definition does not have is none.
        chart.update({ ...options, followedSeries: 'high' });
        leave(root);
        expect([paled(root), told]).toEqual([['low'], ['high', null]]);
        chart.update({ ...options, followedSeries: 'gone' });
        expect([paled(root), told]).toEqual([[], ['high', null]]);
    });

    it('ADR-0931: with followsSeries false follows nothing of the user\'s, and still the page\'s', () => {
        const { root, chart, told, options } = mount(flat(), { followsSeries: false });
        over(root, 0.4, 8);
        onEntry(root, 'low');
        expect([paled(root), bold(root), told]).toEqual([[], [], []]);
        chart.update({ ...options, followedSeries: 'low' });
        expect(paled(root)).toEqual(['high']);
    });

    it('ADR-0931: refuses options of another kind', () => {
        // @ts-expect-error -- an untyped caller's
        expect(() => mount(flat(), { followsSeries: 'yes' })).toThrow('An ExChart\'s followsSeries is true or false (ADR-0931).');
        // @ts-expect-error -- an untyped caller's
        expect(() => mount(flat(), { followedSeries: 3 })).toThrow('An ExChart\'s followedSeries is a series\' identity, or null for none (ADR-0931).');
    });

    it('ADR-0931, spine rule 6: tells nothing once the chart is destroyed by what it told', () => {
        const root = document.createElement('div');
        document.body.append(root);
        const told: (string | null)[] = [];
        const chart = createChart(root, { definition: flat(), width: 800, height: 400, onRangeChanged: () => { chart.destroy(); }, onFollowedSeriesChanged: series => { told.push(series); } });
        over(root, 0.2, 5, { type: 'pointerdown' });
        over(root, 0.5, 8);
        over(root, 0.5, 8, { type: 'pointerup' });
        expect(told).toEqual([]);
    });
});
