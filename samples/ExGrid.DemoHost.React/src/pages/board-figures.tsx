import type { ReactElement } from 'react';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';
import { useQuery } from '../router';

const board = readBoard(`{"version": 1,
 "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "budget", "type": "decimal"}]}},
 "views": [
   {"id": "total", "title": "Notional", "figure": {"data": "trades", "column": "pnl", "format": "#,##0.00", "tone": "sign",
     "compare": {"label": "Budget", "column": "budget", "tone": "sign"}, "trend": {"by": "month"}}},
   {"id": "share", "title": "Rates' share", "figure": {"data": "trades", "column": "budget", "format": "0.0%",
     "where": {"desk": ["Rates"]}, "per": {"where": {"desk": null}}}},
   {"id": "count", "title": "Trades", "figure": {"data": "trades", "column": "desk", "aggregation": "count"}},
   {"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}],
     "values": [{"field": "budget", "aggregation": "sum", "numberFormat": "#,##0"}]}}}],
 "layout": [{"views": ["total", "share", "count"]}, {"views": ["byDesk"], "height": 160}]}`);
const trades = boardInput(board, 'trades');
if (trades === undefined) throw new Error('The Board declares no input \'trades\'.');
const data = Object.freeze({
    trades: trades.fromJson(`[{"desk": "Rates", "month": "Oct", "pnl": "-1234567890.12", "budget": 1500000}, {"desk": "FX", "month": "Nov", "pnl": "-765432109.88", "budget": 500000},
        {"desk": "Rates", "month": "Dec", "pnl": "-34567890.12", "budget": 1500000}]`),
});

/** A Board of figures (ADR-0760) in a box as wide as `?width=` says, or, with `?fit=1`, as wide as what it holds, as the
 * Wrappers' surface is. */
export function BoardFigures(): ReactElement {
    const width = useQuery('width');
    const fit = useQuery('fit') === '1';
    return (
        <>
            <DemoNav route="board-figures" />
            <h1>Figures on a Board</h1>
            <div id="box" style={fit ? { display: 'inline-flex' } : { width: `${width === undefined ? '900' : width}px` }}>
                <ExBoard board={board} data={data} width={900} />
            </div>
        </>
    );
}
