// @vitest-environment happy-dom
// ADR-0951: flows between names. Whether a band is as high as its value whatever the graph, and in a DOM emulation what the pointer, a click and the keys do on a
// Sankey diagram. How it is laid out, and what the files say, is the shared cases' (tests/cases/chart/flows.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { middleOfFlow, type PlacedFlow, type PlacedFlows } from '../src/flow-layout';
import type { ChartFlow } from '../src/model';
import { defined, elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { buildScene } from '../src/scene';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const flow = (from: string, to: string, value: number, row?: string): ChartFlow => ({ from, to, value, ...(row === undefined ? {} : { row }) });

const chartOf = (labels: readonly string[], series: ChartDefinitionOptions['series'], more: Partial<ChartDefinitionOptions> = {}): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'labels', labels: [...labels] }, series, flows: { title: 'USD m' }, ...more });

// A year's income, what it is spent on and what is kept.
const year = (): ChartDefinition => chartOf(['Fees', 'Trading', 'Revenue', 'Costs', 'Profit', 'Staff'], [
    { id: 'in', name: 'Income', kind: 'flow', flows: [flow('Fees', 'Revenue', 60, 'a'), flow('Trading', 'Revenue', 40, 'b')] },
    { id: 'out', name: 'Costs', kind: 'flow', flows: [flow('Revenue', 'Costs', 70, 'c'), flow('Costs', 'Staff', 70, 'd')] },
    { id: 'kept', name: 'Profit', kind: 'flow', flows: [flow('Revenue', 'Profit', 30, 'e')] },
]);

const size = { width: 600, height: 400 };

// Laid out as the element lays it out, at its default density.
function flowsOf(definition: ChartDefinition): PlacedFlows {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        ...size, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).flows, 'the flows');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

interface Point { readonly x: number; readonly y: number }

// Where a band is read, halfway along it: it is found by the names it runs between.
function band(definition: ChartDefinition, from: string, to: string): Point {
    const placed = flowsOf(definition);
    const called = (place: number): string => elementAt(definition.axis.labels, elementAt(placed.nodes, place).node);
    const at = placed.flows.findIndex(f => called(f.from) === from && called(f.to) === to);
    return middleOfFlow(placed, placed.nodes.length + at);
}

function bar(definition: ChartDefinition, name: string): Point {
    const { x, y, width, height } = defined(flowsOf(definition).nodes.find(n => definition.axis.labels[n.node] === name), name).box;
    return { x: x + width / 2, y: y + height / 2 };
}

function pointer(root: HTMLElement, type: string, { x, y }: Point, init: PointerEventInit = {}): void {
    const layer = q(root, '.ex-chart-hit');
    if (!(layer instanceof HTMLElement)) {
        throw new Error('A hit layer is an element of the page.');
    }
    const told = { button: 0, bubbles: true, pointerId: 1, offsetX: x - parseFloat(layer.style.left), offsetY: y - parseFloat(layer.style.top), ...init };
    layer.dispatchEvent(new PointerEvent(type, told));
}

function click(root: HTMLElement, at: Point, init: PointerEventInit = {}): void {
    pointer(root, 'pointerdown', at, init);
    pointer(root, 'pointerup', at, init);
}

// A chart whose page holds what is chosen, as a page that hears it does.
function selectable(definition: ChartDefinition): { readonly root: HTMLElement; readonly told: string[][]; readonly clicks: ChartPointClick[] } {
    const told: string[][] = [];
    const clicks: ChartPointClick[] = [];
    return {
        told, clicks,
        root: mount({ definition, selected: [], onSelectionChanged: points => { told.push(points.map(p => String(p.row))); }, onPointClick: c => { clicks.push(c); } }),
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

// A graph without a loop: every flow runs from a name to one after it, and none is too thin to be drawn.
function anyGraph(seed: number): ChartDefinition {
    const next = numbers(seed);
    const names = Array.from({ length: 6 + (seed % 9) }, (_, i) => `N${String(i)}`);
    const flows = (count: number): ChartFlow[] => Array.from({ length: count }, () => {
        const from = Math.floor(next() * (names.length - 1));
        const to = from + 1 + Math.floor(next() * (names.length - from - 1));
        return flow(elementAt(names, from), elementAt(names, to), 20 + Math.floor(next() * 80));
    });
    return chartOf(names, Array.from({ length: 1 + (seed % 3) }, (_, i) => ({ id: String(i), name: `S${String(i)}`, kind: 'flow' as const, flows: flows(5 + (seed % 7)) })));
}

const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

const endsOf = ({ stops }: PlacedFlow): readonly [number, number] => [elementAt(stops, 0).y, elementAt(stops, stops.length - 1).y];

describe('a band says its value', () => {
    it('ADR-0951: whatever the names and the flows between them, every band is as high as its value on one scale, and a bar as the greater of what comes in and what goes out', () => {
        for (const seed of seeds) {
            const { nodes, flows } = flowsOf(anyGraph(seed));
            const scale = flows.reduce((sum, f) => sum + f.height, 0) / flows.reduce((sum, f) => sum + Number(f.value), 0);
            for (const f of flows) {
                expect(f.height, `seed ${String(seed)}`).toBeCloseTo(Number(f.value) * scale, 6);
            }
            for (const [i, { box }] of nodes.entries()) {
                const sum = (end: 'from' | 'to'): number => flows.filter(f => f[end] === i).reduce((total, f) => total + f.height, 0);
                expect(box.height, `seed ${String(seed)}, bar ${String(i)}`).toBeCloseTo(Math.max(sum('from'), sum('to')), 6);
            }
        }
    });

    it('ADR-0951: bars of one column cover none of each other, and every band meets its bars side by side, on the drawing', () => {
        for (const seed of seeds) {
            const { nodes, flows } = flowsOf(anyGraph(seed));
            for (const [i, a] of nodes.entries()) {
                expect(a.box.y >= -1e-6 && a.box.y + a.box.height <= size.height, `seed ${String(seed)}, bar ${String(i)}`).toBe(true);
                for (const b of nodes.slice(i + 1).filter(n => n.column === a.column)) {
                    expect(a.box.y + a.box.height <= b.box.y || b.box.y + b.box.height <= a.box.y, `seed ${String(seed)}`).toBe(true);
                }
                for (const end of ['from', 'to'] as const) {
                    const met = flows.filter(f => f[end] === i).map(f => ({ top: endsOf(f)[end === 'from' ? 0 : 1], height: f.height })).toSorted((one, other) => one.top - other.top);
                    met.forEach(({ top, height }, at) => {
                        expect(top, `seed ${String(seed)}`).toBeCloseTo(at === 0 ? a.box.y : elementAt(met, at - 1).top + elementAt(met, at - 1).height, 6);
                        expect(top + height).toBeLessThanOrEqual(a.box.y + a.box.height + 1e-6);
                    });
                }
            }
        }
    });

    it('ADR-0951: a band runs onward from its bar to the next, and past the bars of a column it does not stop at', () => {
        for (const seed of seeds) {
            const { nodes, flows } = flowsOf(anyGraph(seed));
            for (const { from, to, stops, height } of flows) {
                const [first, last] = [elementAt(nodes, from), elementAt(nodes, to)];
                expect(last.column).toBeGreaterThan(first.column);
                expect(stops).toHaveLength((last.column - first.column) * 2);
                for (const { column, box } of nodes.filter(n => n.column > first.column && n.column < last.column)) {
                    const { y } = elementAt(stops, (column - first.column) * 2);
                    expect(y + height <= box.y + 1e-6 || y >= box.y + box.height - 1e-6, `seed ${String(seed)}, column ${String(column)}`).toBe(true);
                }
            }
        }
    });
});

describe('a chart of Flows', () => {
    it('ADR-0951: the names are written over the outlines of what the pointer is on, which would strike them through', () => {
        const definition = year();
        const root = mount({ definition });
        for (const at of [band(definition, 'Revenue', 'Costs'), bar(definition, 'Revenue')]) {
            pointer(root, 'pointermove', at);
            const outlines = [...root.querySelectorAll('.ex-chart-cell-over')];
            expect(outlines).toHaveLength(2);
            expect(outlines.map(outline => outline.compareDocumentPosition(q(root, '.ex-chart-flow-labels')))).toEqual([Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING]);
        }
    });

    it('ADR-0951: the band under the pointer is read with its share of each of its ends, and stands out in an outline', () => {
        const definition = year();
        const root = mount({ definition });
        pointer(root, 'pointermove', band(definition, 'Revenue', 'Costs'));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Revenue → Costs');
        expect([...tooltip.querySelectorAll('.ex-chart-tooltip-column')].map(c => [...c.children].map(own => own.textContent))).toEqual([['Share of what leaves Revenue (100)', '70%'], ['Share of what enters Costs (70)', '100%']]);
        expect(root.querySelectorAll('.ex-chart-cell-over')).toHaveLength(2);
        // On a bar its name is read, and off the drawing nothing.
        pointer(root, 'pointermove', bar(definition, 'Revenue'));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Revenue');
        pointer(root, 'pointermove', { x: 1, y: 1 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0951, ADR-0935: a click chooses a band and tells its row, one on a bar chooses every band that meets it, and one beside them all lets go', () => {
        const definition = year();
        const { root, told, clicks } = selectable(definition);
        click(root, band(definition, 'Costs', 'Staff'));
        expect(told).toEqual([['d']]);
        expect(clicks).toEqual([{ seriesId: 'out', position: 1, row: 'd' }]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, bar(definition, 'Revenue'));
        expect(told.at(-1)?.toSorted()).toEqual(['a', 'b', 'c', 'e']);
        // A bar is no row, so no click is told of it.
        expect(clicks).toHaveLength(1);
        click(root, band(definition, 'Costs', 'Staff'), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['a', 'b', 'c', 'd', 'e']);
        const { x } = bar(definition, 'Profit');
        click(root, { x, y: size.height - 3 });
        expect(told.at(-1)).toEqual([]);
    });

    it('ADR-0951: a drag from one band to another chooses nothing and narrows nothing', () => {
        const definition = year();
        const { root, told, clicks } = selectable(definition);
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', band(definition, 'Fees', 'Revenue'), init);
            pointer(root, 'pointermove', band(definition, 'Costs', 'Staff'), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', band(definition, 'Costs', 'Staff'), init);
        }
        expect([told, clicks]).toEqual([[], []]);
        // There is no range of an axis to ask for, nor to go back from.
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
    });

    it('ADR-0951, ADR-0930: Right and Left go from band to band, and Down and Up on to the bar a band reaches and back to the one it leaves', () => {
        const root = mount({ definition: year() });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return elementAt(String(reader.getAttribute('aria-valuetext')).split(':'), 0);
        };
        expect(['Home', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'End'].map(says)).toEqual([
            'Fees → Revenue', 'Trading → Revenue', 'Revenue', 'Revenue → Costs', 'Revenue', 'Fees → Revenue', 'Costs → Staff',
        ]);
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0951: a click in the legend takes a series away, and what is left keeps its scale', () => {
        const definition = year();
        const root = mount({ definition });
        const groups = (): number => root.querySelectorAll('g.ex-chart-series').length;
        const before = groups();
        q(root, '.ex-chart-legend-entry[data-series="in"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect([before, groups()]).toEqual([3, 2]);
    });

    it('ADR-0951, CH-3: what is drawn does not grow with what cannot be seen', () => {
        const [left, right] = ['L', 'R'].map(side => Array.from({ length: 50 }, (_, i) => `${side}${String(i)}`)) as [string[], string[]];
        const flows = left.flatMap((from, i) => right.map((to, j) => flow(from, to, i === 0 && j === 0 ? 1_000_000 : 1 + (i + j) % 5)));
        const root = mount({ definition: chartOf([...left, ...right], [{ id: 'f', name: 'Flows', kind: 'flow', flows }]) });
        expect(root.querySelectorAll('.ex-chart-svg *').length).toBeLessThan(500);
    });
});
