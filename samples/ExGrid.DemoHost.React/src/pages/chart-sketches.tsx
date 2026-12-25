import { useState, type ReactElement } from 'react';
import { ChartDefinition, type PriceBar, type Sketch } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';
import { dotNetRound } from '../dotnet-math';
import { DotNetRandom } from '../dotnet-random';

// Monday 2026-08-03, as a day number counted from 0001-01-01.
const firstDay = 719_162 + Date.UTC(2026, 7, 3) / 86_400_000;

// Sixty weekdays of a dollar against the yen that falls, turns and climbs again.
function dollar(): PriceBar[] {
    const random = new DotNetRandom(20261225);
    const bars: PriceBar[] = [];
    let close = 152;
    for (let i = 0; bars.length < 60; i++) {
        if ((firstDay + i) % 7 > 4) continue;
        const drift = bars.length < 24 ? -0.28 : 0.24;
        const open = close + (random.nextDouble() - 0.5) * 0.3;
        const next = open + drift + (random.nextDouble() - 0.5) * 1.6;
        bars.push({
            x: firstDay + i, open: dotNetRound(open, 2), high: dotNetRound(Math.max(open, next) + random.nextDouble() * 0.5, 2),
            low: dotNetRound(Math.min(open, next) - random.nextDouble() * 0.5, 2), close: dotNetRound(next, 2),
        });
        close = next;
    }
    return bars;
}

const bars = dollar();
const prices = new ChartDefinition({
    axis: { values: 'dates', packed: true, crosshair: true },
    series: [{ id: 'usdjpy', name: 'USD/JPY', kind: 'priceRange', bars, formatCode: '0.00' }],
});

const desks = (list: readonly (readonly [string, number])[], down = false): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: list.map(([name]) => name), ...(down ? { down } : {}) },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', formatCode: '0.0', points: list.map(([, y], x) => ({ x, y })) }],
});
const morning = [['Rates', 18.2], ['Credit', 12.4], ['FX', 9.1], ['Equities', 6.3]] as const;
const afternoon = [['Equities', 21.5], ['Rates', 17], ['Commodities', 8.3], ['Credit', 5.2]] as const;
const [atMorning, atAfternoon, lying] = [desks(morning), desks(afternoon), desks(morning, true)];

/** The page /chart-sketches, React's alone (ADR-0942): a price drawn on, with the page's own undo and the list as it is kept, a note that goes with its desk as the
 * afternoon ranks them again, bars that lie across, and a chart that shows what was drawn and takes no more. */
export function ChartSketches(): ReactElement {
    const [past, setPast] = useState<readonly (readonly Sketch[])[]>([[]]);
    const [notes, setNotes] = useState<readonly Sketch[]>([]);
    const [levels, setLevels] = useState<readonly Sketch[]>([]);
    const [later, setLater] = useState(false);
    const drawn = past.at(-1);
    if (drawn === undefined) throw new Error('The page keeps no list.');
    return (
        <>
            <DemoNav route="chart-sketches" />
            <h1>Drawing on a chart</h1>
            <p>
                Draw opens the kinds; a click chooses what is drawn, which its ends, the arrows, Enter and Delete then change. The list is this page&apos;s, and so is its undo.
            </p>
            <section id="prices">
                <h2>The dollar against the yen</h2>
                <button type="button" id="undo" disabled={past.length === 1} onClick={() => { setPast(past.slice(0, -1)); }}>Undo</button>
                <ExChart definition={prices} title="USD/JPY" width={860} height={420} sketches={drawn} onSketchesChanged={list => { setPast([...past, list]); }} />
                <pre id="kept">{JSON.stringify(drawn)}</pre>
            </section>
            <section id="desks">
                <h2>P&amp;L by desk, ranked</h2>
                <button type="button" id="later" onClick={() => { setLater(true); }}>The afternoon&apos;s figures</button>
                <ExChart definition={later ? atAfternoon : atMorning} title="P&L by desk" width={720} height={260} sketches={notes} onSketchesChanged={setNotes} />
                <pre id="kept-desks">{JSON.stringify(notes)}</pre>
            </section>
            <section id="lying">
                <h2>The same, across</h2>
                <ExChart definition={lying} title="P&L by desk, across" width={720} height={220} sketches={levels} onSketchesChanged={setLevels} />
                <pre id="kept-lying">{JSON.stringify(levels)}</pre>
            </section>
            <section id="shown">
                <h2>What was drawn, shown to somebody else</h2>
                <ExChart definition={prices} title="USD/JPY, as drawn" width={860} height={320} sketches={drawn} />
            </section>
        </>
    );
}
