import { useState, type ReactElement } from 'react';
import { ChartDefinition, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

interface Bond {
    readonly id: string;
    readonly years: number;
    readonly spread: number;
}

// Forty bonds on a grid of terms and spreads, eight across and five up, so that a box over a share of the plot holds bonds one can count.
const bonds: readonly Bond[] = Array.from({ length: 40 }, (_, i) => ({ id: `B${String(i + 1).padStart(2, '0')}`, years: (i % 8) + 1, spread: (Math.floor(i / 8) + 1) * 20 }));

const spreads = new ChartDefinition({
    axis: { values: 'numbers', title: 'Years to maturity' },
    series: [{ id: 'bonds', name: 'Bonds', kind: 'observation', formatCode: '0"bp"', points: bonds.map(b => ({ x: b.years, y: b.spread, name: b.id, row: b.id })) }],
});

interface Desk {
    readonly name: string;
    readonly pnl: number;
}

const morning: readonly Desk[] = [{ name: 'Rates', pnl: 18 }, { name: 'Credit', pnl: 12 }, { name: 'FX', pnl: 9 }, { name: 'Equities', pnl: 6 }];
const afternoon: readonly Desk[] = [{ name: 'Equities', pnl: 21 }, { name: 'Rates', pnl: 17 }, { name: 'Commodities', pnl: 8 }, { name: 'Credit', pnl: 5 }];

const ranked = (desks: readonly Desk[]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: desks.map(d => d.name) },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: desks.map((d, x) => ({ x, y: d.pnl })) }],
});
const atMorning = ranked(morning);
const atAfternoon = ranked(afternoon);

const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const earned = new ChartDefinition({
    axis: { values: 'labels', labels: months },
    heatMap: { centre: 0, title: 'USD millions' },
    series: ([['Rates', [4.1, 2.2, -1.8, 3.6, 5.2, 1.4]], ['Credit', [1.2, -2.6, -4.4, 0.8, 2.9, 3.3]], ['FX', [0.6, 1.9, 2.4, -0.7, 1.1, -1.5]], ['Equities', [3.8, 4.6, -3.1, -1.2, 6.4, 2.7]]] as const)
        .map(([name, values]) => ({ id: name, name, kind: 'amount', formatCode: '0.0', pointLabels: { at: ['all'] }, points: values.map((y, x) => ({ x, y })) })),
});

const book = new ChartDefinition({
    axis: { values: 'labels', labels: ['Book'] },
    round: 'donut',
    series: ([['Swaps', 40], ['Bonds', 28], ['CDS', 21], ['Loans', 11]] as const).map(([name, y]) => ({ id: name, name, kind: 'amount', stack: 'Exposure', share: true, points: [{ x: 0, y }] })),
});

/** The page /chart-select, React's alone (ADR-0935): bonds chosen by a click and by a box, their identifiers said under the chart, desks whose
 * selection goes with their names as the afternoon's figures rank them again, the cells of a heat map, outlined and never paled, and the slices
 * of a donut, which a click beside them lets go. */
export function ChartSelect(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [desks, setDesks] = useState<readonly SelectedPoint[]>([]);
    const [cells, setCells] = useState<readonly SelectedPoint[]>([]);
    const [slices, setSlices] = useState<readonly SelectedPoint[]>([]);
    const [later, setLater] = useState(false);
    const shown = later ? afternoon : morning;
    return (
        <>
            <DemoNav route="chart-select" />
            <h1>Points chosen on a chart</h1>
            <p>
                A click chooses a point, Ctrl or Cmd with it one more, and a drag with Shift held draws a box. What is chosen is this page&apos;s, which hands it back.
            </p>
            <section id="bonds">
                <h2>Spreads by term</h2>
                <ExChart definition={spreads} title="Spreads by term" width={720} height={360} selected={chosen} onSelectionChanged={setChosen} />
                <p id="chosen">{chosen.length === 0 ? 'No bond chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(' ')}`}</p>
            </section>
            <section id="desks">
                <h2>P&amp;L by desk, ranked</h2>
                <button type="button" id="later" onClick={() => { setLater(true); }}>The afternoon&apos;s figures</button>
                <ExChart definition={later ? atAfternoon : atMorning} title="P&L by desk" width={720} height={260} selected={desks} onSelectionChanged={setDesks} />
                <p id="chosen-desks">{desks.length === 0 ? 'No desk chosen.' : desks.map(p => shown[p.position]?.name).join(' ')}</p>
            </section>
            <section id="earned">
                <h2>P&amp;L by desk and month</h2>
                <ExChart definition={earned} title="P&L by desk and month" width={720} height={260} selected={cells} onSelectionChanged={setCells} />
                <p id="chosen-cells">{cells.length === 0 ? 'No month chosen.' : cells.map(p => `${p.seriesId} ${String(months[p.position])}`).join(', ')}</p>
            </section>
            <section id="book">
                <h2>What the book is made of</h2>
                <ExChart definition={book} title="What the book is made of" width={720} height={280} selected={slices} onSelectionChanged={setSlices} />
                <p id="chosen-slices">{slices.length === 0 ? 'No slice chosen.' : slices.map(p => p.seriesId).join(', ')}</p>
            </section>
        </>
    );
}
