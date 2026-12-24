import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import type { Snapshot } from '@ex-grid/data';
import { DemoNav } from '../demo-nav';

const clickBoard = readBoard(`{"version": 1, "title": "Where the P&L comes from",
 "inputs": {
   "desks": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]},
   "months": {"columns": [{"name": "month", "type": "date"}, {"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]},
   "trades": {"columns": [{"name": "id", "type": "text"}, {"name": "desk", "type": "text"},
                          {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
 "views": [
   {"id": "byDesk", "title": "By desk", "chart": {"version": 1, "axis": {"values": "labels"},
     "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "desks", "x": "desk", "y": "pnl", "format": "#,##0,\\"k\\""}]}},
   {"id": "byMonth", "title": "By month and desk", "chart": {"version": 1, "axis": {"values": "dates"},
     "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "months", "x": "month", "y": "pnl",
                 "split": "desk", "stack": "all", "format": "#,##0,\\"k\\""}]}},
   {"id": "sizes", "title": "How large each trade's P&L is", "chart": {"version": 1, "axis": {"values": "numbers", "bins": {"width": 25000}, "format": "#,##0,\\"k\\""},
     "series": [{"id": "trades", "name": "Trades", "kind": "amount", "data": "trades", "x": "pnl"}]}},
   {"id": "trades", "title": "Trades", "grid": {"data": "trades",
     "columns": [{"column": "id", "header": "Trade"}, {"column": "desk", "header": "Desk"}, {"column": "month", "header": "Month", "format": "mmm yyyy"},
                 {"column": "pnl", "header": "P&L", "format": "#,##0;(#,##0)"}]}}],
 "layout": [{"views": ["byDesk", "byMonth"], "widths": [2, 3], "height": 240}, {"views": ["sizes", "trades"], "height": 260}],
 "links": [{"from": "byDesk", "to": ["byMonth", "sizes", "trades"], "on": ["desk"]},
           {"from": "byMonth", "to": ["sizes", "trades"], "on": ["month", "desk"]},
           {"from": "sizes", "to": ["trades"], "on": ["id"]}]}`);

/** The JSON a query returned for each input: the totals and the trades they are of. */
const rows: Readonly<Record<string, string>> = {
    desks: `[{"desk": "Credit", "pnl": 396000}, {"desk": "Equity", "pnl": 90000}, {"desk": "Rates", "pnl": 85000}, {"desk": "FX", "pnl": 28000}]`,
    months: `[{"month": "2026-07-01", "desk": "Rates", "pnl": -153000}, {"month": "2026-07-01", "desk": "Credit", "pnl": 19000}, {"month": "2026-07-01", "desk": "FX", "pnl": 28000},
         {"month": "2026-07-01", "desk": "Equity", "pnl": 113000}, {"month": "2026-08-01", "desk": "Rates", "pnl": 53000}, {"month": "2026-08-01", "desk": "Credit", "pnl": 69000},
         {"month": "2026-08-01", "desk": "FX", "pnl": -26000}, {"month": "2026-08-01", "desk": "Equity", "pnl": 18000}, {"month": "2026-09-01", "desk": "Rates", "pnl": 117000},
         {"month": "2026-09-01", "desk": "Credit", "pnl": 47000}, {"month": "2026-09-01", "desk": "FX", "pnl": -30000}, {"month": "2026-09-01", "desk": "Equity", "pnl": 39000},
         {"month": "2026-10-01", "desk": "Rates", "pnl": 68000}, {"month": "2026-10-01", "desk": "Credit", "pnl": 261000}, {"month": "2026-10-01", "desk": "FX", "pnl": 56000},
         {"month": "2026-10-01", "desk": "Equity", "pnl": -80000}]`,
    trades: `[{"id": "T01", "desk": "Equity", "month": "2026-07-01", "pnl": 57000}, {"id": "T02", "desk": "Rates", "month": "2026-07-01", "pnl": -55000},
         {"id": "T03", "desk": "Credit", "month": "2026-07-01", "pnl": -53000}, {"id": "T04", "desk": "Equity", "month": "2026-07-01", "pnl": 56000},
         {"id": "T05", "desk": "FX", "month": "2026-07-01", "pnl": 2000}, {"id": "T06", "desk": "Credit", "month": "2026-07-01", "pnl": 72000},
         {"id": "T07", "desk": "Rates", "month": "2026-07-01", "pnl": -49000}, {"id": "T08", "desk": "FX", "month": "2026-07-01", "pnl": 26000},
         {"id": "T09", "desk": "Rates", "month": "2026-07-01", "pnl": -49000}, {"id": "T10", "desk": "Rates", "month": "2026-08-01", "pnl": 14000},
         {"id": "T11", "desk": "FX", "month": "2026-08-01", "pnl": -25000}, {"id": "T12", "desk": "Equity", "month": "2026-08-01", "pnl": 78000},
         {"id": "T13", "desk": "Rates", "month": "2026-08-01", "pnl": 39000}, {"id": "T14", "desk": "FX", "month": "2026-08-01", "pnl": -1000},
         {"id": "T15", "desk": "Equity", "month": "2026-08-01", "pnl": -60000}, {"id": "T16", "desk": "Credit", "month": "2026-08-01", "pnl": 57000},
         {"id": "T17", "desk": "Credit", "month": "2026-08-01", "pnl": 12000}, {"id": "T18", "desk": "Credit", "month": "2026-09-01", "pnl": 3000},
         {"id": "T19", "desk": "Equity", "month": "2026-09-01", "pnl": 30000}, {"id": "T20", "desk": "FX", "month": "2026-09-01", "pnl": -45000},
         {"id": "T21", "desk": "Credit", "month": "2026-09-01", "pnl": 44000}, {"id": "T22", "desk": "Rates", "month": "2026-09-01", "pnl": 44000},
         {"id": "T23", "desk": "FX", "month": "2026-09-01", "pnl": 15000}, {"id": "T24", "desk": "Rates", "month": "2026-09-01", "pnl": 73000},
         {"id": "T25", "desk": "Equity", "month": "2026-09-01", "pnl": 9000}, {"id": "T26", "desk": "Rates", "month": "2026-10-01", "pnl": -10000},
         {"id": "T27", "desk": "FX", "month": "2026-10-01", "pnl": 33000}, {"id": "T28", "desk": "Credit", "month": "2026-10-01", "pnl": 102000},
         {"id": "T29", "desk": "Credit", "month": "2026-10-01", "pnl": 159000}, {"id": "T30", "desk": "Rates", "month": "2026-10-01", "pnl": 78000},
         {"id": "T31", "desk": "Equity", "month": "2026-10-01", "pnl": -80000}, {"id": "T32", "desk": "FX", "month": "2026-10-01", "pnl": 23000}]`,
};

const clickBoardData: Readonly<Record<string, Snapshot>> = Object.fromEntries(clickBoard.inputs.map(input => {
    const json = rows[input.name];
    if (json === undefined) throw new Error(`No rows for input '${input.name}'.`);
    return [input.name, input.fromJson(json)];
}));

/** The page /board-click, React's alone (ADR-0936): the Docs Site's Board of three charts over a grid of trades, each chart starting a link. */
export function BoardClick(): ReactElement {
    return (
        <>
            <DemoNav route="board-click" />
            <h1>A Board narrowed from its charts</h1>
            <ExBoard board={clickBoard} data={clickBoardData} width={1000} locale="en-US" temporal={Temporal} />
        </>
    );
}
