import { useState, type ReactElement } from 'react';
import { ChartDefinition, mapOutlines, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import countries from '../../../data/countries.geojson?raw';
import { DemoNav } from '../demo-nav';

// Natural Earth's borders, which are in the public domain (samples/data/README.md).
const outlines = mapOutlines(countries).filter(({ name }) => name !== 'Antarctica');

// What a unit has changed by in a year, in percent, and what is held there in millions; nothing is known of Norway's change or of Greece's holding, and the borders know no "UK".
const europe: readonly (readonly [country: string, change: number | null, held: number | null])[] = [
    ['Germany', 2.4, 410], ['France', 1.1, 335], ['Italy', -1.8, 260], ['Spain', 0.6, 180], ['Portugal', -0.4, 35], ['Switzerland', 3.1, 295], ['Austria', 0.9, 60], ['Belgium', -0.7, 55],
    ['Netherlands', 1.9, 170], ['Luxembourg', 2.8, 120], ['Poland', -2.9, 90], ['Czechia', -1.2, 30], ['Hungary', -3.6, 25], ['Greece', -2.2, null], ['Denmark', 1.4, 75], ['Sweden', 0.3, 110],
    ['Norway', null, 85], ['Finland', -0.9, 40], ['Ireland', 2.1, 65], ['UK', 1.6, 390],
];

// The offices, by where they are.
const offices: readonly (readonly [city: string, longitude: number, latitude: number, sales: number])[] = [
    ['London', -0.13, 51.51, 84], ['Frankfurt', 8.68, 50.11, 41], ['Zürich', 8.54, 47.37, 36], ['Dubai', 55.27, 25.2, 18], ['Mumbai', 72.88, 19.08, 22], ['Singapore', 103.82, 1.35, 57], ['Hong Kong', 114.17, 22.32, 49],
    ['Tokyo', 139.69, 35.69, 63], ['Sydney', 151.21, -33.87, 14], ['New York', -74.01, 40.71, 120], ['Chicago', -87.63, 41.88, 45], ['São Paulo', -46.63, -23.55, 19], ['Johannesburg', 28.05, -26.2, 8],
];

const names = europe.map(([country]) => country);

const definitions = {
    // The change of each country as its colour, and what is held there as a disc on it.
    both: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: names, title: 'Country' },
        map: { outlines, centre: 0 },
        series: [
            { id: 'change', name: 'Change in %', kind: 'level', formatCode: '0.0', points: europe.map(([country, y], x) => ({ x, y, row: country })) },
            { id: 'held', name: 'Held, EUR m', kind: 'amount', formatCode: '#,##0', points: europe.map(([country, , y], x) => ({ x, y, row: country })) },
        ],
    }),
    // The colours alone, low to high.
    change: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: names, title: 'Country' },
        map: { outlines },
        series: [{ id: 'change', name: 'Change in %', kind: 'level', formatCode: '0.0', points: europe.map(([country, y], x) => ({ x, y, row: country })) }],
    }),
    // What each office sold, at its place on the globe.
    offices: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'labels', labels: offices.map(([city]) => city), title: 'Office' },
        map: { outlines, places: offices.map(([name, longitude, latitude]) => ({ name, longitude, latitude })) },
        series: [{ id: 'sales', name: 'Sales, USD m', kind: 'amount', formatCode: '#,##0', points: offices.map(([city, , , y], x) => ({ x, y, row: city })) }],
    }),
} as const;

type Shown = keyof typeof definitions;

const shownWords: Readonly<Record<Shown, string>> = { both: 'Change and holding by country', change: 'Change by country', offices: 'Sales by office' };

/** The page /chart-map, React's alone (ADR-0961): a rate and a sum by country, the rate alone, and a sum at places around the globe, with what a click chose said under the chart. */
export function ChartMap(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [asked, setAsked] = useState<Shown>('both');
    const [definition, setDefinition] = useState(() => definitions.both());
    const show = (next: Shown): void => {
        setAsked(next);
        setChosen([]);
        setDefinition(definitions[next]());
    };
    return (
        <>
            <DemoNav route="chart-map" />
            <h1>Names on a map</h1>
            <p>Point at a country or a disc to read it. Click to choose it.</p>
            {(['both', 'change', 'offices'] as const).map(shown => <button key={shown} type="button" id={shown} aria-pressed={asked === shown} onClick={() => { show(shown); }}>{shownWords[shown]}</button>)}
            <ExChart definition={definition} title={shownWords[asked]} width={900} height={560} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join('; ')}`}</p>
        </>
    );
}
