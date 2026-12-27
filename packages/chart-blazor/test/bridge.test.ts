// @vitest-environment happy-dom
// The bridge's own tests (ADR-0370 section 1): what crosses between .NET and ExChart's Script Core. What the chart
// draws and decides is the Script Core's, tested there; here, that a value .NET wrote another way is written by the
// text .NET sent and every other as the Script Core writes it, that a surface axis' writing reaches its ticks as C#
// writes them, that a click carries back the Row Key and the definition it was taken on, and that nothing crosses
// once the component has let go.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { takeAllParts } from '../../chart/test/taken-parts';
import { attachChart, attachSurface, type DotNetHandle, type WireChart, type WireChartOptions } from '../src/blazor-chart';
import { datePosition, interpolateNaturalCubicSpline, surfaceMesh } from '@ex-grid/chart';
import { surfaces } from '@ex-grid/chart-later';
import { ScriptFunctionError, type ScriptCalls, type WireScript } from '../src/scripts';
import {
    HeldTexts, readDefinition, readOutlines, readSurface, readUpdates, scriptsOf, wireNumber, type WireDefinition, type WireOutline, type WireSeries, type WireSurfaceGrid, type WireUpdate, type WireUpdates,
} from '../src/wire';

class FakeDotNet implements DotNetHandle {
    readonly heard: { readonly kind: unknown; readonly payload: unknown }[] = [];

    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown> {
        if (method !== 'Heard') throw new Error(`the bridge called ${method}`);
        this.heard.push({ kind: args[0], payload: args[1] });
        return Promise.resolve(null);
    }
}

function series(overrides: Partial<WireSeries> = {}): WireSeries {
    return {
        id: 'bonds', name: 'Bonds', kind: 'observation', step: 'following', held: null, axis: 'left', panel: '', stack: null, share: false, mirrored: false, formatCode: null, formatScript: null, keys: null, fromZero: null, interpolated: false,
        segments: [], forecasts: [], pointLabels: null, sampler: null, x: [0, 10, 5], y: [0, 10, 2], names: ['A', 'B', 'C'], rows: ['a', 7, true], parts: null, colourBy: null, sizeBy: null, details: [],
        edges: [], bars: null, distribution: null, spans: null, ends: null, profiles: null, tree: null, flows: null, nodes: null, tasks: null, target: null, mergeTo: null, inBoxes: null, interval: null, xInterval: null, thinned: [], texts: null,
        ...overrides,
    };
}

function definition(s: WireSeries = series()): WireDefinition {
    return {
        axis: { values: 'numbers', title: '', scale: null, labels: [], groups: [], named: [], daysPerYear: 365, packed: false, down: false, opens: [], periods: [], navigator: false, crosshair: false, grouped: false, binWidth: null, formatCode: null, formatScript: null },
        series: [s],
        referenceLines: [],
        axisBreaks: [],
        eventMarks: [],
        stackLabels: null,
        panelHeights: {},
        panelScales: {},
        yScale: null,
        round: null,
        heatMap: null,
        profiles: null,
        parts: null, flows: null, stages: null, nodes: null, tasks: null, gauge: null, polar: null, map: null,
        firstKeys: [],
        notes: [],
        whole: null,
    };
}

// A line under which its axis asks for a Navigator (ADR-0934).
function navigated(x: readonly number[], formatScript: WireScript | null = null): WireDefinition {
    const wire = definition(series({ kind: 'level', x: [...x], y: [...x], names: null, rows: null, formatScript }));
    return { ...wire, axis: { ...wire.axis, navigator: true } };
}

const options: WireChartOptions = {
    width: 800, height: 400, density: 'standard', title: null, description: null, legend: null, axisStyle: null, independentScales: null,
    colourSlots: 10, hiddenSeries: null, range: null, rangeHeard: 0, zoom: 'withCtrl', scale: null, yScale: null, selected: null, selectionHeard: 0, sketches: [], sketchesHeard: 0, opened: [], sync: null, followsSeries: true, followedSeries: null, marksUpdates: true, motion: null, fileName: null, sanitizeFormulas: false, hears: ['pointClick'], razorSlots: null,
};

// A line whose first value is `y` (ADR-0963).
const beginningAt = (y: number): WireDefinition => definition(series({ kind: 'level', x: [1, 2], y: [y, 6], names: null, rows: null }));

// A chart whose page hears its selection (ADR-0935).
const selecting = (change: Partial<WireChartOptions>): WireChart => ({ circuit: false, options: { ...options, hears: ['selectionChanged'], ...change } });

// A chart whose page hears its range (ADR-0933).
const ranging = (change: Partial<WireChartOptions>): WireChart => ({ circuit: false, options: { ...options, hears: ['rangeChanged'], ...change } });

// A chart whose page hears what is gone into (ADR-0937).
const opening = (opened: readonly string[]): WireChart => ({ circuit: false, options: { ...options, hears: ['openedChanged'], opened } });

// A bar a desk, all of one height.
function desksOf(labels: readonly string[]): WireDefinition {
    const wire = definition(series({ kind: 'amount', x: labels.map((_, i) => i), y: labels.map(() => 5), names: null, rows: null }));
    return { ...wire, axis: { ...wire.axis, values: 'labels', labels: [...labels], groups: labels.map(() => []) } };
}

const roots: HTMLElement[] = [];

// What the bridge does with a chart is told of one that is drawn at once; that its parts come later is chart/test/late-parts.test.ts'.
beforeAll(takeAllParts);

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    roots.splice(0);
    document.body.replaceChildren();
});

function root(): HTMLElement {
    const element = document.createElement('div');
    document.body.append(element);
    roots.push(element);
    return element;
}

// A press and a release at a share of the plot, on the hit layer, as the browser reports them.
function clickAt(element: HTMLElement, across: number, down: number): void {
    const layer = element.querySelector('.ex-chart-hit');
    if (!(layer instanceof HTMLElement)) throw new Error('No hit layer.');
    const at = { offsetX: parseFloat(layer.style.width) * across, offsetY: parseFloat(layer.style.height) * down, bubbles: true, pointerId: 1, button: 0 };
    for (const type of ['pointermove', 'pointerdown', 'pointerup']) layer.dispatchEvent(new PointerEvent(type, at));
}

describe('a definition .NET wrote', () => {
    it('ADR-0370: a value .NET wrote another way is written by its text, and every other as the Script Core writes it', () => {
        const read = readDefinition(definition(series({ texts: [[2, '2.00']] })));
        const [bonds] = read.series;
        expect(bonds?.format?.(2)).toBe('2.00');
        expect(bonds?.format?.(10)).toBe('10');
        expect(bonds?.format?.(0.1 + 0.2)).toBe('0.30000000000000004');
        expect(readDefinition(definition()).series[0]?.format).toBeUndefined();
    });

    it('ADR-0817: what each Stack writes past its end crosses, and a chart that asks for nothing has none', () => {
        const pnl = series({ kind: 'amount', stack: 'Desks', names: null, rows: null });
        expect(readDefinition({ ...definition(pnl), stackLabels: { at: ['all'], text: ['value'] } }).stackLabels).toEqual({ at: ['all'], text: ['value'] });
        expect(readDefinition(definition(pnl)).stackLabels).toBeUndefined();
        expect(readDefinition({ ...definition(pnl), panelHeights: { [pnl.panel]: 0.5 } }).panelHeights).toEqual({ [pnl.panel]: 0.5 });
        // The declared scale of its vertical axes (ADR-0964).
        expect(readDefinition({ ...definition(pnl), yScale: 'logarithmic' }).yScale).toBe('logarithmic');
        expect(readDefinition(definition(pnl)).yScale).toBeUndefined();
        expect(readDefinition({ ...definition(pnl), panelScales: { [pnl.panel]: 'proportional' } }).panelScales).toEqual({ [pnl.panel]: 'proportional' });
    });

    it('ADR-0945: what an axis leaves out crosses, with its ends or with none', () => {
        const own = series();
        expect(readDefinition(definition()).axisBreaks).toEqual([]);
        expect(readDefinition({ ...definition(own), axisBreaks: [{ axis: 'left', panel: own.panel, from: null, to: null }] }).axisBreaks).toEqual([{ axis: 'left', panel: own.panel }]);
        expect(readDefinition({ ...definition(own), axisBreaks: [{ axis: 'left', panel: own.panel, from: 2, to: 60 }] }).axisBreaks).toEqual([{ axis: 'left', panel: own.panel, from: 2, to: 60 }]);
    });

    it('ADR-0750: an Amount crosses with the stack it stands in, and any other series with none', () => {
        const pnl = series({ kind: 'amount', stack: 'Desks', names: null, rows: null });
        expect(readDefinition(definition(pnl)).series[0]?.stack).toBe('Desks');
        expect(readDefinition(definition()).series[0]).not.toHaveProperty('stack');
    });

    it('ADR-0901: a series drawn as its share crosses as one, and any other as one that is not', () => {
        const pnl = series({ kind: 'amount', stack: 'Desks', share: true, names: null, rows: null });
        expect(readDefinition(definition(pnl)).series[0]?.share).toBe(true);
        expect(readDefinition(definition()).series[0]?.share).toBe(false);
    });

    it('ADR-0955: a mirrored series crosses as one, its values as they are, and any other as one that is not', () => {
        const puts = readDefinition(definition(series({ kind: 'amount', mirrored: true, names: null, rows: null }))).series[0];
        expect([puts?.mirrored, puts?.backToBack, puts?.points.map(p => p.y)]).toEqual([true, true, [0, 10, 2]]);
        expect(readDefinition(definition()).series[0]?.mirrored).toBe(false);
    });

    it('ADR-0903: the width of an axis\' bins crosses, and none as none', () => {
        const wire = definition(series({ kind: 'amount', x: [5, 15], y: [1, 2], names: null, rows: null }));
        expect(readDefinition({ ...wire, axis: { ...wire.axis, binWidth: 10 } }).axis.binWidth).toBe(10);
        expect(readDefinition(wire).axis.binWidth).toBeUndefined();
    });

    it('ADR-0902: a chart drawn round crosses as one, and any other as none', () => {
        const wire = definition(series({ kind: 'amount', stack: 'Desks', share: true, x: [0, 1], y: [1, 2], names: null, rows: null }));
        const named = { ...wire, axis: { ...wire.axis, values: 'labels' as const, labels: ['Q1', 'Q2'], groups: [[], []] } };
        expect(readDefinition({ ...named, round: 'donut' }).round).toBe('donut');
        expect(readDefinition(named).round).toBeUndefined();
    });

    it('ADR-0906: a chart read by colour crosses as one, with the value its colours part at and what they are, and any other as none', () => {
        const wire = definition(series({ kind: 'amount', x: [0, 1], y: [1, -2], names: null, rows: null }));
        expect(readDefinition({ ...wire, heatMap: { centre: 0, title: 'P&L' } }).heatMap).toEqual({ centre: 0, title: 'P&L' });
        expect(readDefinition({ ...wire, heatMap: { centre: null, title: null } }).heatMap).toEqual({});
        expect(readDefinition(wire).heatMap).toBeUndefined();
    });

    it('ADR-0908: Spans cross as their two values and what their ends are called, a value one has not as none, and any other series with none', () => {
        const wire = series({ kind: 'span', x: [], y: [], names: null, rows: null, texts: [[3, '3.00'], [-2, '-2.00']], spans: [[1, 5, 3], [0, null, 3]], ends: ['2025', '2026'] });
        const [read] = readDefinition(definition(wire)).series;
        expect(read?.spans).toEqual([{ x: 1, from: 5, to: 3 }, { x: 0, from: null, to: 3 }]);
        expect(read?.ends).toEqual({ from: '2025', to: '2026' });
        expect(read?.points.map(p => [p.x, p.y])).toEqual([[1, 3], [0, 3]]);
        expect([3, -2, 4].map(v => read?.format?.(v))).toEqual(['3.00', '-2.00', '4']);
        expect(readDefinition(definition(series({ kind: 'span', x: [], y: [], names: null, rows: null, spans: [[0, 1, 2]] }))).series[0]?.ends).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.spans).toBeUndefined();
    });

    it('ADR-0951: Flows cross as the names they run between, a value and a Row Key, and with what their values are', () => {
        const wire = definition(series({ kind: 'flow', x: [], y: [], names: null, rows: null, flows: [['Fees', 'Revenue', 60, 't1'], ['Revenue', 'Costs', null, null]] }));
        const read = readDefinition({ ...wire, axis: { ...wire.axis, values: 'labels', labels: ['Fees', 'Revenue', 'Costs'] }, flows: { as: 'sankey', title: 'USD m' } });
        expect(read.series[0]?.flows).toEqual([{ from: 'Fees', to: 'Revenue', value: 60, row: 't1' }, { from: 'Revenue', to: 'Costs', value: null }]);
        expect(read.flows).toEqual({ as: 'sankey', title: 'USD m' });
        // ADR-0953: and a ring of names, whose flows may come back.
        const back = definition(series({ kind: 'flow', x: [], y: [], names: null, rows: null, flows: [['A', 'B', 1, null], ['B', 'A', 2, null]] }));
        expect(readDefinition({ ...back, axis: { ...back.axis, values: 'labels', labels: ['A', 'B'] }, flows: { as: 'chord', title: 'Lent' } }).flows).toEqual({ as: 'chord', title: 'Lent' });
        expect(readDefinition(definition()).flows).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.flows).toBeUndefined();
    });

    it('ADR-0962: tasks cross as a row, from when to when, and what is said of them, and with what waits for what', () => {
        const wire = definition(series({ kind: 'task', x: [], y: [], names: null, rows: null, tasks: [
            ['Design', 738000, 738004, false, 0.5, 'Mori', 'Prepare', 'd'], ['Sign-off', 738005, null, true, 1, null, null, 's'], ['Build', 738006, null, false, null, null, null, null],
        ] }));
        const own = { ...wire, axis: { ...wire.axis, values: 'dates' as const } };
        const read = readDefinition({ ...own, tasks: { links: [['d', 's'], ['s', 'Build']], among: ['bonds'] } });
        expect(read.series[0]?.tasks).toEqual([
            { name: 'Design', from: 738000, to: 738004, milestone: false, done: 0.5, label: 'Mori', group: 'Prepare', row: 'd' },
            { name: 'Sign-off', from: 738005, to: null, milestone: true, done: 1, row: 's' },
            { name: 'Build', from: 738006, to: null, milestone: false, done: null },
        ]);
        expect(read.tasks).toEqual({ links: [{ from: 'd', to: 's' }, { from: 's', to: 'Build' }], among: ['bonds'] });
        expect(readDefinition({ ...own, tasks: { links: [], among: null } }).tasks).toEqual({ links: [] });
        expect(readDefinition(definition()).tasks).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.tasks).toBeUndefined();
    });

    it('ADR-0954: Nodes cross as a name, a second line, a value and a Row Key, and with the Edges that join them', () => {
        const wire = definition(series({ kind: 'node', x: [], y: [], names: null, rows: null, nodes: [['Kita', 'Holding', 1200, 'k'], ['Bank', null, null, 'b']] }));
        const own = { ...wire, axis: { ...wire.axis, values: 'labels' as const, labels: [] } };
        const read = readDefinition({ ...own, nodes: { as: 'tree', title: 'Capital', edges: [['k', 'b', '60%']], directed: false, across: true } });
        expect(read.series[0]?.nodes).toEqual([{ name: 'Kita', detail: 'Holding', value: 1200, row: 'k' }, { name: 'Bank', value: null, row: 'b' }]);
        expect(read.nodes).toEqual({ as: 'tree', title: 'Capital', edges: [{ from: 'k', to: 'b', text: '60%' }], directed: false, across: true });
        const net = readDefinition({ ...own, nodes: { as: 'network', title: '', edges: [['k', 'b', null]], directed: true, across: null } });
        expect(net.nodes).toEqual({ as: 'network', title: '', edges: [{ from: 'k', to: 'b' }], directed: true, across: null });
        expect(readDefinition(definition()).nodes).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.nodes).toBeUndefined();
    });

    it('ADR-0960: names around a middle cross as whether their shapes are filled and the ends their scale is given', () => {
        const wire = definition(series({ kind: 'level', x: [0, 1], y: [4.5, 2.5], names: null, rows: null }));
        const own = { ...wire, axis: { ...wire.axis, values: 'labels' as const, labels: ['Return', 'Risk'] } };
        expect(readDefinition({ ...own, polar: { fill: true, from: 1, to: 5 } }).polar).toEqual({ fill: true, from: 1, to: 5 });
        expect(readDefinition({ ...own, polar: { fill: false, from: null, to: null } }).polar).toEqual({ fill: false });
        expect(readDefinition(definition()).polar).toBeUndefined();
    });

    it('ADR-0961: a map crosses as its places, where it turns and what it shows, and its outlines beside it, which are not sent again for the next chart on it', () => {
        const wire = definition(series({ kind: 'level', x: [0, 1], y: [4.5, 2.5], names: null, rows: null }));
        const own = { ...wire, axis: { ...wire.axis, values: 'labels' as const, labels: ['West', 'Port'] } };
        const west: WireOutline = ['West', [0, 40, 10, 40, 10, 50, 0, 50], [12, 40, 13, 40, 13, 41]];
        const map = { outlines: null, places: [{ name: 'Port', longitude: 5, latitude: 45 }], centre: null, title: null, extent: null };
        const read = readDefinition({ ...own, map }, undefined, undefined, readOutlines([west])).map;
        expect(read?.outlines).toEqual([{ name: 'West', rings: [[0, 40, 10, 40, 10, 50, 0, 50], [12, 40, 13, 40, 13, 41]] }]);
        expect(read?.places).toEqual([{ name: 'Port', longitude: 5, latitude: 45 }]);
        const extent = { west: -10, south: 30, east: 20, north: 60 };
        expect(readDefinition({ ...own, map: { outlines: [west], places: [], centre: 2, title: 'Rate', extent } }).map).toMatchObject({ outlines: [{ name: 'West' }], places: [], centre: 2, title: 'Rate', extent });
        expect(() => readDefinition({ ...own, map })).toThrow(/never sent/u);
        // The chart of everything stands on the same map.
        expect(readDefinition({ ...own, map, whole: { ...own, map } }, undefined, undefined, readOutlines([west])).whole?.map?.outlines).toHaveLength(1);
        expect(readDefinition(definition()).map).toBeUndefined();
    });

    it('ADR-0959: a gauge crosses as the form it is drawn in and the ends its scale is given', () => {
        const wire = definition(series({ kind: 'level', x: [0], y: [22.4], names: null, rows: null }));
        const own = { ...wire, axis: { ...wire.axis, values: 'labels' as const, labels: ['VIX'] } };
        expect(readDefinition({ ...own, gauge: { as: 'rings', from: 10, to: 40 } }).gauge).toEqual({ as: 'rings', from: 10, to: 40 });
        const amount = { ...own, series: [series({ kind: 'amount', x: [0], y: [22.4], names: null, rows: null })] };
        expect(readDefinition({ ...amount, gauge: { as: 'dials', from: null, to: null } }).gauge).toEqual({ as: 'dials' });
        expect(readDefinition(definition()).gauge).toBeUndefined();
    });

    it('ADR-0952: Stages cross as the points they are, with the form they are drawn in and what their values are', () => {
        const wire = definition(series({ kind: 'stage', x: [0, 1], y: [12, 5], names: null, rows: ['a', 'b'] }));
        const read = readDefinition({ ...wire, axis: { ...wire.axis, values: 'labels', labels: ['Asked', 'Traded'], down: true }, stages: { as: 'pyramid', title: 'Requests' } });
        expect(read.series[0]?.points).toEqual([{ x: 0, y: 12, row: 'a' }, { x: 1, y: 5, row: 'b' }]);
        expect(read.stages).toEqual({ as: 'pyramid', title: 'Requests' });
        expect(readDefinition(definition()).stages).toBeUndefined();
    });

    it('ADR-0950: Parts cross as their names, a value and a Row Key, and with the form they are drawn in', () => {
        const wire = definition(series({ kind: 'part', x: [], y: [], names: null, rows: null, tree: [[['Swaps', 'USD 10Y'], 120, 't1'], [['Swaptions'], null, null]] }));
        const read = readDefinition({ ...wire, axis: { ...wire.axis, values: 'labels', labels: ['Desk', 'Product', 'Trade'] }, parts: { as: 'sunburst', title: 'Exposure' } });
        expect(read.series[0]?.parts).toEqual([{ path: ['Swaps', 'USD 10Y'], value: 120, row: 't1' }, { path: ['Swaptions'], value: null }]);
        expect(read.parts).toEqual({ as: 'sunburst', title: 'Exposure' });
        expect(readDefinition(definition()).parts).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.parts).toBeUndefined();
    });

    it('ADR-0949: Profiles cross as their values, a name and a Row Key, and with what is said of the columns they stand on', () => {
        const wire = definition(series({ kind: 'profile', x: [], y: [], names: null, rows: null, profiles: [[[120, 0], 'Swap', 't1'], [[null, 1], null, null]] }));
        const read = readDefinition({
            ...wire, axis: { ...wire.axis, values: 'labels', labels: ['delta', 'rating'] },
            profiles: { as: 'matrix', columns: [{ formatCode: '#,##0', names: null, reversed: false }, { formatCode: null, names: ['A', 'BBB'], reversed: true }] },
        });
        expect(read.series[0]?.profiles).toEqual([{ values: [120, 0], name: 'Swap', row: 't1' }, { values: [null, 1] }]);
        expect(read.profiles).toEqual({ as: 'matrix', columns: [{ formatCode: '#,##0' }, { names: ['A', 'BBB'], reversed: true }] });
        expect(readDefinition(definition()).profiles).toBeUndefined();
        expect(readDefinition(definition()).series[0]?.profiles).toBeUndefined();
    });

    it('ADR-0943: a Price Range in boxes crosses with the size of one and what they are drawn as, and any other with none', () => {
        const day = datePosition('2026-10-01');
        const wire = definition(series({ kind: 'priceRange', x: [], y: [], names: null, rows: null, bars: [[day, 1.2, 1.5, 1.2, 1.5, null]], inBoxes: { size: 0.1, as: 'columns' } }));
        const [read] = readDefinition({ ...wire, axis: { ...wire.axis, values: 'dates', packed: true } }).series;
        expect(read?.inBoxes).toEqual({ size: 0.1, as: 'columns' });
        expect(readDefinition(definition()).series[0]?.inBoxes).toBeUndefined();
    });

    it('ADR-0944: a Level crosses with until when its values hold, and one known at its points alone with none', () => {
        const level = { kind: 'level', names: null, rows: null, x: [0, 5, 10], y: [4.5, 4.25, 4] } as const;
        expect(readDefinition(definition(series({ ...level, held: 'following' }))).series[0]?.held).toBe('following');
        expect(readDefinition(definition(series(level))).series[0]?.held).toBeUndefined();
    });

    it('ADR-0909: what a bar is read against crosses as its name and a value a position, one it has not as none, and any other series with none', () => {
        const [read] = readDefinition(definition(series({ kind: 'amount', x: [0, 1], y: [5, 3], names: null, rows: null, texts: [[4, '4.00'], [1, '1.00']], target: { name: 'Limit', values: [[1, null], [0, 4]] } }))).series;
        expect(read?.target).toEqual({ name: 'Limit', values: [{ x: 1, value: null }, { x: 0, value: 4 }] });
        expect(read?.format?.(4)).toBe('4.00');
        expect(readDefinition(definition()).series[0]?.target).toBeUndefined();
    });

    it('ADR-0907: a Distribution crosses as its boxes and what they say, a figure it has not as none, and any other series with none', () => {
        const wire = series({
            kind: 'distribution', x: [], y: [], names: null, rows: null, texts: [[3, '3.00'], [9, '9.00']],
            distribution: { whiskers: 'percentiles 5 and 95', quartiles: 'QUARTILE.EXC', missing: 2, density: '', widths: 'each', boxes: [[1, 1, 2, 3, 4, 5, 3.5, 40, [-2, 9], [], []], [0, null, null, null, null, null, null, null, [], [], []]] },
        });
        const [read] = readDefinition(definition(wire)).series;
        expect(read?.distribution).toEqual({
            whiskers: 'percentiles 5 and 95', quartiles: 'QUARTILE.EXC', missing: 2, widths: 'each',
            boxes: [
                { x: 1, low: 1, lowerQuartile: 2, median: 3, upperQuartile: 4, high: 5, mean: 3.5, count: 40, beyond: [-2, 9], outline: [], values: [] },
                { x: 0, low: null, lowerQuartile: null, median: null, upperQuartile: null, high: null, mean: null, count: null, beyond: [], outline: [], values: [] },
            ],
        });
        expect(read?.points.map(p => [p.x, p.y])).toEqual([[1, 3], [0, null]]);
        expect([3, 9, 4].map(v => read?.format?.(v))).toEqual(['3.00', '9.00', '4']);
        expect(readDefinition(definition()).series[0]?.distribution).toBeUndefined();
    });

    it('ADR-0947: and with the outline of a box and its values, where it has them, and how the outline was estimated', () => {
        const read = readDefinition(definition(series({
            kind: 'distribution', x: [], y: [], names: null, rows: null,
            distribution: { whiskers: 'the lowest and the highest value', quartiles: '', missing: 0, density: 'a Gaussian kernel of bandwidth 1', widths: 'shared', boxes: [[0, 1, 2, 3, 4, 5, null, 3, [], [[1, 0.1], [5, 0.2]], [3, 1, 5]]] },
        }))).series[0]?.distribution;
        expect([read?.density, read?.widths]).toEqual(['a Gaussian kernel of bandwidth 1', 'shared']);
        expect(read?.boxes.map(b => [b.outline, b.values])).toEqual([[[{ value: 1, density: 0.1 }, { value: 5, density: 0.2 }], [3, 1, 5]]]);
    });

    it('ADR-0753: an axis that runs down crosses as one, and any other as one that runs across', () => {
        const wire = definition(series({ kind: 'amount', names: null, rows: null }));
        expect(readDefinition({ ...wire, axis: { ...wire.axis, down: true } }).axis.down).toBe(true);
        expect(readDefinition(wire).axis.down).not.toBe(true);
    });

    it('ADR-0755: the groups each label stands in cross with it', () => {
        const wire = definition(series({ kind: 'amount', x: [0, 1], y: [1, 2], names: null, rows: null }));
        const groups = [['Americas', 'New York'], []];
        const { axis } = readDefinition({ ...wire, axis: { ...wire.axis, values: 'labels', labels: ['Credit', 'Asia'], groups } });
        expect(axis.groups).toEqual(groups);
    });

    it('ADR-0751: a Change crosses with what each of its points is, and a series of changes alone with no such column', () => {
        const npv = series({ kind: 'change', x: [0, 1, 2], y: [100, 5, null], names: null, rows: null, parts: ['total', 'change', 'sum'] });
        expect(readDefinition(definition(npv)).series[0]?.points.map(p => p.part)).toEqual(['total', 'change', 'sum']);
        expect(readDefinition(definition()).series[0]?.points[0]).not.toHaveProperty('part');
        expect(() => readDefinition(definition({ ...npv, parts: ['total'] }))).toThrow('columns of different lengths');
    });

    it('ADR-0420: an axis\' and a series\' format codes cross as themselves, for the Script Core\'s reader to write by', () => {
        const wire = definition(series({ formatCode: '#,##0.00' }));
        const read = readDefinition({ ...wire, axis: { ...wire.axis, formatCode: '0.0"y"' } });
        expect(read.axis.formatCode).toBe('0.0"y"');
        expect(read.series[0]?.formatCode).toBe('#,##0.00');
        expect(readDefinition(definition()).axis.formatCode).toBeUndefined();
    });

    it('ADR-0812: a Forecast Part crosses with its meaning, and one with no end keeps none', () => {
        const read = readDefinition(definition(series({
            kind: 'level', x: [0, 1, 2], y: [1, 2, 3], names: null, rows: null,
            forecasts: [{ from: 0, to: 0, meaning: 'Estimate' }, { from: 2, to: 'Infinity', meaning: 'Forecast' }],
        })));
        expect(read.series[0]?.forecasts).toEqual([{ from: 0, to: 0, meaning: 'Estimate' }, { from: 2, to: Infinity, meaning: 'Forecast' }]);
    });
    it('ADR-0813: the labels beside a series\' points cross as they are, and a series without any has none', () => {
        const line = { kind: 'level', x: [0, 1], y: [1, 2], names: null, rows: null } as const;
        expect(readDefinition(definition(series({ ...line, pointLabels: { at: ['last', 'highest'], text: ['series', 'value'] } }))).series[0]?.pointLabels)
            .toEqual({ at: ['last', 'highest'], text: ['series', 'value'] });
        expect(readDefinition(definition(series(line))).series[0]?.pointLabels).toBeUndefined();
    });

    it('ADR-0815: an Event Mark crosses with what it says, and keeps only what it gives', () => {
        const line = series({ kind: 'level', x: [0, 1], y: [1, 2], names: null, rows: null });
        const read = readDefinition({
            ...definition(line),
            eventMarks: [
                { at: 1, name: 'Rate cut', text: 'By 25 basis points.', series: line.id, tone: 'positive' },
                { at: 0.5, name: 'Audit', text: null, series: null, tone: null },
            ],
        });
        expect(read.eventMarks).toEqual([
            { at: 1, name: 'Rate cut', text: 'By 25 basis points.', series: line.id, tone: 'positive' },
            { at: 0.5, name: 'Audit' },
        ]);
    });

    it('ADR-0814: a Reference Line crosses with what it says, and keeps only what it gives', () => {
        const line = { name: 'Limit', at: null, from: null, to: null, axis: 'left', panel: null, tone: null, reach: true, method: null } as const;
        const wire = { ...definition(series({ kind: 'level', x: [0, 1], y: [1, 2], names: null, rows: null })) };
        const read = readDefinition({
            ...wire,
            referenceLines: [
                { ...line, at: 3, tone: 'negative', reach: false },
                { ...line, name: 'Average', at: 1.5, method: 'the mean of the 2 values of A' },
                { ...line, name: 'Holiday', from: 0, axis: 'positions' },
            ],
        });
        expect(read.referenceLines).toEqual([
            { name: 'Limit', axis: 'left', panel: '', at: 3, tone: 'negative', reach: false },
            { name: 'Average', axis: 'left', panel: '', at: 1.5, reach: true, method: 'the mean of the 2 values of A' },
            { name: 'Holiday', axis: 'positions', from: 0, reach: true },
        ]);
    });

    it('ADR-0420: a series sampled from the family\'s own curve crosses as what it was made from, and is made again', () => {
        const spline = readDefinition(definition(series({
            kind: 'level', x: [], y: [], names: null, rows: null, interpolated: true,
            sampler: { from: 0, to: 2, madeFrom: { kind: 'naturalCubicSpline', xs: [0, 1, 2], ys: [0, 1, 0] } },
        }))).series[0]?.sampler;
        expect(spline?.valueAt(0.5)).toBe(interpolateNaturalCubicSpline([0, 1, 2], [0, 1, 0]).valueAt(0.5));
        expect(spline?.valueAt(3)).toBeNull();
        const fitted = readDefinition(definition(series({
            kind: 'level', x: [], y: [], names: null, rows: null,
            sampler: { from: 1, to: 4, madeFrom: { kind: 'fit', method: 'OLS', coefficients: [1, 2], rSquared: 'NaN', count: 4, from: 1, to: 4, space: 'logY' } },
        }))).series[0]?.sampler;
        expect(fitted?.valueAt(2)).toBe(Math.exp(5));
        const linear = readDefinition(definition(series({
            kind: 'level', x: [], y: [], names: null, rows: null,
            sampler: { from: 0, to: 2, madeFrom: { kind: 'linear', xs: [0, 1, 2], ys: [0, 1, 0] } },
        }))).series[0]?.sampler;
        expect(linear?.valueAt(0.5)).toBe(0.5);
        expect(() => readDefinition(definition(series({
            kind: 'level', x: [], y: [], names: null, rows: null,
            sampler: { from: 0, to: 2, madeFrom: { kind: 'pchip' as never, xs: [0, 1, 2], ys: [0, 1, 0] } },
        })))).toThrow(/"pchip", which has no twin/u);
    });

    it('ADR-0370: a number JSON cannot hold crosses by its name', () => {
        expect(wireNumber('NaN')).toBeNaN();
        expect(wireNumber('-Infinity')).toBe(-Infinity);
        expect(() => wireNumber('one' as never)).toThrow(TypeError);
    });

    it('ADR-0370: columns of different lengths are a defect of the writer, said by name', () => {
        expect(() => readDefinition(definition(series({ y: [1] })))).toThrow(/'Bonds' with columns of different lengths/u);
    });
});

function grid(writing: WireSurfaceGrid['x']['writing']): WireSurfaceGrid {
    return {
        form: 'grid',
        x: { title: 'Strike', values: [0.5, 1.25, 2], scale: 'proportional', writing, formatCode: null, formatScript: null },
        y: { title: 'Tenor', values: ['1M', '1Y'], scale: 'categories', writing: null, formatCode: null, formatScript: null },
        z: [[1, 2, 3], [4, 5, 6]],
        method: null, interpolated: null, sampled: false, zTitle: 'Vol', zScale: 'proportional', centre: null, flat: false, contours: null, colour: null, wireframe: false, floorContours: false, compared: null, difference: false, quotes: [], levels: [], slices: [], seenFrom: null, zTexts: null, zFormatCode: null, zFormatScript: null, notes: [],
    };
}

describe('a surface .NET wrote', () => {
    it('ADR-0370: a plain axis writes a value as it writes a tick, as a sampled surface\'s axis does in C#', () => {
        const { x } = readSurface(grid('plain'));
        expect(x.writeValue(1.25)).toBe(x.writeTick(1.25));
        expect(x.writeTick(1.123456)).toBe('1.1235');
    });

    it('ADR-0370: an axis written by texts writes its values by them, and a tick between them plainly', () => {
        const { x } = readSurface(grid([[0.5, '0.50'], [1.25, '1.25'], [2, '2.00']]));
        expect(x.writeValue(0.5)).toBe('0.50');
        expect(x.writeTick(1.123456)).toBe('1.1235');
        expect(readSurface(grid(null)).x.writeValue(0.5)).toBe('0.5');
    });

    it('ADR-0420: a surface\'s codes cross as themselves, and write its axis\' ticks and its values', () => {
        const wire = grid(null);
        const read = readSurface({ ...wire, x: { ...wire.x, formatCode: '0.00' }, zFormatCode: '0.0%' });
        expect(read.x.writeTick(1.123456)).toBe('1.12');
        expect(read.writeZ(0.25)).toBe('25.0%');
    });

    it('ADR-0948: whether a surface is first seen flat and the values of its contour lines cross with it', () => {
        const wire = grid(null);
        expect([readSurface(wire).flat, readSurface(wire).contours]).toEqual([false, undefined]);
        const read = readSurface({ ...wire, flat: true, contours: [2.5, 4] });
        expect([read.flat, read.contours]).toEqual([true, [2.5, 4]]);
    });

    it('ADR-0967: what a surface is coloured by crosses with its writing and its centre, and so do its lines alone, its floor\'s contours and its sampling', () => {
        const wire = grid(null);
        const plain = readSurface(wire);
        expect([plain.colour, plain.wireframe, plain.floorContours, plain.x.writeTick(1.5)]).toEqual([undefined, false, false, '1.5']);
        const read = readSurface({
            ...wire, wireframe: true, floorContours: true,
            colour: {
                title: 'Change', values: [[-0.01, 0, 0.02], [null, 0.01, 0.03]], texts: null, formatCode: '0.0%', formatScript: null, centre: 0,
            },
        });
        expect([read.colour?.title, read.colour?.centre, read.wireframe, read.floorContours]).toEqual(['Change', 0, true, true]);
        expect(read.writeColour(0.02)).toBe('2.0%');
        const texts = readSurface({
            ...wire, colour: { title: 'Volume', values: [[1200, 2, 3], [4, 5, 6]], texts: [[1200, '1,200 lots']], formatCode: null, formatScript: null, centre: null },
        });
        expect(texts.writeColour(1200)).toBe('1,200 lots');
    });

    it('ADR-0967: a grid .NET sampled is a sampled one in the browser too', () => {
        const wire = grid('plain');
        const y: WireSurfaceGrid['y'] = { title: 'Years', values: [0.25, 1.75], scale: 'categories', writing: 'plain', formatCode: null, formatScript: null };
        const labels = (sampled: boolean): readonly (string | null)[] => surfaceMesh(readSurface({ ...wire, x: { ...wire.x, scale: 'categories' }, y, sampled })).yLines.map(l => l.label);
        expect(labels(false)).toEqual(['0.25', '1.75']);
        expect(labels(true)).not.toContain('0.25');
    });

    it('ADR-0968: the surface another is compared with, its quoted points and its levels cross with it', () => {
        const wire = grid(null);
        const plain = readSurface(wire);
        expect([plain.compared, plain.difference, plain.quotes, plain.levels]).toEqual([undefined, false, [], []]);
        const read = readSurface({
            ...wire, difference: true, compared: { title: 'Yesterday', values: [[1, 1, null], [4, 4, 4]] },
            quotes: [{ x: 1, y: '1M', z: 1.5, name: 'A' }, { x: 2, y: '1Y', z: 5, name: null }], levels: [{ value: 4, name: 'Limit', tone: 'negative' }, { value: 2, name: 'Watch', tone: null }],
        });
        expect([read.compared?.title, read.compared?.values, read.difference]).toEqual(['Yesterday', [[1, 1, null], [4, 4, 4]], true]);
        expect(read.quotes).toEqual([{ x: 1, y: '1M', z: 1.5, name: 'A' }, { x: 2, y: '1Y', z: 5 }]);
        expect(read.levels).toEqual([{ value: 4, name: 'Limit', tone: 'negative' }, { value: 2, name: 'Watch' }]);
    });

    it('ADR-0370: a mesh\'s plain writing reaches its axes', () => {
        const mesh = readSurface({
            form: 'triangles', xTitle: 'x', yTitle: 'y', xScale: 'proportional', yScale: 'proportional', xWriting: 'plain', yWriting: null,
            xFormatCode: null, yFormatCode: null, xFormatScript: null, yFormatScript: null,
            nodes: [[0, 0, 1], [1, 0, 2], [0, 1, 3]], triangles: [[0, 1, 2]], zTitle: 'z', zScale: 'proportional', centre: null, flat: false, contours: null, colour: null, wireframe: false, floorContours: false, compared: null, difference: false, quotes: [], levels: [], slices: [], seenFrom: null, zTexts: null,
            zFormatCode: null, zFormatScript: null, notes: [],
        });
        expect(mesh.x.writeValue(1)).toBe(mesh.x.writeTick(1));
        expect(mesh.y.format).toBeUndefined();
    });
});

describe('the chart the component attached', () => {
    it('ADR-0258, ADR-0370: a click carries back the Row Key .NET sent and the definition it was taken on', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const wire: WireChart = { circuit: false, options, definition: definition(), generation: 1 };
        const chart = await attachChart(element, dotnet, JSON.stringify(wire));
        // B stands at the plot's top right corner.
        clickAt(element, 1, 0);
        expect(dotnet.heard).toEqual([{ kind: 'pointClick', payload: { generation: 1, seriesId: 'bonds', position: 10, row: 7 } }]);
        // Another definition: a click on it carries its generation.
        await chart.update(JSON.stringify({ circuit: false, options, definition: definition(series({ rows: ['a', 'b', 'c'] })), generation: 2 } satisfies WireChart));
        clickAt(element, 1, 0);
        expect(dotnet.heard.at(-1)).toEqual({ kind: 'pointClick', payload: { generation: 2, seriesId: 'bonds', position: 10, row: 'b' } });
        // The parameters again, and the definition the chart has: still the second.
        await chart.update(JSON.stringify({ circuit: false, options: { ...options, title: 'Bonds' } } satisfies WireChart));
        clickAt(element, 1, 0);
        expect(dotnet.heard.at(-1)).toMatchObject({ payload: { generation: 2 } });
        chart.dispose();
        expect(element.childElementCount).toBe(0);
    });

    it('ADR-0370: an event .NET has no handler for does not cross, and nothing crosses once the component let go', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({ circuit: false, options: { ...options, hears: [] }, definition: definition(), generation: 1 } satisfies WireChart));
        clickAt(element, 1, 0);
        expect(dotnet.heard).toEqual([]);
        await chart.update(JSON.stringify({ circuit: false, options } satisfies WireChart));
        chart.dispose();
        expect(dotnet.heard).toEqual([]);
        await expect(attachChart(root(), dotnet, JSON.stringify({ circuit: false, options }))).rejects.toThrow(/without its definition/u);
    });

    it('ADR-0282: a file of a format .NET does not name is a defect, said by name', async () => {
        const chart = await attachChart(root(), new FakeDotNet(), JSON.stringify({ circuit: false, options, definition: definition(), generation: 1 } satisfies WireChart));
        expect(() => chart.download('pdf' as never)).toThrow(/the format "pdf"/u);
        chart.dispose();
    });
});

// A grid of `side` by `side` values.
const surfaceWire = (circuit = false, side = 2) => ({
    circuit,
    options: { width: 640, height: 420, sliceWidth: 420, density: 'standard', title: null, description: null, view: null, slice: null, slices: null, slicesHeard: 0, fileName: null, hears: [], razorSlots: null },
    definition: {
        form: 'grid',
        x: { title: 'x', values: Array.from({ length: side }, (_, i) => i + 1), scale: 'categories', writing: null, formatCode: null, formatScript: null },
        y: { title: 'y', values: Array.from({ length: side }, (_, j) => j + 1), scale: 'categories', writing: null, formatCode: null, formatScript: null },
        z: Array.from({ length: side }, (_row, j) => Array.from({ length: side }, (_column, i) => i + j * side + 1)),
        method: null, interpolated: null, sampled: false, zTitle: 'z', zScale: 'proportional', centre: null, flat: false, contours: null, colour: null, wireframe: false, floorContours: false, compared: null, difference: false, quotes: [], levels: [], slices: [], seenFrom: null, zTexts: null, zFormatCode: null, zFormatScript: null, notes: [],
    },
    generation: 1,
});

const surfaceJson = (circuit: boolean, side = 2): string => JSON.stringify(surfaceWire(circuit, side));

describe('the surface the component attached', () => {
    it('ADR-1024, spine rule 1: where what draws a surface did not come, it is said in the surface\'s place, and the next definition asks for it again', async () => {
        const reported: unknown[] = [];
        vi.stubGlobal('reportError', (error: unknown) => { reported.push(error); });
        const failure = new TypeError('Failed to fetch dynamically imported module: https://example.com/later.js');
        const taken = vi.spyOn(surfaces, 'take').mockRejectedValueOnce(failure);
        const element = root();
        const surface = await attachSurface(element, new FakeDotNet(), surfaceJson(false));
        expect(element.textContent).toBe(`A part of this chart could not be loaded (${failure.message}). Reload the page.`);
        expect([reported, surface.svgText(), await surface.download('svg')]).toEqual([[failure], null, false]);
        await surface.update(surfaceJson(false));
        expect(taken).toHaveBeenCalledTimes(2);
        expect(surface.svgText()).toContain('<svg');
        expect(element.textContent).not.toContain('could not be loaded');
        surface.dispose();
    });

    it('ADR-1024, CH-170: where what draws a surface did not come, an update that brings no definition asks for it again and draws the one it was given', async () => {
        vi.stubGlobal('reportError', () => undefined);
        vi.spyOn(surfaces, 'take').mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const element = root();
        const wire = surfaceWire();
        const resized = JSON.stringify({ circuit: false, options: { ...wire.options, width: 500 } });
        const surface = await attachSurface(element, new FakeDotNet(), JSON.stringify(wire));
        await surface.update(resized);
        expect(element.textContent).toContain('could not be loaded');
        await surface.update(resized);
        expect([element.textContent.includes('could not be loaded'), surface.svgText()]).toEqual([false, expect.stringContaining('width="500"')]);
        surface.dispose();
    });

    it('ADR-1024, CH-169: a surface\'s room is held, busy and empty, while what draws the first one is on the way', async () => {
        const come = await surfaces.take();
        const arrivals: (() => void)[] = [];
        vi.spyOn(surfaces, 'held', 'get').mockReturnValue(undefined);
        vi.spyOn(surfaces, 'take').mockReturnValue(new Promise(resolve => { arrivals.push(() => { resolve(come); }); }));
        const element = root();
        const { options: { width, sliceWidth, height } } = surfaceWire();
        const attached = attachSurface(element, new FakeDotNet(), surfaceJson(false));
        const room = element.firstElementChild;
        expect([room?.getAttribute('aria-busy'), room?.getAttribute('style'), room?.childElementCount])
            .toEqual(['true', `width: ${String(width + sliceWidth)}px; min-height: ${String(height)}px;`, 0]);
        arrivals.forEach(arrive => { arrive(); });
        const surface = await attached;
        expect([room?.isConnected, surface.svgText()]).toEqual([false, expect.stringContaining('<svg')]);
        surface.dispose();
    });

    it('ADR-1024: nothing is drawn, or said, for a component that let go while what draws its surface was coming', async () => {
        const reported: unknown[] = [];
        vi.stubGlobal('reportError', (error: unknown) => { reported.push(error); });
        const element = root();
        const surface = await attachSurface(element, new FakeDotNet(), surfaceJson(false));
        const again = surface.update(surfaceJson(false));
        surface.dispose();
        await again;
        expect([element.childElementCount, reported]).toEqual([0, []]);
    });

    it('ADR-0969, spine rule 6: slices cross whole and numbered, and what .NET hands back is taken once it has heard the last one raised', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const wire = surfaceWire();
        const update = (slices: readonly object[], slicesHeard: number): string => JSON.stringify({ circuit: false, options: { ...wire.options, hears: ['slicesChanged'], slices, slicesHeard } });
        const surface = await attachSurface(element, dotnet, JSON.stringify({ ...wire, options: { ...wire.options, hears: ['slicesChanged'], slices: [{ axis: 'y', value: 1 }] } }));
        const box = element.querySelector('.ex-chart-surface-box');
        const key = (name: string, ctrlKey = false): void => { box?.dispatchEvent(new KeyboardEvent('keydown', { key: name, ctrlKey, bubbles: true })); };
        const drawnSlices = (): number => element.querySelectorAll('.ex-chart-surface-slice').length;
        expect(drawnSlices()).toBe(1);
        key('Enter');
        key('ArrowUp');
        key('Enter', true);
        const both = [{ axis: 'y', value: 1 }, { axis: 'y', value: 2 }];
        expect(dotnet.heard).toEqual([{ kind: 'slicesChanged', payload: { raised: 1, slices: both } }]);
        // Written before .NET had heard it: it takes nothing away.
        await surface.update(update([{ axis: 'y', value: 1 }], 0));
        expect(drawnSlices()).toBe(2);
        await surface.update(update([{ axis: 'y', value: 2 }], 1));
        expect(drawnSlices()).toBe(1);
        surface.dispose();
    });

    it('ADR-0370: the surface draws, and its SVG text is there until it stops', async () => {
        const surface = await attachSurface(root(), new FakeDotNet(), surfaceJson(false));
        expect(surface.svgText()).toContain('<svg');
        surface.dispose();
        expect(surface.svgText()).toBeNull();
    });

    it('ADR-0282: across a circuit the SVG text, larger than a message may carry, is held for .NET to take', async () => {
        const surface = await attachSurface(root(), new FakeDotNet(), surfaceJson(true, 20));
        // A small one crosses as it is, held or not.
        const small = await attachSurface(root(), new FakeDotNet(), surfaceJson(true));
        expect(small.svgText()).toContain('<svg');
        small.dispose();
        const crossed = surface.svgText();
        if (crossed === null || typeof crossed === 'string') throw new Error('The drawing crossed as it is.');
        const taken = new TextDecoder().decode(await new Response(new Blob([await surface.take(crossed.held)]).stream()
            .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        expect(JSON.parse(taken)).toContain('<svg');
        surface.dispose();
    });
});

function calls(functions: Readonly<Record<string, (...args: never[]) => unknown>>, failures: ScriptFunctionError[] = [], thrown = true): ScriptCalls {
    return {
        functionOf: script => {
            const f = functions[script.export];
            if (f === undefined) throw new Error(`no ${script.export}`);
            return f;
        },
        failed: error => {
            failures.push(error);
            return thrown;
        },
    };
}

describe('the Consumer\'s own script', () => {
    const tenor: WireScript = { module: './js/chart-formats.js', export: 'tenor' };

    it('ADR-0420: a script function writes where a code would, and samples where a sampler would', () => {
        const wire = definition(series({ formatScript: { module: tenor.module, export: 'percent' } }));
        const read = readDefinition({ ...wire, axis: { ...wire.axis, formatScript: tenor }, series: [...wire.series, series({
            id: 'curve', name: 'Curve', kind: 'level', x: [], y: [], names: null, rows: null,
            sampler: { from: 0, to: 10, madeFrom: { kind: 'script', module: tenor.module, export: 'square' } },
        })] }, calls({
            tenor: (x: number) => `${String(x)}y`,
            percent: (v: number) => `${String(v * 100)}%`,
            square: (x: number) => x * x,
        }));
        expect(read.axis.format?.(5)).toBe('5y');
        expect(read.series[0]?.format?.(2)).toBe('200%');
        expect(read.series[1]?.sampler?.valueAt(3)).toBe(9);
        expect(scriptsOf({ ...wire, axis: { ...wire.axis, formatScript: tenor } })).toEqual([tenor, { module: tenor.module, export: 'percent' }]);
    });

    it('ADR-0420: a script function that throws or answers what its member does not take is refused by name, and told', () => {
        const failures: ScriptFunctionError[] = [];
        const wire = definition(series({ formatScript: { module: tenor.module, export: 'wrong' } }));
        const read = readDefinition(wire, calls({ wrong: () => 7 }, failures));
        expect(() => read.series[0]?.format?.(2)).toThrow(/"wrong" of ".\/js\/chart-formats.js" wrote a value of 'Bonds' 2 as 7, which is not text/u);
        const sampled = readDefinition(definition(series({
            kind: 'level', x: [], y: [], names: null, rows: null,
            sampler: { from: 0, to: 10, madeFrom: { kind: 'script', module: tenor.module, export: 'broken' } },
        })), calls({ broken: () => { throw new Error('no curve'); } }, failures));
        expect(() => sampled.series[0]?.sampler?.valueAt(1)).toThrow(/"broken" of ".\/js\/chart-formats.js" threw: no curve/u);
        expect(failures.map(f => f.name)).toEqual(['ScriptFunctionError', 'ScriptFunctionError']);

        // Asked as the pointer moves, the refusal is on its way to the chart's place: nothing is thrown into the Script
        // Core's handler, and what stands in is never painted.
        const moving: ScriptFunctionError[] = [];
        const hovered = readDefinition(wire, calls({ wrong: () => 7 }, moving, false));
        expect(hovered.series[0]?.format?.(2)).toBe('');
        expect(moving.map(f => f.message)).toEqual([expect.stringMatching(/wrote a value of 'Bonds' 2 as 7/u)]);
    });

    it('ADR-0420: a module the chart cannot import, or one carried in its address, is refused in the chart\'s place', async () => {
        const wire = definition();
        const element = root();
        const chart = await attachChart(element, new FakeDotNet(), JSON.stringify({
            circuit: false, options, definition: { ...wire, axis: { ...wire.axis, formatScript: { module: 'data:text/javascript,export const tenor = () => "x"', export: 'tenor' } } }, generation: 1,
        } satisfies WireChart));
        expect(element.querySelector('[role=alert]')?.textContent).toMatch(/is addressed by "data:"; a script function's module is a file the application serves/u);
        expect(element.querySelector('svg')).toBeNull();
        expect(await chart.download('svg')).toBe(false);
        // Another definition draws in its place.
        await chart.update(JSON.stringify({ circuit: false, options, definition: definition(), generation: 2 } satisfies WireChart));
        expect(element.querySelector('[role=alert]')).toBeNull();
        expect(element.querySelector('svg')).not.toBeNull();
        chart.dispose();
    });
});

// A chart of two regions, whose outlines cross beside it.
const onMap = (wire: WireDefinition): WireDefinition => ({
    ...wire, axis: { ...wire.axis, values: 'labels', labels: ['West', 'East'] }, series: [series({ kind: 'level', x: [0, 1], y: [4.5, 2.5], names: null, rows: null })],
    map: { outlines: null, places: [], centre: null, title: null, extent: null },
});

const regions = (element: HTMLElement): number => element.querySelectorAll('.ex-chart-map-region').length;

describe('ADR-0961: the outlines of a map cross once', () => {
    const outlines: readonly WireOutline[] = [['West', [0, 40, 10, 40, 10, 50, 0, 50]], ['East', [10, 40, 20, 40, 20, 50, 10, 50]]];

    it('ADR-0961: the charts after stand on those the first came with, and so does one after a chart on no map', async () => {
        const element = root();
        const chart = await attachChart(element, new FakeDotNet(), JSON.stringify({ circuit: false, options, outlines, definition: onMap(definition()), generation: 1 } satisfies WireChart));
        expect(regions(element)).toBe(2);
        await chart.update(JSON.stringify({ circuit: false, options, definition: definition(), generation: 2 } satisfies WireChart));
        expect(regions(element)).toBe(0);
        const places = { outlines: [], places: [{ name: 'West', longitude: 5, latitude: 45 }], centre: null, title: null, extent: null };
        await chart.update(JSON.stringify({ circuit: false, options, definition: { ...onMap(definition()), map: places }, generation: 3 } satisfies WireChart));
        expect(regions(element)).toBe(0);
        await chart.update(JSON.stringify({ circuit: false, options, definition: onMap(definition()), generation: 4 } satisfies WireChart));
        expect(regions(element)).toBe(2);
        await chart.update(JSON.stringify({ circuit: false, options, outlines: outlines.slice(0, 1), definition: onMap(definition()), generation: 5 } satisfies WireChart));
        expect(regions(element)).toBe(1);
        chart.dispose();
    });

    it('ADR-0961, ADR-0420: they are kept where the chart they came with is refused, as .NET does not send them again', async () => {
        const element = root();
        const wire = onMap(definition());
        const refused = { ...wire, axis: { ...wire.axis, formatScript: { module: '/no-such-module.js', export: 'write' } } };
        const chart = await attachChart(element, new FakeDotNet(), JSON.stringify({ circuit: false, options, outlines, definition: refused, generation: 1 } satisfies WireChart));
        expect(element.querySelector('[role=alert]')).not.toBeNull();
        await chart.update(JSON.stringify({ circuit: false, options, definition: wire, generation: 2 } satisfies WireChart));
        expect(element.querySelector('[role=alert]')).toBeNull();
        expect(regions(element)).toBe(2);
        chart.dispose();
    });
});

/** .NET as the Razor Chrome's slots reach it: each call recorded, a held one with what it stands for. */
class SlotDotNet implements DotNetHandle {
    readonly calls: { readonly method: string; readonly args: readonly unknown[] }[] = [];

    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown> {
        this.calls.push({ method, args });
        return Promise.resolve(null);
    }

    /** The data last sent for the slot named `name`, its number and its slot's id. */
    last(name: string): { readonly id: number; readonly version: number; readonly data: Record<string, unknown> } {
        const mounted = this.calls.find(call => call.method === 'MountSlot' && call.args[2] === name);
        if (mounted === undefined) throw new Error(`No slot ${name} was mounted.`);
        const id = mounted.args[0] as number;
        const sent = this.calls.filter(call => (call.method === 'MountSlot' || call.method === 'UpdateSlot') && call.args[0] === id).at(-1);
        if (sent === undefined) throw new Error('Nothing was sent.');
        return { id, version: sent.args[1] as number, data: JSON.parse(sent.args.at(-1) as string) as Record<string, unknown> };
    }
}

// What .NET renders for a slot: the contents in their hidden holder, carrying the number of the data they were drawn from.
function drawn(markup: string, version: number): HTMLElement {
    const holder = document.createElement('div');
    holder.hidden = true;
    const contents = document.createElement('div');
    contents.className = 'ex-razor-slot';
    contents.setAttribute('data-ex-version', String(version));
    contents.innerHTML = markup;
    holder.append(contents);
    document.body.append(holder);
    return contents;
}

function press(contents: HTMLElement, selector: string): void {
    const control = contents.querySelector(selector);
    if (!(control instanceof HTMLElement)) throw new Error(`No ${selector}.`);
    control.click();
}

function field(element: HTMLElement, selector: string): HTMLInputElement {
    const found = element.querySelector(selector);
    if (!(found instanceof HTMLInputElement)) throw new Error(`No ${selector}.`);
    return found;
}

describe('a Razor Chrome in the chart\'s slots', () => {
    const toolbarMarkup = '<button data-ex-command="exchart.filters">Filters</button><button data-ex-command="exchart.reset-range">Reset</button>'
        + '<button data-ex-command="exchart.download.csv">CSV</button>';
    const filtersMarkup = `${toolbarMarkup}<input data-ex-chart-from><span data-ex-chart-to><input></span><button data-ex-chart-apply>Apply</button>`;

    it('ADR-0410: a command, a typed range and the range the chart holds are the browser\'s, never a round trip behind', async () => {
        const dotnet = new SlotDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({
            circuit: true, options: { ...options, hears: ['rangeChanged'], razorSlots: ['toolbar', 'menu'] }, definition: definition(), generation: 1,
        } satisfies WireChart));
        // The toolbar is asked of .NET with its commands and words, and stands only once .NET drew it.
        const toolbar = dotnet.last('toolbar');
        expect(toolbar.data).toMatchObject({ filters: null, words: { apply: 'Apply', downloads: 'Download' } });
        expect(toolbar.data['commands']).toContainEqual({ id: 'exchart.reset-range', label: 'Reset range', enabled: false, expanded: null, pressed: null, title: null });
        expect(element.querySelector('.ex-chart-toolbar')).toBeNull();
        const contents = drawn(toolbarMarkup, toolbar.version);
        chart.slotRendered(toolbar.id, toolbar.version, contents);
        expect(contents.parentElement?.classList.contains('ex-chart-toolbar-slot')).toBe(true);
        // Chart Filters opens on the press, in the browser: the same slot is drawn again for it.
        press(contents, '[data-ex-command="exchart.filters"]');
        const opened = dotnet.last('toolbar');
        expect(opened.id).toBe(toolbar.id);
        expect(opened.data['filters']).toEqual({ values: 'numbers', labels: [], hint: 'number', error: null, scale: 'proportional' });
        const filters = drawn(filtersMarkup, opened.version);
        chart.slotRendered(opened.id, opened.version, filters);
        // What is typed is read as Apply is pressed, from the fields as they stand, a field inside a wrapper among them.
        field(filters, '[data-ex-chart-from]').value = '2';
        field(filters, '[data-ex-chart-to] input').value = '8';
        press(filters, '[data-ex-chart-apply]');
        expect(dotnet.calls.filter(call => call.method === 'Heard')).toEqual([{ method: 'Heard', args: ['rangeChanged', { generation: 1, raised: 1, range: { from: 2, to: 8 } }] }]);
        // Reset range returns the range, and the fields with it, before .NET has drawn anything again.
        press(filters, '[data-ex-command="exchart.reset-range"]');
        expect(dotnet.calls.at(-1)).toMatchObject({ method: 'Heard', args: ['rangeChanged', { generation: 1, raised: 2, range: null }] });
        expect(field(filters, '[data-ex-chart-from]').value).toBe('');
        expect(field(filters, '[data-ex-chart-to] input').value).toBe('');
        chart.dispose();
        // The contents are back in their holder, which .NET removes, and nothing is asked of .NET as the chart goes.
        expect(filters.parentElement?.hidden).toBe(true);
        expect(dotnet.calls.filter(call => call.method === 'UnmountSlot')).toEqual([]);
    });

    it('ADR-0272, spine rule 6: a range .NET refused as taken on a replaced definition returns to the whole, unless narrowed again since', async () => {
        const dotnet = new SlotDotNet();
        const chart = await attachChart(root(), dotnet, JSON.stringify({
            circuit: true, options: { ...options, hears: ['rangeChanged'], razorSlots: ['toolbar'] }, definition: definition(), generation: 1,
        } satisfies WireChart));
        const first = dotnet.last('toolbar');
        const contents = drawn(toolbarMarkup, first.version);
        chart.slotRendered(first.id, first.version, contents);
        press(contents, '[data-ex-command="exchart.filters"]');
        const opened = dotnet.last('toolbar');
        const filters = drawn(filtersMarkup, opened.version);
        chart.slotRendered(opened.id, opened.version, filters);
        const narrow = (from: string, to: string): void => {
            field(filters, '[data-ex-chart-from]').value = from;
            field(filters, '[data-ex-chart-to] input').value = to;
            press(filters, '[data-ex-chart-apply]');
        };
        narrow('2', '8');
        const resetEnabled = (): unknown => (dotnet.last('toolbar').data['commands'] as Array<{ id: string; enabled: boolean }>)
            .find(command => command.id === 'exchart.reset-range')?.enabled;
        expect(resetEnabled()).toBe(true);
        const heard = dotnet.calls.filter(call => call.method === 'Heard').length;

        // Refused for a definition the range was not narrowed on: nothing moves.
        chart.dropRange(2);
        expect(resetEnabled()).toBe(true);
        // Refused for the one it was: the range is the whole again, and nothing is said back to .NET.
        chart.dropRange(1);
        expect(resetEnabled()).toBe(false);
        expect(dotnet.calls.filter(call => call.method === 'Heard')).toHaveLength(heard);
        chart.dispose();
    });

    it('ADR-0969: a surface\'s toolbar is asked of .NET, its sides among its commands, and theirs runs in the browser', async () => {
        const dotnet = new SlotDotNet();
        const element = root();
        const wire = surfaceWire();
        const surface = await attachSurface(element, dotnet, JSON.stringify({ ...wire, options: { ...wire.options, hears: ['viewChanged'], razorSlots: ['toolbar'] } }));
        const toolbar = dotnet.last('toolbar');
        expect(toolbar.data).toMatchObject({ filters: null, words: { views: 'View' } });
        expect(toolbar.data['commands']).toContainEqual({ id: 'exchart.surface.view.front', label: 'Front', enabled: true, expanded: null, pressed: null, title: null });
        const contents = drawn('<button data-ex-command="exchart.surface.view.front">Front</button>', toolbar.version);
        surface.slotRendered(toolbar.id, toolbar.version, contents);
        expect(contents.parentElement?.classList.contains('ex-chart-toolbar-slot')).toBe(true);
        press(contents, '[data-ex-command="exchart.surface.view.front"]');
        expect(dotnet.calls.find(call => call.method === 'Heard')?.args).toEqual(['viewChanged', expect.objectContaining({ yaw: 0, pitch: 0 })]);
        surface.dispose();
        expect(contents.parentElement?.hidden).toBe(true);
        expect(dotnet.calls.filter(call => call.method === 'UnmountSlot')).toEqual([]);
    });

    it('ADR-0935: a selection crosses by series with the Row Keys .NET sent, and what .NET hands back is taken once it has heard the last one raised', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...selecting({}), definition: definition(), generation: 1 }));
        const pale = (): boolean => element.querySelector('.ex-chart-has-selection') !== null;
        clickAt(element, 1, 0);
        expect(dotnet.heard).toEqual([{ kind: 'selectionChanged', payload: { generation: 1, raised: 1, selected: [{ id: 'bonds', positions: [10], rows: [7] }] } }]);
        expect(pale()).toBe(true);
        // Written before .NET had heard it, so it says nothing of it (spine rule 6).
        await chart.update(JSON.stringify(selecting({ title: 'Bonds' })));
        expect(pale()).toBe(true);
        // .NET heard it, and the page kept none of it.
        await chart.update(JSON.stringify(selecting({ title: 'Bonds', selectionHeard: 1, selected: [{ id: 'bonds', positions: [0], rows: ['a'] }] })));
        await chart.update(JSON.stringify(selecting({ title: 'Bonds', selectionHeard: 1 })));
        expect(pale()).toBe(false);
        expect(dotnet.heard).toHaveLength(1);
        chart.dispose();
    });

    it('ADR-0942, CH-83: a list of Sketches crosses whole as JSON, numbered, and what .NET hands back is taken once it has heard the last one raised', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const level = { id: 'l', kind: 'level' as const, from: { value: 5 } };
        const drawing = (change: Partial<WireChartOptions>): WireChart => ({ circuit: false, options: { ...options, hears: ['sketchesChanged'], sketches: [level], ...change } });
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...drawing({}), definition: definition(), generation: 1 }));
        const strike = (key: string): void => {
            element.querySelector('.ex-chart-sketch-stop')?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        };
        const count = (): number => element.querySelectorAll('.ex-chart-sketch').length;
        strike('Delete');
        expect([dotnet.heard, count()]).toEqual([[{ kind: 'sketchesChanged', payload: { raised: 1, sketches: [] } }], 0]);
        // Written before .NET had heard it, so it does not bring back what the user took away (spine rule 6).
        await chart.update(JSON.stringify(drawing({ title: 'Bonds' })));
        expect(count()).toBe(0);
        // .NET heard it, and its page undid it.
        await chart.update(JSON.stringify(drawing({ title: 'Bonds', sketchesHeard: 1 })));
        expect(count()).toBe(1);
        // A page that hears nothing has a chart nobody draws on.
        await chart.update(JSON.stringify(drawing({ hears: [], sketchesHeard: 1 })));
        expect([count(), element.querySelector('.ex-chart-sketch-stop'), element.querySelector('.ex-chart-draw')]).toEqual([1, null, null]);
        chart.dispose();
    });

    it('ADR-0939: the periods a definition offers and the one a range says cross, and a press says the period and where it begins', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        // The days of 100 in a row, the last 2026-12-24.
        const days = Array.from({ length: 100 }, (_, i) => 739_973 - 99 + i);
        const wire = definition(series({ kind: 'level', x: days, y: days, names: null, rows: null }));
        const dated = { ...wire, axis: { ...wire.axis, values: 'dates' as const, periods: ['1 month', 'all'] } };
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...ranging({ range: { period: '1 month' } }), definition: dated, generation: 1 }));
        const pressed = (): (string | null)[] => [...element.querySelectorAll('.ex-chart-periods button')].map(button => button.getAttribute('aria-pressed'));
        expect(pressed()).toEqual(['true', 'false']);
        press(element, '.ex-chart-period-all');
        press(element, '.ex-chart-period-1-month');
        expect(dotnet.heard).toEqual([
            { kind: 'rangeChanged', payload: { generation: 1, raised: 1, range: null } },
            { kind: 'rangeChanged', payload: { generation: 1, raised: 2, range: { period: '1 month', from: 739_973 - 29 } } },
        ]);
        expect(pressed()).toEqual(['true', 'false']);
        chart.dispose();
    });

    it('ADR-0934: the Navigator a definition asks for and the whole it is a part of cross, the whole\'s own functions with it', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const whole = navigated(Array.from({ length: 101 }, (_, i) => i));
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...ranging({ range: { from: 20, to: 40 } }), definition: { ...navigated([20, 30, 40]), whole }, generation: 1 }));
        const said = (): (string | null)[] => [...element.querySelectorAll('.ex-chart-navigator-handle')].map(handle => handle.getAttribute('aria-valuenow'));
        expect(said()).toEqual(['20', '40']);
        const end = element.querySelector('.ex-chart-navigator-to');
        end?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        end?.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
        expect(dotnet.heard).toEqual([{ kind: 'rangeChanged', payload: { generation: 1, raised: 1, range: { from: 20, to: 100 } } }]);
        chart.dispose();
        const price = { module: './m.js', export: 'price' };
        expect(scriptsOf({ ...navigated([0, 1]), whole: navigated([0, 1], price) })).toEqual([price]);
    });

    it('ADR-0818: the Crosshair a definition asks for crosses', async () => {
        const element = root();
        const wire = definition(series({ kind: 'level', x: [0, 1, 2], names: null, rows: null }));
        const chart = await attachChart(element, new FakeDotNet(), JSON.stringify({ circuit: false, options, definition: { ...wire, axis: { ...wire.axis, crosshair: true } }, generation: 1 }));
        const said = (): (string | null)[] => [...element.querySelectorAll('.ex-chart-crosshair-text')].map(text => text.textContent);
        expect(said()).toEqual([]);
        element.querySelector<HTMLElement>('.ex-chart-reader')?.focus();
        expect(said()).toHaveLength(2);
        chart.dispose();
    });

    it('ADR-0933: a range .NET wrote before it had heard the last undoes nothing done since, and what zooms the chart crosses', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const wide = definition(series({ kind: 'level', x: Array.from({ length: 101 }, (_, i) => i), y: Array.from({ length: 101 }, (_, i) => i), names: null, rows: null }));
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...ranging({ zoom: 'wheel' }), definition: wide, generation: 1 }));
        const reader = element.querySelector('.ex-chart-reader');
        if (!(reader instanceof HTMLElement)) throw new Error('No reader.');
        const strike = (key: string): void => {
            for (const type of ['keydown', 'keyup']) reader.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
        };
        const shown = (): string | null | undefined => element.querySelector('.ex-chart-axes')?.textContent;
        reader.focus();
        strike('+');
        strike('+');
        const twice = { from: 0, to: 44 };
        expect(dotnet.heard).toEqual([
            { kind: 'rangeChanged', payload: { generation: 1, raised: 1, range: { from: 0, to: 67 } } }, { kind: 'rangeChanged', payload: { generation: 1, raised: 2, range: twice } },
        ]);
        const zoomed = shown();
        // The page handed back the first before .NET had heard the second.
        await chart.update(JSON.stringify(ranging({ zoom: 'wheel', title: 'Bonds', rangeHeard: 1, range: { from: 0, to: 67 } })));
        expect(shown()).toBe(zoomed);
        await chart.update(JSON.stringify(ranging({ zoom: 'wheel', title: 'Bonds', rangeHeard: 2, range: twice })));
        expect(shown()).toBe(zoomed);
        // One of the page's own stands.
        await chart.update(JSON.stringify(ranging({ zoom: 'wheel', title: 'Bonds', rangeHeard: 2, range: { from: 50, to: 100 } })));
        expect(shown()).not.toBe(zoomed);
        const hit = element.querySelector('.ex-chart-hit');
        const plain = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
        hit?.dispatchEvent(plain);
        expect(plain.defaultPrevented).toBe(true);
        await chart.update(JSON.stringify(ranging({ zoom: 'withCtrl', title: 'Bonds', rangeHeard: 2, range: { from: 50, to: 100 } })));
        const left = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
        hit?.dispatchEvent(left);
        expect(left.defaultPrevented).toBe(false);
        chart.dispose();
    });

    it('ADR-0931: the series the user follows is told by its key, and as null when it is let go, and the page\'s is paled round', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const wire = navigated([0, 1, 2]);
        const lines: WireDefinition = { ...wire, series: ['a', 'b'].flatMap(id => wire.series.map(own => ({ ...own, id, name: id.toUpperCase() }))) };
        const heard: WireChart = { circuit: false, options: { ...options, hears: ['followedSeriesChanged'], followedSeries: 'a' } };
        await attachChart(element, dotnet, JSON.stringify({ ...heard, definition: lines, generation: 1 }));
        const paled = (): (string | null)[] => [...element.querySelectorAll('.ex-chart-paler')].map(s => s.getAttribute('data-series'));
        expect(paled()).toEqual(['b']);
        element.querySelector('.ex-chart-legend-entry[data-series="b"]')?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
        expect(paled()).toEqual(['a']);
        element.dispatchEvent(new PointerEvent('pointerleave'));
        expect([paled(), dotnet.heard]).toEqual([['b'], [{ kind: 'followedSeriesChanged', payload: 'b' }, { kind: 'followedSeriesChanged', payload: null }]]);
    });

    it('ADR-0937: the positions that open, the names gone into and the whole list a click asks for cross as they are, whatever definition it was taken on', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const desks = desksOf(['Rates', 'FX']);
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...opening(['Americas']), definition: { ...desks, axis: { ...desks.axis, opens: [1] } }, generation: 1 }));
        expect([...element.querySelectorAll('.ex-chart-trail li')].map(li => li.textContent)).toEqual(['All', 'Americas']);
        clickAt(element, 0.25, 0.9);
        expect(dotnet.heard, 'Rates has nothing under it').toEqual([]);
        clickAt(element, 0.75, 0.9);
        expect(dotnet.heard).toEqual([{ kind: 'openedChanged', payload: ['Americas', 'FX'] }]);
        await chart.update(JSON.stringify({ ...opening(['Americas', 'FX']), definition: desks, generation: 2 }));
        expect(element.querySelector('.ex-chart-trail [aria-current]')?.textContent).toBe('FX');
        chart.dispose();
    });

    it('ADR-0932: charts told one name are read and narrowed together, each raising its own range, and nothing of the reading crosses', async () => {
        const told = (sync: string | null): WireChart => ({
            circuit: false, options: { ...options, hears: ['rangeChanged'], sync }, definition: definition(series({ kind: 'level', x: [0, 5, 10], names: null, rows: null })), generation: 1,
        });
        const nets = [new FakeDotNet(), new FakeDotNet(), new FakeDotNet()] as const;
        const elements = [root(), root(), root()] as const;
        const charts = await Promise.all([
            attachChart(elements[0], nets[0], JSON.stringify(told('one'))),
            attachChart(elements[1], nets[1], JSON.stringify(told('one'))),
            attachChart(elements[2], nets[2], JSON.stringify(told('two'))),
        ]);
        const read = (): (string | undefined)[] => elements.map(e => e.querySelector('.ex-chart-tooltip-position')?.textContent);
        const layer = elements[0].querySelector('.ex-chart-hit');
        if (!(layer instanceof HTMLElement)) throw new Error('No hit layer.');
        const send = (type: string, across: number): void => {
            const at: PointerEventInit & Pick<MouseEvent, 'offsetX' | 'offsetY'> = { offsetX: parseFloat(layer.style.width) * across, offsetY: 50, bubbles: true, pointerId: 1, button: 0 };
            layer.dispatchEvent(new PointerEvent(type, at));
        };
        send('pointermove', 0.5);
        expect(read()).toEqual(['5', '5', undefined]);
        expect(nets.flatMap(net => net.heard)).toEqual([]);
        send('pointerdown', 0.5);
        send('pointermove', 1);
        send('pointerup', 1);
        const narrowed = { kind: 'rangeChanged', payload: { generation: 1, raised: 1, range: { from: 5, to: 10 } } };
        expect(nets.map(net => net.heard)).toEqual([[narrowed], [narrowed], []]);
        // Handed another, a chart leaves those of the one before; and .NET's refusal of one's range returns the others'.
        const [first, second] = charts;
        first.dropRange(1);
        expect(nets[1].heard.at(-1)).toEqual({ kind: 'rangeChanged', payload: { generation: 1, raised: 2, range: null } });
        await second.update(JSON.stringify({ circuit: false, options: { ...options, sync: null } }));
        send('pointermove', 0);
        expect(read()).toEqual(['0', undefined, undefined]);
        charts.forEach(chart => { chart.dispose(); });
    });

    it('ADR-0935, spine rule 6: a selection .NET refused as made on replaced data is raised again once the new is drawn, in its terms and under its number', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({ ...selecting({}), definition: desksOf(['Rates', 'FX']), generation: 1 }));
        clickAt(element, 0.25, 0.9);
        // The names moved: the selection goes with its own, and .NET hears of it with the definition that moved it.
        const drawing = chart.update(JSON.stringify({ ...selecting({}), definition: desksOf(['Credit', 'FX', 'Rates']), generation: 2 }));
        const again = chart.raiseSelection();
        await Promise.all([drawing, again]);
        expect(dotnet.heard.map(h => h.payload)).toEqual([
            { generation: 1, raised: 1, selected: [{ id: 'bonds', positions: [0], rows: null }] },
            { generation: 2, raised: 2, selected: [{ id: 'bonds', positions: [2], rows: null }] },
            { generation: 2, raised: 3, selected: [{ id: 'bonds', positions: [2], rows: null }] },
        ]);
        chart.dispose();
    });

    it('ADR-0410, spine rule 6: ends typed into fields .NET drew, before the browser hears they were drawn, are the ones applied', async () => {
        const dotnet = new SlotDotNet();
        const chart = await attachChart(root(), dotnet, JSON.stringify({
            circuit: true, options: { ...options, hears: ['rangeChanged'], razorSlots: ['toolbar'] }, definition: definition(), generation: 1,
        } satisfies WireChart));
        const first = dotnet.last('toolbar');
        const contents = drawn(toolbarMarkup, first.version);
        chart.slotRendered(first.id, first.version, contents);
        press(contents, '[data-ex-command="exchart.filters"]');
        // .NET's render reaches the page, the fields in it, and the user types at once: that it was rendered is told a
        // message later, over the circuit.
        const opened = dotnet.last('toolbar');
        contents.innerHTML = filtersMarkup;
        contents.setAttribute('data-ex-version', String(opened.version));
        field(contents, '[data-ex-chart-from]').value = '2';
        field(contents, '[data-ex-chart-to] input').value = '8';
        chart.slotRendered(opened.id, opened.version, contents);
        expect([field(contents, '[data-ex-chart-from]').value, field(contents, '[data-ex-chart-to] input').value]).toEqual(['2', '8']);
        press(contents, '[data-ex-chart-apply]');
        expect(dotnet.calls.filter(call => call.method === 'Heard')).toEqual([{ method: 'Heard', args: ['rangeChanged', { generation: 1, raised: 1, range: { from: 2, to: 8 } }] }]);
        chart.dispose();
    });

    it('ADR-0410, ADR-0273: an end typed and not applied is kept while the range stands, and both ends are replaced when it moves', async () => {
        const dotnet = new SlotDotNet();
        const chart = await attachChart(root(), dotnet, JSON.stringify({
            circuit: false, options: { ...options, razorSlots: ['toolbar'] }, definition: definition(), generation: 1,
        } satisfies WireChart));
        const first = dotnet.last('toolbar');
        chart.slotRendered(first.id, first.version, drawn(toolbarMarkup, first.version));
        press(document.body, '[data-ex-command="exchart.filters"]');
        const opened = dotnet.last('toolbar');
        const filters = drawn(`${filtersMarkup}<button data-ex-command="exchart.table">Table</button>`, opened.version);
        chart.slotRendered(opened.id, opened.version, filters);
        const from = field(filters, '[data-ex-chart-from]');
        const to = field(filters, '[data-ex-chart-to] input');
        to.value = '7';
        press(filters, '[data-ex-chart-apply]');
        expect([from.value, to.value]).toEqual(['', '7']);
        // Typed and not applied: the table shown changes what the toolbar shows, and not the range, so the text stays.
        from.value = '3';
        press(filters, '[data-ex-command="exchart.table"]');
        expect(from.value).toBe('3');
        // Reset range moves the range, and both ends are replaced by it, the start the chart held unchanged among them.
        press(filters, '[data-ex-command="exchart.reset-range"]');
        expect([from.value, to.value]).toEqual(['', '']);
        chart.dispose();
    });

    it('ADR-0410, ADR-0281: a menu item runs its command and closes the menu, whose frame stays the chart\'s', async () => {
        const dotnet = new SlotDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({
            circuit: false, options: { ...options, razorSlots: ['menu'] }, definition: definition(), generation: 1,
        } satisfies WireChart));
        // Only the menu is the Consumer's: the toolbar is the chart's own.
        expect(element.querySelector('.ex-chart-toolbar')).not.toBeNull();
        element.querySelector('.ex-chart-stage')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
        const menu = dotnet.last('menu');
        expect(menu.data).toMatchObject({ name: 'Chart' });
        const contents = drawn('<button data-ex-command="exchart.table">View as table</button>', menu.version);
        chart.slotRendered(menu.id, menu.version, contents);
        expect(contents.parentElement?.getAttribute('role')).toBe('menu');
        press(contents, '[data-ex-command="exchart.table"]');
        expect(element.querySelector('.ex-chart-menu')).toBeNull();
        expect(element.querySelector('table')).not.toBeNull();
        await Promise.resolve();
        expect(dotnet.calls.at(-1)).toEqual({ method: 'UnmountSlot', args: [menu.id] });
        chart.dispose();
    });

    it('ADR-0005: a toolbar carrying more categories than a circuit\'s message holds crosses as a held call', async () => {
        const dotnet = new SlotDotNet();
        const labels = Array.from({ length: 4000 }, (_, i) => `Category ${String(i)}`);
        const wire = definition(series({ kind: 'level', x: [0, 1], y: [1, 2], names: null, rows: null }));
        const chart = await attachChart(root(), dotnet, JSON.stringify({
            circuit: true, options: { ...options, razorSlots: ['toolbar'] }, definition: { ...wire, axis: { ...wire.axis, values: 'labels', labels } }, generation: 1,
        } satisfies WireChart));
        const toolbar = dotnet.last('toolbar');
        chart.slotRendered(toolbar.id, toolbar.version, drawn(toolbarMarkup, toolbar.version));
        press(document.body, '[data-ex-command="exchart.filters"]');
        const held = dotnet.calls.at(-1);
        if (held === undefined) throw new Error('Nothing crossed.');
        expect(held.method).toBe('Held');
        expect(held.args[0]).toBe('UpdateSlot');
        const { held: number } = held.args[1] as { held: number };
        const taken = await chart.take(number);
        expect(taken.byteLength).toBeGreaterThan(0);
        chart.dispose();
    });
});

const only = (...each: readonly WireUpdate[]): WireUpdates => ({ each, texts: null });
const line = (overrides: Partial<WireSeries> = {}): WireDefinition => definition(series({ kind: 'level', x: [0, 1, 2], y: [3, 4, 5], names: null, rows: null, ...overrides }));

describe('a chart .NET sends what came alone (ADR-0938)', () => {
    const none: WireUpdate = { points: [], bars: [], from: null, referenceLines: null, eventMarks: null, notes: null };
    const came = (x: number, y: number | null, texts: WireUpdate['points'][number]['texts'] = null): WireUpdate =>
        ({ ...none, points: [{ id: 'bonds', x: [x], y: [y], names: null, rows: null, parts: null, texts }] });

    it('ADR-0938: every part of an update crosses, and what it leaves as it was crosses as none', () => {
        const wire = { ...line(), notes: ['Before'] };
        const before = readDefinition(wire);
        const point = readUpdates(before, only(came(3, 6)), new HeldTexts());
        expect(point.series[0]?.points.map(p => [p.x, p.y])).toEqual([[0, 3], [1, 4], [2, 5], [3, 6]]);
        expect(point.notes).toEqual(['Before']);
        const all: WireUpdate = {
            ...came(4, null), from: 1, notes: ['After'], eventMarks: [{ at: 2, name: 'Fix', text: null, series: null, tone: null }],
            referenceLines: [{ name: 'Limit', at: 5, from: null, to: null, axis: 'left', panel: null, tone: 'negative', reach: true, method: null }],
        };
        const next = readUpdates(point, only(all), new HeldTexts());
        expect(next.series[0]?.points.map(p => [p.x, p.y])).toEqual([[1, 4], [2, 5], [3, 6], [4, null]]);
        expect([next.notes, next.eventMarks.map(m => m.name), next.referenceLines.map(l => l.at)]).toEqual([['After'], ['Fix'], [5]]);
        expect(next.updatesSince(before)).toHaveLength(2);
        const bars = definition(series({ kind: 'priceRange', x: [], y: [], names: null, rows: null, bars: [[1, 10, 12, 9, 11, 5]] }));
        const candles = readDefinition({ ...bars, axis: { ...bars.axis, values: 'dates' } });
        const row = readUpdates(candles, only({ ...none, bars: [{ id: 'bonds', bars: [[2, 11, 13, 10, 12, null]] }] }), new HeldTexts()).series[0];
        expect(row?.bars.map(b => [b.x, b.open, b.high, b.low, b.close, b.volume])).toEqual([[1, 10, 12, 9, 11, 5], [2, 11, 13, 10, 12, null]]);
    });

    it('ADR-0938, ADR-0370: a value that came is written by the text it came with, in place of one the number had before it was let go of', () => {
        const texts = new HeldTexts();
        const before = readDefinition(line({ texts: [[3, '3.00']] }), undefined, texts);
        const written = (value: number): string | undefined => before.series[0]?.format?.(value);
        readUpdates(before, only(came(3, 6.5, [[6.5, '6.50']]), came(0, 7, [[7, '7']])), texts);
        expect([3, 6.5, 7].map(written)).toEqual(['3.00', '6.50', '7']);
        readUpdates(before, only(came(4, 3, [[3, '3']])), texts);
        expect(written(3)).toBe('3');
        // Of all it was sent, what is still held is all it keeps.
        readUpdates(before, { each: [came(5, 8, [[8, '8.00']])], texts: [{ id: 'bonds', texts: [[8, '8.00']] }] }, texts);
        expect([6.5, 8].map(written)).toEqual(['6.5', '8.00']);
        expect(() => { texts.add('fx', []); }).toThrow('Internal: .NET sent texts for \'fx\', which it had not said it writes.');
        expect(() => { texts.keep('fx', []); }).toThrow('Internal: .NET sent texts for \'fx\'');
    });

    it('ADR-0938: the chart is drawn with what came, marked unless the page wants none, and a click is on its number', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const chart = await attachChart(element, dotnet, JSON.stringify({ circuit: false, options, definition: line(), generation: 1 } satisfies WireChart));
        expect(await chart.updateBy(JSON.stringify({ circuit: false, options, updates: only(came(3, 6)), generation: 2 } satisfies WireChart))).toBe(true);
        expect(element.querySelectorAll('.ex-chart-updated-mark')).toHaveLength(1);
        clickAt(element, 1, 0);
        expect(dotnet.heard).toEqual([{ kind: 'pointClick', payload: { generation: 2, seriesId: 'bonds', position: 3, row: null } }]);
        await chart.updateBy(JSON.stringify({ circuit: false, options: { ...options, marksUpdates: false }, updates: only(came(4, 6)), generation: 3 } satisfies WireChart));
        expect(element.querySelector('.ex-chart-updated-mark')).toBeNull();
        chart.dispose();
    });

    it('ADR-0963: the chart moves as .NET says, and not where it says nothing', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: false }));
        const element = root();
        const isMoving = (): boolean => element.querySelector('.ex-chart-moving') !== null || element.classList.contains('ex-chart-moving');
        const chart = await attachChart(element, new FakeDotNet(), JSON.stringify({ circuit: false, options, definition: beginningAt(5), generation: 1 } satisfies WireChart));
        await chart.update(JSON.stringify({ circuit: false, options, definition: beginningAt(7), generation: 2 } satisfies WireChart));
        expect(isMoving()).toBe(false);
        const moved = { ...options, motion: { duration: 250, opening: false } };
        await chart.update(JSON.stringify({ circuit: false, options: moved, definition: beginningAt(9), generation: 3 } satisfies WireChart));
        expect(isMoving()).toBe(true);
        chart.dispose();
        vi.unstubAllGlobals();
    });

    it('ADR-1022: a chart as wide as its parent draws what it is told, and a refusal in its place is as wide', async () => {
        let report: ((width: number) => void) | undefined;
        vi.stubGlobal('ResizeObserver', class {
            constructor(tell: ResizeObserverCallback) {
                report = width => { tell([{ contentBoxSize: [{ inlineSize: width, blockSize: 400 }] } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); };
            }

            observe(): void { /* the test reports */ }
            disconnect(): void { report = undefined; }
        });
        const element = root();
        const stretched: WireChartOptions = { ...options, width: 'stretch', hears: ['parentWithoutWidth'] };
        const dotnet = new FakeDotNet();
        const chart = await attachChart(element, dotnet, JSON.stringify({ circuit: false, options: stretched, definition: line(), generation: 1 } satisfies WireChart));
        expect([element.style.width, element.querySelector('.ex-chart-svg')?.getAttribute('width')]).toEqual(['100%', null]);
        report?.(0);
        await vi.waitFor(() => { expect(dotnet.heard).toEqual([{ kind: 'parentWithoutWidth', payload: null }]); });
        report?.(510);
        await vi.waitFor(() => { expect(element.querySelector('.ex-chart-svg')?.getAttribute('width')).toBe('510'); });
        const refused = line({ formatScript: { module: '/no-such-module.js', export: 'write' } });
        await chart.update(JSON.stringify({ circuit: false, options: stretched, definition: refused, generation: 2 } satisfies WireChart));
        expect(element.querySelector<HTMLElement>('.ex-chart-source-refusal')?.parentElement?.style.width).toBe('100%');
        expect(report).toBeUndefined();
        chart.dispose();
        vi.unstubAllGlobals();
    });

    it('ADR-0938, ADR-0420: where a script was refused in the chart\'s place there is nothing to update, and .NET is told to send it whole', async () => {
        const dotnet = new FakeDotNet();
        const element = root();
        const refused = line({ formatScript: { module: '/no-such-module.js', export: 'write' } });
        const chart = await attachChart(element, dotnet, JSON.stringify({ circuit: false, options, definition: refused, generation: 1 } satisfies WireChart));
        expect(element.querySelector('.ex-chart-source-refusal')).not.toBeNull();
        expect(await chart.updateBy(JSON.stringify({ circuit: false, options, updates: only(came(3, 6)), generation: 2 } satisfies WireChart))).toBe(false);
        expect(element.querySelector('.ex-chart-source-refusal')).not.toBeNull();
        await chart.update(JSON.stringify({ circuit: false, options, definition: line(), generation: 2 } satisfies WireChart));
        expect(element.querySelector('.ex-chart-source-refusal')).toBeNull();
        expect(await chart.updateBy(JSON.stringify({ circuit: false, options, updates: only(came(3, 6)), generation: 3 } satisfies WireChart))).toBe(true);
        chart.dispose();
    });
});
