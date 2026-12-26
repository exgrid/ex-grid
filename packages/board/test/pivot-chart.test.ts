// @vitest-environment happy-dom
// The chart of one of a Board's pivots (ADR-0895), drawn: what the shared cases of tests/cases/board/pivot-chart-*.json cannot
// reach, that it is made from its pivot's report and follows it. The charts and the pivots are stand-ins, as in create-board.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChartOptions } from '@ex-grid/chart';
import type { GridOptions, GridSelection } from '@ex-grid/core';
import type { PivotViewOptions } from '@ex-grid/pivot';
import { readPivotLayoutJson, SnapshotPivotSource, type PivotSource } from '@ex-grid/pivot-engine';
import { BoardDrawing, type BoardMounts } from '../src/create-board';
import { BoardDiff, boardInput, readBoard, type BoardSource, type ShapedRow } from '../src/index';

const layout = (rows: string, columns: string) => `{"version": 1, "rows": [{"field": "${rows}"}], "columns": [{"field": "${columns}"}], "values": [{"field": "pnl", "aggregation": "sum"}]}`;

const boardOf = (views: string, rest: string) => readBoard(`{"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "quarter", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "bars", "chart": {"pivot": "byDesk", "stack": true}},
    {"id": "byDesk", "pivot": {"data": "trades", "layout": ${layout('desk', 'quarter')}}}${views}],
  "layout": [{"views": ["bars", "byDesk"], "height": 300}${rest}}`);

const board = boardOf(', {"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0"}]}}',
    ', {"views": ["blotter"]}], "links": [{"from": "blotter", "to": ["byDesk"], "on": ["desk"]}]');
const alone = boardOf('', ']');

function declared() {
    const input = boardInput(board, 'trades');
    if (input === undefined) throw new Error('No input trades.');
    return input;
}

function trades() {
    const input = declared();
    return input.fromJson(`[{"desk": "Rates", "quarter": "Q1", "pnl": 100}, {"desk": "Rates", "quarter": "Q2", "pnl": 75}, {"desk": "FX", "quarter": "Q1", "pnl": -50}]`);
}

const drawn: BoardDrawing[] = [];
afterEach(() => { for (const drawing of drawn.splice(0)) drawing.destroy(); });

// What the Board does not call of a handle is not there, so a call of it fails by name.
const stand = (take: (options: never) => void, destroy = () => { /* a stand-in holds nothing */ }): never => {
    const handle: unknown = { update: take, destroy };
    return handle as never;
};

function draw(options: { readonly diff?: BoardDiff; readonly source?: BoardSource } = {}) {
    const charts: { options: ChartOptions; destroyed: boolean }[] = [];
    const pivots: PivotViewOptions[] = [];
    const grids: GridOptions<ShapedRow>[] = [];
    const diffs: BoardDiff[] = [];
    const mounts: BoardMounts = {
        chart: (_, given) => {
            const at = { options: given, destroyed: false };
            charts.push(at);
            return stand((next: ChartOptions) => { at.options = next; }, () => { at.destroyed = true; });
        },
        pivot: (_, given) => { pivots.push(given); return stand((next: PivotViewOptions) => { pivots.push(next); }); },
        grid: (_, given) => { grids.push(given); return stand((next: GridOptions<ShapedRow>) => { grids.push(next); }); },
        sheet: () => { throw new Error('This Board has no sheet.'); },
    };
    const element = document.createElement('div');
    const { diff, source } = options;
    const drawing = new BoardDrawing(element, {
        board: source === undefined ? board : alone, locale: 'invariant', width: 1000, onDiff: one => { diffs.push(one); }, ...(diff === undefined ? {} : { diff }),
        ...(source === undefined ? { data: { trades: trades() } } : { data: {}, sources: { trades: source } }),
    }, mounts);
    drawn.push(drawing);
    const chart = () => { const [one] = charts; if (one === undefined) throw new Error('No chart is drawn yet.'); return one; };
    /** Each series drawn, its figures by the name of their position. */
    const figures = (): Record<string, Record<string, unknown>> => {
        const { axis, series } = chart().options.definition;
        return Object.fromEntries(series.map(one => [one.name, Object.fromEntries(one.points.map(point => [axis.labels[point.x], point.y]))]));
    };
    const layOut = (text: string) => { pivots.at(-1)?.onLayoutChanged?.({ layout: readPivotLayoutJson(text) }); };
    return { element, drawing, charts, chart, pivots, grids, diffs, figures, layOut };
}

describe('the chart of a pivot of the Board', () => {
    it('ADR-0895: is made from the pivot\'s report, stacked as the Board says, at its share of the width', async () => {
        const { figures, chart } = draw();
        await vi.waitFor(() => { expect(figures()).toEqual({ Q1: { FX: -50, Rates: 100 }, Q2: { FX: 0, Rates: 75 } }); });
        expect(chart().options).toMatchObject({ title: 'Sum of pnl', height: 300, hiddenSeries: [], range: null });
        expect(chart().options.definition.series.map(one => one.stack)).toEqual(['Sum of pnl', 'Sum of pnl']);
    });

    it('ADR-0895: is made again as the user lays the pivot out, and returns to its whole', async () => {
        const { figures, chart, layOut, diffs } = draw();
        await vi.waitFor(() => { expect(Object.keys(figures())).toEqual(['Q1', 'Q2']); });
        chart().options.onRangeChanged?.({ from: 0, to: 0 });
        expect(chart().options.range).toEqual({ from: 0, to: 0 });
        expect(diffs.at(-1)?.charts.get('bars')?.range).toEqual({ from: 0, to: 0 });
        layOut(layout('quarter', 'desk'));
        await vi.waitFor(() => { expect(figures()).toEqual({ FX: { Q1: -50, Q2: 0 }, Rates: { Q1: 100, Q2: 75 } }); });
        expect(chart().options.range).toBeNull();
        expect(diffs.at(-1)?.charts.has('bars')).toBe(false);
    });

    it('ADR-0895: follows the rows a link lets through to its pivot', async () => {
        const { figures, grids } = draw();
        await vi.waitFor(() => { expect(Object.keys(figures())).toEqual(['Q1', 'Q2']); });
        const row = { topRow: 2, leftColumn: 0, rowCount: 1, columnCount: 1 };
        grids.at(-1)?.onSelectionChanged?.({ ranges: [row] } as unknown as GridSelection);
        await vi.waitFor(() => { expect(figures()).toEqual({ Q1: { FX: -50 } }); });
    });

    it('ADR-0895: keeps what the user chose of a Board drawn again', async () => {
        const { chart, figures } = draw({ diff: BoardDiff.read('{"version":1,"views":{"bars":{"chart":{"hidden":["q"],"range":{"from":1}}}}}') });
        await vi.waitFor(() => { expect(Object.keys(figures())).toEqual(['Q1', 'Q2']); });
        expect(chart().options).toMatchObject({ hiddenSeries: ['q'], range: { from: 1 } });
    });

    it('ADR-0895: is made from a pivot source held on a server, and says why where that does not answer', async () => {
        const held = new SnapshotPivotSource(trades());
        let away = false;
        const pivot: PivotSource = {
            fields: held.fields, features: held.features, items: (query, signal) => held.items(query, signal), details: (query, signal) => held.details(query, signal),
            aggregate: (query, signal) => (away ? Promise.reject(new Error('the server is away')) : held.aggregate(query, signal)),
        };
        const { element, figures, layOut } = draw({ source: { shape: () => Promise.resolve(declared().shape), fetch: () => Promise.reject(new Error('no grid asks')), pivot: () => pivot } });
        await vi.waitFor(() => { expect(figures()).toEqual({ Q1: { FX: -50, Rates: 100 }, Q2: { FX: 0, Rates: 75 } }); });
        away = true;
        layOut(layout('quarter', 'desk'));
        // The last chart is of another report than the pivot's now, so it is not left standing beside it.
        await vi.waitFor(() => { expect(element.querySelector('[data-ex-view="bars"] [role="alert"]')?.textContent).toBe('The chart cannot be made: the server is away'); });
        expect(element.querySelector('[data-ex-view="bars"] .ex-board-chart')).toBeNull();
        away = false;
        layOut(layout('desk', 'quarter'));
        await vi.waitFor(() => { expect(element.querySelector('[data-ex-view="bars"] .ex-board-chart')).not.toBeNull(); });
        expect(element.querySelector('[role="alert"]')).toBeNull();
    });

    it('ADR-0895: lets its chart go with the Board', async () => {
        const { figures, chart, drawing } = draw();
        await vi.waitFor(() => { expect(Object.keys(figures())).toEqual(['Q1', 'Q2']); });
        drawing.destroy();
        expect(chart().destroyed).toBe(true);
    });
});
