import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { SheetRefusedError, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { ExSheet, type ExSheetApi } from '@ex-grid/sheet-react';
import { OpenReport, XlsxOpenError, XlsxSaveError, openXlsxWorkbook, saveXlsxWorkbook } from '@ex-grid/sheet-xlsx';
import { expenses } from './Expenses';

// The culture typing is read in from here on, and Values are shown in: yours to declare, never the file's.
const culture = 'en-US';

// What the file held that was not carried, the cells naming functions ExSheet does not support, and those it opened
// marked, showing the Value the file saved.
function reportLines(report: OpenReport): string[] {
    return [
        ...report.notCarried.map(item => item.description),
        ...report.unsupportedFunctions.map(cell => `${cell.sheet}!${cell.cell} names ${cell.functions.join(', ')}, and shows #NAME?.`),
        ...report.unreadCells.map(cell => cell.description),
    ];
}

export default function XlsxOpenSave(): ReactElement {
    const first = useMemo(expenses, []);
    const [document, setDocument] = useState<WorkbookDocument | undefined>(first);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState('');
    const [report, setReport] = useState<string[]>([]);
    const [saved, setSaved] = useState<string | undefined>(undefined);
    // A chosen file that opens with a password, while the page asks for it.
    const [locked, setLocked] = useState<File | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (saved !== undefined) URL.revokeObjectURL(saved); }, [saved]);

    // The read is handed over still to do, and takes its place in the Sheet's order now: what is typed while the file
    // is read waits, and lands on the Workbook it opens. Escape cancels it while the Sheet says so.
    const open = async (file: File, password?: string): Promise<void> => {
        const api = sheet.current;
        if (api === null) return;
        const read: { report?: OpenReport } = {};
        try {
            const opened = await api.open(async signal => {
                const result = await openXlsxWorkbook(file, culture, { signal, ...(password === undefined ? {} : { password }) });
                read.report = result.report;
                return result.document;
            });
            setSaid(opened ? `Opened ${file.name}.` : 'The opening was cancelled; the Workbook is as it was.');
            setReport(opened && read.report !== undefined ? reportLines(read.report) : []);
            setLocked(undefined);
        } catch (refused) {
            // Nothing opened: a refusal names the Sheet, the cell and what it held; a SheetRefusedError is a cell being
            // edited.
            if (!(refused instanceof XlsxOpenError || refused instanceof SheetRefusedError)) throw refused;
            // A file protected with a password is read again once the reader has typed it; no other refusal asks for one.
            const asks = refused instanceof XlsxOpenError && (refused.fileRefusal === 'encrypted' || refused.fileRefusal === 'wrongPassword');
            setLocked(asks ? file : undefined);
            setSaid(asks && password === undefined ? '' : refused.message);
            setReport([]);
        }
    };

    const unlock = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get('password'));
        event.currentTarget.reset();
        if (locked !== undefined) void open(locked, password);
    };

    // Written from the Workbook as the inputs before the save left it, each Formula with its Value. A browser
    // application hands the bytes to a link; a server would write them to a response or a store.
    const save = async (): Promise<void> => {
        const api = sheet.current;
        if (api === null) return;
        try {
            const written: { file?: Blob } = {};
            await api.save(async workbook => { written.file = await saveXlsxWorkbook(workbook); });
            const { file } = written;
            if (file === undefined) throw new Error('The save wrote no file.');
            setSaved(URL.createObjectURL(file));
            setSaid(`Saved ${file.size.toLocaleString('en-US')} bytes.`);
        } catch (refused) {
            // A cell being edited, or something a file cannot hold, named.
            if (!(refused instanceof XlsxSaveError || refused instanceof SheetRefusedError)) throw refused;
            setSaved(undefined);
            setSaid(refused.message);
        }
    };

    return (
        <>
            <div className="bar">
                <label>
                    Open an .xlsx or .xlsm <input type="file" accept=".xlsx,.xlsm" onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file !== undefined) void open(file);
                    }} />
                </label>
                <button type="button" onClick={() => { void save(); }}>Save as .xlsx</button>
                {saved !== undefined && <a href={saved} download="workbook.xlsx">Download workbook.xlsx</a>}
                <span>{said}</span>
            </div>
            {locked !== undefined && (
                <form className="bar" onSubmit={unlock}>
                    <label>{locked.name} is protected. Password <input type="password" name="password" autoComplete="off" autoFocus /></label>
                    <button type="submit">Open</button>
                    <button type="button" onClick={() => { setLocked(undefined); setSaid(''); }}>Cancel</button>
                </form>
            )}
            {report.length > 0 && (
                <>
                    <p>Not carried from the file, or not shown as the file has it:</p>
                    <ul>{report.map(line => <li key={line}>{line}</li>)}</ul>
                </>
            )}
            <ExSheet ref={sheet} document={document} onWorkbookChanged={setDocument} locale={culture} viewportHeight={280} viewportWidth="stretch" />
        </>
    );
}
