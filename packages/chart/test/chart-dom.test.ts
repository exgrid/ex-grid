// @vitest-environment happy-dom
// Layer 2 (ADR-0370 section 1): ExChart's Script Core in a DOM emulation. The DOM contract the Razor
// component writes, which ex-chart.css and layer 3 read; that a move of the pointer rewrites the tooltip and
// the guide and nothing else (ADR-0252); and what each gesture raises, in the data's terms (ADR-0272). What
// the browser tells — a pointer's offsets on the layer it is over — is told here by hand.
import { afterEach, describe, expect, it, vi, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartOptions, ChartPointClick, ChartRange, SeriesVisibility } from '../src/dom/chart-element';
import type { ChartChrome, ChartCommand, ChartFiltersSlotContext, ChartMenuSlotContext, ChartToolbarSlotContext } from '../src/dom/chart-chrome';
import { fileName, fileNotes, themeStyle, tokenNames } from '../src/dom/chart-files';
import { japaneseChartWords } from '../src/dom/chart-words';
import { stylesheetStamp } from '../src/dom/shipped-stylesheet';
import { wrappedText } from '../src/wrapped-text';
import { datePosition } from '../src/date-position';
import { dayNumber } from '../src/day-numbers';
import { distributionOf, type DistributionRule } from '../src/distributions';
import type { ChartPoint } from '../src/model';
import type { SelectedPoint } from '../src/selected-points';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

function mount(options: ChartOptions): { readonly root: HTMLElement; readonly chart: ChartHandle } {
    const root = document.createElement('div');
    document.body.append(root);
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, chart };
}

function q(root: ParentNode, selector: string): Element;
function q<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T;
function q(root: ParentNode, selector: string, kind: abstract new () => Element = Element): Element {
    const found = root.querySelector(selector);
    if (found === null) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    if (!(found instanceof kind)) {
        throw new Error(`${selector} is not a ${kind.name}.`);
    }
    return found;
}

// A width of one a letter.
const letters = (text: string): number => text.length;
// How many subpaths what a selector finds draws: a brick is one, an X two strokes and an O one ring.
const pathsUnder = (from: ParentNode, selector: string): number => [...from.querySelectorAll(`${selector}[d]`)].reduce((sum, p) => sum + String(p.getAttribute('d')).split('M').length - 1, 0);
const points = (ys: readonly number[]): ChartPoint[] => ys.map((y, x) => ({ x, y }));

function definition(options: Partial<ChartDefinitionOptions> = {}): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'numbers', title: 'Years' },
        series: [
            { id: 'epe', name: 'EPE', kind: 'level', points: points([1, 5, 9, 4, 2]), panel: 'EPE' },
            { id: 'pfe', name: 'PFE', kind: 'level', points: points([2, 6, 11, 5, 3]), panel: 'EPE' },
            { id: 'ene', name: 'ENE', kind: 'level', points: points([-1, -3, -2, -2, -1]), panel: 'ENE' },
        ],
        ...options,
    });
}

// How many nodes a series of `n` points is drawn with.
function seriesNodes(n: number): number {
    const { root } = mount({ definition: new ChartDefinition({
        axis: { values: 'numbers' },
        series: [{ id: 's', name: 'S', kind: 'level', points: points(Array.from({ length: n }, (_, i) => Math.sin(i / 7))) }],
    }) });
    return q(root, 'g.ex-chart-series').querySelectorAll('*').length;
}

// Four desks whose bars lie (ADR-0753), with a target over them.
function lying(options: Partial<ChartOptions> = {}): HTMLElement {
    return mount({ definition: new ChartDefinition({
        axis: { values: 'labels', title: 'Desk', labels: ['Rates', 'Credit', 'FX', 'Equities'], down: true },
        series: [
            { id: 'actual', name: 'Actual', kind: 'amount', points: points([8, -2, 4, 6]) },
            { id: 'budget', name: 'Budget', kind: 'amount', points: points([6, 3, 5, 9]) },
            { id: 'target', name: 'Target', kind: 'level', points: points([7, 1, 2, 5]) },
        ],
    }), ...options }).root;
}

interface BarBox { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

// The boxes of a series' bars, as its path draws them: M left,top H right V bottom H left Z.
function barsOf(root: ParentNode, series: string): BarBox[] {
    const d = q(root, `g.ex-chart-series[data-series="${series}"] .ex-chart-bars`).getAttribute('d');
    return [...String(d).matchAll(/M([-\d.]+),([-\d.]+)H([-\d.]+)V([-\d.]+)H/g)].map(m => {
        const [x0, top, x1, bottom] = m.slice(1).map(Number) as [number, number, number, number];
        return { left: Math.min(x0, x1), right: Math.max(x0, x1), top, bottom };
    });
}

function nth(boxes: readonly BarBox[], index: number): BarBox {
    const box = boxes[index];
    if (box === undefined) {
        throw new Error(`There is no bar ${String(index)}.`);
    }
    return box;
}

function hit(root: HTMLElement, panel = 0): HTMLElement {
    return q(root, `.ex-chart-hit[data-ex-panel="${String(panel)}"]`, HTMLElement);
}

// What the browser reports with a pointer event: its offsets on the layer it is over, which happy-dom takes.
type Told = PointerEventInit & { readonly target: HTMLElement; readonly offsetX: number; readonly offsetY: number };

// A pointer at a share of the plot's width and height, as the browser reports it on the hit layer.
function at(root: HTMLElement, across: number, down = 0.5, panel = 0): Told {
    const layer = hit(root, panel);
    return { target: layer, offsetX: parseFloat(layer.style.width) * across, offsetY: parseFloat(layer.style.height) * down, bubbles: true, pointerId: 1 };
}

function pointer(type: string, told: Told): void {
    const init: PointerEventInit = { button: 0, ...told };
    told.target.dispatchEvent(new PointerEvent(type, init));
}

// The chart's tab stop (ADR-0930), and what it says.
const reader = (root: HTMLElement): HTMLElement => q(root, '.ex-chart-reader', HTMLElement);
const saysOf = (root: HTMLElement): string => `${String(reader(root).getAttribute('aria-valuenow'))}/${String(reader(root).getAttribute('aria-valuemax'))} ${String(reader(root).getAttribute('aria-valuetext'))}`;

function strike(root: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    reader(root).dispatchEvent(event);
    return event;
}

// What the chart says after each key of `keys`, in turn.
const saidAfter = (root: HTMLElement, keys: readonly string[]): string[] => keys.map(key => {
    strike(root, key);
    return saysOf(root);
});

// A scatter of trades, each a mark with its Row Key.
const trades = (list: readonly (readonly [number, number, string])[]): ChartDefinition => new ChartDefinition({ axis: { values: 'numbers' },
    series: [{ id: 'o', name: 'Trades', kind: 'observation', points: list.map(([x, y, row]) => ({ x, y, row })) }] });

// A finger that taps: it presses and lets go where it is, moves nowhere, and then is nowhere, as a browser tells it.
function tap(root: HTMLElement, told: Told): void {
    const finger = { ...told, pointerType: 'touch' };
    pointer('pointerdown', finger);
    pointer('pointerup', finger);
    root.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
}

// Two circles of three slices: Swaps from the top, then Options, then Futures; the second has no shares, a value missing (ADR-0902).
function round(options: Partial<ChartDefinitionOptions> = {}): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'labels', title: 'Quarter', labels: ['Q1', 'Q2'] }, round: 'pie',
        series: ([['swaps', 'Swaps', [50, 20]], ['options', 'Options', [30, null]], ['futures', 'Futures', [20, 5]]] as const).map(([id, name, ys]) =>
            ({ id, name, kind: 'amount', stack: 'Exposure', share: true, points: ys.map((y, x) => ({ x, y })) })),
        ...options,
    });
}

// A pointer off a circle's centre by parts of its radius, as the browser reports it on the hit layer.
function onRing(root: HTMLElement, circle: number, across: number, down: number): Told {
    const ring = root.querySelectorAll('.ex-chart-ring')[circle];
    const layer = hit(root);
    const [cx, cy, r] = ['cx', 'cy', 'r'].map(a => Number(ring?.getAttribute(a))) as [number, number, number];
    return { target: layer, offsetX: cx + across * r - parseFloat(layer.style.left), offsetY: cy + down * r - parseFloat(layer.style.top), bubbles: true, pointerId: 1 };
}

// Two desks over three quarters read by colour, the second desk's second quarter missing (ADR-0906).
function heat(options: Partial<ChartDefinitionOptions> = {}): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'labels', title: 'Quarter', labels: ['Q1', 'Q2', 'Q3'] }, heatMap: { centre: 0, title: 'P&L' },
        series: ([['rates', 'Rates', [4, -2, 8]], ['credit', 'Credit', [-8, null, 4]]] as const).map(([id, name, ys]) =>
            ({ id, name, kind: 'amount', pointLabels: { at: ['all'] }, points: ys.map((y, x) => ({ x, y })) })),
        ...options,
    });
}

// Boxes a step apart on an axis of numbers, the second with values beyond its whiskers and no mean (ADR-0907).
function spread(count: number): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'numbers' },
        series: [{
            id: 'p', name: 'P&L', kind: 'distribution', distribution: {
                whiskers: 'percentiles 5 and 95',
                boxes: Array.from({ length: count }, (_, x) =>
                    ({ x, low: x + 1, lowerQuartile: x + 2, median: x + 3, upperQuartile: x + 4, high: x + 5, count: 40, ...(x === 1 ? { beyond: [-3, 12] } : { mean: x + 3.2 }) })),
            },
        }],
    });
}

// The boxes of `each` values at three positions, the last of them far above the rest, with an outline, dots or both (ADR-0947).
function shaped(rule: DistributionRule, each = 40, navigator = false): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'numbers', navigator },
        series: [{
            id: 'p', name: 'P&L', kind: 'distribution', distribution: distributionOf(Array.from({ length: 3 }, (_, x) =>
                ({ x, values: Array.from({ length: each }, (__, i) => (i === each - 1 ? 90 : 10 * x + (i * 7) % 20)) })), rule),
        }],
    });
}

// Spans a step apart on an axis of numbers: ranges, or pairs whose second value is the lower, the last one without its first (ADR-0908).
function between(count: number, ends?: { readonly from: string; readonly to: string }): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'numbers' },
        series: [{
            id: 'e', name: 'Exposure', kind: 'span', ...(ends === undefined ? {} : { ends }),
            spans: Array.from({ length: count }, (_, x) => (ends === undefined ? { x, from: x + 1, to: x + 4 } : { x, from: x === count - 1 ? null : x + 4, to: x + 1 })),
        }],
    });
}

// Bars a step apart on an axis of numbers, each read against a limit of 5 but the last one (ADR-0909).
function limited(count: number): ChartDefinition {
    return new ChartDefinition({
        axis: { values: 'numbers' },
        series: [{
            id: 'e', name: 'Exposure', kind: 'amount', points: Array.from({ length: count }, (_, x) => ({ x, y: x + 1 })),
            target: { name: 'Limit', values: Array.from({ length: count - 1 }, (_, x) => ({ x, value: 5 })) },
        }],
    });
}

// The paths within the first element a selector names whose class `of` matches, by their class and how many strokes each has.
const pathsOf = (of: string) => (root: HTMLElement, within: string): (readonly [name: string | null, strokes: number | undefined])[] =>
    [...root.querySelectorAll(`${within} path`)].filter(e => e.matches(of))
        .map(e => [e.getAttribute('class'), e.getAttribute('d')?.match(/M/g)?.length] as const);
const boxPaths = pathsOf('[class^="ex-chart-whiskers"], [class^="ex-chart-box"]');
const spanPaths = pathsOf('[class^="ex-chart-span"]');
const targetPaths = pathsOf('[class^="ex-chart-target"]');

// The paths of a heat map's cells in their svg, by their class.
const cellPaths = (root: HTMLElement): (readonly [name: string | null, boxes: number | undefined])[] =>
    [...root.querySelectorAll('.ex-chart-svg .ex-chart-cells path')].map(e => [e.getAttribute('class'), e.getAttribute('d')?.match(/M/g)?.length] as const);

function drag(root: HTMLElement, from: number, to: number): void {
    pointer('pointermove', at(root, from));
    pointer('pointerdown', at(root, from));
    pointer('pointermove', at(root, to));
    pointer('pointerup', at(root, to));
}

const isBefore = (element: Element, later: Element): boolean => (element.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

function click(element: Element): void {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

// A legend entry's key, as the chart writes it.
function legendKey(entry: Element): string {
    const key = entry.getAttribute('data-series');
    if (key === null) {
        throw new Error('A legend entry has no key.');
    }
    return key;
}

// A key pressed where the keyboard is, as the browser sends it.
function press(key: string): void {
    const target = document.activeElement;
    if (target === null) {
        throw new Error('Nothing holds the keyboard.');
    }
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

// The last of what a slot was handed: a slot that was handed nothing fails the test here.
function last<T>(handed: readonly T[]): T {
    const found = handed.at(-1);
    if (found === undefined) {
        throw new Error('The slot was handed nothing.');
    }
    return found;
}

function command(context: { readonly commands: readonly ChartCommand[] }, id: string): ChartCommand {
    const found = context.commands.find(c => c.id === id);
    if (found === undefined) {
        throw new Error(`The slot was handed no ${id}.`);
    }
    return found;
}

/** Types a text into a field, as a user does. */
function typeIn(field: HTMLInputElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

function filtersOf(context: ChartToolbarSlotContext): ChartFiltersSlotContext {
    if (context.filters === undefined) {
        throw new Error('Chart Filters is not open.');
    }
    return context.filters;
}

/** A key pressed where the keyboard is, which the chart takes; the command of the item the keyboard reaches. */
function walk(key: string): string | null {
    const holder = document.activeElement;
    if (holder === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    holder.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const reached = document.activeElement;
    if (reached === null) throw new Error('Nothing holds the keyboard.');
    return reached.getAttribute('data-ex-command');
}

/** How many strokes a path draws. */
const strokesOf = (path: Element): number | undefined => path.getAttribute('d')?.match(/M/g)?.length;

describe('createChart', () => {
    it('ADR-0370: the root, the toolbar, the stage and the drawing are the Razor component\'s DOM contract', () => {
        const { root } = mount({ definition: definition(), title: 'Exposure profile' });
        expect(root.className).toBe('ex-chart');
        expect(root.getAttribute('style')).toBe('width: 800px; font-size: 14px; --ex-chart-line-height: 20px;');
        expect([...root.children].map(c => c.className)).toEqual(['', 'ex-chart-toolbar', 'ex-chart-stage']);
        expect(q(root, '[data-ex-notice]').getAttribute('data-ex-stamp')).toBe(stylesheetStamp);
        expect([...q(root, '.ex-chart-toolbar').querySelectorAll('button')].map(b => [b.className, b.textContent])).toEqual([
            ['ex-chart-button ex-chart-filters-toggle', 'Chart Filters'],
            ['ex-chart-button ex-chart-reset', 'Reset range'],
            ['ex-chart-button ex-chart-table-toggle', 'View as table'],
            ['ex-chart-button ex-chart-download-csv', 'CSV'],
            ['ex-chart-button ex-chart-download-svg', 'SVG'],
            ['ex-chart-button ex-chart-download-png', 'PNG'],
        ]);
        expect(q(root, '.ex-chart-toolbar').getAttribute('aria-label')).toBe('Exposure profile');
        expect(q(root, '.ex-chart-reset', HTMLButtonElement).disabled).toBe(true);
        const svg = q(root, 'svg.ex-chart-svg');
        expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('role')]).toEqual(['800', '400', 'img']);
        const title = q(svg, 'title');
        expect(svg.getAttribute('aria-labelledby')).toBe(title.id);
        expect(title.textContent).toMatch(/^Exposure profile\. Years, 0 to 4\./);
        expect(root.querySelectorAll('g.ex-chart-axes')).toHaveLength(2);
        expect([...root.querySelectorAll('g.ex-chart-series')].map(g => g.getAttribute('data-series'))).toEqual(['epe', 'pfe', 'ene']);
        expect([...root.querySelectorAll('.ex-chart-legend-entry')].map(g => [g.getAttribute('data-series'), g.getAttribute('aria-pressed')]))
            .toEqual([['epe', 'true'], ['pfe', 'true'], ['ene', 'true']]);
        expect(root.querySelectorAll('.ex-chart-hit')).toHaveLength(2);
        expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
        expect(q(svg, 'g.ex-chart-series path.ex-chart-path').namespaceURI).toBe('http://www.w3.org/2000/svg');
    });

    it('ADR-0252, CH-3: a series\' node count does not grow with its points', () => {
        expect(seriesNodes(10)).toBe(seriesNodes(10_000));
    });

    it('ADR-0812: a forecast is one more path of its series, classed by its own pattern, and a series without one has none', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'a', name: 'Actual', kind: 'level', points: points([1, 2, 3, 4]), keys: { colour: 'd' }, forecasts: [{ from: 2, meaning: 'Forecast' }] },
                { id: 'b', name: 'Budget', kind: 'level', points: points([2, 3, 4, 5]), keys: { colour: 'd', lineStyle: 'dashed' } },
            ],
        }) });
        const paths = [...root.querySelectorAll('g.ex-chart-series')].map(g => [...g.querySelectorAll('path.ex-chart-path')].map(p => p.getAttribute('class')));
        expect(paths).toEqual([['ex-chart-path', 'ex-chart-path ex-chart-forecast-2'], ['ex-chart-path']]);
    });

    it('ADR-0812, ADR-0750: the bars that are a forecast are one more path of each fill, classed by the pattern of their outline', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'labels', labels: ['Q1', 'Q2', 'Q3', 'Q4'] },
            series: [
                { id: 'a', name: 'Fees', kind: 'amount', points: points([1, 2, 3, 4]), forecasts: [{ from: 2, meaning: 'Forecast' }] },
                { id: 'n', name: 'NPV', kind: 'change', panel: 'NPV', points: points([3, 2, 1, -4]), forecasts: [{ from: 2, meaning: 'Forecast' }] },
            ],
        }) });
        const paths = [...root.querySelectorAll('g.ex-chart-series')].map(g => [...g.querySelectorAll('path.ex-chart-bars')].map(p => p.getAttribute('class')));
        expect(paths).toEqual([
            ['ex-chart-bars', 'ex-chart-bars ex-chart-bars-forecast ex-chart-forecast-1'],
            ['ex-chart-bars ex-chart-bars-rise', 'ex-chart-bars ex-chart-bars-rise ex-chart-bars-forecast ex-chart-forecast-1',
                'ex-chart-bars ex-chart-bars-fall ex-chart-bars-forecast ex-chart-forecast-1'],
        ]);
    });

    it('ADR-0813: a series\' labels are texts of its own group over every line, with a line to one moved from its point', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'a', name: 'R&D', kind: 'level', points: points([1, 4]), pointLabels: { at: ['last'], text: ['series', 'value'] } },
                { id: 'b', name: 'FX', kind: 'level', points: points([2, 4]), pointLabels: { at: ['last'], text: ['series', 'value'] } },
                { id: 'c', name: 'Rates', kind: 'level', points: points([3, 1]) },
            ],
        }) });
        const groups = [...root.querySelectorAll('g.ex-chart-labels')];
        expect(groups.map(g => g.getAttribute('data-series'))).toEqual(['a', 'b']);
        expect(groups.map(g => [...g.querySelectorAll('text.ex-chart-label')].map(l => l.textContent))).toEqual([['R&D: 4'], ['FX: 4']]);
        expect(groups.map(g => g.querySelectorAll('path.ex-chart-label-leader').length)).toEqual([0, 1]);
        expect(groups.map(g => [...g.children].map(c => c.getAttribute('class'))))
            .toEqual([['ex-chart-label'], ['ex-chart-label-leader', 'ex-chart-label']]);
        const drawn = [...root.querySelectorAll('g.ex-chart-series, g.ex-chart-labels')].map(g => g.classList.contains('ex-chart-labels'));
        expect(drawn).toEqual([false, false, false, true, true]);
    });

    it('ADR-0817: a value inside its bar is written on a tag of its own, and what a Stack comes to in a group of the Stack\'s', () => {
        const all = { at: ['all'] } as const;
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'a', name: 'Cash', kind: 'amount', points: points([30, 40]), stack: 'P&L', pointLabels: all },
                { id: 'b', name: 'Hedge', kind: 'amount', points: points([50, 20]), stack: 'P&L' },
            ],
            stackLabels: { at: ['all'], text: ['series', 'value'] },
        }) });
        const groups = [...root.querySelectorAll('g.ex-chart-labels')];
        expect(groups.map(g => [g.getAttribute('data-stack'), g.getAttribute('data-series')])).toEqual([['P&L', null], [null, 'a']]);
        expect(groups.map(g => [...g.children].map(c => c.getAttribute('class')))).toEqual([
            ['ex-chart-label', 'ex-chart-label'],
            ['ex-chart-label-tag', 'ex-chart-label', 'ex-chart-label-tag', 'ex-chart-label'],
        ]);
        expect(groups.map(g => [...g.querySelectorAll('text')].map(t => t.textContent))).toEqual([['P&L: 80', 'P&L: 60'], ['30', '40']]);
    });

    it('ADR-0814, ADR-0750: a Reference Line is drawn over the bars, which would hide it, and a band under them', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'a', name: 'VaR', kind: 'level', points: points([1, 4, 2]) }, { id: 'b', name: 'P&L', kind: 'amount', points: points([1, 4, 2]) }],
            referenceLines: [{ name: 'Limit', at: 3 }, { name: 'Target', from: 2 }],
        }) });
        const drawn = [...root.querySelectorAll('.ex-chart-reference-band, .ex-chart-reference-line, g.ex-chart-series')]
            .map(e => e.getAttribute('data-series') ?? e.getAttribute('class'));
        expect(drawn).toEqual(['ex-chart-reference-band', 'b', 'ex-chart-reference-line', 'ex-chart-reference-line ex-chart-reference-end', 'a']);
    });

    it('ADR-0815, ADR-0750: the line down from an Event Mark runs behind the bars', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'b', name: 'P&L', kind: 'amount', points: points([1, 4, 2]) }],
            eventMarks: [{ name: 'New head', at: 1 }],
        }) });
        const drawn = [...root.querySelectorAll('.ex-chart-event-stem, g.ex-chart-series')].map(e => e.getAttribute('data-series') ?? e.getAttribute('class'));
        expect(drawn).toEqual(['ex-chart-event-stem', 'b']);
    });

    it('ADR-0814: a Reference Line is drawn under every line and mark and its label over them, each classed by its tone', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'a', name: 'VaR', kind: 'level', points: points([1, 4, 2]) }],
            referenceLines: [{ name: 'Limit <8>', at: 8, tone: 'negative' }, { name: 'Target', from: 2, to: 3 }],
        }) });
        const groups = [...root.querySelectorAll('g.ex-chart-reference, g.ex-chart-series')];
        expect(groups.map(g => g.getAttribute('class')?.split(' ').filter(c => c.startsWith('ex-chart-reference') || c === 'ex-chart-series').join(' '))).toEqual([
            'ex-chart-reference', 'ex-chart-reference ex-chart-reference-negative', 'ex-chart-reference', 'ex-chart-series', 'ex-chart-reference ex-chart-reference-negative', 'ex-chart-reference',
        ]);
        expect(groups.map(g => [...g.children].map(c => c.getAttribute('class'))).filter((_, i) => i !== 3)).toEqual([
            ['ex-chart-reference-band'],
            ['ex-chart-reference-line'],
            ['ex-chart-reference-line ex-chart-reference-end', 'ex-chart-reference-line ex-chart-reference-end'],
            ['ex-chart-label'], ['ex-chart-label'],
        ]);
        expect([...root.querySelectorAll('g.ex-chart-reference text')].map(t => t.textContent)).toEqual(['Limit <8>: 8', 'Target: 2 to 3']);
    });

    it('ADR-0270, ADR-0252: a pointer move reads its position and rewrites only the tooltip and the guide', () => {
        const { root } = mount({ definition: definition() });
        const drawn = [...q(root, 'svg').children].filter(c => !c.classList.contains('ex-chart-guide'));
        pointer('pointermove', at(root, 0.5));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('2');
        expect([...root.querySelectorAll('.ex-chart-tooltip-line')].map(l => [l.getAttribute('data-series'), q(l, '.ex-chart-tooltip-value').textContent]))
            .toEqual([['pfe', '11'], ['epe', '9']]);
        // The guide crosses every panel, and the dots stand on the pointer's panel's series.
        const guide = q(root, '.ex-chart-guide-line');
        const first = hit(root, 0);
        const second = hit(root, 1);
        expect(Number(guide.getAttribute('y1'))).toBe(Number(first.getAttribute('data-ex-y')));
        expect(Number(guide.getAttribute('y2'))).toBe(Number(second.getAttribute('data-ex-y')) + parseFloat(second.style.height));
        expect(root.querySelectorAll('.ex-chart-dot')).toHaveLength(2);
        expect([...q(root, 'svg').children].filter(c => !c.classList.contains('ex-chart-guide'))).toEqual(drawn);
        drawn.forEach((node, i) => { expect(node).toBe(drawn[i]); });

        // A move within the same position reads nothing again; a move off the plot clears it.
        const tooltip = q(root, '.ex-chart-tooltip');
        pointer('pointermove', at(root, 0.52));
        expect(q(root, '.ex-chart-tooltip')).toBe(tooltip);
        root.dispatchEvent(new PointerEvent('pointerleave'));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        expect(root.querySelector('.ex-chart-guide')).toBeNull();
    });

    it('ADR-0583, WCAG 1.4.13: Escape dismisses the tooltip wherever the keyboard is, until the pointer reads another point', () => {
        const { root } = mount({ definition: definition() });
        const elsewhere = document.createElement('input');
        document.body.append(elsewhere);
        pointer('pointermove', at(root, 0.5));
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
        elsewhere.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        // The guide stays: only the content that covers the plot goes.
        expect(root.querySelector('.ex-chart-guide')).not.toBeNull();
        pointer('pointermove', at(root, 0.52));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        pointer('pointermove', at(root, 0.9));
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
        // Once no tooltip stands, the document's Escape is let go (CLAUDE.md: a document listener only while owed).
        const letGo = vi.spyOn(document, 'removeEventListener');
        root.dispatchEvent(new PointerEvent('pointerleave'));
        expect(letGo.mock.calls.map(c => c[0])).toEqual(['keydown']);
        letGo.mockRestore();
        elsewhere.remove();
    });

    it('ADR-0930, CH-59: the arrow keys go from position to position and from series to series, on through the panels, and stay at either end', () => {
        const { root } = mount({ definition: definition(), title: 'Exposure' });
        const stop = reader(root);
        expect([stop.getAttribute('role'), stop.tabIndex, stop.getAttribute('aria-label'), stop.getAttribute('aria-orientation')])
            .toEqual(['slider', 0, 'Exposure: values, read with the arrow keys', 'horizontal']);
        expect(saysOf(root)).toBe('1/5 0: PFE 2');
        // Nothing is shown before the keyboard is on it.
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        stop.focus();
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('0');
        expect(saidAfter(root, ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp'])).toEqual([
            '2/5 1: PFE 6', '3/5 2: PFE 11', '3/5 2: EPE 9', '3/5 2: ENE -2', '3/5 2: ENE -2', '3/5 2: EPE 9', '3/5 2: PFE 11', '3/5 2: PFE 11',
        ]);
        expect(saidAfter(root, ['End', 'ArrowRight', 'PageUp', 'Home', 'ArrowLeft', 'PageDown'])).toEqual([
            '5/5 4: PFE 3', '5/5 4: PFE 3', '4/5 3: PFE 5', '1/5 0: PFE 2', '1/5 0: PFE 2', '2/5 1: PFE 6',
        ]);
        // The page neither scrolls with a key the chart takes nor loses one it does not.
        expect([strike(root, 'ArrowLeft').defaultPrevented, strike(root, 'Tab').defaultPrevented, strike(root, 'ArrowLeft', { ctrlKey: true }).defaultPrevented]).toEqual([true, false, false]);
    });

    it('ADR-0930: the tooltip lists every series, the one the keys are on in bold with a larger dot, and it goes with the keyboard', () => {
        const { root } = mount({ definition: definition() });
        reader(root).focus();
        strike(root, 'ArrowDown');
        expect([...root.querySelectorAll('.ex-chart-tooltip-line')].map(l => [l.getAttribute('data-series'), l.classList.contains('ex-chart-tooltip-current')])).toEqual([['pfe', false], ['epe', true]]);
        const [pfe, epe] = [...root.querySelectorAll('.ex-chart-dot')].map(d => Number(d.getAttribute('r'))) as [number, number];
        expect(epe).toBeGreaterThan(pfe);
        reader(root).blur();
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        expect(root.querySelector('.ex-chart-guide')).toBeNull();
        // Back on it, the keyboard is where it was.
        reader(root).focus();
        expect(q(root, '.ex-chart-tooltip-current').getAttribute('data-series')).toBe('epe');
    });

    it('ADR-0930, ADR-0258: Enter is a click on the series the keys are on, and on a gap it names no point', () => {
        const clicks: ChartPointClick[] = [];
        const { root } = mount({ definition: definition({ series: [
            { id: 'epe', name: 'EPE', kind: 'level', points: points([1, 5]) },
            { id: 'pfe', name: 'PFE', kind: 'level', points: [{ x: 0, y: 2 }, { x: 1, y: null }] },
        ] }), onPointClick: c => { clicks.push(c); } });
        reader(root).focus();
        strike(root, 'Enter');
        strike(root, 'ArrowDown');
        strike(root, ' ');
        strike(root, 'Enter', { repeat: true });
        strike(root, 'ArrowUp');
        strike(root, 'ArrowRight');
        expect(saysOf(root)).toBe('2/2 1: PFE, missing');
        strike(root, 'Enter');
        expect(clicks).toEqual([{ seriesId: 'pfe', position: 0 }, { seriesId: 'epe', position: 0 }]);
    });

    it('ADR-0930, ADR-0583: Escape dismisses what a key opened, and the next key brings it back', () => {
        const { root } = mount({ definition: definition() });
        reader(root).focus();
        strike(root, 'Escape');
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        strike(root, 'ArrowDown');
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0930, ADR-0272: drawn again the chart is read where it was in the data\'s terms, or at the nearest position left, and the next key goes on from there', () => {
        const { root, chart } = mount({ definition: definition() });
        reader(root).focus();
        ['ArrowRight', 'ArrowRight', 'ArrowDown'].forEach(key => { strike(root, key); });
        expect(saysOf(root)).toBe('3/5 2: EPE 9');
        const now = (xs: readonly number[]): ChartDefinition => definition({ series: [{ id: 'epe', name: 'EPE', kind: 'level', points: xs.map(x => ({ x, y: 10 * x })), panel: 'EPE' }] });
        // Two earlier positions arrive: it is the fifth now, and still 2.
        chart.update({ definition: now([-2, -1, 0, 1, 2, 3]) });
        expect(saysOf(root)).toBe('5/6 2: EPE 20');
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('2');
        chart.update({ definition: now([0, 1, 2.25, 4]) });
        expect(saysOf(root)).toBe('3/4 2.25: EPE 22.5');
        expect(saidAfter(root, ['ArrowRight'])).toEqual(['4/4 4: EPE 40']);
        // The same positions, other values: the figures follow.
        chart.update({ definition: definition({ series: [{ id: 'epe', name: 'EPE', kind: 'level', points: [0, 1, 2.25, 4].map(x => ({ x, y: x })), panel: 'EPE' }] }) });
        expect(saysOf(root)).toBe('4/4 4: EPE 4');
        // Its series hidden, another of the panel is read; its panel gone, the first there is.
        chart.update({ definition: definition(), hiddenSeries: ['epe'] });
        expect(saysOf(root)).toBe('5/5 4: PFE 3');
        chart.update({ definition: definition(), hiddenSeries: ['epe', 'pfe'] });
        expect(saysOf(root)).toMatch(/: ENE -1$/);
    });

    it('ADR-0930: whichever moved last holds the reading, a key goes on from the pointer\'s, and a pointer that rests while the page moves takes nothing', () => {
        const { root } = mount({ definition: definition() });
        const moved = (across: number, down: number): void => { pointer('pointermove', { ...at(root, across, down), clientX: 100 * across, clientY: 100 * down }); };
        moved(0.75, 0.9);
        reader(root).focus();
        strike(root, 'ArrowRight');
        // From the position under the pointer, and the series nearest it.
        expect(saysOf(root)).toBe('5/5 4: EPE 2');
        moved(0.75, 0.9);
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('4');
        moved(0.25, 0.9);
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('1');
        expect(root.querySelector('.ex-chart-tooltip-current')).toBeNull();
        strike(root, 'ArrowLeft');
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('0');
        // The pointer leaves; what the keys read stays.
        root.dispatchEvent(new PointerEvent('pointerleave'));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('0');
    });

    it('ADR-0930, ADR-0815: Up from the first panel goes to what happened, and Down from there to the values nearest it', () => {
        const { root } = mount({ definition: definition({ eventMarks: [{ name: 'Audit', at: 1 }, { name: 'Cut', at: 3, text: 'By 25.' }] }) });
        reader(root).focus();
        expect(saidAfter(root, ['End', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'])).toEqual([
            '5/5 4: PFE 3', '2/2 3: Cut, By 25.', '2/2 3: Cut, By 25.', '1/2 1: Audit', '2/2 3: Cut, By 25.', '4/5 3: PFE 5; Cut, By 25.',
        ]);
        expect(root.querySelectorAll('.ex-chart-tooltip-event')).toHaveLength(1);
    });

    it('ADR-0930, ADR-0753: where the positions run down, Up and Down go along them and Left and Right from series to series', () => {
        const root = lying();
        expect(reader(root).getAttribute('aria-orientation')).toBe('vertical');
        reader(root).focus();
        expect(saidAfter(root, ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'End'])).toEqual([
            '2/4 Credit: Actual -2', '2/4 Credit: Budget 3', '2/4 Credit: Target 1', '2/4 Credit: Target 1', '3/4 FX: Target 2', '2/4 Credit: Target 1', '2/4 Credit: Budget 3', '4/4 Equities: Budget 9',
        ]);
    });

    it('ADR-0930, ADR-0290: on a scatter Left and Right go by x and Up and Down by y, each mark reached once, and new data finds a mark by its Row Key', () => {
        const clicks: ChartPointClick[] = [];
        const onPointClick = (c: ChartPointClick): void => { clicks.push(c); };
        const { root, chart } = mount({ definition: trades([[4, 2, 'd'], [2, 1, 'b'], [2, 5, 'c'], [1, 3, 'a']]), onPointClick });
        reader(root).focus();
        const read = (): string => saysOf(root).replace(/^\S+ /, '');
        const by = (keys: readonly string[]): string[] => keys.map(key => { strike(root, key); return read(); });
        expect(read()).toBe('1: Trades 1, 3');
        expect(by(['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'])).toEqual(['2: Trades 2, 5', '2: Trades 2, 1', '4: Trades 4, 2', '4: Trades 4, 2']);
        expect(by(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown'])).toEqual(['1: Trades 1, 3', '2: Trades 2, 5', '2: Trades 2, 5', '1: Trades 1, 3']);
        strike(root, 'Enter');
        expect(clicks).toEqual([{ seriesId: 'o', position: 1, row: 'a' }]);
        chart.update({ definition: trades([[3, 4, 'a'], [4, 2, 'd']]), onPointClick });
        expect(read()).toBe('3: Trades 3, 4');
        chart.update({ definition: trades([[4, 2, 'd']]), onPointClick });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0930, ADR-0906, ADR-0902: on a heat map the keys go from cell to cell, and on circles from slice to slice and circle to circle', () => {
        const clicks: ChartPointClick[] = [];
        const onPointClick = (c: ChartPointClick): void => { clicks.push(c); };
        const cells = mount({ definition: heat(), onPointClick }).root;
        reader(cells).focus();
        const said = saidAfter(cells, ['ArrowRight', 'ArrowDown', 'ArrowDown', 'End', 'Home', 'ArrowUp']);
        expect(said.map(t => t.split(' ')[0])).toEqual(['2/6', '5/6', '5/6', '6/6', '4/6', '1/6']);
        expect(said[1]).toMatch(/, missing$/);
        strike(cells, 'Enter');
        const circles = mount({ definition: round(), onPointClick }).root;
        reader(circles).focus();
        expect(saidAfter(circles, ['ArrowRight', 'ArrowDown', 'ArrowUp', 'End', 'Home']).map(t => t.split(' ')[0])).toEqual(['2/4', '4/4', '1/4', '3/4', '1/4']);
        strike(circles, 'Enter');
        expect(clicks.map(c => c.position)).toEqual([0, 0]);
        expect(clicks[1]?.seriesId).toBe('swaps');
    });

    it('ADR-0930: a chart that draws nothing to read is no tab stop, and one whose data goes keeps the keyboard and reads what comes', () => {
        const none = definition({ series: [] });
        const { root, chart } = mount({ definition: none });
        expect([reader(root).tabIndex, saysOf(root)]).toEqual([-1, '1/1 nothing to read']);
        chart.update({ definition: definition() });
        reader(root).focus();
        strike(root, 'ArrowRight');
        chart.update({ definition: none });
        expect(document.activeElement).toBe(reader(root));
        strike(root, 'ArrowRight');
        chart.update({ definition: definition() });
        expect(saidAfter(root, ['ArrowRight'])).toEqual(['2/5 1: PFE 6']);
    });

    it('ADR-0930: the menu the keyboard opened hands it back when it closes', () => {
        const { root } = mount({ definition: definition() });
        reader(root).focus();
        reader(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        const menu = q(root, '.ex-chart-menu', HTMLElement);
        expect(document.activeElement).toBe(menu);
        menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-chart-menu')).toBeNull();
        expect(document.activeElement).toBe(reader(root));
    });

    it('ADR-0930, CH-60: a tap reads and clicks without a move, and stays until a press elsewhere', () => {
        const clicks: ChartPointClick[] = [];
        const { root, chart } = mount({ definition: definition(), onPointClick: c => { clicks.push(c); } });
        tap(root, at(root, 0.5, 0.05));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('2');
        // Tapped on its line, it is the series followed (ADR-0931).
        expect(q(root, '.ex-chart-tooltip-current').getAttribute('data-series')).toBe('pfe');
        expect(clicks).toEqual([{ seriesId: 'pfe', position: 2 }]);
        // Through new data, at its position; another tap on the chart reads there, with no band between the two.
        chart.update({ definition: definition({ series: [{ id: 'epe', name: 'EPE', kind: 'level', points: points([1, 5, 8, 4]), panel: 'EPE' }] }) });
        expect(q(root, '.ex-chart-tooltip-value').textContent).toBe('8');
        pointer('pointerdown', { ...at(root, 1), pointerType: 'touch' });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        pointer('pointerup', { ...at(root, 1), pointerType: 'touch' });
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('3');
        const heard = vi.spyOn(document, 'removeEventListener');
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        expect(root.querySelector('.ex-chart-guide')).toBeNull();
        // Nothing is left to hear, so nothing is heard on the document (CLAUDE.md: only while owed).
        expect(heard.mock.calls.map(c => c[0]).toSorted()).toEqual(['keydown', 'pointerdown']);
        heard.mockRestore();
    });

    it('ADR-0930, ADR-0273: a finger\'s drag along narrows and reads nothing after it, and one the browser takes to scroll does neither', () => {
        const ranges: (ChartRange | null)[] = [];
        const { root } = mount({ definition: definition(), onRangeChanged: range => { ranges.push(range); } });
        const finger = (type: string, across: number): void => { pointer(type, { ...at(root, across), pointerType: 'touch' }); };
        finger('pointerdown', 0.5);
        root.querySelector('.ex-chart-hit')?.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch' }));
        root.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
        expect([root.querySelector('.ex-chart-tooltip'), ranges]).toEqual([null, []]);
        finger('pointerdown', 0.25);
        finger('pointermove', 0.75);
        finger('pointerup', 0.75);
        root.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
        expect(ranges).toEqual([{ from: 1, to: 3 }]);
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0930, ADR-0815: a tap on a dot of the strip says what happened', () => {
        const { root } = mount({ definition: definition({ eventMarks: [{ name: 'Audit', at: 1 }] }) });
        tap(root, at(root, 0.25, 0.9, -1));
        expect(q(root, '.ex-chart-tooltip-event').textContent).toBe('Audit');
    });

    it('ADR-0750, CH-3: an Amount is one path of bars, drawn before the lines, with a box in the legend and its stack\'s total in the tooltip', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'labels', title: 'Desk', labels: ['Rates', 'Credit', 'FX'] },
            series: [
                { id: 'limit', name: 'Limit', kind: 'level', points: points([9, 9, 9]) },
                { id: 'carry', name: 'Carry', kind: 'amount', stack: 'P&L', points: points([0.1, 5, 2]) },
                { id: 'trading', name: 'Trading', kind: 'amount', stack: 'P&L', points: points([0.2, -3, 1]) },
            ],
        }) });
        // The limit's line is defined first and still drawn over the bars.
        expect([...root.querySelectorAll('g.ex-chart-series')].map(g => g.getAttribute('data-series'))).toEqual(['carry', 'trading', 'limit']);
        const carry = q(root, 'g.ex-chart-series[data-series="carry"]');
        expect(carry.querySelectorAll('.ex-chart-bars')).toHaveLength(1);
        expect(q(carry, '.ex-chart-bars').getAttribute('d')?.match(/M/g)).toHaveLength(3);
        expect([...carry.querySelectorAll('.ex-chart-path, .ex-chart-markers')].every(e => e.getAttribute('d') === '')).toBe(true);
        // Only the desk with values of both signs has the line that marks its total.
        expect(q(root, 'path.ex-chart-total:not(.ex-chart-total-halo)').getAttribute('d')?.match(/M/g)).toHaveLength(1);
        const swatches = [...root.querySelectorAll('.ex-chart-legend-entry')].map(e => [e.getAttribute('data-series'), e.querySelector('.ex-chart-bars') !== null, e.querySelector('.ex-chart-path') !== null]);
        expect(swatches).toEqual([['limit', false, true], ['carry', true, false], ['trading', true, false]]);

        pointer('pointermove', at(root, 0.17));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Rates');
        expect(q(root, '.ex-chart-tooltip-total').textContent).toBe('P&L total0.3');
        // A dot marks where the guide crosses a line; a bar's end is on the bar.
        expect(root.querySelectorAll('.ex-chart-dot')).toHaveLength(1);
        click(q(root, '.ex-chart-legend-entry[data-series="trading"]'));
        pointer('pointermove', at(root, 0.5));
        expect(root.querySelector('.ex-chart-tooltip-total')).toBeNull();
        expect(root.querySelector('.ex-chart-total')).toBeNull();
    });

    it('ADR-0751, CH-3: a Change is one path for each way its bars are filled, over one path of the lines that join them, with the three side by side in its legend', () => {
        const clicks: (string | undefined)[] = [];
        const { root } = mount({
            definition: new ChartDefinition({
                axis: { values: 'labels', title: 'Step', labels: ['Opening', 'Delta', 'Theta', 'Vega', 'Closing'] },
                series: [{ id: 'npv', name: 'NPV', kind: 'change', points: [
                    { x: 0, y: 100, part: 'total' }, { x: 1, y: 12 }, { x: 2, y: -5 }, { x: 3, y: 3 }, { x: 4, y: 111, part: 'total' },
                ] }],
            }),
            onPointClick: point => { clicks.push(point.seriesId); },
        });
        const npv = q(root, 'g.ex-chart-series[data-series="npv"]');
        expect([...npv.querySelectorAll('.ex-chart-bars')].map(e => [e.getAttribute('class'), strokesOf(e)]))
            .toEqual([['ex-chart-bars', 2], ['ex-chart-bars ex-chart-bars-rise', 2], ['ex-chart-bars ex-chart-bars-fall', 1]]);
        const joins = q(root, '.ex-chart-joins[data-series="npv"]');
        expect(strokesOf(joins)).toBe(4);
        expect(joins.compareDocumentPosition(npv) & Node.DOCUMENT_POSITION_FOLLOWING, 'the bars are painted over the lines').toBeTruthy();
        expect(q(root, '.ex-chart-legend-entry').querySelectorAll('.ex-chart-bars')).toHaveLength(3);
        const key = q(root, '.ex-chart-legend .ex-chart-change-key');
        expect([...key.querySelectorAll('.ex-chart-change-key-entry')].map(e => [q(e, '.ex-chart-bars').getAttribute('class'), q(e, 'text').textContent]))
            .toEqual([['ex-chart-bars ex-chart-bars-rise', 'Increase'], ['ex-chart-bars ex-chart-bars-fall', 'Decrease'], ['ex-chart-bars', 'Total']]);
        // What the drawing alone needs told is no button and is not read out (CH-29).
        expect(key.getAttribute('aria-hidden')).toBe('true');
        expect(key.querySelector('[role], [tabindex], [data-series]')).toBeNull();
        click(q(key, 'text'));
        expect(root.querySelector('.ex-chart-legend-entry.ex-chart-hidden')).toBeNull();
        expect(q(root, '.ex-chart-notes').textContent).toBe('NPV: the changes bring it to 110 at Closing, and its total there is 111.');

        pointer('pointermove', at(root, 0.5));
        expect(q(root, '.ex-chart-tooltip-line[data-series="npv"] .ex-chart-tooltip-value').textContent).toBe('-5');
        expect(q(root, '.ex-chart-tooltip-total').textContent).toBe('NPV so far107');
        // A bar's end is on the bar, not on the guide.
        expect(root.querySelectorAll('.ex-chart-dot')).toHaveLength(0);
        pointer('pointerdown', at(root, 0.5));
        pointer('pointerup', at(root, 0.5));
        expect(clicks).toEqual(['npv']);
    });

    it('ADR-0751, CH-29: the words of a Change\'s key are the caller\'s, and take the room they need', () => {
        const steps = new ChartDefinition({
            axis: { values: 'labels', title: 'Step', labels: ['Opening', 'Delta'] },
            series: [{ id: 'npv', name: 'NPV', kind: 'change', points: [{ x: 0, y: 100, part: 'total' }, { x: 1, y: 12 }] }],
        });
        const { root, chart } = mount({ definition: steps });
        const said = (): (string | null)[] => [...root.querySelectorAll('.ex-chart-change-key text')].map(e => e.textContent);
        const starts = (): number[] => [...root.querySelectorAll('.ex-chart-change-key text')].map(e => Number(e.getAttribute('x')));
        expect(said()).toEqual(['Increase', 'Decrease', 'Total']);
        const english = starts();

        chart.update({ definition: steps, label: japaneseChartWords });
        expect(said()).toEqual(['増加', '減少', '合計']);

        chart.update({ definition: steps, label: id => (id === 'exchart.legend.increase' ? 'A gain in the net present value' : undefined) });
        expect(said()).toEqual(['A gain in the net present value', 'Decrease', 'Total']);
        const [first, second] = starts();
        expect(first).toBe(english[0]);
        expect(second).toBeGreaterThan(Number(english[1]));
    });

    it('ADR-0270: past what fits the plot\'s height the tooltip lists the nearest and says how many more', () => {
        const many = new ChartDefinition({
            axis: { values: 'numbers' },
            series: Array.from({ length: 12 }, (_, i) => ({ id: `s${String(i)}`, name: `S${String(i)}`, kind: 'level' as const, points: points([i, i + 1]) })),
        });
        const { root } = mount({ definition: many, height: 160 });
        pointer('pointermove', at(root, 0));
        const listed = root.querySelectorAll('.ex-chart-tooltip-line').length;
        expect(listed).toBeLessThan(12);
        expect(q(root, '.ex-chart-tooltip-more').textContent).toBe(`and ${String(12 - listed)} more series`);
    });

    it('ADR-0815: an Event Mark is a dot and a name in the strip, a line down under every series and a ring over them, each classed by its tone', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'a', name: 'VaR', kind: 'level', points: points([1, 4, 2]) }],
            eventMarks: [{ name: 'Spike <4>', at: 1, series: 'a', tone: 'negative' }, { name: 'Audit', at: 1.6 }],
        }) });
        const groups = [...root.querySelectorAll('g.ex-chart-event, g.ex-chart-series')];
        expect(groups.map(g => [g.getAttribute('class')?.split(' ').filter(c => c.startsWith('ex-chart-event') || c === 'ex-chart-series').join(' '),
            g.closest('g.ex-chart-events') !== null, [...g.children].map(c => c.getAttribute('class')).filter(c => c?.startsWith('ex-chart-event') === true)])).toEqual([
            ['ex-chart-event ex-chart-event-negative', false, ['ex-chart-event-stem']],
            ['ex-chart-event', false, ['ex-chart-event-stem']],
            ['ex-chart-series', false, []],
            ['ex-chart-event ex-chart-event-negative', false, ['ex-chart-event-ring']],
            ['ex-chart-event ex-chart-event-negative', true, ['ex-chart-event-dot', 'ex-chart-event-name']],
            ['ex-chart-event', true, ['ex-chart-event-dot', 'ex-chart-event-name']],
        ]);
        expect([...root.querySelectorAll('.ex-chart-event-name')].map(t => t.textContent)).toEqual(['Spike <4>', 'Audit']);
    });

    it('ADR-0815, ADR-0750: the bar a mark is about is framed over every series, the frame in a halo of the background', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'labels', labels: ['Q1', 'Q2', 'Q3'] },
            series: [{ id: 'a', name: 'Fees', kind: 'amount', points: points([1, 4, 2]) }],
            eventMarks: [{ name: 'Booked twice', at: 1, series: 'a', tone: 'negative' }],
        }) });
        const frame = q(root, 'g.ex-chart-event:has(> rect)');
        expect(frame.getAttribute('class')).toBe('ex-chart-event ex-chart-event-negative');
        expect([...frame.children].map(c => c.getAttribute('class'))).toEqual(['ex-chart-event-ring ex-chart-event-halo', 'ex-chart-event-ring']);
        const after = q(root, 'g.ex-chart-series').compareDocumentPosition(q(root, 'rect.ex-chart-event-ring'));
        expect(after & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
        expect(root.querySelectorAll('circle.ex-chart-event-ring')).toHaveLength(0);
    });

    it('ADR-0815: over the strip the tooltip says what happened and no value, and over the plot both', () => {
        const { root } = mount({ definition: definition({ eventMarks: [
            { name: 'Audit', at: 1 }, { name: 'Rate <cut>', at: 3, text: 'By 25 basis points.', tone: 'positive' }, { name: 'Payrolls', at: 3.01 },
        ] }) });
        const strip = -1;
        pointer('pointermove', at(root, 0.7, 0.9, strip));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('3 – 3.01');
        expect(root.querySelectorAll('.ex-chart-tooltip-line')).toHaveLength(0);
        const events = () => [...root.querySelectorAll('.ex-chart-tooltip-event')].map(e => [e.classList.contains('ex-chart-event-positive'), e.textContent]);
        expect(events()).toEqual([[true, 'Rate <cut>3'], [false, 'Payrolls3.01']]);
        expect(q(root, '.ex-chart-tooltip-text').textContent).toBe('By 25 basis points.');

        pointer('pointermove', at(root, 0.75));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('3');
        expect(root.querySelectorAll('.ex-chart-tooltip-line')).toHaveLength(2);
        // The two series leave the text no room, which the ellipsis says.
        expect(events()).toEqual([[true, 'Rate <cut> …'], [false, 'Payrolls3.01']]);

        pointer('pointermove', at(root, 0.5));
        expect(events()).toEqual([]);
    });

    it('ADR-0815, ADR-0272: a drag along the strip narrows nothing', () => {
        const ranges: (ChartRange | null)[] = [];
        const { root } = mount({ definition: definition({ eventMarks: [{ name: 'Audit', at: 1 }] }), onRangeChanged: range => { ranges.push(range); } });
        const strip = -1;
        pointer('pointerdown', at(root, 0.2, 0.5, strip));
        pointer('pointermove', at(root, 0.6, 0.5, strip));
        pointer('pointerup', at(root, 0.6, 0.5, strip));
        expect(ranges).toEqual([]);
        expect(root.querySelector('.ex-chart-band')).toBeNull();
    });

    it('ADR-0815: past what fits the plot the tooltip counts the events of a dot', () => {
        const { root } = mount({ height: 200, definition: definition({ eventMarks: Array.from({ length: 30 }, (_, i) => ({ name: `Fixing ${String(i)}`, at: 2 })) }) });
        pointer('pointermove', at(root, 0.5, 0.5, -1));
        const listed = root.querySelectorAll('.ex-chart-tooltip-event').length;
        expect(listed).toBeGreaterThan(0);
        expect(q(root, '.ex-chart-tooltip-more').textContent).toBe(`and ${String(30 - listed)} more events`);
    });

    it('ADR-0271, ADR-0272: a legend click hides a series and raises its key; Enter shows it again', () => {
        const heard: SeriesVisibility[] = [];
        const { root } = mount({ definition: definition(), onSeriesVisibilityChanged: change => { heard.push(change); } });
        const ene = q(root, 'g.ex-chart-series[data-series="ene"]');
        click(q(root, '.ex-chart-legend-entry[data-series="pfe"] text'));
        expect(heard).toEqual([{ key: 'pfe', hidden: true }]);
        expect(root.querySelector('g.ex-chart-series[data-series="pfe"]')).toBeNull();
        expect(q(root, '.ex-chart-legend-entry[data-series="pfe"]').getAttribute('class')).toContain('ex-chart-hidden');
        // The other panel's series was not touched.
        expect(q(root, 'g.ex-chart-series[data-series="ene"]')).toBe(ene);
        q(root, '.ex-chart-legend-entry[data-series="pfe"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(heard).toEqual([{ key: 'pfe', hidden: true }, { key: 'pfe', hidden: false }]);
        expect(root.querySelector('g.ex-chart-series[data-series="pfe"]')).not.toBeNull();
    });

    it('ADR-0271: an entry toggled from the keyboard keeps it, through the Consumer taking the key back, new data and an entry gone', () => {
        let hidden: readonly string[] = [];
        // As a React or Blazor Consumer does: the keys raised come back as the option on the render the event causes.
        const options = (keys: readonly string[], d = definition()): ChartOptions => ({
            definition: d, hiddenSeries: keys,
            onSeriesVisibilityChanged: change => { hidden = change.hidden ? [...hidden, change.key] : hidden.filter(k => k !== change.key); },
        });
        const { root, chart } = mount(options(hidden));
        const entry = (): SVGElement => q(root, '.ex-chart-legend-entry[data-series="pfe"]', SVGElement);
        const toggled = entry();
        toggled.focus();
        press('Enter');
        // The legend was drawn again, and the keyboard went to the new entry of the same series.
        expect(toggled.isConnected).toBe(false);
        expect(document.activeElement).toBe(entry());
        expect(entry().getAttribute('aria-pressed')).toBe('false');
        chart.update(options(hidden));
        expect(document.activeElement).toBe(entry());
        press(' ');
        chart.update(options(hidden));
        expect(hidden).toEqual([]);
        expect(document.activeElement).toBe(entry());
        expect(entry().getAttribute('aria-pressed')).toBe('true');
        // Another series hidden by the Consumer rewrites the legend under the keyboard, which stays on its entry.
        const before = entry();
        chart.update(options(['epe']));
        expect(before.isConnected).toBe(false);
        expect(document.activeElement).toBe(entry());

        // The chart takes no keyboard it did not hold: a field beside it keeps it across a rewritten legend.
        const field = document.createElement('input');
        document.body.append(field);
        field.focus();
        chart.update(options(['pfe']));
        expect(document.activeElement).toBe(field);

        // New data, with the series moved into the other panel: the keyboard follows its series into the other legend.
        entry().focus();
        const moved = definition({ series: [
            { id: 'epe', name: 'EPE', kind: 'level', points: points([2, 6, 9, 5, 3]), panel: 'EPE' },
            { id: 'pfe', name: 'PFE', kind: 'level', points: points([3, 7, 12, 6, 4]), panel: 'ENE' },
            { id: 'ene', name: 'ENE', kind: 'level', points: points([-1, -3, -2, -2, -1]), panel: 'ENE' },
        ] });
        chart.update(options([], moved));
        const legends = [...root.querySelectorAll('.ex-chart-legend')];
        expect(legends.map(l => [...l.querySelectorAll('.ex-chart-legend-entry')].map(legendKey))).toEqual([['epe'], ['pfe', 'ene']]);
        expect(document.activeElement).toBe(entry());

        // An entry gone with its series hands the keyboard to the entry drawn in its place, never to the page's body.
        chart.update(options([], definition({ series: [
            { id: 'epe', name: 'EPE', kind: 'level', points: points([2, 6, 9, 5, 3]), panel: 'EPE' },
            { id: 'ene', name: 'ENE', kind: 'level', points: points([-1, -3, -2, -2, -1]), panel: 'ENE' },
        ] })));
        expect(root.querySelector('.ex-chart-legend-entry[data-series="pfe"]')).toBeNull();
        expect(document.activeElement).toBe(q(root, '.ex-chart-legend-entry[data-series="ene"]'));
        // Its whole legend gone with its panel, the first entry left takes it.
        chart.update(options([], definition({ series: [
            { id: 'epe', name: 'EPE', kind: 'level', points: points([2, 6, 9, 5, 3]), panel: 'EPE' },
        ] })));
        expect(document.activeElement).toBe(q(root, '.ex-chart-legend-entry[data-series="epe"]'));
    });

    it('ADR-0272: hidden keys are taken back, kept across new data, and replaced only when the option changes', () => {
        const { root, chart } = mount({ definition: definition(), hiddenSeries: ['epe'] });
        expect(root.querySelector('g.ex-chart-series[data-series="epe"]')).toBeNull();
        click(q(root, '.ex-chart-legend-entry[data-series="ene"]'));
        // The same option again, made anew as a render makes it, leaves what the user did.
        chart.update({ definition: definition(), hiddenSeries: ['epe'] });
        expect([...root.querySelectorAll('g.ex-chart-series')].map(g => g.getAttribute('data-series'))).toEqual(['pfe']);
        chart.update({ definition: definition(), hiddenSeries: [] });
        expect([...root.querySelectorAll('g.ex-chart-series')].map(g => g.getAttribute('data-series'))).toEqual(['epe', 'pfe', 'ene']);
    });

    it('ADR-0273, ADR-0272: a drag narrows the range in the axis\' values, and Reset range and a double-click return it', () => {
        const heard: (ChartRange | null)[] = [];
        const { root } = mount({ definition: definition(), onRangeChanged: range => { heard.push(range); } });
        pointer('pointermove', at(root, 0.25));
        pointer('pointerdown', at(root, 0.25));
        pointer('pointermove', at(root, 0.75));
        const band = q(root, '.ex-chart-band');
        expect(Number(band.getAttribute('width'))).toBeGreaterThan(0);
        pointer('pointerup', at(root, 0.75));
        expect(heard).toEqual([{ from: 1, to: 3 }]);
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        expect(q(root, 'title').textContent).toContain('Years, 1 to 3.');
        expect(q(root, '.ex-chart-reset', HTMLButtonElement).disabled).toBe(false);
        hit(root).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        expect(heard).toEqual([{ from: 1, to: 3 }, null]);
        expect(q(root, '.ex-chart-reset', HTMLButtonElement).disabled).toBe(true);
    });

    it('ADR-0272, CH-5: a drag begun before the data is replaced is refused when it ends', () => {
        const heard: (ChartRange | null)[] = [];
        const { root, chart } = mount({ definition: definition(), onRangeChanged: range => { heard.push(range); } });
        pointer('pointermove', at(root, 0.25));
        pointer('pointerdown', at(root, 0.25));
        // Tomorrow's run: one value moved.
        const next = definition({ series: [{ id: 'epe', name: 'EPE', kind: 'level', points: points([1, 5, 9, 4, 3]), panel: 'EPE' }] });
        chart.update({ definition: next, onRangeChanged: range => { heard.push(range); } });
        pointer('pointermove', at(root, 0.75));
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        pointer('pointerup', at(root, 0.75));
        expect(heard).toEqual([]);
    });

    it('ADR-0273: a gesture the browser cancels is dropped, never released', () => {
        const heard: (ChartRange | null)[] = [];
        const { root } = mount({ definition: definition(), onRangeChanged: range => { heard.push(range); } });
        pointer('pointermove', at(root, 0.25));
        pointer('pointerdown', at(root, 0.25));
        pointer('pointermove', at(root, 0.75));
        expect(root.querySelector('.ex-chart-band')).not.toBeNull();
        pointer('pointercancel', at(root, 0));
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        pointer('pointerup', at(root, 0.75));
        expect(heard).toEqual([]);
    });

    it('ADR-0258: a click names the nearest series that has a value there, at the position clicked', () => {
        const clicks: ChartPointClick[] = [];
        const { root } = mount({ definition: definition(), onPointClick: c => { clicks.push(c); } });
        // Near the top of the first panel at position 2, where PFE's 11 stands above EPE's 9.
        pointer('pointermove', at(root, 0.5, 0.05));
        pointer('pointerdown', at(root, 0.5, 0.05));
        pointer('pointerup', at(root, 0.5, 0.05));
        expect(clicks).toEqual([{ seriesId: 'pfe', position: 2 }]);
    });

    it('ADR-0750: a click on a bar names that bar, beside another, in a stack, and past the tooltip\'s list; a line over it is named at its height', () => {
        const clicks: string[] = [];
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'labels', labels: ['Rates', 'Credit'] },
            series: [
                { id: 'budget', name: 'Budget', kind: 'amount', points: points([10, 4]) },
                { id: 'carry', name: 'Carry', kind: 'amount', stack: 'P&L', points: points([3, 5]) },
                { id: 'trading', name: 'Trading', kind: 'amount', stack: 'P&L', points: points([1, 2]) },
                { id: 'limit', name: 'Limit', kind: 'level', points: points([8, 8]) },
            ],
        }), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); } });
        // The axis is 0 to 10. Rates' group is centred a quarter across: Budget's bar left of it, the stack's right.
        const clickAt = (across: number, value: number): void => {
            const told = at(root, across, 1 - value / 10);
            pointer('pointermove', at(root, across, 0.5));
            pointer('pointerdown', told);
            pointer('pointerup', told);
        };
        for (const [across, value] of [[0.22, 3.5], [0.28, 1.5], [0.28, 3.6], [0.22, 8], [0.72, 2], [0.78, 6]] as const) {
            clickAt(across, value);
        }
        expect(clicks).toEqual(['budget 0', 'carry 0', 'trading 0', 'limit 0', 'budget 1', 'trading 1']);
    });

    it('ADR-0900, CH-48: a stacked Level is a path of areas under every line, with a box in the legend and the Stack\'s total in the tooltip', () => {
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers', title: 'Month' },
            series: [
                { id: 'limit', name: 'Limit', kind: 'level', points: points([9, 9, 9]) },
                { id: 'rates', name: 'Rates', kind: 'level', stack: 'Book', points: points([0.1, 5, 2]) },
                { id: 'credit', name: 'Credit', kind: 'level', stack: 'Book', points: points([0.2, -3, 1]) },
            ],
        }) });
        const order = [...root.querySelectorAll('g[data-series] > .ex-chart-area, g[data-series] > .ex-chart-path')].filter(e => e.closest('.ex-chart-legend-entry') === null && e.getAttribute('d') !== '')
            .map(e => `${String(e.closest('[data-series]')?.getAttribute('data-series'))} ${e.classList.contains('ex-chart-area') ? 'area' : 'line'}`);
        expect(order).toEqual(['rates area', 'credit area', 'rates line', 'credit line', 'limit line']);
        // Credit is above zero, then below it, then above: three areas, and each is closed.
        expect(q(root, 'g.ex-chart-areas[data-series="credit"] .ex-chart-area').getAttribute('d')?.match(/Z/g)).toHaveLength(3);
        const swatches = [...root.querySelectorAll('.ex-chart-legend-entry')].map(e => [e.getAttribute('data-series'), e.querySelector('.ex-chart-area') !== null]);
        expect(swatches).toEqual([['limit', false], ['rates', true], ['credit', true]]);
        pointer('pointermove', at(root, 0));
        expect(q(root, '.ex-chart-tooltip-total').textContent).toBe('Book total0.3');
        expect([...root.querySelectorAll('.ex-chart-tooltip .ex-chart-area')]).toHaveLength(2);
        click(q(root, '.ex-chart-legend-entry[data-series="credit"]'));
        pointer('pointermove', at(root, 0));
        expect(root.querySelector('.ex-chart-tooltip-total')).toBeNull();
        expect(root.querySelector('.ex-chart-total')).toBeNull();
    });

    it('ADR-0900: a click in an area names its series at the position nearest it; a line over the areas is named at its height', () => {
        const clicks: string[] = [];
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'rates', name: 'Rates', kind: 'level', stack: 'Book', points: points([4, 2]) },
                { id: 'credit', name: 'Credit', kind: 'level', stack: 'Book', points: points([2, 4]) },
                { id: 'limit', name: 'Limit', kind: 'level', points: points([8, 8]) },
            ],
        }), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); } });
        // The axis is 0 to 8. Rates falls from 4 to 2 under Credit, whose edge stays at 6.
        for (const [across, value] of [[0.1, 1], [0.1, 5], [0.9, 1], [0.9, 3], [0.1, 8]] as const) {
            const told = at(root, across, 1 - value / 8);
            pointer('pointermove', told);
            pointer('pointerdown', told);
            pointer('pointerup', told);
        }
        expect(clicks).toEqual(['rates 0', 'credit 0', 'rates 1', 'credit 1', 'limit 0']);
    });

    it('ADR-0902, CH-51: a round chart is a ring and a name for each circle and a path of slices for each series, with no axis', () => {
        const { root } = mount({ definition: round() });
        expect([...root.querySelectorAll('.ex-chart-circle-name')].map(t => t.textContent)).toEqual(['Q1', 'Q2']);
        expect(root.querySelectorAll('.ex-chart-ring')).toHaveLength(2);
        expect(root.querySelectorAll('.ex-chart-plot, .ex-chart-tick-x, .ex-chart-grid')).toHaveLength(0);
        // The second circle has no shares, so its ring stays empty.
        expect([...root.querySelectorAll('.ex-chart-svg .ex-chart-slices')].filter(e => e.closest('.ex-chart-legend-entry') === null).map(e => [e.closest('[data-series]')?.getAttribute('data-series'), e.getAttribute('d')?.match(/Z/g)?.length]))
            .toEqual([['swaps', 1], ['options', 1], ['futures', 1]]);
        click(q(root, '.ex-chart-legend-entry[data-series="options"]'));
        expect([...root.querySelectorAll('.ex-chart-svg .ex-chart-slices')].map(e => e.closest('[data-series]')?.getAttribute('data-series'))).toEqual(['swaps', 'futures']);
        expect(root.querySelectorAll('.ex-chart-ring')).toHaveLength(2);
    });

    it('ADR-0902, CH-51: a series alone in its stack is a whole circle, and a donut has a ring inside', () => {
        const alone = { id: 'a', name: 'All', kind: 'amount', stack: 'Exposure', share: true, points: points([5]) } as const;
        const { root } = mount({ definition: round({ axis: { values: 'labels', labels: ['Q1'] }, round: 'donut', series: [alone] }) });
        // An arc cannot come back to where it starts: around and around the hole, two halves each.
        expect(q(root, '.ex-chart-slices').getAttribute('d')?.match(/A/g)).toHaveLength(4);
        expect(root.querySelectorAll('.ex-chart-ring')).toHaveLength(2);
    });

    it('ADR-0902: the tooltip says the slice under the pointer, which is outlined, and a click names it; a drag does nothing', () => {
        const clicks: string[] = [];
        const ranges: unknown[] = [];
        const { root } = mount({ definition: round(), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); }, onRangeChanged: r => { ranges.push(r); } });
        pointer('pointermove', onRing(root, 0, 0.5, 0));
        expect(q(root, '.ex-chart-tooltip').textContent).toContain('Q1Swaps5050%Exposure total100');
        expect(q(root, '.ex-chart-slice-over').getAttribute('d')).toBe(q(root, '.ex-chart-series[data-series="swaps"] .ex-chart-slices').getAttribute('d'));
        pointer('pointermove', onRing(root, 0, -0.3, 0.4));
        expect(q(root, '.ex-chart-tooltip').textContent).toContain('Options');
        // It opens away from the circle, over none of the other slices.
        const one = mount({ definition: round({ axis: { values: 'labels', labels: ['Q1'] }, series: round().series.map(s => ({ ...s, points: s.points.slice(0, 1) })) }) }).root;
        const opens = (across: number, down: number): boolean => { pointer('pointermove', onRing(one, 0, across, down)); return q(one, '.ex-chart-tooltip', HTMLElement).style.right !== ''; };
        expect([opens(0.5, 0), opens(-0.3, 0.4), opens(-0.2, -0.5)]).toEqual([false, true, true]);
        // Over the ring with no shares the tooltip says why, and nothing is outlined.
        pointer('pointermove', onRing(root, 1, 0, 0));
        expect(q(root, '.ex-chart-tooltip').textContent).toContain('no value for Options');
        expect(root.querySelector('.ex-chart-slice-over')).toBeNull();
        pointer('pointerdown', onRing(root, 1, 0, 0));
        pointer('pointerup', onRing(root, 1, 0, 0));
        pointer('pointermove', onRing(root, 0, 0.9, 0.9));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        const swaps = onRing(root, 0, 0.5, 0);
        const futures = onRing(root, 0, -0.2, -0.5);
        for (const [from, to] of [[swaps, onRing(root, 0, 0.4, 0.1)], [swaps, onRing(root, 0, -0.3, 0.4)], [futures, futures]] as const) {
            pointer('pointermove', from);
            pointer('pointerdown', from);
            pointer('pointermove', to);
            pointer('pointerup', to);
        }
        expect(clicks).toEqual(['swaps 0', 'futures 0']);
        expect(ranges).toEqual([]);
        expect(root.querySelector('.ex-chart-band')).toBeNull();
    });

    it('ADR-0909, CH-58: what bars are read against is one line over all of them and its halo, however many there are, above every bar', () => {
        const { root } = mount({ definition: limited(4) });
        expect(targetPaths(root, '.ex-chart-svg')).toEqual([['ex-chart-target ex-chart-target-halo', 3], ['ex-chart-target', 3]]);
        const [bars, lines] = [q(root, '.ex-chart-svg .ex-chart-bars'), q(root, '.ex-chart-svg .ex-chart-targets')];
        expect(bars.compareDocumentPosition(lines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(q(root, '.ex-chart-notes').textContent).toBe('Exposure: the line across a bar is its Limit; 1 bar has none.');
        expect(targetPaths(mount({ definition: limited(60) }).root, '.ex-chart-svg')).toHaveLength(2);
        const none = mount({ definition: limited(400) }).root;
        expect(targetPaths(none, '.ex-chart-svg')).toEqual([]);
        expect(q(none, '.ex-chart-notes').textContent).toBe('Exposure: the bars are too narrow to draw Limit across; narrow the range or widen the chart.');
    });

    it('ADR-0909, CH-58: the tooltip says how much of its limit a bar is, and that it has none', () => {
        const { root } = mount({ definition: limited(4) });
        pointer('pointermove', at(root, 0.1));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('0Exposure120% of Limit 5');
        pointer('pointermove', at(root, 0.9));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('3Exposure4no Limit');
    });

    it('ADR-0256: a line has a marker in the legend and the tooltip only where its points have one', () => {
        const closes = [{ x: 0, y: 1 }, { x: 10, y: 3 }];
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'close', name: 'Close', kind: 'level', points: closes },
                { id: 'fixing', name: 'Fixing', kind: 'level', points: closes.map(p => ({ x: p.x, y: 4 - p.y })), keys: { colour: 'fixing', marker: 'fixing' } },
            ],
        }) });
        const marked = (entry: string): readonly (readonly [string | null, boolean, boolean])[] => [...root.querySelectorAll(entry)]
            .map(e => [e.getAttribute('data-series'), e.querySelector('.ex-chart-path') !== null, e.querySelector('.ex-chart-markers') !== null]);
        const drawn = [['close', true, false], ['fixing', true, true]];
        expect(marked('.ex-chart-legend-entry')).toEqual(drawn);
        pointer('pointermove', at(root, 0));
        expect([...marked('.ex-chart-tooltip-line')].toSorted(([a], [b]) => (String(a) < String(b) ? -1 : 1))).toEqual(drawn);
    });

    it('ADR-0290: a series nothing joins has its marker alone in the legend and the tooltip, and a line beside it only with its Interpolated curve', () => {
        const keys = { colour: 'quotes' };
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [
                { id: 'rate', name: 'Rate', kind: 'level', points: [{ x: 0, y: 1 }, { x: 10, y: 3 }] },
                { id: 'trades', name: 'Trades', kind: 'observation', points: [{ x: 2, y: 2 }, { x: 10, y: 3 }] },
                { id: 'quotes', name: 'Quotes', kind: 'observation', points: [{ x: 1, y: 2 }, { x: 9, y: 2.5 }], keys },
                { id: 'curve', name: 'Curve', kind: 'level', points: [{ x: 1, y: 2 }, { x: 9, y: 2.5 }], interpolated: true, keys },
            ],
        }) });
        // The series whose swatch has its marker, and of those the ones with a line.
        const swatches = (entry: string): readonly (readonly (string | null | undefined)[])[] => ['.ex-chart-markers', '.ex-chart-path']
            .map(part => [...root.querySelectorAll(`${entry} ${part}`)].map(e => e.closest(entry)?.getAttribute('data-series')));
        expect(swatches('.ex-chart-legend-entry')).toEqual([['trades', 'quotes'], ['rate', 'quotes']]);
        // The last trade stands at the plot's top right corner.
        pointer('pointermove', at(root, 1, 0));
        expect(swatches('.ex-chart-tooltip-line')).toEqual([['trades'], []]);
    });

    it('ADR-0908, CH-57: Spans are two paths, or three where their ends have names, however many there are, and so are their swatches', () => {
        const years = { from: '2025', to: '2026' };
        const range = mount({ definition: between(3) }).root;
        expect(spanPaths(range, '.ex-chart-svg .ex-chart-series')).toEqual([['ex-chart-span', 3], ['ex-chart-span-end', 6]]);
        expect(spanPaths(range, '.ex-chart-legend-entry')).toEqual([['ex-chart-span', 1], ['ex-chart-span-end', 2]]);
        expect(range.querySelector('.ex-chart-notes li')).toBeNull();
        const pair = mount({ definition: between(3, years) }).root;
        // The pair that lacks its first value has no line and no open circle.
        expect(spanPaths(pair, '.ex-chart-svg .ex-chart-series')).toEqual([['ex-chart-span-line', 2], ['ex-chart-span-from', 2], ['ex-chart-span-to', 3]]);
        expect(spanPaths(pair, '.ex-chart-legend-entry')).toEqual([['ex-chart-span-line', 1], ['ex-chart-span-from', 1], ['ex-chart-span-to', 1]]);
        expect(q(pair, '.ex-chart-notes').textContent).toBe('Exposure: the open circle is 2025, the filled one 2026.');
        expect(spanPaths(mount({ definition: between(60, years) }).root, '.ex-chart-svg .ex-chart-series')).toHaveLength(3);
        const none = mount({ definition: between(400) }).root;
        expect(spanPaths(none, '.ex-chart-svg .ex-chart-series')).toEqual([]);
        expect(q(none, '.ex-chart-notes').textContent).toBe('400 spans do not fit; narrow the range or widen the chart.');
    });

    it('ADR-0908, CH-57: the tooltip says a pair\'s two values and how far apart they are, and a click between them names its position', () => {
        const clicks: string[] = [];
        const { root } = mount({ definition: between(3, { from: '2025', to: '2026' }), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); } });
        pointer('pointermove', at(root, 0.5));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('1Exposure22026; 2025 5, difference -3');
        ['pointerdown', 'pointerup'].forEach(type => { pointer(type, at(root, 0.5)); });
        expect(clicks).toEqual(['e 1']);
    });

    it('ADR-0907, CH-56: a Distribution is five paths however many boxes it has, its swatch a box, and the text on a phone\'s width in full', () => {
        const { root } = mount({ definition: spread(3) });
        expect(boxPaths(root, '.ex-chart-svg .ex-chart-series')).toEqual([['ex-chart-whiskers', 12], ['ex-chart-boxes', 3], ['ex-chart-box-medians', 3], ['ex-chart-box-means', 4], ['ex-chart-box-beyond', 2]]);
        expect(boxPaths(root, '.ex-chart-legend-entry')).toEqual([['ex-chart-whiskers', 2], ['ex-chart-boxes', 1], ['ex-chart-box-medians', 1]]);
        expect(boxPaths(mount({ definition: spread(60) }).root, '.ex-chart-svg .ex-chart-series')).toHaveLength(5);
        expect(q(root, '.ex-chart-notes').textContent).toBe("P&L: a box holds the middle half of the values, the line in it is the median, the cross the mean, and the whiskers reach percentiles 5 and 95.");
        // What fits no box is said, and leaves no path.
        const none = mount({ definition: spread(400) }).root;
        expect(boxPaths(none, '.ex-chart-svg .ex-chart-series')).toEqual([]);
        expect(q(none, '.ex-chart-notes').textContent).toBe('400 boxes do not fit; narrow the range or widen the chart.');
    });

    it('ADR-0907, CH-56: the tooltip says a box\'s figures and what lies beyond, and a click names its position', () => {
        const clicks: string[] = [];
        const { root } = mount({ definition: spread(3), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); } });
        pointer('pointermove', at(root, 0.5));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('1P&L4median, box 3 – 5, whiskers 2 – 6, 2 beyond (-3 – 12), of 40 values');
        ['pointerdown', 'pointerup'].forEach(type => { pointer(type, at(root, 0.5)); });
        expect(clicks).toEqual(['p 1']);
    });

    it('ADR-0947, CH-94, CH-95: outlines are one path and dots another however many the values, behind the boxes, and a value beyond the whiskers is open', () => {
        const classes = (of: ChartDefinition): (string | null)[] => boxPaths(mount({ definition: of }).root, '.ex-chart-svg .ex-chart-series').map(([name]) => name);
        const box = ['ex-chart-box-medians', 'ex-chart-box-means', 'ex-chart-box-beyond'];
        // An outline alone leaves the box as it was; dots alone, or both, are looked at through it.
        expect(classes(shaped({ outline: true }))).toEqual(['ex-chart-box-outlines', 'ex-chart-whiskers', 'ex-chart-boxes', ...box]);
        expect(classes(shaped({ dots: true }))).toEqual(['ex-chart-box-dots', 'ex-chart-whiskers', 'ex-chart-boxes ex-chart-boxes-open', ...box]);
        expect(classes(shaped({ outline: true, dots: true }, 400))).toEqual(['ex-chart-box-outlines', 'ex-chart-box-dots', 'ex-chart-whiskers', 'ex-chart-boxes', ...box]);
        // Three outlines, 39 dots a box and the open one that lies beyond.
        const drawn = boxPaths(mount({ definition: shaped({ outline: true, dots: true }) }).root, '.ex-chart-svg .ex-chart-series');
        expect(drawn.filter(([name]) => name !== null && /outlines|dots|beyond/u.test(name))).toEqual([['ex-chart-box-outlines', 3], ['ex-chart-box-dots', 117], ['ex-chart-box-beyond', 3]]);
    });

    it('ADR-0947, CH-94: the tooltip and the table say the box\'s figures, and an outline\'s places are in neither', () => {
        const { root } = mount({ definition: shaped({ outline: true, dots: true }) });
        pointer('pointermove', at(root, 0.5));
        expect(q(root, '.ex-chart-tooltip').textContent).toMatch(/^1P&L\d+(\.\d+)?median, box .*, whiskers .*, 1 beyond \(90\), of 40 values$/u);
        [...root.querySelectorAll('button')].find(b => b.textContent === 'View as table')?.click();
        expect([...root.querySelectorAll('th')].filter(th => /outline|density|dot/iu.test(th.textContent))).toEqual([]);
        expect(root.querySelectorAll('tbody tr')).toHaveLength(3);
    });

    it('ADR-0906, CH-55: a heat map is a path for each band, however many cells hold it, a line through each cell with no value, and names beside its rows', () => {
        const { root } = mount({ definition: heat() });
        expect(cellPaths(root)).toEqual([
            ['ex-chart-cell ex-chart-diverge-0', 1], ['ex-chart-cell ex-chart-diverge-3', 1], ['ex-chart-cell ex-chart-diverge-6', 2], ['ex-chart-cell ex-chart-diverge-8', 1], ['ex-chart-cell-missing', 1]]);
        expect([...root.querySelectorAll('.ex-chart-tick-row')].map(t => t.textContent)).toEqual(['Rates', 'Credit']);
        expect([...root.querySelectorAll('.ex-chart-svg .ex-chart-cell-labels')].map(g => [g.classList.contains('ex-chart-cell-labels-turned'), [...g.children].map(t => t.textContent)]))
            .toEqual([[false, ['4', '-2', '4']], [true, ['8', '-8']]]);
        expect(root.querySelectorAll('.ex-chart-legend-entry, .ex-chart-grid, .ex-chart-series')).toHaveLength(0);
        expect(q(root, '.ex-chart-colour-key').textContent).toBe('P&L-505');
        // Six thousand cells of nine bands are nine paths.
        const many = mount({ definition: heat({ axis: { values: 'numbers' }, heatMap: {}, series: Array.from({ length: 20 }, (_, r) =>
            ({ id: `r${String(r)}`, name: `R${String(r)}`, kind: 'level', points: Array.from({ length: 300 }, (_x, i) => ({ x: i, y: (i * 7 + r) % 100 })) })) }) }).root;
        expect(cellPaths(many)).toHaveLength(9);
    });

    it('ADR-0906, CH-55: the tooltip says the cell under the pointer, which is outlined, a click names its row and position, and a drag narrows the positions', () => {
        const clicks: string[] = [];
        const ranges: unknown[] = [];
        const { root } = mount({ definition: heat(), onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); }, onRangeChanged: r => { ranges.push(r); } });
        const go = (from: Told, to: Told): void => { ['pointermove', 'pointerdown'].forEach(type => { pointer(type, from); }); ['pointermove', 'pointerup'].forEach(type => { pointer(type, to); }); };
        pointer('pointermove', at(root, 0.5, 0.25));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('Q2Rates-2');
        expect(root.querySelectorAll('.ex-chart-tooltip .ex-chart-diverge-3')).toHaveLength(1);
        expect(root.querySelectorAll('.ex-chart-svg .ex-chart-cell-over')).toHaveLength(2);
        pointer('pointermove', at(root, 0.5, 0.75));
        expect(q(root, '.ex-chart-tooltip').textContent).toBe('Q2Credit–missing');
        expect(root.querySelectorAll('.ex-chart-tooltip .ex-chart-cell-missing')).toHaveLength(1);
        // A cell with no value names no point, and one let go on another row is no click.
        go(at(root, 0.5, 0.75), at(root, 0.5, 0.75));
        go(at(root, 0.2, 0.25), at(root, 0.2, 0.75));
        expect([clicks, ranges]).toEqual([[], []]);
        go(at(root, 0.9, 0.75), at(root, 0.9, 0.75));
        expect(clicks).toEqual(['credit 2']);
        go(at(root, 0.1, 0.25), at(root, 0.5, 0.75));
        expect(ranges).toEqual([{ from: 0, to: 1 }]);
        expect([...root.querySelectorAll('.ex-chart-tick-x')].map(t => t.textContent)).toEqual(['Q1', 'Q2']);
    });

    it('ADR-0906: a click on a cell of several positions narrows to them, and names no point', () => {
        const clicks: unknown[] = [];
        const ranges: (ChartRange | null)[] = [];
        const { root } = mount({ definition: heat({ axis: { values: 'numbers' }, series: [{ id: 'a', name: 'A', kind: 'level', points: points(Array.from({ length: 6000 }, (_, i) => i % 97)) }] }),
            onPointClick: c => { clicks.push(c); }, onRangeChanged: r => { ranges.push(r); } });
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) {
            pointer(type, at(root, 0.5));
        }
        expect(clicks).toEqual([]);
        const [range] = ranges;
        expect(ranges).toHaveLength(1);
        expect(Number(range?.to) - Number(range?.from)).toBeGreaterThan(1);
        expect(Number(range?.to) - Number(range?.from)).toBeLessThan(20);
    });

    it('ADR-0753: on a down axis the bars lie across, first at the top, with each name beside its bars and the values along the foot', () => {
        const root = lying();
        const bars = barsOf(root, 'actual');
        expect(bars).toHaveLength(4);
        expect(bars.map(b => b.top)).toEqual(bars.map(b => b.top).toSorted((a, b) => a - b));
        // One zero: a positive bar starts where a negative one does.
        expect(nth(bars, 0).left).toBe(nth(bars, 1).right);
        expect(bars.every(b => b.right - b.left > 0 && b.bottom - b.top > 0)).toBe(true);
        const names = [...root.querySelectorAll('.ex-chart-tick-x')];
        expect(names.map(t => t.textContent)).toEqual(['Rates', 'Credit', 'FX', 'Equities']);
        const budget = barsOf(root, 'budget');
        const plot = q(root, '.ex-chart-plot');
        names.forEach((name, i) => {
            expect(name.getAttribute('text-anchor')).toBe('end');
            expect(Number(name.getAttribute('x'))).toBeLessThan(Number(plot.getAttribute('x')));
            // Beside its own bars: its baseline between the top of the first and the foot of the last.
            expect(Number(name.getAttribute('y'))).toBeGreaterThan(nth(bars, i).top);
            expect(Number(name.getAttribute('y'))).toBeLessThan(nth(budget, i).bottom);
        });
        const values = [...root.querySelectorAll('.ex-chart-tick:not(.ex-chart-tick-x)')];
        expect(values.map(t => t.textContent)).toEqual(['-2.5', '0', '2.5', '5', '7.5', '10']);
        const foot = Number(plot.getAttribute('y')) + Number(plot.getAttribute('height'));
        expect(values.every(t => Number(t.getAttribute('y')) > foot && t.getAttribute('text-anchor') === 'middle')).toBe(true);
    });

    it('ADR-0755, CH-30: the groups of an axis are one path of lines and a name each, and Chart Filters takes a position by its whole name', () => {
        const heard: (ChartRange | null)[] = [];
        for (const down of [false, true]) {
            const grouped = new ChartDefinition({
                axis: { values: 'labels', title: 'Quarter', labels: ['Q3', 'Q4', 'Q3', 'Q4'], groups: [['2025'], ['2025'], ['2026'], ['2026']], down },
                series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: points([4, 5, 6, 7]) }],
            });
            const { root } = mount({ definition: grouped, onRangeChanged: range => { heard.push(range); } });
            expect([...root.querySelectorAll('.ex-chart-tick-x')].map(t => t.textContent)).toEqual(['Q3', 'Q4', 'Q3', 'Q4']);
            expect([...root.querySelectorAll('.ex-chart-tick-group')].map(t => t.textContent)).toEqual(['2025', '2026']);
            expect(strokesOf(q(root, '.ex-chart-group-lines'))).toBe(2);
            click(q(root, '.ex-chart-filters-toggle'));
            const from = q(root, '.ex-chart-from', HTMLInputElement);
            expect(from.value).toBe('');
            from.value = '2026 / Q3';
            from.dispatchEvent(new Event('input', { bubbles: true }));
            click(q(root, '.ex-chart-apply'));
            expect([...root.querySelectorAll('.ex-chart-tick-group')].map(t => t.textContent)).toEqual(['2026']);
        }
        expect(heard).toEqual([{ from: 2 }, { from: 2 }]);
    });

    it('ADR-0903, CH-52: bars cover their bins, the pointer reads a bin by its edges, and a drag narrows to whole bins', () => {
        const heard: (ChartRange | null)[] = [];
        const clicks: string[] = [];
        const binned = new ChartDefinition({
            axis: { values: 'numbers', title: 'P&L', binWidth: 10 },
            series: [{ id: 'days', name: 'Days', kind: 'amount', points: [2, 0, 5, 3].map((y, i) => ({ x: i * 10 - 5, y })) }],
        });
        const { root } = mount({ definition: binned, onRangeChanged: range => { heard.push(range); }, onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); } });
        const bars = barsOf(root, 'days');
        const plot = q(root, '.ex-chart-plot');
        const [left, width] = ['x', 'width'].map(a => Number(plot.getAttribute(a))) as [number, number];
        expect(nth(bars, 0).left).toBeCloseTo(left + 0.5, 1);
        expect(nth(bars, bars.length - 1).right).toBeCloseTo(left + width - 0.5, 1);
        pointer('pointermove', at(root, 0.6));
        expect(q(root, '.ex-chart-tooltip').textContent).toContain('10 – 20Days5');
        pointer('pointermove', at(root, 0.3));
        expect(q(root, '.ex-chart-tooltip').textContent).toContain('0 – 10Days0');
        pointer('pointermove', at(root, 0.9, 0.9));
        pointer('pointerdown', at(root, 0.9, 0.9));
        pointer('pointerup', at(root, 0.9, 0.9));
        expect(clicks).toEqual(['days 25']);
        pointer('pointermove', at(root, 0.3));
        pointer('pointerdown', at(root, 0.3));
        pointer('pointermove', at(root, 0.6));
        // Shaded as far as it narrows: the two bins under the pointer, from edge to edge.
        const band = q(root, '.ex-chart-band');
        expect(Number(band.getAttribute('x'))).toBeCloseTo(left + width / 4, 1);
        expect(Number(band.getAttribute('width'))).toBeCloseTo(width / 2, 1);
        pointer('pointerup', at(root, 0.6));
        expect(heard).toEqual([{ from: 0, to: 20 }]);
        expect([...root.querySelectorAll('.ex-chart-tick-x')].map(t => t.textContent)).toEqual(['0', '5', '10', '15', '20']);
        // Drawn as one bin where the drag's range holds one.
        const { root: one } = mount({ definition: binned, range: { from: 10, to: 20 } });
        expect(barsOf(one, 'days')).toHaveLength(1);
    });

    it('ADR-0753, ADR-0270: the guide lies along the row, the tooltip opens under its bars, and over them near the foot', () => {
        const root = lying();
        pointer('pointermove', at(root, 0.9, 0.1));
        const guide = q(root, '.ex-chart-guide line');
        expect(guide.getAttribute('y1')).toBe(guide.getAttribute('y2'));
        expect(Number(guide.getAttribute('x2'))).toBeGreaterThan(Number(guide.getAttribute('x1')));
        const tooltip = q(root, '.ex-chart-tooltip', HTMLElement);
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Rates');
        expect([...tooltip.querySelectorAll('.ex-chart-tooltip-line')].map(l => l.textContent)).toEqual(['Actual8', 'Budget6', 'Target7']);
        expect(parseFloat(tooltip.style.top)).toBeGreaterThan(nth(barsOf(root, 'budget'), 0).bottom);
        expect(tooltip.classList.contains('ex-chart-tooltip-above')).toBe(false);
        // The target's dot stands on the guide, at its value across.
        const dot = q(root, '.ex-chart-dot');
        expect(dot.getAttribute('cy')).toBe(guide.getAttribute('y1'));

        pointer('pointermove', at(root, 0.1, 0.95));
        const above = q(root, '.ex-chart-tooltip', HTMLElement);
        expect(q(above, '.ex-chart-tooltip-position').textContent).toBe('Equities');
        expect(above.classList.contains('ex-chart-tooltip-above')).toBe(true);
        expect(parseFloat(above.style.top)).toBeLessThan(nth(barsOf(root, 'actual'), 3).top);
    });

    it('ADR-0753, ADR-0272: a click on a lying bar names it, and a drag down the rows narrows to them, whichever end it began at', () => {
        const clicks: string[] = [];
        const heard: (ChartRange | null)[] = [];
        const root = lying({ onPointClick: c => { clicks.push(`${c.seriesId} ${String(c.position)}`); }, onRangeChanged: range => { heard.push(range); } });
        // The axis is -2.5 to 10, four rows of a quarter each: Actual's bar above the row's middle, Budget's under it.
        for (const [value, down] of [[3, 0.08], [3, 0.17], [-1, 0.33], [5.02, 0.875]] as const) {
            const told = at(root, (value + 2.5) / 12.5, down);
            pointer('pointermove', told);
            pointer('pointerdown', told);
            pointer('pointerup', told);
        }
        expect(clicks).toEqual(['actual 0', 'budget 0', 'actual 1', 'target 3']);

        pointer('pointermove', at(root, 0.5, 0.875));
        pointer('pointerdown', at(root, 0.5, 0.875));
        pointer('pointermove', at(root, 0.5, 0.375));
        const band = q(root, '.ex-chart-band');
        expect(Number(band.getAttribute('height'))).toBeGreaterThan(0);
        expect(band.getAttribute('width')).toBe(q(root, '.ex-chart-plot').getAttribute('width'));
        pointer('pointerup', at(root, 0.5, 0.375));
        expect(heard).toEqual([{ from: 1, to: 3 }]);
        expect([...root.querySelectorAll('.ex-chart-tick-x')].map(t => t.textContent)).toEqual(['Credit', 'FX', 'Equities']);
    });

    it('ADR-0753: numbers rise on a down axis, and a drag up it still narrows from the lesser to the greater', () => {
        const heard: (ChartRange | null)[] = [];
        const { root } = mount({ definition: new ChartDefinition({
            axis: { values: 'numbers', title: 'Strike', down: true },
            series: [{ id: 'oi', name: 'Open interest', kind: 'amount', points: points([1, 2, 5, 3, 1]) }],
        }), onRangeChanged: range => { heard.push(range); } });
        const rows = [...root.querySelectorAll('.ex-chart-tick-x')].map(t => [Number(t.textContent), Number(t.getAttribute('y'))] as const);
        expect(rows.toSorted((a, b) => a[1] - b[1]).map(r => r[0])).toEqual([4, 3, 2, 1, 0]);
        pointer('pointermove', at(root, 0.5, 0.3));
        pointer('pointerdown', at(root, 0.5, 0.3));
        pointer('pointermove', at(root, 0.5, 0.7));
        pointer('pointerup', at(root, 0.5, 0.7));
        expect(heard).toEqual([{ from: 1, to: 3 }]);
    });

    it('ADR-0273: a typed range narrows the chart, and a value the axis does not hold is said, never guessed', () => {
        const heard: (ChartRange | null)[] = [];
        const { root } = mount({ definition: definition(), onRangeChanged: range => { heard.push(range); } });
        click(q(root, '.ex-chart-filters-toggle'));
        expect(q(root, '.ex-chart-filters-toggle').getAttribute('aria-expanded')).toBe('true');
        const from = q(root, '.ex-chart-from', HTMLInputElement);
        const to = q(root, '.ex-chart-to', HTMLInputElement);
        expect(from.placeholder).toBe('number');
        from.value = 'one';
        from.dispatchEvent(new Event('input', { bubbles: true }));
        click(q(root, '.ex-chart-apply'));
        expect(q(root, '.ex-chart-filter-error').textContent).toBe('“one” is not a number on this axis.');
        expect(heard).toEqual([]);
        from.value = '3';
        from.dispatchEvent(new Event('input', { bubbles: true }));
        to.value = '1';
        to.dispatchEvent(new Event('input', { bubbles: true }));
        click(q(root, '.ex-chart-apply'));
        expect(q(root, '.ex-chart-filter-error').textContent).toBe('From is after To.');
        to.value = ' 4 ';
        to.dispatchEvent(new Event('input', { bubbles: true }));
        click(q(root, '.ex-chart-apply'));
        expect(heard).toEqual([{ from: 3, to: 4 }]);
        expect(root.querySelector('.ex-chart-filter-error')).toBeNull();
        // A drag writes the range it set into the fields.
        drag(root, 0.0, 1.0);
        expect([from.value, to.value]).toEqual(['3', '4']);
    });

    it('ADR-0273: a date axis reads yyyy-MM-dd and refuses a day its month does not have', () => {
        const heard: (ChartRange | null)[] = [];
        const dates = new ChartDefinition({
            axis: { values: 'dates' },
            series: [{ id: 's', name: 'S', kind: 'level', points: [{ x: 739_617, y: 1 }, { x: 739_700, y: 2 }] }],
        });
        const { root } = mount({ definition: dates, onRangeChanged: range => { heard.push(range); } });
        click(q(root, '.ex-chart-filters-toggle'));
        const from = q(root, '.ex-chart-from', HTMLInputElement);
        from.value = '2026-02-30';
        from.dispatchEvent(new Event('input', { bubbles: true }));
        click(q(root, '.ex-chart-apply'));
        expect(q(root, '.ex-chart-filter-error').textContent).toBe('“2026-02-30” is not a date (yyyy-MM-dd) on this axis.');
        from.value = '2026-03-01';
        from.dispatchEvent(new Event('input', { bubbles: true }));
        click(q(root, '.ex-chart-apply'));
        expect(heard).toEqual([{ from: 739_675 }]);
    });

    it('ADR-0816: where the positions have times, an end is a date and time, and a day alone as the end is the whole of it', () => {
        const heard: (ChartRange | null)[] = [];
        const times = new ChartDefinition({
            axis: { values: 'dates' },
            series: [{ id: 's', name: 'S', kind: 'level', points: ['2026-06-11 09:30', '2026-06-11 16:00', '2026-06-12 16:00'].map((time, i) => ({ x: datePosition(time), y: i })) }],
        });
        const { root } = mount({ definition: times, onRangeChanged: range => { heard.push(range); } });
        click(q(root, '.ex-chart-filters-toggle'));
        const [from, to] = [q(root, '.ex-chart-from', HTMLInputElement), q(root, '.ex-chart-to', HTMLInputElement)];
        expect(from.placeholder).toBe('yyyy-MM-dd HH:mm');
        typeIn(from, '2026-06-11 25:00');
        click(q(root, '.ex-chart-apply'));
        expect(q(root, '.ex-chart-filter-error').textContent).toBe('“2026-06-11 25:00” is not a date and time (yyyy-MM-dd HH:mm) on this axis.');
        typeIn(from, '2026-06-11T12:00');
        typeIn(to, '2026-06-11');
        click(q(root, '.ex-chart-apply'));
        expect(heard).toEqual([{ from: datePosition('2026-06-11 12:00'), to: datePosition('2026-06-11 23:59') }]);
    });

    it('ADR-0816: times without a date are typed as times alone', () => {
        const heard: (ChartRange | null)[] = [];
        const times = new ChartDefinition({
            axis: { values: 'dates' },
            series: [{ id: 's', name: 'S', kind: 'level', points: ['09:30', '12:00', '16:00'].map((time, i) => ({ x: datePosition(`0001-01-01 ${time}`), y: i })) }],
        });
        const { root } = mount({ definition: times, onRangeChanged: range => { heard.push(range); } });
        click(q(root, '.ex-chart-filters-toggle'));
        const from = q(root, '.ex-chart-from', HTMLInputElement);
        typeIn(from, '10:15');
        click(q(root, '.ex-chart-apply'));
        expect(heard).toEqual([{ from: datePosition('0001-01-01 10:15') }]);
    });

    it('ADR-0251: the axis switch is raised, and offered only where the axis can be switched', () => {
        const heard: string[] = [];
        const { root } = mount({ definition: definition(), onScaleChanged: scale => { heard.push(scale); } });
        click(q(root, '.ex-chart-filters-toggle'));
        const select = q(root, '.ex-chart-scale', HTMLSelectElement);
        expect(select.value).toBe('Proportional');
        select.value = 'Categories';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        expect(heard).toEqual(['categories']);
        const labels = new ChartDefinition({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [{ id: 's', name: 'S', kind: 'level', points: points([1, 2]) }] });
        const other = mount({ definition: labels }).root;
        click(q(other, '.ex-chart-filters-toggle'));
        expect(other.querySelector('.ex-chart-scale')).toBeNull();
    });

    it('ADR-0251, ADR-0301: the switch shows packed sessions as the categories they stand as, and Proportional gives calendar time', () => {
        const heard: string[] = [];
        const { root } = mount({
            definition: new ChartDefinition({ axis: { values: 'dates', packed: true }, series: [{ id: 'p', name: 'Price', kind: 'priceRange', bars: [739000, 739003].map(x => ({ x, open: 1, high: 3, low: 1, close: 2 })) }] }),
            onScaleChanged: scale => { heard.push(scale); },
        });
        click(q(root, '.ex-chart-filters-toggle'));
        const select = q(root, '.ex-chart-scale', HTMLSelectElement);
        expect(select.value).toBe('Categories');
        expect(q(root, '.ex-chart-notes').textContent).toContain('Dates are packed');
        select.value = 'Proportional';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        expect(heard).toEqual(['proportional']);
        expect(root.textContent).not.toContain('Dates are packed');
        expect(q(root, '.ex-chart-scale', HTMLSelectElement).value).toBe('Proportional');
    });

    it('ADR-0275: View as table holds the chart\'s data under its title', () => {
        const { root } = mount({ definition: definition(), title: 'Exposure profile' });
        click(q(root, '.ex-chart-table-toggle'));
        expect(q(root, '.ex-chart-table caption').textContent).toBe('Exposure profile');
        expect([...root.querySelectorAll('.ex-chart-table thead th')].map(th => th.textContent)).toEqual(['Years', 'EPE', 'PFE', 'ENE']);
        expect([...q(root, '.ex-chart-table tbody tr').children].map(c => [c.tagName, c.textContent])).toEqual([['TH', '0'], ['TD', '1'], ['TD', '2'], ['TD', '-1']]);
        click(q(root, '.ex-chart-table-toggle'));
        expect(root.querySelector('.ex-chart-table')).toBeNull();
    });

    it('ADR-0275: the open table stands through a redraw, and only its changed cells are rewritten, so the keyboard and the scroll stay', () => {
        const { root, chart } = mount({ definition: definition(), title: 'Exposure profile' });
        click(q(root, '.ex-chart-table-toggle'));
        const wrap = q(root, '.ex-chart-table-wrap', HTMLElement);
        const rows = [...root.querySelectorAll('.ex-chart-table tbody tr')];
        wrap.tabIndex = 0;
        wrap.focus();
        wrap.scrollTop = 40;
        // A series hidden from the legend, an equal definition, new data: the block, its rows and the keyboard stay.
        chart.update({ definition: definition(), hiddenSeries: ['pfe'] });
        expect(q(root, '.ex-chart-table-wrap')).toBe(wrap);
        expect([...root.querySelectorAll('.ex-chart-table thead th')].map(th => th.textContent)).toEqual(['Years', 'EPE', 'ENE']);
        expect([...q(root, '.ex-chart-table tbody tr').children].map(c => c.textContent)).toEqual(['0', '1', '-1']);
        chart.update({ definition: definition(), hiddenSeries: [] });
        expect([...root.querySelectorAll('.ex-chart-table thead th')].map(th => th.textContent)).toEqual(['Years', 'EPE', 'PFE', 'ENE']);
        chart.update({ definition: new ChartDefinition({ axis: { values: 'numbers', title: 'Years' }, series: [{ id: 'epe', name: 'EPE', kind: 'level', points: points([7, 8]) }] }) });
        expect(q(root, '.ex-chart-table-wrap')).toBe(wrap);
        const standing = [...root.querySelectorAll('.ex-chart-table tbody tr')];
        expect(standing).toHaveLength(2);
        standing.forEach((row, r) => { expect(row).toBe(rows[r]); });
        expect([...root.querySelectorAll('.ex-chart-table tbody tr')].map(tr => [...tr.children].map(c => [c.tagName, c.textContent])))
            .toEqual([[['TH', '0'], ['TD', '7']], [['TH', '1'], ['TD', '8']]]);
        expect(document.activeElement).toBe(wrap);
        expect(wrap.scrollTop).toBe(40);
        chart.update({ definition: definition(), title: 'Exposure' });
        expect(q(root, '.ex-chart-table caption').textContent).toBe('Exposure');
        expect(root.querySelectorAll('.ex-chart-table tbody tr')).toHaveLength(5);
        expect(q(root, '.ex-chart-table-wrap')).toBe(wrap);
    });

    it('ADR-0275: a table replaced by the thinned notice under the keyboard hands it to the notice, and back, never to the body', () => {
        const thinned = new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 's', name: 'S', kind: 'level', points: points([1, 5]), thinned: [{ from: 0, to: 1, min: 1, max: 5, count: 400 }] }],
        });
        const { root, chart } = mount({ definition: definition() });
        click(q(root, '.ex-chart-table-toggle'));
        const wrap = q(root, '.ex-chart-table-wrap', HTMLElement);
        wrap.tabIndex = 0;
        wrap.focus();
        chart.update({ definition: thinned });
        expect(wrap.isConnected).toBe(false);
        expect(document.activeElement).toBe(q(root, '.ex-chart-table-notice'));
        chart.update({ definition: definition() });
        expect(root.querySelector('.ex-chart-table-notice')).toBeNull();
        expect(document.activeElement).not.toBe(document.body);
        expect(root.contains(document.activeElement)).toBe(true);
    });

    it('ADR-0275: in a shadow root too, the replaced table hands the keyboard to the notice drawn in its place', () => {
        const host = document.createElement('div');
        document.body.append(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const root = document.createElement('div');
        shadow.append(root);
        const chart = createChart(root, { definition: definition() });
        mounted.push(chart);
        click(q(root, '.ex-chart-table-toggle'));
        const wrap = q(root, '.ex-chart-table-wrap', HTMLElement);
        wrap.tabIndex = 0;
        wrap.focus();
        expect(shadow.activeElement).toBe(wrap);
        chart.update({ definition: new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 's', name: 'S', kind: 'level', points: points([1, 5]), thinned: [{ from: 0, to: 1, min: 1, max: 5, count: 400 }] }],
        }) });
        expect(shadow.activeElement).toBe(q(root, '.ex-chart-table-notice'));
    });

    it('ADR-0344, spine rule 1: a chart its Chart Source thinned saves no CSV and shows no table of the points it holds', async () => {
        const thinned = new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 's', name: 'S', kind: 'level', points: points([1, 5]), thinned: [{ from: 0, to: 1, min: 1, max: 5, count: 400 }] }],
        });
        const { root, chart } = mount({ definition: thinned });
        const csv = q(root, '.ex-chart-download-csv', HTMLButtonElement);
        expect(csv.disabled).toBe(true);
        expect(csv.title).toContain('where the data lives');
        await expect(chart.download('csv')).resolves.toBe(false);
        click(q(root, '.ex-chart-table-toggle'));
        expect(root.querySelector('.ex-chart-table')).toBeNull();
        expect(q(root, '.ex-chart-table-notice').textContent).toContain('where the data lives');
    });

    it('ADR-0281: the context menu opens where it was asked for, runs a command and closes; Escape closes it', () => {
        const { root, chart } = mount({ definition: definition() });
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 80, cancelable: true }));
        const menu = q(root, '.ex-chart-menu', HTMLElement);
        expect(menu.getAttribute('style')).toBe('left: 120px; top: 80px;');
        expect(document.activeElement).toBe(menu);
        expect([...menu.querySelectorAll('button')].map(b => [b.getAttribute('data-ex-command'), b.textContent, b.disabled])).toEqual([
            ['exchart.reset-range', 'Reset range', true],
            ['exchart.table', 'View as table', false],
            ['exchart.download.csv', 'Download CSV', false],
            ['exchart.download.svg', 'Download SVG', false],
            ['exchart.download.png', 'Download PNG', false],
        ]);
        click(q(menu, '[data-ex-command="exchart.table"]'));
        expect(root.querySelector('.ex-chart-menu')).toBeNull();
        expect(root.querySelector('.ex-chart-table')).not.toBeNull();
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(q(root, '[data-ex-command="exchart.table"]').textContent).toBe('Hide table');
        // A paint behind the open menu keeps it, and its focus.
        const open = q(root, '.ex-chart-menu', HTMLElement);
        chart.update({ definition: definition() });
        expect(q(root, '.ex-chart-menu')).toBe(open);
        expect(document.activeElement).toBe(open);
        open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-chart-menu')).toBeNull();
    });

    it('ADR-0582: the built-in menu\'s items are walked by the arrows, Home and End, passing over a disabled one', () => {
        const { root } = mount({ definition: definition() });
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 80, cancelable: true }));
        expect(document.activeElement).toBe(q(root, '.ex-chart-menu', HTMLElement));
        // Reset range is disabled while no range is narrowed, so the walk starts at View as table.
        expect(walk('ArrowDown')).toBe('exchart.table');
        expect(walk('ArrowDown')).toBe('exchart.download.csv');
        expect(walk('End')).toBe('exchart.download.png');
        expect(walk('ArrowDown')).toBe('exchart.table');
        expect(walk('ArrowUp')).toBe('exchart.download.png');
        expect(walk('Home')).toBe('exchart.table');
    });

    it('ADR-0281, ADR-0390: a toolbar slot is handed the commands in order, mounted again only when they change, and runs through the chart', () => {
        const heard: (ChartRange | null)[] = [];
        const scales: string[] = [];
        const handed: ChartToolbarSlotContext[] = [];
        let standing = 0;
        const toolbar = (slot: HTMLElement, context: ChartToolbarSlotContext): (() => void) => {
            handed.push(context);
            standing += 1;
            // What a Wrapper draws: a control carrying the built-in's class runs nothing of the chart's.
            slot.innerHTML = '<button type="button" class="ex-chart-reset" data-ex-command="exchart.table">Drawn</button>';
            return () => { standing -= 1; slot.replaceChildren(); };
        };
        const options: ChartOptions = {
            definition: definition(), title: 'Exposure', chrome: { toolbar },
            onRangeChanged: range => { heard.push(range); }, onScaleChanged: scale => { scales.push(scale); },
        };
        const { root, chart } = mount(options);
        expect(root.querySelector('.ex-chart-toolbar')).toBeNull();
        const slot = q(root, '.ex-chart-toolbar-slot', HTMLElement);
        expect(slot.nextElementSibling).toBe(q(root, '.ex-chart-stage'));
        const first = last(handed);
        expect(first.name).toBe('Exposure');
        expect(first.commands.map(c => [c.id, c.label, c.enabled, c.expanded])).toEqual([
            ['exchart.filters', 'Chart Filters', true, false],
            ['exchart.reset-range', 'Reset range', false, undefined],
            ['exchart.table', 'View as table', true, false],
            ['exchart.download.csv', 'CSV', true, undefined],
            ['exchart.download.svg', 'SVG', true, undefined],
            ['exchart.download.png', 'PNG', true, undefined],
        ]);
        expect(first.filters).toBeUndefined();
        expect(first.label('exchart.filters.apply')).toBe('Apply');
        click(q(slot, 'button'));
        expect(root.querySelector('.ex-chart-table')).toBeNull();
        // A pointer move, and the same options again, mount nothing.
        pointer('pointermove', at(root, 0.5));
        chart.update({ ...options, definition: definition(), chrome: { toolbar } });
        expect([handed.length, standing]).toEqual([1, 1]);
        // A disabled command runs nothing.
        command(first, 'exchart.reset-range').invoke();
        expect(heard).toEqual([]);
        command(first, 'exchart.filters').invoke();
        expect([handed.length, standing]).toEqual([2, 1]);
        const filters = filtersOf(last(handed));
        expect([filters.values, filters.labels, filters.from, filters.to, filters.hint, filters.error, filters.scale]).toEqual(
            ['numbers', [], null, null, 'number', null, 'proportional']);
        filters.apply('one', null);
        expect(filtersOf(last(handed)).error).toBe('“one” is not a number on this axis.');
        expect(heard).toEqual([]);
        // A context handed to contents since mounted again with another acts on nothing (spine rule 6).
        filters.apply('1', '3');
        expect(heard).toEqual([]);
        filtersOf(last(handed)).apply('1', ' 3 ');
        expect(heard).toEqual([{ from: 1, to: 3 }]);
        const applied = filtersOf(last(handed));
        expect([applied.from, applied.to, applied.error]).toEqual(['1', '3', null]);
        expect(command(last(handed), 'exchart.reset-range').enabled).toBe(true);
        command(last(handed), 'exchart.reset-range').invoke();
        expect(heard).toEqual([{ from: 1, to: 3 }, null]);
        filtersOf(last(handed)).setScale('categories');
        expect(scales).toEqual(['categories']);
        expect(() => { filtersOf(last(handed)).setScale('logarithmic'); }).toThrow(RangeError);
        // The built-in toolbar comes back with the slot gone, and the contents are taken away.
        chart.update({ ...options, chrome: {} });
        expect(standing).toBe(0);
        expect(root.querySelector('.ex-chart-toolbar-slot')).toBeNull();
        expect(q(root, '.ex-chart-toolbar').nextElementSibling?.className).toBe('ex-chart-filters');
    });

    it('ADR-0281, ADR-0390: a menu slot draws the items inside ExChart\'s frame, which a command invoked closes', () => {
        const handed: ChartMenuSlotContext[] = [];
        let standing = 0;
        const menu = (slot: HTMLElement, context: ChartMenuSlotContext): (() => void) => {
            handed.push(context);
            standing += 1;
            slot.innerHTML = '<button type="button" role="menuitem" data-ex-command="exchart.table">Drawn</button>';
            return () => { standing -= 1; };
        };
        const { root, chart } = mount({ definition: definition(), chrome: { menu } });
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 80, cancelable: true }));
        const frame = q(root, '.ex-chart-menu', HTMLElement);
        expect([frame.getAttribute('role'), frame.getAttribute('aria-label'), frame.getAttribute('style')]).toEqual(['menu', 'Chart', 'left: 120px; top: 80px;']);
        expect(document.activeElement).toBe(frame);
        expect(last(handed).commands.map(c => [c.id, c.label, c.enabled])).toEqual([
            ['exchart.reset-range', 'Reset range', false],
            ['exchart.table', 'View as table', true],
            ['exchart.download.csv', 'Download CSV', true],
            ['exchart.download.svg', 'Download SVG', true],
            ['exchart.download.png', 'Download PNG', true],
        ]);
        // The contents' own control runs nothing by the built-in's attribute: only through the context.
        click(q(frame, 'button'));
        expect(q(root, '.ex-chart-menu')).toBe(frame);
        command(last(handed), 'exchart.table').invoke();
        expect([root.querySelector('.ex-chart-menu'), standing]).toEqual([null, 0]);
        expect(root.querySelector('.ex-chart-table')).not.toBeNull();
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(command(last(handed), 'exchart.table').label).toBe('Hide table');
        last(handed).close();
        expect([root.querySelector('.ex-chart-menu'), standing]).toEqual([null, 0]);
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        q(root, '.ex-chart-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect([root.querySelector('.ex-chart-menu'), standing]).toEqual([null, 0]);
        hit(root).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        const stale = last(handed);
        chart.destroy();
        expect(standing).toBe(0);
        command(stale, 'exchart.table').invoke();
        stale.close();
        expect(() => mount({ definition: definition(), chrome: { menu: 'draw' } as unknown as ChartChrome })).toThrow(/mount function/);
        // A Chrome that cannot draw the toolbar makes no chart: the element is left as it was given.
        const given = document.createElement('div');
        expect(() => createChart(given, { definition: definition(), chrome: { toolbar: () => { throw new Error('The design system is not loaded.'); } } }))
            .toThrow('The design system is not loaded.');
        expect([given.className, given.childElementCount]).toEqual(['', 0]);
        expect(() => mount({ definition: definition(), chrome: { legend: menu } as unknown as ChartChrome })).toThrow(/no slot 'legend'/);
    });

    it('ADR-0591: the saved CSV writes a formula-like name after a single quote only when sanitizeFormulas is set', async () => {
        const saved: Blob[] = [];
        const created = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
            if (blob instanceof Blob) {
                saved.push(blob);
            }
            return 'blob:chart';
        });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
        const named = definition({ series: [{ id: 'epe', name: '=HYPERLINK("x")', kind: 'level', points: points([-5, 5, 9]) }] });
        const { chart } = mount({ definition: named });
        await expect(chart.download('csv')).resolves.toBe(true);
        chart.update({ definition: named, sanitizeFormulas: true });
        await expect(chart.download('csv')).resolves.toBe(true);
        const [plain, safe] = await Promise.all(saved.map(s => s.text()));
        expect(plain).toBe('\ufeffYears,"=HYPERLINK(""x"")"\r\n0,-5\r\n1,5\r\n2,9\r\n');
        expect(safe).toBe('\ufeffYears,"\'=HYPERLINK(""x"")"\r\n0,-5\r\n1,5\r\n2,9\r\n');
        created.mockRestore();
        anchor.mockRestore();
    });

    it('ADR-0282: the CSV and SVG are saved on the click, the SVG being the drawing with its stylesheet and no pointer', async () => {
        const saved: { name: string; blob: Blob }[] = [];
        const created = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
            if (blob instanceof Blob) {
                saved.push({ name: '', blob });
            }
            return 'blob:chart';
        });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const names: string[] = [];
        const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
        const { root, chart } = mount({ definition: definition({
            series: [{ id: 'epe', name: 'EPE <before> & after', kind: 'level', points: points([1, 5, 9]) }],
        }), title: 'Exposure profile', fileName: 'epe/ene' });
        pointer('pointermove', at(root, 0.5));
        await expect(chart.download('csv')).resolves.toBe(true);
        await expect(chart.download('svg')).resolves.toBe(true);
        expect(names).toEqual(['epe_ene.csv', 'epe_ene.svg']);
        const [csv, svg] = await Promise.all(saved.map(s => s.blob.text()));
        expect(csv?.startsWith('﻿Years,EPE <before> & after\r\n')).toBe(true);
        expect(saved[1]?.blob.type).toBe('image/svg+xml');
        // happy-dom's XML parser refuses CDATA, so the stylesheet is checked as text and parsed without it.
        expect(svg).toMatch(/<style><!\[CDATA\[[^]*\.ex-chart-path[^]*\]\]><\/style>/);
        if (svg === undefined) {
            throw new Error('No SVG was saved.');
        }
        const doc = new DOMParser().parseFromString(svg.replace(/<style>[^]*?<\/style>/, '<style/>'), 'image/svg+xml');
        const file = doc.documentElement;
        expect([file.tagName, file.getAttribute('width'), file.getAttribute('class')]).toEqual(['svg', '800', 'ex-chart ex-chart-svg ex-chart-file']);
        expect(file.querySelector('title')?.textContent).toMatch(/^Exposure profile\./);
        expect([...file.querySelectorAll('text')].some(t => t.textContent === 'EPE <before> & after')).toBe(true);
        expect(file.querySelectorAll('.ex-chart-series')).toHaveLength(1);
        expect(file.querySelector('.ex-chart-guide')).toBeNull();
        created.mockRestore();
        anchor.mockRestore();
    });

    it('ADR-0257, ADR-0282: a saved picture is taller by the Notes the page has under the chart, and holds every one', async () => {
        const saved: Blob[] = [];
        const created = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
            if (blob instanceof Blob) {
                saved.push(blob);
            }
            return 'blob:chart';
        });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
        const { root, chart } = mount({ width: 300, height: 200, definition: definition({
            axis: { values: 'numbers' },
            series: [{ id: 'a', name: 'P&L', kind: 'amount', points: points([30, 40]), stack: 'Desks' }, { id: 'b', name: 'Fees', kind: 'amount', points: [{ x: 0, y: -10 }, { x: 1, y: null }], stack: 'Desks' }],
            notes: ['Zero rates, continuously compounded, ACT/365F, from the <closing> marks of the day before.'],
        }) });
        await expect(chart.download('svg')).resolves.toBe(true);
        const svg = await saved[0]?.text();
        if (svg === undefined) {
            throw new Error('No SVG was saved.');
        }
        const file = new DOMParser().parseFromString(svg.replace(/<style>[^]*?<\/style>/, '<style/>'), 'image/svg+xml').documentElement;
        const lines = [...file.querySelectorAll('.ex-chart-file-note')].map(t => t.textContent);
        const onPage = [...root.querySelectorAll('.ex-chart-notes li')].map(li => li.textContent);
        expect(onPage).toHaveLength(3);
        expect(lines.filter(l => l === '•')).toHaveLength(3);
        expect(lines.join(' ').split('•').map(l => l.trim()).filter(l => l !== '')).toEqual(onPage);
        const height = Number(file.getAttribute('height'));
        expect(height).toBeGreaterThan(200 + 3 * 18);
        expect(file.getAttribute('viewBox')).toBe(`0 0 300 ${String(height)}`);
        expect(file.querySelector('.ex-chart-file-background')?.getAttribute('height')).toBe(String(height));
        created.mockRestore();
        anchor.mockRestore();
    });

    it('ADR-0257: a chart with no Notes is saved at its own height', () => {
        expect(fileNotes([], { width: 300, height: 200, fontSize: 13, lineHeight: 19 }, t => t.length, [])).toEqual({ markup: '', height: 0 });
    });

    it('ADR-0257: a Note breaks at its spaces, between letters written without them, and in a word wider than a line', () => {
        expect(wrappedText('Labels left out: Plan 3 of 8.', 12, letters)).toEqual(['Labels left', 'out: Plan 3', 'of 8.']);
        expect(wrappedText('金利は連続複利、終値による。', 7, letters)).toEqual(['金利は連続複', '利、終値によ', 'る。']);
        expect(wrappedText('VaR は99%で測る。', 6, letters)).toEqual(['VaR は', '99%で測', 'る。']);
        expect(wrappedText('see abcdefghijkl now', 5, letters)).toEqual(['see a', 'bcdef', 'ghijk', 'l now']);
        expect(wrappedText('', 5, letters)).toEqual([]);
    });

    it('ADR-0282: a file name names a file, and the theme on screen is written on a file\'s root', () => {
        expect(fileName('a/b:c', undefined, 'csv')).toBe('a_b_c.csv');
        expect(fileName('..', undefined, 'csv')).toBe('chart.csv');
        expect(fileName(' . ', undefined, 'csv')).toBe('chart.csv');
        expect(fileName('Report.', undefined, 'csv')).toBe('Report.csv');
        expect(fileName(undefined, 'Exposure', 'png')).toBe('Exposure.png');
        expect(tokenNames).toContain('colour-0');
        const style = themeStyle([...tokenNames.map(name => (name === 'colour-0' ? 'rgb(89, 74, 226)' : name === 'colour-1' ? 'red;}' : '')), 'Roboto, sans-serif']);
        expect(style).toContain('--ex-chart-colour-0:rgb(89, 74, 226);');
        expect(style).toContain('font-family:Roboto, sans-serif;');
        expect(style).not.toContain('colour-1');
    });

    it('ADR-0370 section 10: the built-in words are English by default and Japanese in one line, a Consumer\'s winning', () => {
        const { root, chart } = mount({ definition: definition(), label: japaneseChartWords });
        expect(q(root, '.ex-chart-filters-toggle').textContent).toBe('グラフ フィルター');
        expect(q(root, '.ex-chart-toolbar').getAttribute('aria-label')).toBe('グラフ');
        chart.update({ definition: definition(), label: id => (id === 'exchart.filters' ? 'Filters' : japaneseChartWords(id)) });
        expect(q(root, '.ex-chart-filters-toggle').textContent).toBe('Filters');
        expect(q(root, '.ex-chart-reset').textContent).toBe('範囲をリセット');
        expect(q(root, '[data-ex-notice="stylesheet"]').textContent).toBe(japaneseChartWords('exchart.notice.stylesheet'));
        // Words changed while Chart Filters is open reach its fields too.
        chart.update({ definition: definition() });
        click(q(root, '.ex-chart-filters-toggle'));
        expect(q(root, '.ex-chart-from').previousElementSibling?.textContent).toBe('From');
        chart.update({ definition: definition(), label: japaneseChartWords });
        expect(q(root, '.ex-chart-from').previousElementSibling?.textContent).toBe(japaneseChartWords('exchart.filters.from'));
    });

    it('ADR-0290: on a scatter the pointer reads the nearest mark, a click raises its row and a rectangle narrows both axes', () => {
        const clicks: ChartPointClick[] = [];
        const ranges: (ChartRange | null)[] = [];
        const scatter = new ChartDefinition({
            axis: { values: 'numbers', title: 'Duration' },
            series: [{ id: 'bonds', name: 'Bonds', kind: 'observation', points: [
                { x: 0, y: 0, name: 'A', row: 'a' }, { x: 10, y: 10, name: 'B', row: 'b' }, { x: 5, y: 2, name: 'C', row: 'c' },
            ] }],
        });
        const { root, chart } = mount({ definition: scatter, onPointClick: c => { clicks.push(c); }, onRangeChanged: r => { ranges.push(r); } });
        const marks = root.querySelectorAll('g.ex-chart-series');
        expect(marks).toHaveLength(1);
        // B stands at the plot's top right corner.
        pointer('pointermove', at(root, 1, 0));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('B');
        pointer('pointerdown', at(root, 1, 0));
        pointer('pointerup', at(root, 1, 0));
        expect(clicks).toEqual([{ seriesId: 'bonds', position: 10, row: 'b' }]);
        // A rectangle from the middle to the bottom left corner.
        pointer('pointerdown', at(root, 0.5, 0.5));
        pointer('pointermove', at(root, 0, 1));
        expect(q(root, '.ex-chart-band')).not.toBeNull();
        pointer('pointerup', at(root, 0, 1));
        const [range] = ranges;
        expect(ranges).toHaveLength(1);
        expect(range?.from).toBeLessThan(0.5);
        expect(range?.to).toBeGreaterThan(4.5);
        expect(range?.yFrom).toBeLessThan(0.5);
        expect(range?.yTo).toBeGreaterThan(4.5);
        // A release against another drawing is refused.
        pointer('pointerdown', at(root, 0.5, 0.5));
        chart.update({ definition: new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 'bonds', name: 'Bonds', kind: 'observation', points: [{ x: 1, y: 1 }, { x: 2, y: 3 }] }] }) });
        pointer('pointerup', at(root, 0.1, 0.1));
        expect(ranges).toHaveLength(1);
    });

    it('ADR-0321: over an edge the tooltip says its two keys', () => {
        const network = new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'n', name: 'Network', kind: 'observation', points: [{ x: 0, y: 0, row: 'a' }, { x: 10, y: 10, row: 'b' }], edges: [{ from: 'a', to: 'b' }] }],
        });
        const { root } = mount({ definition: network });
        pointer('pointermove', at(root, 0.5, 0.5));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('a → b');
    });

    it('ADR-0300: candles and volume are drawn rising, falling and unchanged', () => {
        const monday = dayNumber(2026, 1, 5);
        const prices = new ChartDefinition({
            axis: { values: 'dates' },
            series: [{ id: 'p', name: 'Price', kind: 'priceRange', bars: [
                { x: monday, open: 1, high: 3, low: 0.5, close: 2, volume: 10 },
                { x: monday + 1, open: 2, high: 2.5, low: 1, close: 1.5, volume: 12 },
                { x: monday + 2, open: 1.5, high: 2, low: 1, close: 1.5, volume: 8 },
            ] }],
        });
        const { root } = mount({ definition: prices });
        expect(root.querySelectorAll('.ex-chart-rising').length).toBeGreaterThan(0);
        expect(root.querySelectorAll('.ex-chart-falling').length).toBeGreaterThan(0);
        expect(root.querySelectorAll('.ex-chart-unchanged').length).toBeGreaterThan(0);
        expect(root.querySelectorAll('g.ex-chart-axes')).toHaveLength(2);
    });

    it('ADR-0943: a run of bricks is hollow or filled, a column a path of X or of O, a chosen run is marked whole, and no calendar switch is offered', () => {
        const monday = dayNumber(2026, 1, 5);
        const inBoxes = (as: 'bricks' | 'columns'): ChartDefinition => new ChartDefinition({
            axis: { values: 'dates', packed: true },
            series: [{ id: 'p', name: 'Price', kind: 'priceRange', inBoxes: { size: 1, as }, bars: [
                { x: monday, open: 1, high: 4, low: 1, close: 4 },
                { x: monday + 3, open: 3, high: 3, low: 1, close: 1 },
            ] }],
        });
        const { root, chart } = mount({ definition: inBoxes('bricks'), selected: [{ seriesId: 'p', position: monday }] });
        expect([pathsUnder(root, '.ex-chart-series .ex-chart-rising'), pathsUnder(root, '.ex-chart-series .ex-chart-falling')]).toEqual([3 + 3, 2]);
        expect([pathsUnder(q(root, '.ex-chart-selected', SVGElement), '.ex-chart-rising'), q(root, '.ex-chart-selected', SVGElement).querySelector('.ex-chart-falling')]).toEqual([3, null]);
        click(q(root, '.ex-chart-filters-toggle'));
        expect(root.querySelector('.ex-chart-filters select')).toBeNull();
        chart.update({ definition: inBoxes('columns'), selected: [] });
        expect([pathsUnder(root, '.ex-chart-columns-rise'), pathsUnder(root, '.ex-chart-columns-fall')]).toEqual([4 * 2, 3]);
        expect(root.querySelector('.ex-chart-candles')).toBeNull();
    });

    it('ADR-0253: the scene\'s Notes are said under the chart', () => {
        const noted = definition({ notes: ['Exposure at 95%.'] });
        const { root, chart } = mount({ definition: noted });
        expect([...q(root, '.ex-chart-notes').children].map(li => li.textContent)).toContain('Exposure at 95%.');
        chart.update({ definition: definition() });
        expect(root.querySelector('.ex-chart-notes')).toBeNull();
    });

    it('ADR-0370: an untyped caller\'s options are refused at the boundary, and a destroyed chart empties its element', () => {
        const root = document.createElement('div');
        // @ts-expect-error -- an untyped caller with no definition
        expect(() => createChart(root, {})).toThrow(TypeError);
        expect(() => createChart(root, { definition: definition(), width: -1 })).toThrow(RangeError);
        // @ts-expect-error -- an untyped caller's handler that is not a function
        expect(() => createChart(root, { definition: definition(), onPointClick: 'no' })).toThrow(TypeError);
        const drawn = document.createElement('div');
        drawn.style.margin = '8px';
        document.body.append(drawn);
        const chart = createChart(drawn, { definition: definition() });
        expect(drawn.style.width).toBe('800px');
        chart.destroy();
        expect(drawn.childElementCount).toBe(0);
        expect(drawn.className).toBe('');
        // The chart takes back only what it set: the Consumer's own style stays.
        expect(drawn.getAttribute('style')).toBe('margin: 8px;');
        expect(() => { chart.update({ definition: definition() }); }).toThrow(Error);
    });
});

// A chart whose page holds what is chosen and hands it back, and every selection it raised, each point as its series and position.
function selectable(options: ChartOptions): { readonly root: HTMLElement; readonly chart: ChartHandle; readonly raised: string[][]; readonly hand: (change: Partial<ChartOptions>) => void } {
    const raised: string[][] = [];
    let held: ChartOptions = options;
    const hand = (change: Partial<ChartOptions>): void => {
        held = { ...held, ...change };
        chart.update(held);
    };
    const onSelectionChanged = (selected: readonly SelectedPoint[]): void => {
        raised.push(selected.map(p => `${p.seriesId}@${String(p.position)}${typeof p.row === 'string' ? `:${p.row}` : ''}`));
        hand({ selected });
    };
    held = { ...options, onSelectionChanged };
    const { root, chart } = mount(held);
    return { root, chart, raised, hand };
}

// A press and its release at a share of the plot, with the keys held.
function pressAt(root: HTMLElement, across: number, down = 0.5, keys: PointerEventInit = {}): void {
    const told = { ...at(root, across, down), ...keys };
    pointer('pointermove', told);
    pointer('pointerdown', told);
    pointer('pointerup', told);
}

function dragOver(from: Told, to: Told = from): void {
    pointer('pointermove', from);
    pointer('pointerdown', from);
    pointer('pointermove', to);
    pointer('pointerup', to);
}

function boxOver(root: HTMLElement, from: readonly [number, number], to: readonly [number, number], keys: PointerEventInit = { shiftKey: true }): void {
    pointer('pointerdown', { ...at(root, ...from), ...keys });
    pointer('pointermove', { ...at(root, ...to), ...keys });
    pointer('pointerup', { ...at(root, ...to), ...keys });
}

const one = (options: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'numbers' }, series: [{ id: 's', name: 'S', kind: 'level', points: points([1, 5, 9, 4, 2]) }], ...options,
});
const desksWorth = (labels: readonly string[], ys: readonly number[]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels }, series: [{ id: 's', name: 'P&L', kind: 'amount', points: points(ys) }],
});
const toolbarButton = (root: HTMLElement, name: string): HTMLButtonElement => q(root, `.ex-chart-toolbar .${name}`, HTMLButtonElement);
// How many dots are drawn over a line for its selected points.
const dotsOf = (root: HTMLElement): number => [...root.querySelectorAll('.ex-chart-selected-dots')].reduce((sum, e) => sum + String(e.getAttribute('d')).split('M').length - 1, 0);

describe('a chart whose points the user selects', () => {
    it('ADR-0935: a click selects a point alone, again on the only one lets it go, and Ctrl or Cmd adds one or takes it away', () => {
        const clicks: number[] = [];
        const { root, raised } = selectable({ definition: one(), onPointClick: c => { clicks.push(c.position); } });
        pressAt(root, 0.25);
        pressAt(root, 0.5, 0.5, { ctrlKey: true });
        pressAt(root, 0.75, 0.5, { metaKey: true });
        pressAt(root, 0.25, 0.5, { ctrlKey: true });
        pressAt(root, 1);
        pressAt(root, 1);
        expect(raised).toEqual([['s@1'], ['s@1', 's@2'], ['s@1', 's@2', 's@3'], ['s@2', 's@3'], ['s@4'], []]);
        // A click is told as it always was (ADR-0258).
        expect(clicks).toEqual([1, 2, 3, 1, 4, 4]);
    });

    it('ADR-0017: a drag begun on the plot selects none of the page\'s text, where WebKit begins a selection from it, and text that can be selected is', () => {
        const { root } = selectable({ definition: one() });
        const plot = q(root, '.ex-chart-hit', HTMLElement);
        // What the package's stylesheet says, which these tests load none of.
        vi.spyOn(window, 'getComputedStyle').mockImplementation(of => {
            const style = document.createElement('div').style;
            vi.spyOn(style, 'getPropertyValue').mockImplementation(name => (name === '-webkit-user-select' && of === plot ? 'none' : 'auto'));
            return style;
        });
        const words = document.createElement('p');
        words.textContent = 'The page\'s own text';
        document.body.append(words);
        getSelection()?.selectAllChildren(words);
        plot.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(String(getSelection())).toBe('The page\'s own text');
        // With Shift held the browser would extend it to the press.
        plot.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: true }));
        expect(String(getSelection())).toBe('');
        expect([plot, root].map(from => from.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })))).toEqual([false, true]);
        vi.restoreAllMocks();
    });

    it('ADR-0935: a drag with Shift held draws a box and selects what stands in it, and one with none narrows as it did', () => {
        const ranges: (ChartRange | null)[] = [];
        const { root, raised } = selectable({ definition: one(), onRangeChanged: r => { ranges.push(r); } });
        pointer('pointerdown', { ...at(root, 0.2, 0), shiftKey: true });
        pointer('pointermove', { ...at(root, 0.8, 0.55), shiftKey: true });
        expect(root.querySelectorAll('.ex-chart-band')).toHaveLength(1);
        expect(raised).toEqual([]);
        pointer('pointerup', { ...at(root, 0.8, 0.55), shiftKey: true });
        // 5 and 9 stand in the upper part, 4 under it.
        expect(raised).toEqual([['s@1', 's@2']]);
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        boxOver(root, [0.7, 0], [1, 1], { shiftKey: true, ctrlKey: true });
        expect(raised.at(-1)).toEqual(['s@1', 's@2', 's@3', 's@4']);
        boxOver(root, [0.05, 0], [0.2, 1]);
        expect(raised.at(-1)).toEqual([]);
        expect(ranges).toEqual([]);
        drag(root, 0.25, 0.75);
        expect(ranges).toEqual([{ from: 1, to: 3 }]);
        expect(raised).toHaveLength(3);
    });

    it('ADR-0935: what is selected is drawn again over a drawing made pale, which is not drawn again', () => {
        const { root, hand } = selectable({ definition: one() });
        const svg = q(root, '.ex-chart-svg');
        const line = q(root, 'g.ex-chart-series');
        expect(svg.classList.contains('ex-chart-has-selection')).toBe(false);
        pressAt(root, 0.5);
        expect(svg.classList.contains('ex-chart-has-selection')).toBe(true);
        expect(q(root, 'g.ex-chart-series')).toBe(line);
        expect(dotsOf(root)).toBe(1);
        // Selected, and not in the range shown: still pale, and nothing drawn over it.
        hand({ range: { from: 3, to: 4 } });
        expect(svg.classList.contains('ex-chart-has-selection')).toBe(true);
        expect(dotsOf(root)).toBe(0);
        hand({ range: null, selected: [] });
        expect(svg.classList.contains('ex-chart-has-selection')).toBe(false);
    });

    it('ADR-0935, CH-62: however many points of a line are selected, a column of pixels has its highest and its lowest dot', () => {
        const ys = Array.from({ length: 20_000 }, (_, i) => (i % 7) * 10);
        const { root, hand } = selectable({ definition: one({ series: [{ id: 's', name: 'S', kind: 'level', points: points(ys) }] }) });
        hand({ selected: ys.map((_, position) => ({ seriesId: 's', position })) });
        const across = Number.parseFloat(q(root, '.ex-chart-hit', HTMLElement).style.width);
        // A column a pixel from the plot's left edge to its right, and the points of each reach from 0 to 60.
        expect(dotsOf(root)).toBe(2 * (Math.round(across) + 1));
    });

    it('ADR-0935, CH-62: a saved picture is the drawing with nothing selected', async () => {
        const saved: Blob[] = [];
        const created = vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
            if (blob instanceof Blob) saved.push(blob);
            return 'blob:chart';
        });
        const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
        const { root, chart, hand } = selectable({ definition: one(), fileName: 'pnl' });
        hand({ selected: [{ seriesId: 's', position: 2 }] });
        expect(dotsOf(root)).toBe(1);
        await expect(chart.download('svg')).resolves.toBe(true);
        hand({ selected: [] });
        await expect(chart.download('svg')).resolves.toBe(true);
        const [chosen, none] = await Promise.all(saved.map(blob => blob.text()));
        expect(chosen).toContain('data-series="s"');
        expect(chosen).toBe(none);
        for (const spy of [created, revoked, anchor]) spy.mockRestore();
    });

    it('ADR-0935: where colour is the value nothing pales, and what is selected is outlined', () => {
        const { root, raised } = selectable({ definition: heat() });
        pressAt(root, 1 / 6, 0.25);
        expect(raised).toEqual([['rates@0']]);
        expect(q(root, '.ex-chart-selected .ex-chart-cell-over').getAttribute('d')?.match(/M/g)).toHaveLength(1);
        // The cell with no value names no point: a click there lets go.
        pressAt(root, 0.5, 0.75);
        expect(raised.at(-1)).toEqual([]);
    });

    it('ADR-0935: a click where nothing stands lets the selection go beside the slices of a circle as it does over a plot, and with Ctrl or by a drag it does not', () => {
        const pie = selectable({ definition: round() });
        const [off, corner] = [onRing(pie.root, 0, 1.2, 1.2), onRing(pie.root, 0, -1.2, -1.2)];
        dragOver(onRing(pie.root, 0, 0.5, 0));
        dragOver({ ...off, ctrlKey: true });
        dragOver(off, corner);
        dragOver(off, onRing(pie.root, 0, 0.5, 0));
        expect(pie.raised).toEqual([['swaps@0']]);
        dragOver(off);
        expect(pie.raised).toEqual([['swaps@0'], []]);
    });

    it('ADR-0935: the page holds the selection: a chart told nothing draws what it is handed, and one with no hearer selects nothing', () => {
        const raised: unknown[] = [];
        const { root, chart } = mount({ definition: one(), selected: [{ seriesId: 's', position: 2 }], onSelectionChanged: s => { raised.push(s); } });
        expect(dotsOf(root)).toBe(1);
        chart.update({ definition: one(), selected: [{ seriesId: 's', position: 2 }] });
        pressAt(root, 0);
        boxOver(root, [0, 0], [1, 1]);
        expect(raised).toEqual([]);
        expect(root.querySelector('.ex-chart-select')).toBeNull();
        expect(dotsOf(root)).toBe(1);
    });

    it('ADR-0935: Select points is for whoever has no Shift key: while it is on, a press toggles and a drag, a finger\'s too, draws a box that adds', () => {
        const { root, raised } = selectable({ definition: one() });
        const select = toolbarButton(root, 'ex-chart-select');
        expect([select.textContent, select.getAttribute('aria-pressed'), toolbarButton(root, 'ex-chart-clear-selection').disabled]).toEqual(['Select points', 'false', true]);
        expect(hit(root).classList.contains('ex-chart-hit-selecting')).toBe(false);
        click(select);
        expect(toolbarButton(root, 'ex-chart-select').getAttribute('aria-pressed')).toBe('true');
        expect(hit(root).classList.contains('ex-chart-hit-selecting')).toBe(true);
        pressAt(root, 0.25);
        boxOver(root, [0.4, 0], [1, 1], { pointerType: 'touch' });
        pressAt(root, 0.5);
        expect(raised).toEqual([['s@1'], ['s@1', 's@2', 's@3', 's@4'], ['s@1', 's@3', 's@4']]);
        click(toolbarButton(root, 'ex-chart-clear-selection'));
        expect(raised.at(-1)).toEqual([]);
        // The menu says it in words, having no pressed look of its own.
        q(root, '.ex-chart-svg').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        const item = q(root, '[role=menuitem][data-ex-command="exchart.select"]', HTMLButtonElement);
        expect(item.textContent).toBe('Stop selecting points');
        click(item);
        expect(toolbarButton(root, 'ex-chart-select').getAttribute('aria-pressed')).toBe('false');
    });

    it('ADR-0935: by keys: Enter selects, Ctrl+Enter adds, the value is said as selected, and Escape lets all go once no tooltip is open', () => {
        const { root, raised } = selectable({ definition: one() });
        reader(root).focus();
        strike(root, 'Enter');
        expect(saysOf(root)).toMatch(/, selected$/);
        strike(root, 'ArrowRight');
        expect(saysOf(root)).not.toMatch(/selected$/);
        strike(root, 'Enter', { ctrlKey: true });
        expect(raised).toEqual([['s@0'], ['s@0', 's@1']]);
        strike(root, 'Escape');
        expect(raised).toHaveLength(2);
        strike(root, 'Escape');
        expect(raised.at(-1)).toEqual([]);
    });

    it('ADR-0935: a selection goes with its names when they move, and is raised as it is left', () => {
        const { root, raised, hand } = selectable({ definition: desksWorth(['Rates', 'Credit', 'FX'], [3, 2, 1]) });
        boxOver(root, [0, 0], [0.6, 1]);
        expect(raised).toEqual([['s@0', 's@1']]);
        hand({ definition: desksWorth(['FX', 'Rates', 'Equities'], [4, 3, 1]) });
        expect(raised.at(-1)).toEqual(['s@1']);
        // Handed with the definition, a selection is in its terms already.
        hand({ definition: desksWorth(['Rates', 'FX'], [4, 3]), selected: [{ seriesId: 's', position: 1 }, { seriesId: 's', position: 0 }] });
        expect(raised).toHaveLength(2);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
    });

    it('ADR-0935: a box over points a Chart Source thinned refuses and says so, and a click still selects the point the chart holds', () => {
        const { root, raised } = selectable({ definition: one({ series: [
            { id: 's', name: 'S', kind: 'level', points: points([1, 5, 9, 4, 2]), thinned: [{ from: 0, to: 4, count: 500, min: 1, max: 9 }] },
        ] }) });
        pointer('pointerdown', { ...at(root, 0, 0), shiftKey: true });
        pointer('pointermove', { ...at(root, 1, 1), shiftKey: true });
        expect(q(root, '.ex-chart-box-refused').textContent).toContain('a box would miss the others');
        pointer('pointerup', { ...at(root, 1, 1), shiftKey: true });
        expect(raised).toEqual([]);
        expect(root.querySelector('.ex-chart-box-refused')).toBeNull();
    });

    it('ADR-0935: a box begun and ended close to the plot\'s edge reaches it, where the greatest and the least stand, and is drawn so', () => {
        const { root, raised } = selectable({ definition: trades([[0, 0, 'a'], [5, 5, 'b'], [10, 10, 'c']]) });
        const { width, height } = hit(root).style;
        pointer('pointerdown', { ...at(root, 0.008, 0.02), shiftKey: true });
        pointer('pointermove', { ...at(root, 0.992, 0.98), shiftKey: true });
        const band = q(root, '.ex-chart-band');
        expect(['width', 'height'].map(name => Number(band.getAttribute(name)))).toEqual([parseFloat(width), parseFloat(height)]);
        pointer('pointerup', { ...at(root, 0.992, 0.98), shiftKey: true });
        expect(raised).toEqual([['o@0:a', 'o@5:b', 'o@10:c']]);
        boxOver(root, [0.05, 0.05], [1.5, 1.5]);
        expect(raised.at(-1)).toEqual(['o@5:b']);
    });

    it('ADR-0935: a mark is known by its Row Key, and a selection is worked out again for the rows a new definition holds', () => {
        const { root, raised, hand, chart } = selectable({ definition: trades([[0, 0, 'a'], [5, 5, 'b'], [10, 10, 'c']]) });
        pressAt(root, 0.5, 0.5);
        expect(raised).toEqual([['o@5:b']]);
        // The row moved: the selection is of the row.
        hand({ definition: trades([[0, 0, 'a'], [8, 5, 'b'], [10, 10, 'c']]) });
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        chart.raiseSelection();
        expect(raised.at(-1)).toEqual(['o@8:b']);
    });

    it('ADR-0935: a click whose hearer drew other data selects nothing: what was clicked is no longer shown (spine rule 6)', () => {
        const { root, raised, hand } = selectable({ definition: one(), onPointClick: () => { hand({ definition: one({ series: [{ id: 's', name: 'S', kind: 'level', points: points([7, 7]) }] }) }); } });
        pressAt(root, 0.5);
        expect(raised).toEqual([]);
    });

    it('ADR-0935: a press the browser takes away draws no box, and a box held as the data were replaced selects nothing', () => {
        const { root, raised, hand } = selectable({ definition: one() });
        pointer('pointerdown', { ...at(root, 0.2, 0), shiftKey: true });
        pointer('pointermove', { ...at(root, 0.8, 1), shiftKey: true });
        pointer('pointercancel', at(root, 0.8, 1));
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        pointer('pointerdown', { ...at(root, 0.2, 0), shiftKey: true });
        pointer('pointermove', { ...at(root, 0.8, 1), shiftKey: true });
        hand({ definition: one({ series: [{ id: 's', name: 'S', kind: 'level', points: points([9, 1, 9, 1, 9]) }] }) });
        pointer('pointerup', { ...at(root, 0.8, 1), shiftKey: true });
        expect(raised).toEqual([]);
    });

    it('ADR-0935: untyped options are refused by name', () => {
        const root = document.createElement('div');
        // @ts-expect-error -- an untyped caller's hearer that is not a function
        expect(() => createChart(root, { definition: one(), onSelectionChanged: 'no' })).toThrow(TypeError);
        // @ts-expect-error -- a point with no position
        expect(() => createChart(root, { definition: one(), selected: [{ seriesId: 's' }] })).toThrow(TypeError);
    });
});

// The bars of what stands under `opened` (ADR-0937): two of three regions open, both desks of Americas, and no trader.
function levelOf(opened: readonly string[], down = false): ChartDefinition {
    const levels: ReadonlyMap<string, { readonly title: string; readonly bars: readonly (readonly [string, number | null])[]; readonly opens: readonly number[] }> = new Map([
        ['', { title: 'Region', bars: [['Americas', 10], ['EMEA', null], ['Asia', 6]], opens: [0, 1] }],
        ['Americas', { title: 'Desk', bars: [['Rates', 7], ['Credit', 3]], opens: [0, 1] }],
        ['Americas/Rates', { title: 'Trader', bars: [['Ann', 5], ['Bob', 2]], opens: [] }],
        ['EMEA', { title: 'Desk', bars: [['FX', 1]], opens: [] }],
    ]);
    const level = levels.get(opened.join('/'));
    if (level === undefined) {
        throw new Error(`Nothing stands under ${opened.join('/')}.`);
    }
    return new ChartDefinition({
        axis: { values: 'labels', title: level.title, labels: level.bars.map(([name]) => name), opens: level.opens, down },
        series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: level.bars.map(([, y], x) => ({ x, y })) }],
    });
}

interface Opening {
    readonly root: HTMLElement;
    readonly raised: string[];
    readonly hand: (change: Partial<ChartOptions>) => void;
    readonly answer: () => void;
}

// A chart over them whose page answers at once, or when `answer` is called; `raised` is what it told, in order.
function opening(options: Partial<ChartOptions> = {}, atOnce = true): Opening {
    const raised: string[] = [];
    let asked: readonly string[] = [];
    let held: ChartOptions = {
        title: 'P&L by region', ...options,
        definition: levelOf([]),
        onOpenedChanged: opened => {
            raised.push(`opened ${opened.join('/')}`);
            asked = opened;
            if (atOnce) {
                answer();
            }
        },
        onRangeChanged: range => { raised.push(`range ${JSON.stringify(range)}`); },
        onPointClick: ({ position }) => { raised.push(`click ${String(position)}`); },
    };
    const { root, chart } = mount(held);
    const hand = (change: Partial<ChartOptions>): void => {
        held = { ...held, ...change };
        chart.update(held);
    };
    function answer(): void {
        hand({ opened: asked, definition: levelOf(asked) });
    }
    return { root, raised, hand, answer };
}

const trailOf = (root: HTMLElement): string => [...root.querySelectorAll('.ex-chart-trail li')].map(li => (li.querySelector('button') === null ? li.textContent : `[${li.textContent}]`)).join(' ');
const hintOf = (root: HTMLElement): string | null => {
    const hint = root.querySelector('.ex-chart-tooltip-hint');
    return hint === null ? null : hint.textContent;
};

// A click as a mouse makes it, the `count`th of its place.
function mouse(root: HTMLElement, across: number, count = 1, keys: PointerEventInit = {}): void {
    const told = { ...at(root, across), ...keys, pointerType: 'mouse' };
    pointer('pointermove', told);
    pointer('pointerdown', told);
    hit(root).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, detail: count }));
    pointer('pointerup', { ...at(root, across), ...keys, pointerType: 'mouse' });
    if (count === 2) {
        hit(root).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    }
}

// Where a position's middle stands among `count` of them.
const barAt = (index: number, count: number): number => (index + 0.5) / count;

describe('a chart whose positions open', () => {
    it('ADR-0937: a click goes into the position, the Trail says where the reader stands, and each of its names goes back there', () => {
        const { root, raised } = opening();
        expect(trailOf(root)).toBe('All');
        mouse(root, barAt(0, 3));
        expect(raised).toEqual(['click 0', 'opened Americas']);
        expect(trailOf(root)).toBe('[All] Americas');
        mouse(root, barAt(0, 2));
        expect(trailOf(root)).toBe('[All] [Americas] Rates');
        expect(q(root, '.ex-chart-trail [aria-current]').textContent).toBe('Rates');
        mouse(root, barAt(1, 2));
        expect(raised.at(-1), 'a trader has nothing under them').toBe('click 1');
        click(q(root, '.ex-chart-trail [data-ex-depth="1"]'));
        expect(trailOf(root)).toBe('[All] Americas');
        click(q(root, '.ex-chart-trail [data-ex-depth="0"]'));
        expect(trailOf(root)).toBe('All');
        expect(raised.filter(r => r.startsWith('opened'))).toEqual(['opened Americas', 'opened Americas/Rates', 'opened Americas', 'opened ']);
    });

    it('ADR-0937: the Trail stands between the toolbar and the plots, and only where the chart opens or was opened', () => {
        const { root, hand } = opening();
        const trail = q(root, '.ex-chart-trail');
        expect(trail.previousElementSibling).toBe(q(root, '.ex-chart-toolbar'));
        expect(trail.nextElementSibling).toBe(q(root, '.ex-chart-stage'));
        expect(trail.getAttribute('aria-label')).toBe('P&L by region: opened');
        // Heard by nobody, a position opens nothing, and says nothing of it.
        const { root: deaf } = mount({ definition: levelOf([]) });
        expect(deaf.querySelector('.ex-chart-trail')).toBeNull();
        mouse(deaf, barAt(0, 3));
        expect(hintOf(deaf)).toBeNull();
        // Shown below the top by a page that hears nothing, it says where and offers no way back.
        const { root: shown } = mount({ definition: levelOf(['Americas']), opened: ['Americas'] });
        expect(trailOf(shown)).toBe('All Americas');
        hand({ definition: levelOf(['EMEA']) });
        expect(root.querySelector('.ex-chart-trail')).toBeNull();
    });

    it('ADR-0937: the tooltip says what goes in for whoever reads there, and the pointer is a hand; over a position with nothing under it neither', () => {
        const { root, hand } = opening();
        pointer('pointermove', at(root, barAt(0, 3)));
        expect(hintOf(root)).toBe('Click to open');
        expect(hit(root).classList.contains('ex-chart-hit-opens')).toBe(true);
        pointer('pointermove', at(root, barAt(2, 3)));
        expect(hintOf(root)).toBeNull();
        expect(hit(root).classList.contains('ex-chart-hit-opens')).toBe(false);
        tap(root, at(root, barAt(0, 3)));
        expect(hintOf(root)).toBe('Tap again to open');
        reader(root).focus();
        expect(hintOf(root)).toBe('Press Enter to open');
        expect(saysOf(root)).toContain('Press Enter to open');
        hand({ label: japaneseChartWords });
        expect(hintOf(root)).toBe('Enter で内訳を表示');
        expect(trailOf(root)).toBe('すべて');
    });

    it('ADR-0937: a tap reads, and a second on the same position goes in; the next level is read before it is gone into', () => {
        const { root, raised } = opening();
        tap(root, at(root, barAt(0, 3)));
        expect(raised).toEqual(['click 0']);
        tap(root, at(root, barAt(1, 3)));
        expect(raised, 'another position is read first').toEqual(['click 0']);
        tap(root, at(root, barAt(0, 3)));
        tap(root, at(root, barAt(0, 3)));
        expect(raised.at(-1)).toBe('opened Americas');
        expect(root.querySelector('.ex-chart-tooltip'), 'what the tap read is gone').toBeNull();
        tap(root, at(root, barAt(0, 2)));
        expect(trailOf(root)).toBe('[All] Americas');
        expect(hintOf(root)).toBe('Tap again to open');
    });

    it('ADR-0937: a position with no value opens too, by a click, a tap and a key, and raises no click on a point', () => {
        for (const go of [
            (root: HTMLElement) => { mouse(root, barAt(1, 3)); },
            (root: HTMLElement) => { tap(root, at(root, barAt(1, 3))); tap(root, at(root, barAt(1, 3))); },
            (root: HTMLElement) => { reader(root).focus(); strike(root, 'ArrowRight'); strike(root, 'Enter'); },
        ]) {
            const { root, raised } = opening();
            go(root);
            expect(raised).toEqual(['opened EMEA']);
        }
    });

    it('ADR-0937: Enter goes in and stands on the first bar, Backspace goes back and stands on the bar it came from', () => {
        const { root, raised } = opening();
        reader(root).focus();
        const key = strike(root, 'Backspace');
        expect(key.defaultPrevented, 'at the top the key is the page\'s').toBe(false);
        strike(root, 'Enter');
        strike(root, 'ArrowRight');
        expect(saysOf(root)).toContain('Credit');
        strike(root, 'Enter', { repeat: true });
        expect(raised.at(-1), 'a key held down goes in once').toBe('opened Americas');
        strike(root, 'ArrowLeft');
        strike(root, ' ');
        expect(trailOf(root)).toBe('[All] [Americas] Rates');
        expect(saysOf(root)).toMatch(/^1\/2 Ann/);
        strike(root, 'ArrowRight');
        expect(strike(root, 'Backspace').defaultPrevented).toBe(true);
        expect(saysOf(root)).toMatch(/^1\/2 Rates/);
        strike(root, 'ArrowRight');
        strike(root, 'Backspace');
        expect(trailOf(root)).toBe('All');
        expect(saysOf(root)).toMatch(/^1\/3 Americas/);
        expect(document.activeElement).toBe(reader(root));
    });

    it('ADR-0937: a name of the Trail gone back to by key hands the keyboard to the plots, on the bar it came back from; by a pointer it reads nothing', () => {
        const { root, hand } = opening();
        hand({ opened: ['Americas', 'Rates'], definition: levelOf(['Americas', 'Rates']) });
        const name = q(root, '.ex-chart-trail [data-ex-depth="1"]', HTMLElement);
        name.focus();
        name.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
        expect(document.activeElement).toBe(reader(root));
        expect(saysOf(root)).toMatch(/^1\/2 Rates/);
        const all = q(root, '.ex-chart-trail [data-ex-depth="0"]', HTMLElement);
        all.focus();
        // Drawn again under it, a name that still stands keeps it.
        hand({ title: 'P&L' });
        expect(document.activeElement).toBe(q(root, '.ex-chart-trail [data-ex-depth="0"]'));
        q(root, '.ex-chart-trail [data-ex-depth="0"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        expect(trailOf(root)).toBe('All');
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0937: two clicks of one double click go in once, whether the page answered between them or not (spine rule 6)', () => {
        for (const atOnce of [true, false]) {
            const { root, raised } = opening({}, atOnce);
            mouse(root, barAt(0, 3));
            mouse(root, 0.2, 2);
            expect(raised).toEqual(['click 0', 'opened Americas']);
            // The next click is one of its own.
            mouse(root, barAt(0, atOnce ? 2 : 3));
            expect(raised.at(-1)).toBe(atOnce ? 'opened Americas/Rates' : 'opened Americas');
        }
    });

    it('ADR-0937: until the page answers, the chart draws what it was handed, and the Trail names that', () => {
        const { root, answer } = opening({}, false);
        mouse(root, barAt(0, 3));
        expect(trailOf(root)).toBe('All');
        answer();
        expect(trailOf(root)).toBe('[All] Americas');
    });

    it('ADR-0937: going in returns the range to the whole and lets the selection go, each told first, and a hidden series stays hidden', () => {
        const raisedSelections: string[] = [];
        const { root, raised, hand } = opening({ range: { from: 0, to: 1 } });
        hand({ hiddenSeries: ['x'], selected: [{ seriesId: 'pnl', position: 0 }], onSelectionChanged: selected => { raisedSelections.push(`${String(selected.length)} after ${raised.join(', ')}`); } });
        mouse(root, barAt(0, 2));
        expect(raised).toEqual(['click 0', 'range null', 'opened Americas']);
        expect(raisedSelections).toEqual(['0 after click 0, range null']);
        raised.splice(0);
        reader(root).focus();
        strike(root, 'Backspace');
        expect(raised, 'nothing to return, nothing told').toEqual(['opened ']);
    });

    it('ADR-0937: on a selectable chart a click goes in where there is somewhere to go and selects where not; Ctrl, Shift and Select points select on either', () => {
        const chosen: number[][] = [];
        const { root, raised, hand } = opening();
        hand({ onSelectionChanged: selected => { chosen.push(selected.map(p => p.position)); } });
        mouse(root, barAt(2, 3));
        mouse(root, barAt(0, 3), 1, { ctrlKey: true });
        expect(chosen).toEqual([[2], [0, 2]]);
        mouse(root, barAt(0, 3), 1, { shiftKey: true });
        expect(chosen.at(-1)).toEqual([0]);
        reader(root).focus();
        strike(root, 'Enter', { ctrlKey: true });
        expect(chosen.at(-1)).toEqual([]);
        click(q(root, '.ex-chart-select'));
        pointer('pointermove', at(root, barAt(0, 3)));
        expect(hintOf(root), 'where a click selects, nothing says it opens').toBeNull();
        mouse(root, barAt(0, 3));
        expect(chosen.at(-1)).toEqual([0]);
        expect(raised.filter(r => r.startsWith('opened'))).toEqual([]);
        click(q(root, '.ex-chart-select'));
        mouse(root, barAt(0, 3));
        expect(raised.at(-1)).toBe('opened Americas');
        expect(chosen.at(-1)).toEqual([]);
    });

    it('ADR-0937: a click whose hearer drew other data goes nowhere: what was clicked is no longer shown (spine rule 6)', () => {
        const opened: (readonly string[])[] = [];
        const { root, hand } = opening();
        hand({ onOpenedChanged: names => { opened.push(names); }, onPointClick: () => { hand({ definition: levelOf(['EMEA']) }); } });
        mouse(root, barAt(0, 3));
        expect(opened).toEqual([]);
    });

    it('ADR-0937: what is read away from the Trail says where it was taken: the summary, the table, the plots\' name and a file\'s', async () => {
        const { root, hand } = opening();
        hand({ opened: ['Americas', 'Rates'], definition: levelOf(['Americas', 'Rates']) });
        expect(q(root, '.ex-chart-svg > title').textContent).toMatch(/^P&L by region: Americas › Rates\. /);
        expect(reader(root).getAttribute('aria-label')).toBe('P&L by region: Americas › Rates: values, read with the arrow keys');
        click(q(root, '.ex-chart-table-toggle'));
        expect(q(root, 'caption').textContent).toBe('P&L by region: Americas › Rates');
        const blobs: Blob[] = [];
        const names: string[] = [];
        vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { if (blob instanceof Blob) { blobs.push(blob); } return 'blob:x'; });
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function save(this: HTMLAnchorElement) { names.push(this.download); });
        click(q(root, '.ex-chart-download-svg'));
        await Promise.resolve();
        vi.restoreAllMocks();
        expect(names).toEqual(['P&L by region - Americas - Rates.svg']);
        expect(await last(blobs).text()).toContain('>Opened: Americas › Rates</text>');
    });

    it('ADR-0930: a mouse pressed where it rested, after a key read elsewhere, names the point it is over', () => {
        const { root, raised } = opening();
        mouse(root, barAt(2, 3));
        reader(root).focus();
        strike(root, 'Home');
        mouse(root, barAt(2, 3));
        expect(raised).toEqual(['click 2', 'click 2']);
    });

    it('ADR-0937: untyped options are refused by name', () => {
        const root = document.createElement('div');
        // @ts-expect-error -- an untyped caller's hearer that is not a function
        expect(() => createChart(root, { definition: levelOf([]), onOpenedChanged: 'no' })).toThrow(TypeError);
        // @ts-expect-error -- a name that is no text
        expect(() => createChart(root, { definition: levelOf([]), opened: [1] })).toThrow(TypeError);
    });

    it('ADR-0945: what an axis leaves out is one band over the series and over what is chosen of them, and is gone with the series that asked for it', () => {
        const far = new ChartDefinition({
            axis: { values: 'labels', labels: ['a', 'b', 'c'] }, axisBreaks: [{}],
            series: [{ id: 'low', name: 'Low', kind: 'amount', points: points([20, 40, 30]) }, { id: 'high', name: 'High', kind: 'amount', points: points([25, 35, 9000]) }],
        });
        const { root } = mount({ definition: far, selected: [{ seriesId: 'high', position: 2 }] });
        const bands = [...root.querySelectorAll('.ex-chart-left-out')];
        // One over the series, and one over the chosen bar, which is drawn above the series' own band.
        expect(bands).toHaveLength(2);
        const drawn = [...root.querySelectorAll('.ex-chart-series')].filter(series => !bands.some(band => isBefore(series, band)));
        expect(drawn).toEqual([]);
        expect(bands.some(band => isBefore(q(root, '.ex-chart-selected', SVGElement), band))).toBe(true);
        expect(q(root, '.ex-chart-notes').textContent).toContain('leaves out 60 to 8980');
        click(q(root, '.ex-chart-legend-entry[data-series="high"]'));
        expect(root.querySelector('.ex-chart-left-out')).toBeNull();
    });

    it('ADR-0945: a rectangle over a break is read in the data\'s values on both sides of it, and one that ends inside it ends at its edge', () => {
        const ranges: (ChartRange | null)[] = [];
        const { root } = mount({ onRangeChanged: r => { ranges.push(r); }, definition: new ChartDefinition({
            axis: { values: 'numbers' }, axisBreaks: [{ from: 60, to: 8980 }],
            series: [{ id: 'n', name: 'N', kind: 'observation', points: [{ x: 0, y: 20 }, { x: 5, y: 40 }, { x: 10, y: 9000 }] }],
        }) });
        const rectangle = (down: number): ChartRange => {
            pointer('pointermove', at(root, 0, 0));
            pointer('pointerdown', at(root, 0, 0));
            pointer('pointermove', at(root, 1, down));
            pointer('pointerup', at(root, 1, down));
            const range = ranges.at(-1);
            if (range === undefined || range === null) {
                throw new Error('No range was raised.');
            }
            return range;
        };
        // The middle of the band, as a share of the plot's height.
        const drawn = String(q(root, '.ex-chart-left-out').getAttribute('d')).slice(1, -1).split('L').map(point => Number(point.split(',')[1]));
        const plot = hit(root).style;
        const inside = ((Math.min(...drawn) + Math.max(...drawn)) / 2 - parseFloat(plot.top)) / parseFloat(plot.height);
        expect(inside).toBeGreaterThan(0.2);
        expect(inside).toBeLessThan(0.8);
        expect(rectangle(inside).yFrom).toBe(8980);
    });
});
