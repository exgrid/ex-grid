import { useState, type ReactElement } from 'react';
import { ChartDefinition, type ChartSeriesOptions } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// The day number of 2026-12-15, counted from 0001-01-01 as a C# DateOnly counts it.
const firstFlow = Date.UTC(2026, 11, 15) / 86_400_000 + 719_162;

const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA'];

const counterparties = ['Northern Reserve Bank', 'Harbour Pension Fund', 'Alder Insurance Group', 'Sable Energy Trading',
    'Kestrel Shipping Lines', 'Meridian Clearing House', 'Union of Municipal Lenders', 'Lark Aviation Leasing', 'Granite Infrastructure Partners',
    'Tidewater Utilities', 'Orchard Food Holdings', 'Beacon Telecom', 'Willow Real Estate Investment Trust', 'Copperfield Mining', 'Delta Rail',
    'Summit Asset Management'];

function amounts(id: string, name: string, values: readonly (number | null)[], more: Partial<ChartSeriesOptions> = {}): ChartSeriesOptions {
    return { id, name, kind: 'amount', formatCode: '#,##0.0', points: values.map((y, x) => ({ x, y })), ...more };
}

const byDesk = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [
        amounts('actual', 'Actual', [18.4, 9.2, -6.3, 12.7, 4.1, -2.5]),
        amounts('budget', 'Budget', [15, 10, 5, 11, 6, 0]),
    ],
});

const explained = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [
        amounts('carry', 'Carry', [5.2, 1.1, 3.4, 0.6, 0.9, 1.2], { stack: 'P&L' }),
        amounts('delta', 'Delta', [9.8, 6.4, -11.2, 8.9, 3.2, -4.6], { stack: 'P&L' }),
        amounts('vega', 'Vega', [3.4, 1.7, 1.5, 3.2, null, 0.9], { stack: 'P&L' }),
    ],
});

const notionals = new ChartDefinition({
    axis: { values: 'labels', labels: counterparties },
    series: [amounts('notional', 'Notional', [412, 388, 351, 340, 322, 298, 271, 254, 231, 214, 190, 174, 152, 131, 98, 64], { formatCode: '#,##0' })],
});

const level = (id: string, name: string, values: readonly number[]): ChartSeriesOptions => ({ id, name, kind: 'level', formatCode: '#,##0', points: values.map((y, x) => ({ x, y })) });

// Lines and markers over names, with no bar among them: the names keep the bars' rule (ADR-0754).
const limitsByDesk = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [level('limit', 'Limit', [60, 40, 45, 50, 25, 15]), level('used', 'Used', [48, 22, 41, 37, 19, 6])],
});

const limitsByCounterparty = new ChartDefinition({
    axis: { values: 'labels', labels: counterparties },
    series: [level('limit', 'Limit', [450, 400, 400, 350, 350, 500, 300, 300, 250, 250, 200, 200, 200, 150, 100, 100]),
        level('used', 'Used', [412, 388, 351, 340, 322, 298, 271, 254, 231, 214, 190, 174, 152, 131, 98, 64])],
});

// A swap's cash flows, each on its date: quarters apart, and not evenly.
const flowDays = [0, 90, 182, 273, 365, 455, 547, 638].map(d => firstFlow + d);

const flow = (id: string, name: string, values: readonly number[]): ChartSeriesOptions => ({
    id, name, kind: 'amount', formatCode: '#,##0.00', stack: 'Net',
    points: values.flatMap((y, i) => { const x = flowDays[i]; return x === undefined ? [] : [{ x, y }]; }),
});

const flows = new ChartDefinition({
    axis: { values: 'dates', title: 'Payment date' },
    series: [
        flow('received', 'Received', [1.92, 1.88, 1.81, 1.74, 1.69, 1.63, 1.58, 1.52]),
        flow('paid', 'Paid', [-1.65, -1.65, -1.65, -1.65, -1.65, -1.65, -1.65, -1.65]),
    ],
});

/** The page /chart-amounts, React's alone (ADR-0750): two amounts a desk side by side, a stack of both signs with one
 * value missing, sixteen counterparties whose names do not fit side by side, wide and narrow, lines over the
 * same names (ADR-0754), and a swap's cash flows on their dates. */
export function ChartAmounts(): ReactElement {
    const [clicked, setClicked] = useState('No bar clicked yet.');
    return (
        <>
            <DemoNav route="chart-amounts" />
            <h1>Amounts as bars</h1>
            <p>
                An Amount belongs whole to one position and is a bar from zero, beside the others at its position or, where
                they name one Stack, on top of them (ADR-0750).
            </p>
            <section id="by-desk">
                <h2>P&amp;L by desk, actual beside budget</h2>
                <ExChart definition={byDesk} title="P&L by desk" width={720} height={280}
                    onPointClick={click => { setClicked(`Clicked ${click.seriesId} at ${String(desks[click.position])}.`); }} />
                <p id="clicked">{clicked}</p>
            </section>
            <section id="explained">
                <h2>What the P&amp;L came from</h2>
                <ExChart definition={explained} title="What the P&L came from" width={720} height={300} />
            </section>
            <section id="notionals">
                <h2>Notional by counterparty</h2>
                <ExChart definition={notionals} title="Notional by counterparty" width={620} height={360} />
            </section>
            <section id="narrow">
                <h2>The same, in a narrow chart</h2>
                <ExChart definition={notionals} title="Notional by counterparty, narrow" width={440} height={360} />
            </section>
            <section id="levels">
                <h2>Limits and their use: lines over the same names</h2>
                <ExChart definition={limitsByDesk} title="Limit and use by desk" width={440} height={280} />
                <ExChart definition={limitsByCounterparty} title="Limit and use by counterparty" width={620} height={360} />
            </section>
            <section id="flows">
                <h2>A swap&apos;s cash flows on their dates</h2>
                <ExChart definition={flows} title="Cash flows" width={720} height={280} />
            </section>
        </>
    );
}
