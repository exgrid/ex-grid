// @vitest-environment happy-dom
// ADR-0950: the parts of a whole. Whether an area says its value whatever the tree, and in a DOM emulation what the pointer, a click and the keys do on a
// treemap and a sunburst. How they are laid out, and what the files say, is the shared cases' (tests/cases/chart/parts.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPart, PartShape } from '../src/model';
import { defined, elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { middleOfPart, type PlacedPart, type PlacedParts } from '../src/placed-parts';
import { buildScene } from '../src/whole-scene';
import type { SelectedPoint } from '../src/selected-points';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const rates: readonly ChartPart[] = [
    { path: ['Swaps', 'USD 10Y'], value: 400, row: 'a' }, { path: ['Swaps', 'EUR 5Y'], value: 200, row: 'b' }, { path: ['Bonds', 'Bund'], value: 300, row: 'c' },
];
const credit: readonly ChartPart[] = [{ path: ['CDS', 'iTraxx'], value: 250, row: 'd' }, { path: ['CDS', 'CDX'], value: 50, row: 'e' }];

const chartOf = (as: PartShape = 'treemap', more: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Desk', 'Product', 'Trade'] },
    series: [{ id: 'r', name: 'Rates', kind: 'part', parts: rates }, { id: 'c', name: 'Credit', kind: 'part', parts: credit }],
    parts: { as, title: 'Exposure' },
    ...more,
});

const size = { width: 600, height: 400 };

// Laid out as the element lays it out, at its default density.
function partsOf(definition: ChartDefinition): PlacedParts {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        ...size, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).parts, 'the parts');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

// Where the middle of a part or a branch stands: it is found by its names, its series' the first.
function middle(definition: ChartDefinition, ...names: readonly string[]): { readonly x: number; readonly y: number } {
    const placed = partsOf(definition);
    const [first, ...path] = names;
    const id = defined(definition.series.find(s => s.name === first), String(first)).id;
    return middleOfPart(placed, defined(placed.nodes.find(n => n.seriesId === id && n.path.length === names.length && path.every((name, i) => n.path.at(i - path.length) === name)), names.join(' › ')));
}

// On the strip of a branch, which is over the parts in it.
function strip(definition: ChartDefinition, name: string): { readonly x: number; readonly y: number } {
    const { x, y, width, height } = present(defined(partsOf(definition).nodes.find(n => n.path.at(-1) === name), name).strip, `the strip of ${name}`);
    return { x: x + width / 2, y: y + height / 2 };
}

function pointer(root: HTMLElement, type: string, { x, y }: { readonly x: number; readonly y: number }, init: PointerEventInit = {}): void {
    const layer = q(root, '.ex-chart-hit');
    if (!(layer instanceof HTMLElement)) {
        throw new Error('A hit layer is an element of the page.');
    }
    const told = { button: 0, bubbles: true, pointerId: 1, offsetX: x - parseFloat(layer.style.left), offsetY: y - parseFloat(layer.style.top), ...init };
    layer.dispatchEvent(new PointerEvent(type, told));
}

function click(root: HTMLElement, at: { readonly x: number; readonly y: number }, init: PointerEventInit = {}): void {
    pointer(root, 'pointerdown', at, init);
    pointer(root, 'pointerup', at, init);
}

// A chart whose page holds what is chosen, as a page that hears it does.
function selectable(definition: ChartDefinition, selected: readonly SelectedPoint[] = []): { readonly root: HTMLElement; readonly told: string[][]; readonly clicks: ChartPointClick[] } {
    const told: string[][] = [];
    const clicks: ChartPointClick[] = [];
    return {
        told, clicks,
        root: mount({ definition, selected, onSelectionChanged: points => { told.push(points.map(p => String(p.row))); }, onPointClick: c => { clicks.push(c); } }),
    };
}

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

const areaOf = ({ box }: PlacedPart): number => {
    const { width, height } = present(box, 'the box');
    return width * height;
};

describe('an area says its value', () => {
    it('ADR-0950: whatever the branches a part is in, its area is its value on one scale, to the pixel its edges are drawn on', () => {
        for (let seed = 1; seed <= 40; seed++) {
            const next = numbers(seed);
            const branch = (count: number): ChartPart[] => Array.from({ length: count }, (_, i) => ({ path: [`B${String(Math.floor(next() * 3))}`, `P${String(i)}`], value: 1 + Math.floor(next() * 99) }));
            const series = Array.from({ length: 2 + (seed % 4) }, (_, i) => ({ id: String(i), name: `S${String(i)}`, kind: 'part' as const, parts: branch(2 + Math.floor(next() * 5)) }));
            const drawn = partsOf(chartOf('treemap', { series })).nodes.filter(n => n.point !== null);
            const scale = drawn.reduce((sum, n) => sum + areaOf(n), 0) / drawn.reduce((sum, n) => sum + n.size, 0);
            for (const node of drawn) {
                const { width, height } = present(node.box, 'the box');
                expect(Math.abs(areaOf(node) - node.size * scale), `seed ${String(seed)}, ${node.path.join(' › ')} of ${String(width)} by ${String(height)}`).toBeLessThanOrEqual((width + height) * 1.5 + 2);
            }
        }
    });

    it('ADR-0950: no two parts cover one pixel, and every one is inside the branch it is in', () => {
        const { nodes } = partsOf(chartOf());
        const boxes = nodes.filter(n => n.point !== null).map(n => present(n.box, 'the box'));
        for (const [i, a] of boxes.entries()) {
            for (const b of boxes.slice(i + 1)) {
                expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
            }
        }
        for (const branch of nodes.filter(n => n.point === null)) {
            const own = present(branch.box, 'the box');
            for (const { box } of nodes.filter(n => n.seriesId === branch.seriesId && n.path.length > branch.path.length && branch.path.every((name, i) => name === n.path[i]))) {
                const { x, y, width, height } = present(box, 'the box');
                expect([x >= own.x, y >= own.y, x + width <= own.x + own.width, y + height <= own.y + own.height]).toEqual([true, true, true, true]);
            }
        }
    });
});

describe('a chart of Parts', () => {
    it('ADR-0950: the part under the pointer is read with its share of each branch it is in, and stands out in an outline', () => {
        const definition = chartOf();
        const root = mount({ definition });
        pointer(root, 'pointermove', middle(definition, 'Rates', 'Swaps', 'EUR 5Y'));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Rates › Swaps › EUR 5Y');
        expect(tooltip.textContent).toContain('16.7% of the whole');
        expect([...tooltip.querySelectorAll('.ex-chart-tooltip-column')].map(c => [...c.children].map(own => own.textContent))).toEqual([['Share of Swaps (600)', '33.3%'], ['Share of Rates (900)', '22.2%']]);
        expect(root.querySelectorAll('.ex-chart-cell-over')).toHaveLength(2);
        // On the strip of a branch the branch is read, and off the drawing nothing.
        pointer(root, 'pointermove', strip(definition, 'Swaps'));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Rates › Swaps');
        pointer(root, 'pointermove', { x: 1, y: 1 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0950: in a sunburst a part is found by its ring and its angle, and the hole is none of them', () => {
        const definition = chartOf('sunburst');
        const root = mount({ definition });
        for (const names of [['Credit'], ['Credit', 'CDS'], ['Rates', 'Bonds', 'Bund']]) {
            pointer(root, 'pointermove', middle(definition, ...names));
            expect(q(root, '.ex-chart-tooltip-position').textContent).toBe(names.join(' › '));
        }
        pointer(root, 'pointermove', present(partsOf(definition).centre, 'the centre'));
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0950, ADR-0930: pointing at a part pales no other, whose colours are its own', () => {
        const definition = chartOf();
        const root = mount({ definition });
        pointer(root, 'pointermove', middle(definition, 'Credit', 'CDS', 'CDX'));
        expect(root.querySelector('.ex-chart-paled')).toBeNull();
    });

    it('ADR-0950, ADR-0935: a click chooses a part and tells its row, and one on a branch chooses every part in it', () => {
        const definition = chartOf();
        const { root, told, clicks } = selectable(definition);
        click(root, middle(definition, 'Rates', 'Swaps', 'EUR 5Y'));
        expect(told).toEqual([['b']]);
        expect(clicks).toEqual([{ seriesId: 'r', position: 1, row: 'b' }]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, strip(definition, 'Swaps'));
        expect(told.at(-1)).toEqual(['a', 'b']);
        // A branch is no row, so no click is told of it.
        expect(clicks).toHaveLength(1);
        click(root, middle(definition, 'Credit', 'CDS', 'CDX'), { ctrlKey: true });
        expect(told.at(-1)).toEqual(['a', 'b', 'e']);
        click(root, { x: 1, y: 1 });
        expect(told.at(-1)).toEqual([]);
    });

    it('ADR-0950: a drag from one part to another chooses nothing and narrows nothing', () => {
        const definition = chartOf();
        const { root, told, clicks } = selectable(definition);
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', middle(definition, 'Rates', 'Swaps', 'USD 10Y'), init);
            pointer(root, 'pointermove', middle(definition, 'Credit', 'CDS', 'CDX'), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', middle(definition, 'Credit', 'CDS', 'CDX'), init);
        }
        expect([told, clicks]).toEqual([[], []]);
        // There is no range of an axis to ask for, nor to go back from.
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
    });

    it('ADR-0950, ADR-0930: Left and Right go from part to part as they are drawn, Up and Down to the first of the branch before or after', () => {
        const root = mount({ definition: chartOf() });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return elementAt(String(reader.getAttribute('aria-valuetext')).split(':'), 0);
        };
        expect(['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'End'].map(says)).toEqual([
            'Rates › Swaps › USD 10Y', 'Rates › Swaps › EUR 5Y', 'Rates › Bonds › Bund', 'Credit › CDS › iTraxx', 'Credit › CDS › iTraxx', 'Rates › Bonds › Bund', 'Rates › Swaps › USD 10Y', 'Credit › CDS › CDX',
        ]);
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0950: a click in the legend takes a series away, and what is left keeps its place', () => {
        const definition = chartOf();
        const root = mount({ definition });
        const boxes = (): number => root.querySelectorAll('g.ex-chart-series').length;
        const before = boxes();
        q(root, '.ex-chart-legend-entry[data-series="r"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect([before, boxes()]).toEqual([2, 1]);
        pointer(root, 'pointermove', middle(definition, 'Credit', 'CDS', 'CDX'));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Credit › CDS › CDX');
    });

    it('ADR-0950, CH-3: what is drawn does not grow with what cannot be seen', () => {
        const count = 4000;
        const parts = Array.from({ length: count }, (_, i) => ({ path: [`B${String(i % 20)}`, `P${String(i)}`], value: 1 + i % 7 }));
        const root = mount({ definition: chartOf('treemap', { series: [{ id: 'r', name: 'Rates', kind: 'part', parts }] }) });
        const drawn = q(root, 'g.ex-chart-series').querySelectorAll('*').length;
        expect(drawn).toBeLessThan(60);
    });
});
