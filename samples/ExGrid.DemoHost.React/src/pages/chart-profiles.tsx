import { useState, type ReactElement } from 'react';
import { ChartDefinition, type ProfileShape, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const grades = ['AAA', 'AA', 'A', 'BBB', 'BB'] as const;
const desks = ['Rates', 'Credit', 'Equities'] as const;

interface Trade {
    readonly id: string;
    readonly desk: string;
    readonly delta: number;
    readonly vega: number | null;
    readonly days: number;
    readonly grade: number;
    readonly pnl: number;
}

// Sixty trades, each quantity a round of its own over them, so that a stretch of one scale holds rows from all over the others. Every sixteenth has no vega.
const trades: readonly Trade[] = Array.from({ length: 60 }, (_, i) => {
    const delta = ((i * 37) % 60) - 30;
    const days = ((i * 13) % 60) * 6 + 5;
    return {
        id: `T${String(i + 1).padStart(2, '0')}`, desk: desks[i % 3] ?? 'Rates', delta, vega: i % 16 === 7 ? null : Math.round(days / 10 + ((i * 7) % 11)), days, grade: (i * 2) % 5,
        pnl: Math.round(delta * 1.5 + ((i * 29) % 40) - 20),
    };
});

const columns = ['Delta', 'Vega', 'Days to expiry', 'Rating', 'P&L'];

const chartOf = (as: ProfileShape, coloured: boolean): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: columns, title: 'Measure' },
    profiles: { as, columns: [{}, {}, {}, { names: grades, reversed: true }, { formatCode: '#,##0' }] },
    series: desks.map(desk => {
        const own = trades.filter(t => t.desk === desk);
        return {
            id: desk, name: desk, kind: 'profile', profiles: own.map(t => ({ name: t.id, row: t.id, values: [t.delta, t.vega, t.days, t.grade, t.pnl] })),
            ...(coloured ? { colourBy: { title: 'P&L', values: own.map(t => t.pnl), centre: 0 } } : {}),
        };
    }),
});

/** The page /chart-profiles, React's alone (ADR-0949): sixty trades read on five measures at once, as lines across a scale each or as a scatter of every two,
 * and those chosen by drags, each leaving fewer, said under the chart. */
export function ChartProfiles(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [as, setAs] = useState<ProfileShape>('lines');
    const [coloured, setColoured] = useState(false);
    const [definition, setDefinition] = useState(() => chartOf('lines', false));
    const show = (form: ProfileShape, byPnl: boolean): void => {
        setAs(form);
        setColoured(byPnl);
        setDefinition(chartOf(form, byPnl));
    };
    return (
        <>
            <DemoNav route="chart-profiles" />
            <h1>Rows read on several columns</h1>
            <p>
                Drag along a scale to keep the trades there, and along another to keep those of them that are there too. Shift with a drag begins anew.
            </p>
            <button type="button" id="matrix" onClick={() => { show(as === 'lines' ? 'matrix' : 'lines', coloured); }}>{as === 'lines' ? 'As a matrix' : 'As lines'}</button>
            <button type="button" id="coloured" onClick={() => { show(as, !coloured); }}>{coloured ? 'Colour by desk' : 'Colour by P&L'}</button>
            <ExChart definition={definition} title="Trades" width={860} height={as === 'lines' ? 380 : 620} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'No trade chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).toSorted().join(' ')}`}</p>
        </>
    );
}
