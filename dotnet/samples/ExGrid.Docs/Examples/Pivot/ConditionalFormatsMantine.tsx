import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const good = { fill: '#C6EFCE', fontColour: '#006100' };
const bad = { fill: '#FFC7CE', fontColour: '#9C0006' };

const firstLayout: PivotLayout = createPivotLayout({
    rows: ['Country'],
    values: [
        // A bar as long as the figure is large.
        { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0', conditionalFormats: [{ kind: 'dataBar', colour: '#638EC6' }] },
        // A colour between that of the lowest figure and that of the highest.
        {
            field: 'Units', aggregation: 'sum', numberFormat: '#,##0',
            conditionalFormats: [{ kind: 'colourScale', points: [{ at: 'min', colour: '#FFFFFF' }, { at: 'max', colour: '#63BE7B' }] }],
        },
        // The three highest and the three lowest.
        {
            field: 'Profit', aggregation: 'sum', numberFormat: '#,##0',
            conditionalFormats: [{ kind: 'top', count: 3, look: good }, { kind: 'top', count: 3, bottom: true, look: bad }],
        },
        // An icon for each third of the way from the lowest to the highest, on the total too.
        {
            field: 'Revenue', aggregation: 'average', caption: 'Average sale', numberFormat: '#,##0',
            conditionalFormats: [{ kind: 'iconSet', set: '3TrafficLights1', cells: 'all' }],
        },
    ],
});

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the pivot in Mantine's Paper, its Field List, toolbar, menus and panels
// Mantine's components, its colours the theme's.
export default function ConditionalFormatsMantine(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
