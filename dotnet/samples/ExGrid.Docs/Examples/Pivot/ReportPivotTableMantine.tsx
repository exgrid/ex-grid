import { useEffect, useState, type ReactElement } from 'react';
import { LocalPivotReportSource, RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { Anchor, Button, Group, Text } from '@mantine/core';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { PivotXlsxError, writePivotTableXlsx, type PivotTableXlsxLoss } from '@ex-grid/pivot-xlsx';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    filters: ['Channel'],
    rows: ['Region', 'Country'],
    columns: ['Year'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

const losses: Record<PivotTableXlsxLoss, string> = {
    slicer: 'The slicer', format: 'The label format', itemsWithNoData: 'Showing Items with no data',
};

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded.
export default function ReportPivotTableMantine(): ReactElement {
    // Held here, so the layout written is the one on screen, with every change the user made to it.
    const [layout, setLayout] = useState(firstLayout);
    const [said, setSaid] = useState('');
    const [file, setFile] = useState<string | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (file !== undefined) URL.revokeObjectURL(file); }, [file]);

    // The report is written under a PivotTable of Excel's own, and every record behind it on a second sheet, those the
    // filters leave out included: hand the file to people who may see them all.
    const write = async (): Promise<void> => {
        const reports = new LocalPivotReportSource(source);
        try {
            const written = await writePivotTableXlsx(reports, layout, { sheetName: 'Sales', dataSheetName: 'Records' });
            setFile(URL.createObjectURL(written.file));
            // What an Excel PivotTable has no place for is said; no figure depends on any of it.
            const notCarried = [
                ...written.notCarried.map(field => ` The format '${field.format}' of ${field.caption} was not carried.`),
                ...written.fieldsNotCarried.map(({ field, what }) => ` ${losses[what]} of ${field} was not carried.`),
            ].join('');
            setSaid(`Wrote the PivotTable and its ${written.recordCount.toLocaleString('en-US')} records, ${written.file.size.toLocaleString('en-US')} bytes.${notCarried}`);
        } catch (refused) {
            // Nothing was written: Excel would show another figure, as for a Distinct Count, or the source refused.
            if (!(refused instanceof PivotXlsxError)) throw refused;
            setFile(undefined);
            setSaid(refused.message);
        } finally {
            reports.dispose();
        }
    };

    return (
        <>
            <Group mb="sm">
                <Button size="xs" onClick={() => { void write(); }}>Write as a PivotTable</Button>
                {file !== undefined && <Anchor size="sm" href={file} download="sales-pivot.xlsx">Download sales-pivot.xlsx</Anchor>}
                <Text size="sm">{said}</Text>
            </Group>
            <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={360} />
        </>
    );
}
