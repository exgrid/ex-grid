import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { ChartDefinition, ChartSync, datePosition, type ChartRange } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import type { Snapshot } from '@ex-grid/data';
import { DemoNav } from '../demo-nav';

// Forty business days from 2 November 2026: the day's P&L in USD millions, and the volatility at each week's end.
const days = Array.from({ length: 56 }, (_, i) => Temporal.PlainDate.from('2026-11-02').add({ days: i })).filter(day => day.dayOfWeek <= 5);
const pnlOf = (i: number): number => Math.round(80 * Math.sin(i * 1.7) * Math.cos(i / 9)) / 10;
const weekEnds = days.flatMap((day, i) => (day.dayOfWeek === 5 ? [{ day, volatility: Math.round((14 + 3 * Math.sin(i / 6)) * 10) / 10 }] : []));

const daily = new ChartDefinition({
    axis: { values: 'dates' },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: days.map((day, i) => ({ x: datePosition(day), y: pnlOf(i) })) }],
});
const weekly = new ChartDefinition({
    axis: { values: 'dates' },
    series: [{ id: 'vol', name: 'Volatility', kind: 'level', points: weekEnds.map(({ day, volatility }) => ({ x: datePosition(day), y: volatility })) }],
});

const board = readBoard(`{"version": 1, "title": "P&L and volatility",
 "inputs": {
   "pnl": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]},
   "vol": {"columns": [{"name": "day", "type": "date"}, {"name": "vol", "type": "decimal"}]}},
 "views": [
   {"id": "pnl", "title": "P&L", "chart": {"version": 1, "axis": {"values": "dates"},
     "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "pnl", "x": "day", "y": "pnl"}]}},
   {"id": "vol", "title": "Volatility", "chart": {"version": 1, "axis": {"values": "dates"},
     "series": [{"id": "vol", "name": "Volatility", "kind": "level", "data": "vol", "x": "day", "y": "vol"}]}}],
 "layout": [{"views": ["pnl", "vol"], "widths": [3, 2], "height": 260}],
 "sync": [["pnl", "vol"]]}`);

function rowsOf(name: string, rows: readonly object[]): Snapshot {
    const input = boardInput(board, name);
    if (input === undefined) throw new Error(`The Board asks for no ${name}.`);
    return input.fromJson(JSON.stringify(rows));
}
const boardData = {
    pnl: rowsOf('pnl', days.map((day, i) => ({ day: day.toString(), pnl: pnlOf(i) }))),
    vol: rowsOf('vol', weekEnds.map(({ day, volatility }) => ({ day: day.toString(), vol: volatility }))),
};

const said = (range: ChartRange | null): string => (range === null ? 'the whole' : `${String(range.from)} to ${String(range.to)}`);

/** The page /chart-sync, React's alone (ADR-0932): two charts of other widths and other dates that share a Chart Sync, one beside them that does not, and a
 * Board that says two of its charts are read together. */
export function ChartSyncPage(): ReactElement {
    const sync = useMemo(() => new ChartSync(), []);
    const [pnlRange, setPnlRange] = useState<ChartRange | null>(null);
    const [volRange, setVolRange] = useState<ChartRange | null>(null);
    return (
        <>
            <DemoNav route="chart-sync" />
            <h1>Charts read together</h1>
            <p>What is read on one is read on the other at the same date, and a range dragged on one narrows both.</p>
            <section id="page">
                <h2>Two charts that share a Chart Sync</h2>
                <div id="pnl"><ExChart definition={daily} title="P&L by day" width={760} height={220} sync={sync} range={pnlRange} onRangeChanged={setPnlRange} /></div>
                <div id="vol"><ExChart definition={weekly} title="Volatility by week" width={520} height={180} sync={sync} range={volRange} onRangeChanged={setVolRange} /></div>
                <p id="ranges">{`P&L ${said(pnlRange)}; volatility ${said(volRange)}`}</p>
                <h2>One that does not</h2>
                <div id="alone"><ExChart definition={weekly} title="Volatility, alone" width={520} height={180} /></div>
            </section>
            <section id="board">
                <h2>A Board</h2>
                <ExBoard board={board} data={boardData} width={1000} locale="en-US" temporal={Temporal} />
            </section>
        </>
    );
}
