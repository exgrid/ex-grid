import { useState, type ReactElement } from 'react';
import { ChartDefinition, type PartShape, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

interface Holding {
    readonly desk: string;
    readonly product: string;
    readonly name: string;
    readonly exposure: number | null;
    readonly pnl: number | null;
}

const products: readonly (readonly [desk: string, product: string, names: readonly string[]])[] = [
    ['Rates', 'Swaps', ['USD 10Y', 'EUR 5Y', 'JPY 20Y', 'GBP 2Y', 'AUD 3Y']],
    ['Rates', 'Government bonds', ['UST 4.25 2034', 'JGB 1.9 2035', 'Bund 2.6 2034']],
    ['Rates', 'Swaptions', ['1Y10Y', '5Y5Y']],
    ['Credit', 'Corporate bonds', ['Autos', 'Banks', 'Energy', 'Telecoms', 'Utilities', 'Retail']],
    ['Credit', 'CDS', ['iTraxx Main', 'CDX IG', 'Single names']],
    ['Equities', 'Cash', ['Japan', 'Europe', 'United States']],
    ['Equities', 'Options', ['NKY', 'SPX', 'SX5E', 'Single stocks']],
    ['FX', 'Forwards', ['USD/JPY', 'EUR/USD', 'USD/CNH']],
];

// Each holding's size and its day are rounds of their own, so that neither can be told from the other. One has lost its P&L.
const holdings: readonly Holding[] = products.flatMap(([desk, product, names], p) => names.map((name, i) => ({
    desk, product, name, exposure: 40 + ((p * 53 + i * 97) % 11) * 38, pnl: p === 4 && i === 2 ? null : ((p * 31 + i * 47) % 21 - 9) / 2,
})));

const desks = [...new Set(holdings.map(h => h.desk))];

const chartOf = (as: PartShape, coloured: boolean): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Desk', 'Product', 'Holding'], title: '' },
    parts: { as, title: 'Exposure' },
    series: desks.map(desk => {
        const own = holdings.filter(h => h.desk === desk);
        return {
            id: desk, name: desk, kind: 'part', formatCode: '#,##0', parts: own.map(h => ({ path: [h.product, h.name], value: h.exposure, row: h.name })),
            ...(coloured ? { colourBy: { title: 'P&L', values: own.map(h => h.pnl), centre: 0 } } : {}),
        };
    }),
});

/** The page /chart-parts, React's alone (ADR-0950): a book's exposure by desk, product and holding, as a treemap or a sunburst, in the desks' colours or the day's P&L,
 * and the holdings chosen by a click on one of them or on what they are in, said under the chart. */
export function ChartParts(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [as, setAs] = useState<PartShape>('treemap');
    const [coloured, setColoured] = useState(false);
    const [definition, setDefinition] = useState(() => chartOf('treemap', false));
    const show = (form: PartShape, byPnl: boolean): void => {
        setAs(form);
        setColoured(byPnl);
        setDefinition(chartOf(form, byPnl));
    };
    return (
        <>
            <DemoNav route="chart-parts" />
            <h1>Parts of a whole within one another</h1>
            <p>Click a holding to choose it, or the name of a desk or a product to choose all that is in it. Point at one to read its share of each.</p>
            <button type="button" id="form" onClick={() => { show(as === 'treemap' ? 'sunburst' : 'treemap', coloured); }}>{as === 'treemap' ? 'As a sunburst' : 'As a treemap'}</button>
            <button type="button" id="coloured" onClick={() => { show(as, !coloured); }}>{coloured ? 'Colour by desk' : 'Colour by P&L'}</button>
            <ExChart definition={definition} title="Exposure" width={860} height={as === 'treemap' ? 480 : 620} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
