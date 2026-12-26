import { useEffect, useRef, useState, type ReactElement } from 'react';
import { PivotPictureError, pivotReportPicture, printPivotReport } from '@ex-grid/pivot';
import {
    LocalPivotReportSource, PivotTableError, RecordPivotSource, createPivotLayout, pivotReportCsv, pivotReportTable, type PivotLayout, type PivotReportTable,
} from '@ex-grid/pivot-engine';
import { Anchor, Button, Group, Text } from '@mantine/core';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    filters: ['Channel'],
    rows: ['Region', 'Country'],
    columns: ['Year', 'Month'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

interface Offered {
    readonly name: string;
    readonly address: string;
    readonly said: string;
}

export default function ReportOutMantine(): ReactElement {
    // Held here, so what is written is the layout on screen, with every change the user made to it.
    const [layout, setLayout] = useState(firstLayout);
    const [refused, setRefused] = useState('');
    const [file, setFile] = useState<Offered | undefined>(undefined);
    const report = useRef<HTMLDivElement>(null);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (file !== undefined) URL.revokeObjectURL(file.address); }, [file]);

    // The report is read whole, once, as it stands now; each format is written from what was read.
    const write = async (to: (table: PivotReportTable) => Promise<void>): Promise<void> => {
        const reports = new LocalPivotReportSource(source);
        setFile(undefined);
        setRefused('');
        try {
            await to(await pivotReportTable(reports, layout));
        } catch (error) {
            // Nothing was written: the source refused the report, or the picture is larger than a browser paints.
            if (!(error instanceof PivotTableError || error instanceof PivotPictureError)) throw error;
            setRefused(error.message);
        } finally {
            reports.dispose();
        }
    };
    const offer = (name: string, blob: Blob): void => {
        setFile({ name, address: URL.createObjectURL(blob), said: `${blob.size.toLocaleString('en-US')} bytes.` });
    };

    // The browser's dialog prints the report or saves it as a PDF, cut to A4 pages of its own.
    const print = (): void => { void write(table => printPivotReport(table, { title: 'Revenue by month', paper: 'a4' })); };
    const picture = (): void => {
        void write(async table => {
            // In the colours and the font the report has on this page.
            const look = report.current;
            offer('revenue.png', await pivotReportPicture(table, { title: 'Revenue by month', ...(look === null ? {} : { look }) }));
        });
    };
    const csv = (): void => {
        void write(table => {
            offer('revenue.csv', new Blob([pivotReportCsv(table)], { type: 'text/csv' }));
            return Promise.resolve();
        });
    };

    return (
        <>
            <Group mb="sm">
                <Button size="xs" onClick={print}>Print or save as PDF…</Button>
                <Button size="xs" onClick={picture}>Make a picture</Button>
                <Button size="xs" onClick={csv}>Write CSV</Button>
                {file !== undefined && <Anchor size="sm" href={file.address} download={file.name}>Download {file.name}</Anchor>}
                <Text size="sm">{file === undefined ? refused : file.said}</Text>
            </Group>
            <div ref={report}>
                <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={360} />
            </div>
        </>
    );
}
