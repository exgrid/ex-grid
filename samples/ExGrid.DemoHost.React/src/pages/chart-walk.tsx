import { useState, type CSSProperties, type ReactElement } from 'react';
import { ChartDefinition, type ChartPoint, type ChartSeriesOptions } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const steps = ['Opening', 'New trades', 'Delta', 'Gamma', 'Vega', 'Theta', 'Closing'];

const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'XVA', 'Firm'];

function walk(id: string, name: string, points: readonly ChartPoint[], more: Partial<ChartSeriesOptions> = {}): ChartSeriesOptions {
    return { id, name, kind: 'change', formatCode: '#,##0.0', points, ...more };
}

/** Changes between an opening and a closing value, both handed in. */
function between(opening: number, changes: readonly (number | null)[], closing: number): readonly ChartPoint[] {
    return [{ x: 0, y: opening, part: 'total' }, ...changes.map((y, i) => ({ x: i + 1, y })), { x: changes.length + 1, y: closing, part: 'total' }];
}

const explain = new ChartDefinition({
    axis: { values: 'labels', title: 'Step', labels: steps },
    series: [walk('npv', 'NPV', between(100, [9.5, 14.2, 3.1, -8.4, -5.2], 114.7))],
});

const firm = new ChartDefinition({
    axis: { values: 'labels', title: 'Desk', labels: desks, down: true },
    series: [walk('pnl', 'P&L', [18.4, 9.2, -6.3, 12.7, 0, -4.5, null].map((y, x): ChartPoint => (x === 6 ? { x, y: null, part: 'sum' } : { x, y })))],
});

const missing = new ChartDefinition({
    axis: { values: 'labels', title: 'Step', labels: steps },
    series: [walk('npv', 'NPV', between(100, [9.5, 14.2, null, -8.4, -5.2], 114.7))],
});

const away = new ChartDefinition({
    axis: { values: 'labels', title: 'Step', labels: steps },
    series: [walk('npv', 'NPV', between(1204, [2.5, 6.2, 1.1, -3.4, -1.2], 1209.2), { fromZero: false, formatCode: '#,##0.0' })],
});

const beside = new ChartDefinition({
    axis: { values: 'labels', title: 'Step', labels: steps },
    series: [
        walk('flow', 'Flow book', between(100, [9.5, 14.2, 3.1, -8.4, -5.2], 113.2)),
        walk('exotics', 'Exotics book', between(60, [-4, -9.5, 12.4, 6.1, -2.2], 62.8)),
    ],
});

const ownColours = { '--ex-chart-rise': '#1a7f37', '--ex-chart-fall': '#c62828' } as CSSProperties;

/** The page /chart-walk, React's alone (ADR-0751): the changes that take a value from an opening total to a closing one,
 * the desks that make up the firm's P&L with the sum the chart adds up, a missing change, an axis away from zero, and two
 * walks side by side in a Consumer's own rise and fall colours. */
export function ChartWalk(): ReactElement {
    const [clicked, setClicked] = useState('No bar clicked yet.');
    return (
        <>
            <DemoNav route="chart-walk" />
            <h1>Changes that walk between totals</h1>
            <p>
                Each bar starts where the one before it ended, between the totals the chart was handed or adds up (ADR-0751).
            </p>
            <section id="explain">
                <h2>What moved the value, whose steps leave 1.5 unexplained</h2>
                <ExChart definition={explain} title="NPV explain" width={800} height={380}
                    onPointClick={click => { setClicked(`Clicked ${click.seriesId} at ${String(steps[click.position])}.`); }} />
                <p id="clicked">{clicked}</p>
            </section>
            <section id="firm">
                <h2>The desks that make up the firm</h2>
                <ExChart definition={firm} title="P&L by desk" width={800} height={320} />
            </section>
            <section id="missing">
                <h2>A step with no value</h2>
                <ExChart definition={missing} title="NPV explain, gamma missing" width={800} height={320} />
            </section>
            <section id="away">
                <h2>Small changes between large totals</h2>
                <ExChart definition={away} title="NPV explain, away from zero" width={800} height={320} />
            </section>
            <section id="beside" style={ownColours}>
                <h2>Two books, in colours of the Consumer&apos;s own</h2>
                <ExChart definition={beside} title="NPV explain by book" width={800} height={380} />
            </section>
        </>
    );
}
