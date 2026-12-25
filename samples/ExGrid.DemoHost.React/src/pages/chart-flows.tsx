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

const banks = ['Aldgate', 'Bishopsgate', 'Cornhill', 'Dowgate', 'Eastcheap', 'Farringdon', 'Gresham'];

// What each has lent another overnight, some to its own second entity; a third of the pairs have nothing between them.
const lent = (from: number, to: number): number => (from === to ? (from % 3 === 1 ? 120 : 0) : (from * 41 + to * 23) % 6 < 2 ? 0 : 40 + ((from * 59 + to * 31) % 11) * 35);

/** Who lends to whom, a ribbon each way between two banks: a series for each lender, so that a colour is what it has lent. */
const lending = (): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', title: '', labels: banks },
    flows: { as: 'chord', title: 'Lent overnight, USD m' },
    series: banks.map((bank, b) => ({
        id: bank, name: bank, kind: 'flow', formatCode: '#,##0',
        flows: banks.flatMap((other, o) => (lent(b, o) === 0 ? [] : [{ from: bank, to: other, value: lent(b, o), row: `${bank} → ${other}` }])),
    })),
});

const drawings = {
    year: { title: 'Income', says: 'A year’s income', definition: bankYear },
    book: { title: 'Notional', says: 'Notional by region, product and desk', definition: notional },
    ring: { title: 'Lending', says: 'Who lends to whom', definition: lending },
} as const;

type Drawing = keyof typeof drawings;

const order: readonly Drawing[] = ['year', 'book', 'ring'];

/** The page /chart-flows, React's alone (ADR-0951, ADR-0953): a bank's year from its income to what is kept of it, notional from region through product to desk, or
 * what banks lend one another around a ring, and the flows chosen by a click on one of them or on a name they meet, said under the chart. */
export function ChartFlows(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [drawing, setDrawing] = useState<Drawing>('year');
    const [definition, setDefinition] = useState(bankYear);
    const show = (next: Drawing): void => {
        setDrawing(next);
        setChosen([]);
        setDefinition(drawings[next].definition());
    };
    return (
        <>
            <DemoNav route="chart-flows" />
            <h1>From one name to another</h1>
            <p>Point at a band to read its share of what it leaves and of what it reaches. Click a band to choose it, or a name’s bar or arc to choose all that meets it.</p>
            {order.map(name => <button key={name} type="button" id={name} disabled={name === drawing} onClick={() => { show(name); }}>{drawings[name].says}</button>)}
            <ExChart definition={definition} title={drawings[drawing].title} width={900} height={480} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
