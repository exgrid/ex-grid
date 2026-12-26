import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot, MantinePivotFieldList } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    rows: ['Region', 'Category'],
    columns: ['Year'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the Field List in a Paper of its own, in Mantine's components.
export default function FieldListPlaceMantine(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    const [shown, setShown] = useState(true);
    // The element the Field List stands in: null while the page does not render it.
    const [place, setPlace] = useState<HTMLElement | null>(null);
    return (
        <div style={{ display: 'flex', gap: 12 }}>
            {/* The page's own side panel, which goes when the Field List is hidden. */}
            {shown && <MantinePivotFieldList ref={setPlace} withBorder style={{ flex: '0 0 270px', height: 700 }} />}
            <div style={{ flex: '1 1 0', minWidth: 0 }}>
                <MantinePivot withBorder
                    source={source}
                    layout={layout}
                    onLayoutChanged={({ layout: next }) => { setLayout(next); }}
                    fieldListPlace={place}
                    showFieldList={shown}
                    onShowFieldListChanged={event => { setShown(event.shown); }}
                    viewportHeight={640}
                />
            </div>
        </div>
    );
}
