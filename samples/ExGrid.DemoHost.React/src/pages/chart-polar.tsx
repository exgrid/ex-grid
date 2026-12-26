import { useState, type ReactElement } from 'react';
import { ChartDefinition, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const criteria = ['Return', 'Risk control', 'Liquidity', 'Cost', 'Governance', 'Track record'] as const;

// Each fund's ratings out of five; Nordic Credit has none for its track record.
const ratings: readonly (readonly [fund: string, scores: readonly (number | null)[]])[] = [
    ['Global Equity', [4.5, 2.5, 4, 3, 3.5, 4]], ['Nordic Credit', [2.5, 4.5, 2, 4, 4.5, null]], ['Macro', [3.5, 3, 4.5, 1.5, 3, 2.5]],
];

const hours = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);
const orders = {
    Electronic: [120, 90, 60, 70, 110, 220, 440, 860, 1_620, 1_480, 1_260, 1_040, 890, 1_140, 1_460, 1_790, 1_650, 1_060, 640, 470, 400, 320, 250, 180],
    Voice: [0, 0, 0, 0, 0, 20, 80, 320, 730, 620, 480, 380, 270, 390, 560, 690, 610, 320, 120, 50, 30, 20, 10, 0],
} as const;

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const results = {
    Rates: [3.1, -1.2, 2.4, 4.6, 0.8, -2.7, 1.9, 0, 3.8, -0.6, 2.2, 5.1],
    Credit: [1.4, 0.9, -0.8, 2.2, 1.6, -3.4, 0.4, 1.1, null, 1.8, -1.5, 2.6],
} as const;

const points = (names: readonly string[], values: readonly (number | null)[], of: string): readonly { readonly x: number; readonly y: number | null; readonly row: string }[] =>
    values.map((y, x) => ({ x, y, row: `${of}, ${String(names[x])}` }));

const definitions = {
    // Three funds rated by six criteria, each a shape, with what is asked of every one of them.
    ratings: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: criteria, title: 'Criterion' },
        polar: { to: 5, fill: true },
        referenceLines: [{ name: 'Asked of every fund', at: 2, tone: 'negative' }],
        series: ratings.map(([fund, scores]) => ({ id: fund, name: fund, kind: 'level', formatCode: '0.0', points: points(criteria, scores, fund) })),
    }),
    // The orders of each hour of a day, whose last is followed by its first, one way they came on top of the other.
    hours: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: hours, title: 'Hour' },
        polar: {},
        series: Object.entries(orders).map(([way, counts]) => ({ id: way, name: way, kind: 'amount', stack: 'Orders', formatCode: '#,##0', points: points(hours, counts, way) })),
    }),
    // What two desks made or lost each month, side by side from the ring at zero outward or inward.
    results: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: months, title: 'Month' },
        polar: {},
        series: Object.entries(results).map(([desk, made]) => ({ id: desk, name: desk, kind: 'amount', formatCode: '#,##0.0', points: points(months, made, desk) })),
    }),
} as const;

type Shown = keyof typeof definitions;

const shownWords: Readonly<Record<Shown, string>> = { ratings: 'Ratings', hours: 'Orders by hour', results: 'Results by month' };

/** The page /chart-polar, React's alone (ADR-0960): three funds' ratings as the shapes of a radar chart, the orders of each hour and the result of each month as bars around a
 * middle, with what a click chose said under the chart. */
export function ChartPolar(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [asked, setAsked] = useState<Shown>('ratings');
    const [definition, setDefinition] = useState(() => definitions.ratings());
    const show = (next: Shown): void => {
        setAsked(next);
        setChosen([]);
        setDefinition(definitions[next]());
    };
    return (
        <>
            <DemoNav route="chart-polar" />
            <h1>Names around a middle</h1>
            <p>Point near a spoke to read its name. Click a point or a bar to choose it.</p>
            {(['ratings', 'hours', 'results'] as const).map(shown => <button key={shown} type="button" id={shown} aria-pressed={asked === shown} onClick={() => { show(shown); }}>{shownWords[shown]}</button>)}
            <ExChart definition={definition} title={shownWords[asked]} width={900} height={520} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join('; ')}`}</p>
        </>
    );
}
