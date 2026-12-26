import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, readGridTable, type GridSourceState } from '@ex-grid/core';
import { exportCsv } from '@ex-grid/data';
import { exportXlsx } from '@ex-grid/data-xlsx';
import { ExGrid } from '@ex-grid/react';
import { columns, notedTrades, numberFormats, type NotedTrade } from './ExportedTrades';

const source = GridSource.from(notedTrades());
const count = new Intl.NumberFormat('en-US');

const subscribe = (listener: () => void): (() => void) => source.subscribe(listener);
const snapshot = (): GridSourceState<NotedTrade> => source.snapshot();

/** A file the page wrote, and the rows it was written from. */
interface Written {
    readonly rows: readonly NotedTrade[];
    readonly name: string;
    readonly link: string;
    readonly said: string;
    readonly firstLines?: string;
}

export default function ExportGrid(): ReactElement {
    const { window: rows } = useSyncExternalStore(subscribe, snapshot);
    const [sanitizeFormulas, setSanitizeFormulas] = useState(true);
    const [written, setWritten] = useState<Written | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (written !== undefined) URL.revokeObjectURL(written.link); }, [written]);
    // A file written from an earlier result is not the grid's any more: its link goes when the result changes.
    const file = written?.rows === rows ? written : undefined;

    const writeCsv = async (): Promise<void> => {
        const table = await readGridTable(source, columns);
        const blob = await exportCsv(table, { sanitizeFormulas });
        const text = await blob.text();
        setWritten({
            rows: table.rows, name: 'trades.csv', link: URL.createObjectURL(blob),
            said: `${count.format(table.rows.length)} trades, ${count.format(blob.size)} bytes. It begins:`,
            firstLines: text.split('\r\n').slice(0, 4).join('\n'),
        });
    };

    const writeXlsx = async (): Promise<void> => {
        const table = await readGridTable(source, columns);
        const blob = await exportXlsx(table, { sheetName: 'Trades', tableName: 'Trades', numberFormats });
        setWritten({
            rows: table.rows, name: 'trades.xlsx', link: URL.createObjectURL(blob),
            said: `${count.format(table.rows.length)} trades, ${count.format(blob.size)} bytes. Text is written as text, which a spreadsheet does not evaluate.`,
        });
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { void writeCsv(); }}>Export .csv</button>
                <button type="button" onClick={() => { void writeXlsx(); }}>Export .xlsx</button>
                <label>
                    <input type="checkbox" checked={sanitizeFormulas} onChange={event => { setSanitizeFormulas(event.target.checked); }} />
                    {' '}In the .csv, keep a spreadsheet from reading text as a formula
                </label>
            </div>
            <ExGrid source={source} columns={columns} temporal={Temporal} viewportHeight={280} viewportWidth="stretch" />
            {file === undefined
                ? <p>Filter or sort the grid, then export: the file holds every row of the result, in the grid's order.</p>
                : <p><a href={file.link} download={file.name}>Download {file.name}</a> {file.said}</p>}
            {file?.firstLines !== undefined && <pre style={{ margin: '8px 0 0', overflow: 'auto', fontSize: 12 }}>{file.firstLines}</pre>}
        </>
    );
}
