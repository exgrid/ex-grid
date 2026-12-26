import type { ReactElement } from 'react';
import { ChartDefinition, type ChartAxisOptions, type ChartSeriesOptions } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

/** A labels axis of named groups, the innermost names in each. */
function axis(title: string, places: readonly (readonly [groups: readonly string[], names: readonly string[]])[], more: Partial<ChartAxisOptions> = {}): ChartAxisOptions {
    return { values: 'labels', title, labels: places.flatMap(([, names]) => names), groups: places.flatMap(([groups, names]) => names.map(() => groups)), ...more };
}

const amounts = (id: string, name: string, values: readonly number[]): ChartSeriesOptions =>
    ({ id, name, kind: 'amount', formatCode: '#,##0.0', points: values.map((y, x) => ({ x, y })) });

const countries: Parameters<typeof axis>[1] = [
    [['North America'], ['Canada', 'Costa Rica', 'Mexico', 'United States']],
    [['Europe'], ['France', 'Germany', 'Italy', 'Switzerland', 'United Kingdom']],
    // An Item closed in a pivot: a name of its own, in no group.
    [[], ['Asia Pacific']],
];
const sales = amounts('sales', 'Sales', [41.2, 3.1, 12.8, 96.4, 38.5, 52.1, 17.9, 22.4, 47.3, 61]);

const quarters: Parameters<typeof axis>[1] = ['2025', '2026'].flatMap(year => [
    [[year, 'Q1'], ['Jan', 'Feb', 'Mar']], [[year, 'Q2'], ['Apr', 'May', 'Jun']], [[year, 'Q3'], ['Jul', 'Aug', 'Sep']], [[year, 'Q4'], ['Oct', 'Nov', 'Dec']],
] as const);
const monthly = amounts('pnl', 'P&L', [4.1, 3.2, -1.4, 2.2, 5.1, 3.9, -2.8, 0.7, 4.4, 6.1, 3.3, 1.2, 2.9, 4.8, 5.5, -3.1, -0.9, 2.4, 3.7, 4.9, 1.8, 0.4, 5.2, 6.6]);

const byCountry = new ChartDefinition({ axis: axis('Region / Country', countries), series: [sales] });
const lyingCountries = new ChartDefinition({ axis: axis('Region / Country', countries, { down: true }), series: [sales] });
const byMonth = new ChartDefinition({ axis: axis('Year / Quarter / Month', quarters), series: [monthly] });
const lyingQuarters = new ChartDefinition({
    axis: axis('Year / Quarter / Month', quarters.slice(4), { down: true }),
    series: [amounts('pnl', 'P&L', [2.9, 4.8, 5.5, -3.1, -0.9, 2.4, 3.7, 4.9, 1.8, 0.4, 5.2, 6.6])],
});

/** The page /chart-groups, React's alone (ADR-0755): countries in their regions beside a region closed to one bar, wide,
 * narrow and lying across, and months in quarters in years. */
export function ChartGroups(): ReactElement {
    return (
        <>
            <DemoNav route="chart-groups" />
            <h1>Names in groups</h1>
            <p>
                Neighbouring positions that share an outer name have it said once, under a line as long as they are
                (ADR-0755).
            </p>
            <section id="wide">
                <h2>Countries in their regions</h2>
                <ExChart definition={byCountry} title="Sales by country" width={900} height={320} />
            </section>
            <section id="narrow">
                <h2>The same, in a narrow chart</h2>
                <ExChart definition={byCountry} title="Sales by country, narrow" width={440} height={320} />
            </section>
            <section id="months">
                <h2>Months in quarters in years</h2>
                <ExChart definition={byMonth} title="P&L by month" width={900} height={320} />
            </section>
            <section id="lying">
                <h2>Countries, lying across</h2>
                <ExChart definition={lyingCountries} title="Sales by country, lying across" width={620} height={340} />
            </section>
            <section id="lying-months">
                <h2>Months, lying across</h2>
                <ExChart definition={lyingQuarters} title="P&L by month, lying across" width={620} height={380} />
            </section>
        </>
    );
}
