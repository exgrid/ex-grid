import { useState, type ReactElement } from 'react';
import { ChartDefinition, type ChartNode, type NodeDrawing, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

type Person = readonly [key: string, name: string, role: string, office: string, above: string | null];

// Who reports to whom on a trading floor of three offices.
const people: readonly Person[] = [
    ['p1', 'Aiko Mori', 'Head of trading', 'Tokyo', null],
    ['p2', 'Ben Sato', 'Rates', 'Tokyo', 'p1'], ['p3', 'Carla Weber', 'Credit', 'London', 'p1'], ['p4', 'Daniel Tan', 'Foreign exchange', 'Singapore', 'p1'],
    ['p5', 'Emi Ito', 'Government bonds', 'Tokyo', 'p2'], ['p6', 'Farid Haddad', 'Swaps', 'Tokyo', 'p2'], ['p7', 'Grace Abe', 'Repo', 'Tokyo', 'p2'],
    ['p8', 'Hugo Clark', 'Corporate bonds', 'London', 'p3'], ['p9', 'Ines Costa', 'Credit derivatives', 'London', 'p3'],
    ['p10', 'Jun Lim', 'Spot', 'Singapore', 'p4'], ['p11', 'Kavya Rao', 'Options', 'Singapore', 'p4'],
];

const chartOf = (nodes: NodeDrawing, series: readonly (readonly [name: string, own: readonly ChartNode[], formatCode?: string])[]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: [] }, nodes, series: series.map(([name, own, formatCode]) => ({ id: name, name, kind: 'node' as const, nodes: own, ...(formatCode === undefined ? {} : { formatCode }) })),
});

const staff = (): ChartDefinition => chartOf(
    { edges: people.flatMap(([key, , , , above]) => (above === null ? [] : [{ from: above, to: key }])) },
    [...new Set(people.map(([, , , office]) => office))].map(office => [office, people.filter(([, , , own]) => own === office).map(([row, name, detail]) => ({ name, detail, row }))]),
);

type Holding = readonly [name: string, capital: number, above: string | null, share: string];

const holdings: readonly Holding[] = [
    ['Kita Holdings', 12000, null, ''], ['Kita Bank', 8000, 'Kita Holdings', '100%'], ['Kita Securities', 2500, 'Kita Holdings', '100%'], ['Kita Leasing', 900, 'Kita Holdings', '66.7%'],
    ['Kita Trust', 1200, 'Kita Bank', '85%'], ['Kita Bank Europe', 700, 'Kita Bank', '100%'], ['Kita Asset Management', 400, 'Kita Securities', '51%'], ['Nordlys Finans', 150, 'Kita Leasing', '40%'],
];

const group = (): ChartDefinition => chartOf(
    { title: 'Capital, USD m', edges: holdings.flatMap(([name, , above, share]) => (above === null ? [] : [{ from: above, to: name, text: share }])) },
    [['Companies', holdings.map(([name, value]) => ({ name, value, row: name })), '#,##0']],
);

const [banks, funds] = [
    ['Aldgate', 'Bishopsgate', 'Cornhill', 'Dowgate', 'Eastcheap', 'Farringdon', 'Gresham', 'Holborn', 'Islington', 'Jewry'],
    ['Kingsway', 'Lombard', 'Moorgate', 'Newgate', 'Ormond', 'Poultry', 'Queenhithe', 'Ropemaker'],
] as const;

// Each fund deals with two or three banks, and the larger banks with one another.
const deals = [
    ...banks.flatMap((from, i) => banks.slice(i + 1).filter((_, j) => i < 4 && (i * 3 + j) % 3 === 0).map(to => ({ from, to }))),
    ...funds.flatMap((from, i) => [0, 1, 2].filter(j => (i + j) % 4 !== 3).map(j => ({ from, to: banks[(i * 2 + j * 3) % banks.length] ?? banks[0] }))),
];

const market = (): ChartDefinition => chartOf(
    { as: 'network', title: 'Exposure, USD m', edges: deals },
    ([['Banks', banks], ['Funds', funds]] as const).map(([name, own], s) => [name, own.map((called, i) => ({ name: called, row: called, value: 60 + ((i * 47 + s * 31) % 13) * 55 })), '#,##0']),
);

const drawings = {
    staff: { title: 'Trading floor', says: 'Who reports to whom', definition: staff },
    group: { title: 'Kita group', says: 'Who owns whom', definition: group },
    market: { title: 'Market', says: 'Who deals with whom', definition: market },
} as const;

type Drawing = keyof typeof drawings;

const order: readonly Drawing[] = ['staff', 'group', 'market'];

/** The page /chart-nodes, React's alone (ADR-0954): who reports to whom, who owns how much of whom, or who deals with whom, and those chosen by a click on one of them
 * or on what joins two, said under the chart. */
export function ChartNodes(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [drawing, setDrawing] = useState<Drawing>('staff');
    const [definition, setDefinition] = useState(staff);
    const show = (next: Drawing): void => {
        setDrawing(next);
        setChosen([]);
        setDefinition(drawings[next].definition());
    };
    return (
        <>
            <DemoNav route="chart-nodes" />
            <h1>Names and what joins them</h1>
            <p>Point at a name to read who is above it, or whom it is joined to. Click one to choose it, or a line between two dots to choose both.</p>
            {order.map(name => <button key={name} type="button" id={name} disabled={name === drawing} onClick={() => { show(name); }}>{drawings[name].says}</button>)}
            <ExChart definition={definition} title={drawings[drawing].title} width={900} height={480} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
