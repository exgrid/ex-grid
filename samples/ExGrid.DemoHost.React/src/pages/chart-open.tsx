import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { chartDataOf, readChartSpec } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import type { Snapshot } from '@ex-grid/data';
import { DemoNav } from '../demo-nav';

// The year's P&L in USD millions, a row a trader, as a query returned it: a region holds desks, and a desk traders.
const results: readonly (readonly [region: string, desk: string, trader: string, pnl: number])[] = [
    ['Americas', 'Rates', 'Alvarez', 8.4], ['Americas', 'Rates', 'Brandt', -2.1], ['Americas', 'Rates', 'Chen', 5.6],
    ['Americas', 'Credit', 'Dubois', 7.2], ['Americas', 'Credit', 'Evans', 3.9],
    ['Americas', 'Equities', 'Flores', -4.8], ['Americas', 'Equities', 'Garcia', 1.7],
    ['Americas', 'FX', 'Hall', 2.5],
    ['EMEA', 'Rates', 'Ivanov', 4.1], ['EMEA', 'Rates', 'Jensen', 3.3],
    ['EMEA', 'Credit', 'Keller', -1.4], ['EMEA', 'Credit', 'Laurent', 2.2],
    ['EMEA', 'Commodities', 'Moretti', 6.7], ['EMEA', 'Commodities', 'Novak', -0.9],
    ['Asia', 'FX', 'Okada', 5.2], ['Asia', 'FX', 'Park', 1.1],
    ['Asia', 'Equities', 'Rao', 3.4], ['Asia', 'Equities', 'Sato', -2.6],
];

const table = chartDataOf([
    ['region', results.map(r => r[0])], ['desk', results.map(r => r[1])], ['trader', results.map(r => r[2])], ['pnl', results.map(r => r[3])],
]);
const spec = `{"version": 1, "axis": {"values": "labels", "drill": ["desk", "trader"]},
  "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "results", "x": "region", "y": "pnl", "format": "0.0\\"m\\""}]}`;

const board = readBoard(`{"version": 1, "title": "Whose P&L it is",
 "inputs": {"results": {"columns": [{"name": "region", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
 "views": [
   {"id": "byRegion", "title": "P&L by region", "chart": ${spec}},
   {"id": "rows", "title": "Traders", "grid": {"data": "results", "columns": [
     {"column": "region", "header": "Region", "width": 90}, {"column": "desk", "header": "Desk", "width": 110}, {"column": "trader", "header": "Trader", "width": 90},
     {"column": "pnl", "header": "P&L", "format": "0.0;(0.0)", "width": 80}]}}],
 "layout": [{"views": ["byRegion", "rows"], "widths": [3, 2], "height": 560}],
 "links": [{"from": "byRegion", "to": ["rows"], "on": ["region", "desk"]}]}`);

function boardRows(): Snapshot {
    const input = boardInput(board, 'results');
    if (input === undefined) throw new Error('The Board asks for no results.');
    return input.fromJson(JSON.stringify(results.map(([region, desk, trader, pnl]) => ({ region, desk, trader, pnl }))));
}
const boardData = { results: boardRows() };

/** The page /chart-open, React's alone (ADR-0937): a region's bar opened into its desks and a desk's into its traders, by a page that holds what was
 * opened and by a Board, whose table beside the bars follows. */
export function ChartOpen(): ReactElement {
    const [opened, setOpened] = useState<readonly string[]>([]);
    const { definition } = useMemo(() => readChartSpec(spec, handle => (handle === 'results' ? table : undefined), { opened }), [opened]);
    return (
        <>
            <DemoNav route="chart-open" />
            <h1>Bars that open</h1>
            <p>A click on a region&apos;s bar goes into its desks, and one on a desk&apos;s into its traders. The names above the plot lead back.</p>
            <section id="page">
                <h2>A page that holds what was opened</h2>
                <ExChart definition={definition} title="P&L" width={720} height={320} opened={opened} onOpenedChanged={setOpened} />
                <p id="opened">{opened.length === 0 ? 'Nothing opened.' : opened.join(' / ')}</p>
            </section>
            <section id="board">
                <h2>A Board</h2>
                <ExBoard board={board} data={boardData} width={1000} locale="en-US" temporal={Temporal} />
            </section>
        </>
    );
}
