import { useState, type ReactElement } from 'react';
import { ChartDefinition, type ChartPoint, type ChartSeriesOptions } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA'];

const counterparties = ['Northern Reserve Bank', 'Harbour Pension Fund', 'Alder Insurance Group', 'Sable Energy Trading',
    'Kestrel Shipping Lines', 'Meridian Clearing House', 'Union of Municipal Lenders', 'Lark Aviation Leasing', 'Granite Infrastructure Partners',
    'Tidewater Utilities', 'Orchard Food Holdings', 'Beacon Telecom', 'Willow Real Estate Investment Trust', 'Copperfield Mining', 'Delta Rail',
    'Summit Asset Management'];

const firstStrike = 80;

function amounts(id: string, name: string, values: readonly (number | null)[], more: Partial<ChartSeriesOptions> = {}): ChartSeriesOptions {
    return { id, name, kind: 'amount', formatCode: '#,##0.0', points: values.map((y, x) => ({ x, y })), ...more };
}

const exposure = new ChartDefinition({
    axis: { values: 'labels', title: 'Counterparty', labels: counterparties, down: true },
    series: [
        amounts('exposure', 'Exposure', [412, 388, 351, 340, 322, 298, 271, 254, 231, 214, 190, 174, 152, 131, 98, 64], { formatCode: '#,##0' }),
        { id: 'average', name: 'Average', kind: 'level', formatCode: '#,##0', points: counterparties.map((_, x) => ({ x, y: 243 })) },
    ],
});

const explained = new ChartDefinition({
    axis: { values: 'labels', title: 'Desk', labels: desks, down: true },
    series: [
        amounts('carry', 'Carry', [5.2, 1.1, 3.4, 0.6, 0.9, 1.2], { stack: 'P&L' }),
        amounts('delta', 'Delta', [9.8, 6.4, -11.2, 8.9, 3.2, -4.6], { stack: 'P&L' }),
        amounts('vega', 'Vega', [3.4, 1.7, 1.5, 3.2, null, 0.9], { stack: 'P&L' }),
        amounts('budget', 'Budget', [15, 10, 5, 11, 6, 0]),
    ],
});

const panels = new ChartDefinition({
    axis: { values: 'labels', title: 'Desk', labels: desks, down: true },
    series: [
        amounts('pnl', 'P&L', [18.4, 9.2, -6.3, 12.7, 4.1, -2.5], { panel: 'P&L' }),
        amounts('var', 'VaR', [6.1, 3.2, 4.8, 5.5, 2.2, 1.4], { panel: 'VaR' }),
        amounts('notional', 'Notional', [1840, 960, 420, 610, 300, 220], { panel: 'Notional', formatCode: '#,##0' }),
    ],
});

const byStrike = (values: readonly number[]): readonly ChartPoint[] => values.map((y, i) => ({ x: firstStrike + 5 * i, y }));

const strikes = new ChartDefinition({
    axis: { values: 'numbers', title: 'Strike', down: true },
    series: [
        // Back to back (ADR-0955): the puts to the left of zero, the calls to the right, and every value as it is.
        { id: 'puts', name: 'Puts', kind: 'amount', mirrored: true, formatCode: '#,##0', pointLabels: { at: ['all'] }, points: byStrike([1200, 2600, 4100, 5200, 3800, 1500, 600, 250, 100]) },
        { id: 'calls', name: 'Calls', kind: 'amount', formatCode: '#,##0', pointLabels: { at: ['all'] }, points: byStrike([90, 260, 700, 2100, 4600, 5900, 4300, 2500, 1300]) },
    ],
});

/** The page /chart-lying, React's alone (ADR-0753): a chart whose positions run down and whose bars lie, under a line at
 * their average, stacked beside another bar, in plots side by side, back to back by strike, and in a chart too low for its names. */
export function ChartLying(): ReactElement {
    const [clicked, setClicked] = useState('No bar clicked yet.');
    const [range, setRange] = useState('Every position is shown.');
    const [strike, setStrike] = useState('No strike clicked yet.');
    return (
        <>
            <DemoNav route="chart-lying" />
            <h1>Bars that lie across</h1>
            <p>
                Where a chart&apos;s positions run down its side, each name stands beside its bar, whole, and the panels stand
                side by side (ADR-0753).
            </p>
            <section id="exposure">
                <h2>Exposure by counterparty, beside the average</h2>
                <ExChart definition={exposure} title="Exposure by counterparty" width={800} height={420}
                    onPointClick={click => { setClicked(`Clicked ${click.seriesId} at ${String(counterparties[click.position])}.`); }}
                    onRangeChanged={r => { setRange(r === null ? 'Every position is shown.' : `Shown from ${String(r.from)} to ${String(r.to)}.`); }} />
                <p id="clicked">{clicked}</p>
                <p id="range">{range}</p>
            </section>
            <section id="low">
                <h2>The same, in a narrow chart too low for its names</h2>
                <ExChart definition={exposure} title="Exposure by counterparty, low" width={360} height={220} />
            </section>
            <section id="explained">
                <h2>What the P&amp;L came from, beside its budget</h2>
                <ExChart definition={explained} title="What the P&L came from" width={720} height={400} />
            </section>
            <section id="panels">
                <h2>Three figures by desk, side by side</h2>
                <ExChart definition={panels} title="Three figures by desk" width={860} height={300} />
            </section>
            <section id="strikes">
                <h2>Open interest by strike, puts and calls back to back</h2>
                <ExChart definition={strikes} title="Open interest by strike" width={620} height={380}
                    onPointClick={click => { setStrike(`Clicked ${click.seriesId} at ${String(click.position)}.`); }} />
                <p id="strike">{strike}</p>
            </section>
        </>
    );
}
