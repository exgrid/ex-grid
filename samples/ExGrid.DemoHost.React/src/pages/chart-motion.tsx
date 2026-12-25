import { useState, type ReactElement } from 'react';
import { ChartDefinition, datePosition, type ChartMotion } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const desks = ['Rates', 'Credit', 'FX', 'Equities', 'Repo'];
const regions = ['Americas', 'Europe', 'Asia', 'Other'];

/** What each desk held at a quarter's end, and what each region had of it. */
interface Quarter {
    readonly name: string;
    readonly positions: readonly number[];
    readonly shares: readonly number[];
}

const third: Quarter = { name: 'Q3', positions: [42, 18, 31, 64, 12], shares: [40, 25, 20, 15] };
const fourth: Quarter = { name: 'Q4', positions: [28, 36, 31, 22, 35], shares: [25, 25, 35, 15] };

const positionsOf = ({ positions }: Quarter): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [{ id: 'position', name: 'Position', kind: 'amount', formatCode: '0.0', points: positions.map((y, x) => ({ x, y })), pointLabels: { at: ['all'] } }],
    referenceLines: [{ name: 'Limit', at: 30 }],
});

const sharesOf = ({ shares }: Quarter): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Assets'] },
    round: 'donut',
    series: regions.map((name, i) => ({ id: name, name, kind: 'amount' as const, share: true, stack: 'assets', points: shares.slice(i, i + 1).map(y => ({ x: 0, y })) })),
});

const curve = new ChartDefinition({
    axis: { values: 'dates' },
    series: [{ id: 'price', name: 'Price', kind: 'level', fromZero: false, formatCode: '0.00', points: Array.from({ length: 120 }, (_, i) => ({ x: datePosition('2026-03-02') + i, y: 100 + 4 * Math.sin(i / 11) + 1.3 * Math.sin(i / 3) })) }],
});

const change: ChartMotion = { duration: 1200 };
const opening: ChartMotion = { duration: 1200, opening: true };

/** The page /chart-motion, React's alone (ADR-0963): charts whose marks go from one quarter's values to the other's, beside one that is drawn at once, and a line uncovered as it is first drawn. */
export function ChartMotionPage(): ReactElement {
    const [quarter, setQuarter] = useState(third);
    const [isDrawn, setDrawn] = useState(false);
    const [positions, shares] = [positionsOf(quarter), sharesOf(quarter)];
    return (
        <>
            <DemoNav route="chart-motion" />
            <h1>Values that change before the eyes</h1>
            <p>
                <button type="button" id="other" onClick={() => { setQuarter(was => (was === third ? fourth : third)); }}>The other quarter</button>{' '}
                <button type="button" id="draw" onClick={() => { setDrawn(true); }}>Draw the price</button>{' '}
                <span id="quarter">{quarter.name}</span>
            </p>
            <section id="moving"><ExChart definition={positions} title="Positions by desk" width={460} height={260} motion={change} /></section>
            <section id="still"><ExChart definition={positions} title="Positions by desk" width={460} height={260} /></section>
            <section id="shares"><ExChart definition={shares} title="Assets by region" width={460} height={240} motion={change} /></section>
            {isDrawn && <section id="opened"><ExChart definition={curve} title="Price" width={700} height={260} motion={opening} /></section>}
            {isDrawn && <section id="whole"><ExChart definition={curve} title="Price" width={700} height={260} /></section>}
        </>
    );
}
