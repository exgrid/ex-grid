import { useState, type ReactElement } from 'react';
import { ChartDefinition, type GaugeShape, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// What each desk has of its limit: Credit is past its own, and Rates has none that is known.
const desks: readonly (readonly [desk: string, used: number | null, limit: number | null])[] = [
    ['Equities', 42_000, 50_000], ['Credit', 66_000, 60_000], ['FX', 12_400, 80_000], ['Rates', 31_500, null], ['Commodities', null, 25_000], ['Repo', 0, 40_000],
];

const names = desks.map(([desk]) => desk);

const definitions = {
    // How much of its limit each desk uses, with where a warning is given and what is over.
    limits: (as: GaugeShape): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: names, title: 'Desk' },
        gauge: { as },
        referenceLines: [{ name: 'Warning', from: 0.8, to: 1 }, { name: 'Over', from: 1, tone: 'negative' }],
        series: [{
            id: 'used', name: 'Exposure', kind: 'amount', formatCode: '#,##0', points: desks.map(([desk, y], x) => ({ x, y, row: desk })),
            target: { name: 'Limit', values: desks.map(([, , value], x) => ({ x, value })) },
        }],
    }),
    // A profit and a loss, whose arcs leave zero either way.
    results: (as: GaugeShape): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: names, title: 'Desk' },
        gauge: { as },
        series: [{ id: 'result', name: 'Profit and loss', kind: 'amount', formatCode: '#,##0.0', points: [4.2, -2.6, 0.8, 3.1, null, -0.4].map((y, x) => ({ x, y, row: names[x] })) }],
    }),
    // One place on a scale that need not hold zero.
    level: (as: GaugeShape): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: ['Term spread'] },
        gauge: { as, from: -1, to: 3 },
        referenceLines: [{ name: 'Inverted', to: 0, tone: 'negative' }],
        series: [{ id: 'spread', name: 'Term spread', kind: 'level', formatCode: '0.00', points: [{ x: 0, y: 0.62, row: 'Term spread' }] }],
    }),
} as const;

type Shown = keyof typeof definitions;

const shownWords: Readonly<Record<Shown, string>> = { limits: 'Limits', results: 'Results', level: 'One level' };

/** The page /chart-gauge, React's alone (ADR-0959): how much of its limit each desk uses, a dial a desk or a ring, what they made or lost, and one level on a scale of its own,
 * with the dials chosen by a click said under the chart. */
export function ChartGauge(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [asked, setAsked] = useState<{ readonly shown: Shown; readonly as: GaugeShape }>({ shown: 'limits', as: 'dials' });
    const [definition, setDefinition] = useState(() => definitions.limits('dials'));
    const show = (next: Partial<typeof asked>): void => {
        const all = { ...asked, ...next };
        setAsked(all);
        setChosen([]);
        setDefinition(definitions[all.shown](all.as));
    };
    return (
        <>
            <DemoNav route="chart-gauge" />
            <h1>How much of its limit each desk uses</h1>
            <p>Point at a dial to read it. Click one to choose it.</p>
            {(['limits', 'results', 'level'] as const).map(shown => <button key={shown} type="button" id={shown} aria-pressed={asked.shown === shown} onClick={() => { show({ shown }); }}>{shownWords[shown]}</button>)}
            <button type="button" id="form" onClick={() => { show({ as: asked.as === 'dials' ? 'rings' : 'dials' }); }}>{asked.as === 'dials' ? 'Rings of one dial' : 'A dial each'}</button>
            <ExChart definition={definition} title={shownWords[asked.shown]} width={900} height={460} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
