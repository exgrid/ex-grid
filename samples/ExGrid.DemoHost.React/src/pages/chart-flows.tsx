import { useState, type ReactElement } from 'react';
import { ChartDefinition, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

type Row = readonly [group: string, from: string, to: string, value: number];

// A bank's year: what its businesses bring in, what that is spent on and what is left.
const statement: readonly Row[] = [
    ['Income', 'Net interest', 'Revenue', 4200], ['Income', 'Fees', 'Revenue', 2600], ['Income', 'Trading', 'Revenue', 1900],
    ['Costs', 'Revenue', 'Operating costs', 5100], ['Costs', 'Revenue', 'Credit losses', 600],
    ['Costs', 'Operating costs', 'Staff', 2900], ['Costs', 'Operating costs', 'Technology', 1300], ['Costs', 'Operating costs', 'Premises', 500], ['Costs', 'Operating costs', 'Other', 400],
    ['Profit', 'Revenue', 'Profit before tax', 3000], ['Costs', 'Profit before tax', 'Tax', 750], ['Profit', 'Profit before tax', 'Net profit', 2250],
    ['Profit', 'Net profit', 'Dividends', 900], ['Profit', 'Net profit', 'Retained', 1350],
];

const bankYear = (): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: [...new Set(statement.flatMap(([, from, to]) => [from, to]))], title: '' },
    flows: { title: 'USD m' },
    series: [...new Set(statement.map(([group]) => group))].map(group => ({
        id: group, name: group, kind: 'flow', formatCode: '#,##0', flows: statement.filter(([own]) => own === group).map(([, from, to, value]) => ({ from, to, value, row: `${from} → ${to}` })),
    })),
});

const regions = ['Japan', 'Europe', 'United States', 'Asia'];
const products = ['Swaps', 'Bonds', 'Options', 'Forwards', 'CDS'];
const desks = ['Rates', 'Credit', 'FX', 'Equities', 'Treasury'];

// Every notional is a round of its own: a third of the pairs have no trade.
const share = (a: number, b: number, c: number): number => ((a * 37 + b * 61 + c * 17) % 7 < 3 ? 0 : 60 + ((a * 53 + b * 29 + c * 71) % 13) * 45);

/** From region through product to desk, a series for each region all the way, so that a colour is followed from end to end. */
const notional = (): ChartDefinition => new ChartDefinition({
    axis: {
        values: 'labels', title: '', labels: [...regions, ...products, ...desks],
        groups: [...regions.map(() => ['Region']), ...products.map(() => ['Product']), ...desks.map(() => ['Desk'])],
    },
    flows: { title: 'Notional, USD m' },
    series: regions.map((region, r) => {
        const through = products.flatMap((product, p) => desks.map((desk, d) => ({ product, desk, value: share(r, p, d) })));
        const sum = (rows: typeof through): number => rows.reduce((total, { value }) => total + value, 0);
        return {
            id: region, name: region, kind: 'flow', formatCode: '#,##0', flows: [
                ...products.map(product => ({ from: region, to: product, value: sum(through.filter(t => t.product === product)), row: `${region} → ${product}` })),
                ...through.map(({ product, desk, value }) => ({ from: product, to: desk, value, row: `${region}: ${product} → ${desk}` })),
            ],
        };
    }),
});

/** The page /chart-flows, React's alone (ADR-0951): a bank's year from its income to what is kept of it, or notional from region through product to desk, and the
 * flows chosen by a click on one of them or on a name they meet, said under the chart. */
export function ChartFlows(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [ofBook, setOfBook] = useState(false);
    const [definition, setDefinition] = useState(bankYear);
    const show = (book: boolean): void => {
        setOfBook(book);
        setChosen([]);
        setDefinition(book ? notional() : bankYear());
    };
    return (
        <>
            <DemoNav route="chart-flows" />
            <h1>From one name to another</h1>
            <p>Point at a band to read its share of what it leaves and of what it reaches. Click a band to choose it, or a bar to choose all that meets it.</p>
            <button type="button" id="data" onClick={() => { show(!ofBook); }}>{ofBook ? 'A year’s income' : 'Notional by region, product and desk'}</button>
            <ExChart definition={definition} title={ofBook ? 'Notional' : 'Income'} width={900} height={480} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
