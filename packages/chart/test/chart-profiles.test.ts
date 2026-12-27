// @vitest-environment happy-dom
// ADR-0949: rows read on several columns. Where a line and a dot are found, which rows a box holds, and in a DOM emulation what a drag leaves of the rows chosen,
// how the row read stands out and what the chart says of it. How it is laid out, and what the files say, is the shared cases' (tests/cases/chart/profiles.json).
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import type { ChartProfile, PointColour, ProfileShape } from '../src/model';
import { defined, elementAt } from '../src/must';
import { isInBox, lineAt } from '../src/profiles';
import { buildScene } from '../src/whole-scene';
import { carriedRows, type SelectedPoint } from '../src/selected-points';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

// Every scale runs from 0 to 10, and no two rows share a value on one but the last, which is alone.
const rows: readonly ChartProfile[] = [
    { name: 'A', row: 'a', values: [0, 10, 2] }, { name: 'B', row: 'b', values: [2, 8, 4] }, { name: 'C', row: 'c', values: [4, 6, 6] },
    { name: 'D', row: 'd', values: [6, 4, 8] }, { name: 'E', row: 'e', values: [8, 2, 10] }, { name: 'F', row: 'f', values: [10, 0, 0] },
];

const chartOf = (as: ProfileShape = 'lines', more: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Delta', 'Vega', 'Days'] },
    series: [{ id: 'r', name: 'Rates', kind: 'profile', profiles: rows }],
    profiles: { as },
    ...more,
});

const byPlace = (count: number): PointColour => ({ title: 'P&L', values: Array.from({ length: count }, (_, i) => (i === 0 ? null : i)) });

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, options));
    return root;
}

const q = (root: ParentNode, selector: string): Element => defined(root.querySelector(selector) ?? undefined, selector); // oxlint-disable-line ex-grid/no-stand-in-default -- what is not there is refused by name

interface Place { readonly x: number; readonly y: number; readonly panel?: number }

// Where a value of a column stands: the scales are read off the drawing, each from its foot at 0 to its top at 10.
function onScale(root: HTMLElement): (column: number, value: number) => Place {
    const scales = [...String(q(root, '.ex-chart-row-scales').getAttribute('d')).matchAll(/M([\d.]+),([\d.]+)V([\d.]+)/g)].map(m => m.slice(1).map(Number));
    return (column, value) => {
        const [x, foot, top] = elementAt(scales, column);
        return { x: Number(x), y: Number(foot) + (Number(top) - Number(foot)) * value / 10 };
    };
}

function pointer(root: HTMLElement, type: string, { x, y, panel = 0 }: Place, init: PointerEventInit = {}): void {
    const layer = q(root, `.ex-chart-hit[data-ex-panel="${String(panel)}"]`);
    if (!(layer instanceof HTMLElement)) {
        throw new Error('A hit layer is an element of the page.');
    }
    const told = { button: 0, bubbles: true, pointerId: 1, offsetX: x - parseFloat(layer.style.left), offsetY: y - parseFloat(layer.style.top), ...init };
    layer.dispatchEvent(new PointerEvent(type, told));
}

function drag(root: HTMLElement, from: Place, to: Place, init: PointerEventInit = {}): void {
    pointer(root, 'pointerdown', from, init);
    pointer(root, 'pointermove', to, init);
    pointer(root, 'pointerup', to, init);
}

// A chart whose page holds what is chosen, as a page that hears it does.
function selectable(definition: ChartDefinition, selected: readonly SelectedPoint[] = []): { readonly root: HTMLElement; readonly told: string[][] } {
    const told: string[][] = [];
    return { root: mount({ definition, selected, onSelectionChanged: points => { told.push(points.map(p => String(p.row))); } }), told };
}

const linesDrawn = (root: ParentNode, selector: string): number => [...root.querySelectorAll(`${selector} .ex-chart-row-lines`)].reduce((sum, p) => sum + String(p.getAttribute('d')).split('M').length - 1, 0);

describe('where a row stands', () => {
    const xs = [0, 100, 200];

    it('ADR-0949: a box over scales holds a row whose value on every one it covers is in it, and one between two the lines that pass through', () => {
        const heights = [10, 90, null];
        const box = (left: number, right: number, top: number, foot: number): boolean => isInBox(xs, heights, { left, right, top, foot });
        expect([box(-5, 5, 0, 20), box(-5, 5, 20, 40), box(-5, 105, 0, 100), box(-5, 105, 0, 80)]).toEqual([true, false, true, false]);
        // It is at 50 half-way, and at no height on the third scale nor on the way to it.
        expect([box(45, 55, 40, 60), box(45, 55, 0, 30), box(195, 205, 0, 100), box(140, 160, 0, 100)]).toEqual([true, false, false, false]);
    });

    it('ADR-0949: the line nearest a pixel is found between the two scales it is between, and a value with none beside it at its own place', () => {
        const scene = buildScene(chartOf('lines', { series: [{ id: 'r', name: 'Rates', kind: 'profile', profiles: [...rows, { name: 'G', values: [null, 5, null] }] }] }), { width: 600, height: 300 });
        const placed = defined(scene.profiles ?? undefined, 'the profiles'); // oxlint-disable-line ex-grid/no-stand-in-default -- a chart of Profiles has them
        const [a, b] = [elementAt(placed.placed, 0), elementAt(placed.placed, 1)];
        const y = (value: number): number => a.start + (a.end - a.start) * value / 10;
        const middle = (a.at + b.at) / 2;
        // Every line but the last crosses the middle at 5; a quarter of the way B is at 3.5.
        expect(lineAt(placed, a.at + (b.at - a.at) / 4, y(3.5) + 1, 8)).toBe(1);
        expect(lineAt(placed, b.at + 2, y(5), 8)).toBe(6);
        expect(lineAt(placed, middle, y(9), 8)).toBe(-1);
    });

    it('ADR-0949, ADR-0935: a selection stays on its rows as another definition comes: those of a Row Key, and those known by their place while the same row is there', () => {
        const keyless = (...values: number[][]): ChartDefinition => chartOf('lines', { series: [{ id: 'r', name: 'Rates', kind: 'profile', profiles: values.map(v => ({ values: v })) }] });
        const [first, second]: readonly SelectedPoint[] = [{ seriesId: 'r', position: 0 }, { seriesId: 'r', position: 1 }];
        if (first === undefined || second === undefined) {
            throw new Error('Two points.');
        }
        expect(carriedRows(keyless([1, 2, 3], [4, 5, 6]), keyless([1, 2, 3], [4, 5, 7]), [first, second])).toEqual([first]);
        expect(carriedRows(keyless([1, 2, 3]), chartOf(), [{ seriesId: 'r', position: 0, row: 'c' }])).toEqual([{ seriesId: 'r', position: 0, row: 'c' }]);
    });
});

describe('a chart of Profiles', () => {
    it('ADR-0949, CH-3: a series is one path however many its rows, and one a band where a column colours them', () => {
        const nodesOf = (count: number, colourBy?: (count: number) => PointColour): number => {
            const profiles = Array.from({ length: count }, (_, i) => ({ values: [i % 7, (i * 3) % 11, (i * 5) % 13] }));
            const root = mount({ definition: chartOf('lines', { series: [{ id: 'r', name: 'R', kind: 'profile', profiles, ...(colourBy === undefined ? {} : { colourBy: colourBy(count) }) }] }) });
            return q(root, 'g.ex-chart-series').querySelectorAll('*').length;
        };
        expect([nodesOf(10), nodesOf(2000)]).toEqual([1, 1]);
        expect(nodesOf(2000, byPlace)).toBe(10);
        expect(q(document, '.ex-chart-by-colour path').getAttribute('stroke')).toContain('--_ex-chart-muted');
    });

    it('ADR-0949: the row nearest the pointer is drawn over the others with a dot on every scale, and its value on each is said', () => {
        const root = mount({ definition: chartOf('lines', { profiles: { columns: [{ formatCode: '0.0' }, {}, {}] } }) });
        const at = onScale(root);
        pointer(root, 'pointermove', at(2, 8));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('D');
        expect([...tooltip.querySelectorAll('.ex-chart-tooltip-column')].map(c => [...c.children].map(own => own.textContent))).toEqual([['Delta', '6.0'], ['Vega', '4'], ['Days', '8']]);
        const run = q(root, '.ex-chart-guide .ex-chart-row-over:not(.ex-chart-row-over-halo)');
        expect(String(run.getAttribute('d')).match(/[ML]/g)).toEqual(['M', 'L', 'L']);
        expect(q(root, '.ex-chart-guide .ex-chart-row-over-dots:not(.ex-chart-row-over-halo)').getAttribute('d')).toMatch(/^(M[\d.]+,[\d.]+h0){3}$/);
        pointer(root, 'pointermove', { x: at(0, 0).x + 10, y: at(0, 9.9).y });
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
        // Over nothing, nothing is read.
        pointer(root, 'pointermove', { x: (at(0, 0).x + at(1, 0).x) / 2, y: at(0, 9.5).y });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0949: in a matrix the row read is ringed in every plot, and the columns of its own plot stand out', () => {
        const root = mount({ definition: chartOf('matrix'), height: 480 });
        expect(root.querySelectorAll('.ex-chart-hit')).toHaveLength(6);
        // One series is drawn once, with a dot for each of its rows in each of the plots.
        expect(root.querySelectorAll('g.ex-chart-series')).toHaveLength(1);
        expect(String(q(root, 'g.ex-chart-series .ex-chart-markers').getAttribute('d')).split('M')).toHaveLength(37);
        const layer = q(root, '.ex-chart-hit[data-ex-panel="1"]');
        if (!(layer instanceof HTMLElement)) {
            throw new Error('A hit layer is an element of the page.');
        }
        const [left, top, width, height] = [layer.style.left, layer.style.top, layer.style.width, layer.style.height].map(parseFloat).map(v => elementAt([v], 0));
        // The second plot has Delta up and Days across: C is at 6 across and 4 up.
        pointer(root, 'pointermove', { x: Number(left) + Number(width) * 0.6, y: Number(top) + Number(height) * 0.6, panel: 1 });
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('C');
        expect([...root.querySelectorAll('.ex-chart-tooltip-column.ex-chart-tooltip-current')].map(c => c.textContent)).toEqual(['Delta4', 'Days6']);
        expect(String(q(root, '.ex-chart-row-ring').getAttribute('d')).split('M')).toHaveLength(7);
    });

    it('ADR-0949: a drag down a scale chooses the rows there, and one down another leaves those of them that are there too', () => {
        const { root, told } = selectable(chartOf());
        const at = onScale(root);
        drag(root, at(0, 9), at(0, 1));
        expect(told).toEqual([['b', 'c', 'd', 'e']]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        expect(linesDrawn(root, '.ex-chart-selected')).toBe(4);
        drag(root, at(1, 9), at(1, 5));
        expect(told.at(-1)).toEqual(['b', 'c']);
        // None of those is up there, and a selection of none would be drawn as no selection: every row again.
        drag(root, at(2, 7), at(2, 10));
        expect(told).toHaveLength(2);
        expect(linesDrawn(root, '.ex-chart-selected')).toBe(2);
        // With Shift anew, and with Ctrl or Cmd as well as those chosen.
        drag(root, at(2, 7), at(2, 10), { shiftKey: true });
        expect(told.at(-1)).toEqual(['d', 'e']);
        drag(root, at(0, 9), at(0, 10), { ctrlKey: true });
        expect(told.at(-1)).toEqual(['d', 'e', 'f']);
    });

    it('ADR-0949: a drag begins over the text beside the first scale as it does beside another, and takes the rows from there', () => {
        const { root, told } = selectable(chartOf());
        const at = onScale(root);
        // A browser would select the text of a tick that lies under no layer.
        expect(q(root, '.ex-chart-hit').getAttribute('data-ex-x')).toBe('0');
        drag(root, { ...at(0, 9), x: 2 }, at(0, 1));
        expect(told).toEqual([['b', 'c', 'd', 'e']]);
    });

    it('ADR-0949: a press that draws no box is a click, which chooses its row, and one on nothing lets every row go', () => {
        const clicks: ChartPointClick[] = [];
        const { root, told } = (() => {
            const heard: string[][] = [];
            return { told: heard, root: mount({ definition: chartOf(), selected: [], onSelectionChanged: p => { heard.push(p.map(s => String(s.row))); }, onPointClick: c => { clicks.push(c); } }) };
        })();
        const at = onScale(root);
        drag(root, at(2, 6), at(2, 6));
        expect(told).toEqual([['c']]);
        expect(clicks).toEqual([{ seriesId: 'r', position: 2, row: 'c' }]);
        drag(root, at(0, 9), at(0, 9));
        expect(told.at(-1)).toEqual([]);
    });

    it('ADR-0949: on a chart nobody hears a selection of a drag does nothing, and a click still says its row', () => {
        const [ranges, clicks]: [unknown[], ChartPointClick[]] = [[], []];
        const root = mount({ definition: chartOf(), onRangeChanged: r => { ranges.push(r); }, onPointClick: c => { clicks.push(c); } });
        const at = onScale(root);
        pointer(root, 'pointerdown', at(0, 9));
        pointer(root, 'pointermove', at(1, 1));
        expect(root.querySelector('.ex-chart-band')).toBeNull();
        pointer(root, 'pointerup', at(1, 1));
        expect(ranges).toEqual([]);
        drag(root, at(1, 8), at(1, 8));
        expect(clicks).toEqual([{ seriesId: 'r', position: 1, row: 'b' }]);
        // There is no range of the columns to ask for, nor to go back from.
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).toEqual(['View as table', 'CSV', 'SVG', 'PNG']);
    });

    it('ADR-0949, ADR-0935: a finger draws a box while Select points is on, which narrows as well, and scrolls the page while it is off', () => {
        const { root, told } = selectable(chartOf(), [{ seriesId: 'r', position: 1, row: 'b' }, { seriesId: 'r', position: 4, row: 'e' }]);
        const at = onScale(root);
        drag(root, at(1, 9), at(1, 5), { pointerType: 'touch', isPrimary: true });
        expect(told).toEqual([]);
        const select = defined([...root.querySelectorAll('button')].find(b => b.textContent === 'Select points'), 'Select points');
        select.click();
        drag(root, at(1, 9), at(1, 5), { pointerType: 'touch', isPrimary: true });
        expect(told).toEqual([['b']]);
    });

    it('ADR-0949, ADR-0930: the keys go from row to row in the order of the first scale and say each of its values', () => {
        const root = mount({ definition: chartOf('lines', { series: [{ id: 'r', name: 'Rates', kind: 'profile', profiles: [rows[3], rows[0], { name: 'G', values: [3, null, 1] }].map((r, i) => defined(r, String(i))) }] }) });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string | null => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return reader.getAttribute('aria-valuetext');
        };
        expect([says('Home'), says('ArrowRight'), says('ArrowRight'), says('ArrowRight')]).toEqual([
            'D: Rates; Delta 6; Vega 4; Days 8', 'G: Rates; Delta 3; Vega missing; Days 1', 'A: Rates; Delta 0; Vega 10; Days 2', 'A: Rates; Delta 0; Vega 10; Days 2',
        ]);
    });
});
