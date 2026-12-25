import { useState, type ReactElement } from 'react';
import { ChartDefinition, type AxisBreak, type ChartOptions, type ChartRange } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const names = ['Rates', 'Credit', 'FX', 'Equity', 'Metals', 'Power', 'Gas', 'Oil', 'Repo', 'Funding', 'Muni', 'Treasury'];
const exposures = [42, 35, 28, 47, 21, 33, 25, 39, 31, 26, 22, 9000];

const desks = (axisBreaks: readonly AxisBreak[], down = false): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: names, down }, axisBreaks,
    series: [{ id: 'exposure', name: 'Exposure', kind: 'amount', points: exposures.map((y, x) => ({ x, y })), pointLabels: { at: ['all'] } }],
});

// Two books that swing between 20 and 60, and for one day each near 900 and near 5,000.
const wave = (i: number, phase: number): number => Math.round(40 + 14 * Math.sin(i / 5 + phase) + 5 * Math.sin(i * 1.7));
const margin = new ChartDefinition({
    axis: { values: 'numbers', title: 'Day', crosshair: true }, axisBreaks: [{ axis: 'left' }],
    series: [
        { id: 'a', name: 'House', kind: 'level', points: Array.from({ length: 90 }, (_, x) => ({ x, y: x === 41 ? 5000 : wave(x, 0) })) },
        { id: 'b', name: 'Client', kind: 'level', points: Array.from({ length: 90 }, (_, x) => ({ x, y: x === 66 ? 900 : wave(x, 2) })) },
    ],
});

const stacked = new ChartDefinition({
    axis: { values: 'labels', labels: ['Q1', 'Q2', 'Q3', 'Q4'] }, axisBreaks: [{ from: 60, to: 480 }],
    series: [
        { id: 'trade', name: 'Trading', kind: 'amount', stack: 'all', points: [30, 24, 500, 28].map((y, x) => ({ x, y })) },
        { id: 'fee', name: 'Fees', kind: 'amount', stack: 'all', points: [12, 14, 16, 15].map((y, x) => ({ x, y })) },
    ],
});

const said = (range: ChartRange | null): string => (range === null ? 'the whole'
    : [range.from, range.to, ...(range.yFrom === undefined ? [] : [range.yFrom, range.yTo])].map(String).join(' to '));

/** A chart that says the range it was narrowed to. */
function Broken({ id, ...options }: { readonly id: string } & Pick<ChartOptions, 'definition' | 'title' | 'height'>): ReactElement {
    const [range, setRange] = useState<ChartRange | null>(null);
    return (
        <section id={id}>
            <ExChart {...options} width={760} range={range} onRangeChanged={setRange} />
            <p className="told">{said(range)}</p>
        </section>
    );
}

/** The page /chart-breaks, React's alone (ADR-0945): one value far from the others, with the stretch between them left out where the chart is asked to. */
export function ChartBreaks(): ReactElement {
    return (
        <>
            <DemoNav route="chart-breaks" />
            <h1>Axes that leave a stretch out</h1>
            <Broken id="whole" title="Exposure, on a whole axis" definition={desks([])} height={260} />
            <Broken id="desks" title="Exposure, the empty stretch left out" definition={desks([{}])} height={320} />
            <Broken id="hidden" title="Exposure, a break one value stands inside" definition={desks([{ from: 40, to: 8000 }])} height={260} />
            <Broken id="lying" title="Exposure, across" definition={desks([{}], true)} height={360} />
            <Broken id="margin" title="Margin" definition={margin} height={360} />
            <Broken id="stacked" title="Revenue, a break of its own" definition={stacked} height={300} />
        </>
    );
}
