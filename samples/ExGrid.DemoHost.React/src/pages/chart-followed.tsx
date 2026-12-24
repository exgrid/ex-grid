import { useState, type ReactElement } from 'react';
import { ChartDefinition } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const names = ['Rates', 'Credit', 'FX', 'Equities', 'Commodities', 'Emerging', 'Mortgages', 'Funding', 'Vol', 'Macro', 'Swaps', 'Munis'] as const;
const weeks = Array.from({ length: 53 }, (_, x) => x);
const rounded = (value: number): number => Math.round(value * 10) / 10;

// Twelve desks over a year of weeks, which cross and wander the same way every time.
const desks = names.map((name, i) => ({
    name, id: name.toLowerCase(),
    points: weeks.map(x => ({ x, y: rounded(9 * Math.sin((x / (6 + i * 0.7)) + i * 1.9) + ((i % 5) - 2) * x / 9 + 2 * Math.sin(x * 0.9 + i)) })),
}));

const year = new ChartDefinition({
    axis: { values: 'numbers', title: 'Week' },
    series: desks.map(({ id, name, points }) => ({ id, name, kind: 'level', formatCode: '0.0', points })),
});

const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];
const earned = [{ id: 'rates', name: 'Rates', by: [4.1, 2.2, 3.8, 5.6] }, { id: 'credit', name: 'Credit', by: [2.4, 3.6, 1.4, 2.8] }, { id: 'fx', name: 'FX', by: [1.6, 1.9, 2.4, 1.7] }];
const months = new ChartDefinition({
    axis: { values: 'labels', labels: quarters },
    stackLabels: { at: ['all'] },
    series: earned.map(({ id, name, by }) => ({ id, name, kind: 'amount', stack: 'desks', formatCode: '0.0', pointLabels: { at: ['all'] }, points: by.map((y, x) => ({ x, y })) })),
});

const books = new ChartDefinition({
    axis: { values: 'labels', labels: ['Book'] },
    round: 'donut',
    series: desks.slice(0, 5).map(({ id, name }, i) => ({ id, name, kind: 'amount', stack: 'whole', share: true, points: [{ x: 0, y: 38 - i * 7 }] })),
});

/** The page /chart-followed, React's alone (ADR-0931): one desk of twelve picked out of the others from its line, its legend entry or its row in a table, which the
 * chart picks out in turn, and the same among bars standing on each other, the slices of a ring and at a phone's width. */
export function ChartFollowed(): ReactElement {
    const [pointed, setPointed] = useState<string | null>(null);
    const [followed, setFollowed] = useState<string | null>(null);
    const [told, setTold] = useState(0);
    return (
        <>
            <DemoNav route="chart-followed" />
            <h1>One series among many</h1>
            <p>Point at a line, at its name over the chart or at its row under it, or reach a name with Tab: the other lines are pale until you leave it.</p>
            <section id="year">
                <ExChart
                    definition={year} title="P&L by desk" width={760} height={340} followedSeries={pointed}
                    onFollowedSeriesChanged={id => { setFollowed(id); setTold(times => times + 1); }}
                />
                <p className="told">{`Told ${String(told)} times: ${followed ?? 'none'}`}</p>
                <table style={{ borderCollapse: 'collapse' }}>
                    <thead><tr><th style={{ textAlign: 'left' }}>Desk</th><th style={{ textAlign: 'right' }}>Now</th></tr></thead>
                    <tbody>
                        {desks.map(({ id, name, points }) => (
                            <tr
                                key={id} data-desk={id} style={{ background: followed === id ? '#dbeafe' : undefined }}
                                onPointerEnter={() => { setPointed(id); }} onPointerLeave={() => { setPointed(null); }}
                            >
                                <td style={{ padding: '2px 24px 2px 4px' }}>{name}</td><td style={{ padding: '2px 4px', textAlign: 'right' }}>{points.at(-1)?.y.toFixed(1)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>
            <section id="quarters"><ExChart definition={months} title="P&L by quarter" width={520} height={260} /></section>
            <section id="books"><ExChart definition={books} title="Share of the book" width={360} height={260} /></section>
            <section id="narrow"><ExChart definition={year} title="P&L by desk" width={340} height={300} /></section>
            <div style={{ height: 600 }} />
        </>
    );
}
