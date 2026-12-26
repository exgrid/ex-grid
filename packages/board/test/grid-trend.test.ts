// What the `trend` of a grid's column draws in its cells (ADR-0958). How it is read, refused and said is the shared cases',
// tests/cases/board/grid-trend.json.
import { describe, expect, it } from 'vitest';
import type { CellSparkline } from '@ex-grid/core';
import { BoardInput, readJsonText } from '@ex-grid/data';
import { bindBoard, bindBoardThrough, readBoard, type BoardSource, type BoundGridView } from '../src/index';
import { trendSparklines } from '../src/grid-trend';

const declaration = '{"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}, {"name": "jan", "type": "integer"}, {"name": "feb", "type": "integer"}]}';
const trades = BoardInput.read('trades', readJsonText(declaration), 'inputs.trades');
type Trade = readonly [desk: string, day: string | null, pnl: number | null, jan?: number | null, feb?: number | null];

function drawer(columns: readonly unknown[], rows: readonly Trade[], spec: Record<string, unknown> = {}): (row: number, column?: string) => CellSparkline | undefined {
    const board = readBoard(JSON.stringify({
        version: 1, inputs: { trades: JSON.parse(declaration) as unknown },
        views: [{ id: 't', grid: { data: 'trades', columns, ...spec } }], layout: [{ views: ['t'] }],
    }));
    const bound = bindBoard(board, { trades: trades.fromJson(JSON.stringify(rows.map(([desk, day, pnl, jan = null, feb = null]) => ({ desk, day, pnl, jan, feb })))) });
    const view = bound.view('t') as BoundGridView;
    const sparkline = trendSparklines(view.view.trends, view.view.grid, trades.shape, 'invariant');
    return (row, name = 'pnl') => {
        const column = view.columns.find(one => one.name === name);
        const shown = view.source.snapshot().window[row];
        if (column === undefined || shown === undefined) throw new Error(`No cell in row ${String(row)}, column '${name}'.`);
        return sparkline(shown, column);
    };
}

const alongDays = (trend: Record<string, unknown> = {}, aggregation = 'sum'): readonly unknown[] =>
    [{ column: 'desk' }, { column: 'pnl', format: '#,##0', aggregation, trend: { by: 'day', every: 'month', ...trend } }];
const grouped = { groupBy: ['desk'] };
// FX's group stands above Rates's, by name.
const year: readonly Trade[] = [
    ['Rates', '2026-03-02', 40], ['FX', '2026-01-05', 5], ['Rates', '2026-01-06', 1000], ['Rates', '2026-01-20', 500], ['Rates', '2026-02-10', -200], ['FX', '2026-03-31', 7], ['FX', null, 9],
];

// Where each column of a drawing begins across, zero's line among them.
function starts(sparkline: CellSparkline | undefined): readonly number[] {
    if (sparkline === undefined) throw new Error('The cell draws nothing.');
    return sparkline.paths.flatMap(({ d }) => [...d.matchAll(/M([\d.]+) /g)].map(match => Number(match[1])));
}

const days = (count: number): readonly Trade[] => Array.from({ length: count }, (_, i): Trade => ['FX', new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), i + 1]);

const width = (count: number, as: string): number | undefined => drawer(alongDays({ every: 'day', as }), days(count), grouped)(0)?.widthPx;

describe("ADR-0958: a grid draws a column's trend beside its number", () => {
    it('ADR-0958: each group and the grand total draw their figure of each month, in the order of the months and not of the rows', () => {
        const at = drawer(alongDays(), year, grouped);
        expect(at(1)?.label).toBe('Line over day by month: from 1,500 at 2026-01 to 40 at 2026-03, lowest -200 at 2026-02, highest 1,500 at 2026-01');
        // A row with no day stands nowhere along the line, and is in the figure beside it.
        expect(at(2)?.label).toBe('Line over day by month: from 1,505 at 2026-01 to 47 at 2026-03, lowest -200 at 2026-02, highest 1,505 at 2026-01');
    });

    it('ADR-0958: a month a group has no row of is a gap, at the place it has in every other row', () => {
        const at = drawer(alongDays({ as: 'columns' }), year, grouped);
        const [fx, rates] = [at(0), at(1)];
        expect(fx?.label).toBe('Columns over day by month: from 5 at 2026-01 to 7 at 2026-03, lowest 5 at 2026-01, highest 7 at 2026-03');
        // The third month's column begins at one place in both, though FX draws two columns and Rates three.
        const [ofRates, ofFx] = [starts(rates).filter(x => x > 60), starts(fx).filter(x => x > 60)];
        expect(ofFx).toEqual(ofRates);
        expect(ofFx).toHaveLength(1);
    });

    it('ADR-0958: a count of a month without rows is 0, which is what it counts', () => {
        const at = drawer(alongDays({}, 'count'), year, grouped);
        expect(at(0)?.label).toBe('Line over day by month: from 1 at 2026-01 to 1 at 2026-03, lowest 0 at 2026-02, highest 1 at 2026-01');
    });

    it('ADR-0958: a row of the data draws none along a column, nor does a group gathered by it', () => {
        const at = drawer(alongDays(), year, { ...grouped, openLevels: 1 });
        expect([at(0), at(1)].map(sparkline => sparkline !== undefined)).toEqual([true, false]);
        const columns = [{ column: 'desk' }, { column: 'day' }, { column: 'pnl', format: '0', aggregation: 'sum', trend: { by: 'day' } }];
        const inner = drawer(columns, year, { groupBy: ['desk', 'day'], openLevels: 1 });
        expect([inner(0), inner(1)].map(sparkline => sparkline !== undefined)).toEqual([true, false]);
    });

    it('ADR-0958: the places are those of the input, whatever the grid opens on', () => {
        const at = drawer(alongDays({ as: 'columns' }), year, { ...grouped, where: { desk: ['FX'] } });
        const whole = drawer(alongDays({ as: 'columns' }), year, grouped);
        expect(at(0)).toEqual(whole(0));
    });

    it('ADR-0958: along a text the places stand as the data first shows them', () => {
        const columns = [{ column: 'day' }, { column: 'pnl', format: '0', aggregation: 'sum', trend: { by: 'desk' } }];
        expect(drawer(columns, [['b', null, 1], ['a', null, 2], ['b', null, 3]])(3)?.label).toBe('Line over desk: from 4 at b to 2 at a, lowest 2 at a, highest 4 at b');
    });

    it("ADR-0958: several columns of a row draw in every row, a group's as its column aggregates", () => {
        const columns = [{ column: 'desk' }, { column: 'feb', aggregation: 'sum', trend: { of: ['jan', 'feb'], as: 'columns' } }];
        const at = drawer(columns, [['FX', null, null, 1000, 3], ['FX', null, null, null, 4]], { ...grouped, openLevels: 1 });
        expect([0, 1, 2].map(row => at(row, 'feb')?.label)).toEqual([
            'Columns over jan and feb: from 1,000 at jan to 7 at feb, lowest 7 at feb, highest 1,000 at jan',
            'Columns over jan and feb: from 1,000 at jan to 3 at feb, lowest 3 at feb, highest 1,000 at jan',
            'Columns over jan and feb: 4 at feb',
        ]);
    });

    it('ADR-0958: a row with no number at all draws nothing', () => {
        expect(drawer(alongDays(), [['FX', '2026-01-01', null], ['FX', '2026-02-01', null]], grouped)(0)).toBeUndefined();
    });

    it('ADR-0958: a line is 100 pixels wide and columns as wide as there are, between 72 and 180', () => {
        expect([width(60, 'line'), width(12, 'columns'), width(20, 'columns'), width(60, 'winLoss')]).toEqual([100, 72, 120, 180]);
    });

    it('ADR-0958: over a server a row draws its own columns, from a page that must hold them', async () => {
        const asked: string[][] = [];
        const server: BoardSource = {
            shape: () => Promise.resolve(trades.shape),
            fetch: () => {
                asked.push(['fetched']);
                return Promise.resolve({ rows: trades.fromJson('[{"desk": "FX", "day": null, "pnl": 1, "jan": 2, "feb": 5}]'), start: 0, totalCount: 1 });
            },
        };
        const board = readBoard(`{"version": 1, "inputs": {"trades": ${declaration}}, "layout": [{"views": ["t"]}],
            "views": [{"id": "t", "grid": {"data": "trades", "columns": [{"column": "pnl", "format": "0", "trend": {"of": ["jan", "feb"]}}]}}]}`);
        const bound = await bindBoardThrough(board, {}, { trades: server });
        const view = bound.view('t') as BoundGridView;
        await expect.poll(() => view.source.snapshot().window.length).toBe(1);
        const [row, column] = [view.source.snapshot().window[0], view.columns[0]];
        if (row === undefined || column === undefined) throw new Error('No cell.');
        expect(trendSparklines(view.view.trends, view.view.grid, trades.shape, 'invariant')(row, column)?.label).toBe('Line over jan and feb: from 2 at jan to 5 at feb, lowest 2 at jan, highest 5 at feb');
        bound.dispose();
    });
});
