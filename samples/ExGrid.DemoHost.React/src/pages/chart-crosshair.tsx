import type { ReactElement } from 'react';
import { ChartDefinition, datePosition, type ChartAxisOptions } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const first = datePosition('2026-01-05');
const rounded = (value: number, places: number): number => Number(value.toFixed(places));

// A year of weekdays, the same every time: a price that falls, turns and climbs, and the yield that goes the other way.
const days = Array.from({ length: 260 }, (_, i) => first + Math.floor(i / 5) * 7 + (i % 5));
const prices = days.map((x, i) => ({ x, y: rounded(112 + 9 * Math.sin(i / 38) + 3 * Math.sin(i / 9) + 0.8 * Math.sin(i * 1.7), 2) }));
const yields = days.map((x, i) => ({ x, y: rounded(0.0415 - 0.006 * Math.sin(i / 38) + 0.0007 * Math.sin(i / 5), 5) }));

const priced = (axis: Partial<ChartAxisOptions>): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates', ...axis },
    series: [
        { id: 'price', name: 'Price', kind: 'level', formatCode: '0.00', fromZero: false, points: prices },
        { id: 'yield', name: 'Yield', kind: 'level', formatCode: '0.00%', axis: 'right', fromZero: false, points: yields },
        { id: 'position', name: 'Position', kind: 'amount', formatCode: '#,##0', panel: 'Position', points: days.filter((_, i) => i % 5 === 0).map((x, i) => ({ x, y: 400 + 250 * Math.round(4 * Math.sin(i / 7)) })) },
    ],
});
const year = priced({ crosshair: true });

const bonds = Array.from({ length: 40 }, (_, i) => ({ x: rounded(1 + i * 0.7 + (i % 3) * 0.2, 1), y: rounded(3.1 + 1.4 * Math.log(1 + i * 0.7) / 3 + 0.09 * Math.sin(i * 2.3), 3), name: `Bond ${String(i + 1)}` }));
const cloud = new ChartDefinition({
    axis: { values: 'numbers', title: 'Years', crosshair: true },
    series: [{ id: 'bonds', name: 'Bonds', kind: 'observation', formatCode: '0.00', points: bonds }],
});

const desks = ['Rates', 'Credit', 'FX', 'Equities', 'Commodities'];
const across = new ChartDefinition({
    axis: { values: 'labels', labels: desks, down: true, crosshair: true },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', formatCode: '#,##0', points: [420, -130, 260, 610, -45].map((y, x) => ({ x, y })) }],
});

const growth = new ChartDefinition({
    axis: { values: 'numbers', title: 'Year', crosshair: true },
    series: [{ id: 'value', name: 'Value', kind: 'level', points: Array.from({ length: 31 }, (_, x) => ({ x, y: Math.round(100 * 1.35 ** x) })) }],
});

/** The page /chart-crosshair, React's alone (ADR-0818): what the pointer's height is worth and which date it is at, written on the axes, over two axes and two panels,
 * a scatter, bars that lie across, a logarithmic axis and at a phone's width. */
export function ChartCrosshair(): ReactElement {
    return (
        <>
            <DemoNav route="chart-crosshair" />
            <h1>Reading a level off the axes</h1>
            <p>Move the pointer up and down over a chart: its height is written on each axis beside it, as finely as a pixel tells it.</p>
            <section id="year"><ExChart definition={year} title="Price and yield" width={760} height={420} /></section>
            <section id="cloud"><ExChart definition={cloud} title="Yield by maturity" width={560} height={300} /></section>
            <section id="across"><ExChart definition={across} title="P&L by desk" width={560} height={260} /></section>
            <section id="growth"><ExChart definition={growth} title="100 at 35% a year" yScale="logarithmic" width={560} height={300} /></section>
            <section id="narrow"><ExChart definition={year} title="Price and yield" width={340} height={340} /></section>
            <div style={{ height: 600 }} />
        </>
    );
}
