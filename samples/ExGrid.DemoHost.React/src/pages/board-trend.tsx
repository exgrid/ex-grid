import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

const board = readBoard(`{"version": 1, "title": "How each one got there",
 "inputs": {
   "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}, {"name": "notional", "type": "decimal"}]},
   "flows": {"columns": [{"name": "client", "type": "text"}, {"name": "jan", "type": "decimal"}, {"name": "feb", "type": "decimal"}, {"name": "mar", "type": "decimal"}, {"name": "apr", "type": "decimal"}]}},
 "views": [
   {"id": "desks", "title": "Desks by month", "grid": {"data": "trades", "groupBy": ["desk"],
     "columns": [{"column": "desk", "header": "Desk", "width": 140}, {"column": "day", "header": "Day", "format": "yyyy-mm-dd"},
                 {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month"}},
                 {"column": "notional", "header": "Notional", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month", "as": "columns"}}]}},
   {"id": "clients", "title": "Net flow by client", "grid": {"data": "flows",
     "columns": [{"column": "client", "header": "Client", "width": 140}, {"column": "apr", "header": "April", "format": "#,##0", "trend": {"of": ["jan", "feb", "mar", "apr"]}}]}}],
 "layout": [{"views": ["desks"], "height": 320}, {"views": ["clients"], "height": 180}]}`);

function rowsOf(input: string, rows: readonly object[]) {
    const declared = boardInput(board, input);
    if (declared === undefined) throw new Error(`The Board declares no input '${input}'.`);
    return declared.fromJson(JSON.stringify(rows));
}

// Three desks with a trade a month, FX with none in March; and three clients, one with April's number alone.
const desks = ['Rates', 'FX', 'Credit'] as const;
const data = Object.freeze({
    trades: rowsOf('trades', Array.from({ length: 36 }, (_, i) => ({
        desk: desks[i % 3], day: `2026-${String(Math.floor(i / 3) + 1).padStart(2, '0')}-15`, pnl: String((i * 7919) % 90001 - 30000), notional: String((1 + i * 31 % 9) * 1_250_000),
    })).filter(trade => trade.desk !== 'FX' || !trade.day.startsWith('2026-03'))),
    flows: rowsOf('flows', [
        { client: 'Alder', jan: '120000', feb: '150000', mar: '140000', apr: '180000' },
        { client: 'Birch', jan: '-80000', feb: '-20000', mar: '30000', apr: '60000' },
        { client: 'Cedar', jan: null, feb: null, mar: null, apr: '-50000' },
    ]),
});

/** The page /board-trend, React's alone (ADR-0958): a Board whose grids draw a small line, or small columns, beside a number. */
export function BoardTrend(): ReactElement {
    return (
        <>
            <DemoNav route="board-trend" />
            <h1>A trend beside each number</h1>
            <ExBoard board={board} data={data} width={900} temporal={Temporal} />
        </>
    );
}
