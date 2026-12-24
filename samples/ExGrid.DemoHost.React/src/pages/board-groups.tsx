import { useState, type CSSProperties, type ReactElement } from 'react';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

const board = readBoard(`{"version": 1, "title": "Trades by desk",
 "inputs": {"trades": {"columns": [{"name": "tradeId", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
   {"name": "product", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "lots", "type": "integer"}]}},
 "views": [
   {"id": "blotter", "title": "Trades by desk and trader", "grid": {"data": "trades",
     "columns": [{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"}, {"column": "tradeId", "header": "Trades", "aggregation": "count"},
                 {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
                 {"column": "lots", "header": "Lots", "format": "#,##0.0", "aggregation": "average"}],
     "groupBy": ["desk", "trader"]}},
   {"id": "chosen", "title": "Trades of the rows selected", "grid": {"data": "trades",
     "columns": [{"column": "tradeId", "header": "Trade"}, {"column": "product", "header": "Product"},
                 {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"}]}}],
 "layout": [{"views": ["blotter", "chosen"], "widths": [2, 1], "height": 330}],
 "links": [{"from": "blotter", "to": ["chosen"], "on": ["desk", "trader"]}],
 "outputs": {"approved": {"from": "blotter", "on": ["tradeId"], "confirm": "Approve"}}}`);
const trades = boardInput(board, 'trades');
if (trades === undefined) throw new Error('The Board declares no input \'trades\'.');

// Thirty-seven trades, every value computed from the trade's number, so every load, and the Blazor hosts' page, is the same:
// four desks of two traders, and one trade no desk has taken yet.
const desks = [['Rates', 'Ann', 'Bob'], ['FX', 'Cho', 'Dan'], ['Credit', 'Eve', 'Fay'], ['Equities', 'Gus', 'Hal']] as const;
const products = ['Swap', 'Bond', 'Future'] as const;
const data = Object.freeze({
    trades: trades.fromJson(JSON.stringify(Array.from({ length: 37 }, (_, i) => {
        const [desk, first, second] = desks[i % 4] ?? desks[0];
        return {
            tradeId: `T-${String(100 + i)}`, desk: i === 36 ? null : desk, trader: i % 8 < 4 ? first : second, product: products[i % 3],
            pnl: `${String((i * 7919) % 90001 - 30000)}.25`, lots: 1 + (i * 7) % 40,
        };
    }))),
});

// The host's colours for a tone, which is none until a page says so (ADR-0721).
const tones: CSSProperties & Record<'--ex-tone-positive-color' | '--ex-tone-negative-color', string> = {
    '--ex-tone-positive-color': 'light-dark(#1b7f3b, #56d364)', '--ex-tone-negative-color': 'light-dark(#c62828, #f85149)',
};

/** A Board's grid that gathers its rows into groups and totals them (ADR-0801): the desks first, each opened to its traders and
 * their trades, a selected group narrowing the list beside it, whose last row totals what is left. */
export function BoardGroups(): ReactElement {
    const [raised, setRaised] = useState<string | undefined>(undefined);
    return (
        <>
            <DemoNav route="board-groups" />
            <h1>Groups on a Board</h1>
            <div style={tones}>
                <ExBoard board={board} data={data} width={1180} onOutput={output => { setRaised(output.toJson()); }} />
            </div>
            <pre id="raised" role="log">{raised}</pre>
        </>
    );
}
