import { useEffect, useRef, useState, type ReactElement } from 'react';
import { PivotPictureError, pivotReportPicture, printPivotReport } from '@ex-grid/pivot';
import {
    LocalPivotReportSource, PivotTableError, RecordPivotSource, createPivotLayout, pivotReportCsv, pivotReportTable, type PivotLayout, type PivotReportTable,
} from '@ex-grid/pivot-engine';
import { Button, Link, Stack, Typography } from '@mui/material';
import { MuiPivot } from '@ex-grid/pivot-mui';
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

// Under MUI's ThemeProvider, with @ex-grid/mui/styles.css and @ex-grid/pivot-mui/styles.css loaded.
export default function ReportOutMui(): ReactElement {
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
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button size="small" variant="contained" onClick={print}>Print or save as PDF…</Button>
                <Button size="small" variant="contained" onClick={picture}>Make a picture</Button>
                <Button size="small" variant="contained" onClick={csv}>Write CSV</Button>
                {file !== undefined && <Link variant="body2" href={file.address} download={file.name}>Download {file.name}</Link>}
                <Typography variant="body2">{file === undefined ? refused : file.said}</Typography>
            </Stack>
            <div ref={report}>
                <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={360} />
            </div>
        </>
    );
}
