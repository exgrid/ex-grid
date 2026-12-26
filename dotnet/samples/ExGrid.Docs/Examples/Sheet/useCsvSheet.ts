import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ExportError, SnapshotError } from '@ex-grid/data';
import { SheetRefusedError, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { openCsvWorkbook, saveCsvWorkbook, type CsvOpenOptions } from '@ex-grid/sheet-xlsx';
import { keptLines, type CsvFile } from './CsvFiles';
import { expenses } from './Expenses';

/** The culture typing is read in, and Values are shown in: yours to declare, never the file's. */
export const culture = 'en-US';

/** A file written, with the link that downloads it and its first lines. */
export interface SavedCsv {
    readonly name: string;
    readonly link: string;
    readonly firstLines: string;
}

/** Opens CSVs into a Sheet and saves the Sheet shown as one, for a page of any look. */
export function useCsvSheet(): {
    sheet: RefObject<ExSheetApi | null>;
    document: WorkbookDocument;
    setDocument: (document: WorkbookDocument) => void;
    said: string;
    kept: readonly string[];
    saved: SavedCsv | undefined;
    open: (file: CsvFile | File) => Promise<void>;
    save: () => Promise<void>;
} {
    const first = useMemo(expenses, []);
    const [document, setDocument] = useState<WorkbookDocument>(first);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState('Open one of the files, or one of yours. It stays in your browser.');
    const [kept, setKept] = useState<readonly string[]>([]);
    const [saved, setSaved] = useState<SavedCsv | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (saved !== undefined) URL.revokeObjectURL(saved.link); }, [saved]);

    const api = (): ExSheetApi => {
        if (sheet.current === null) throw new Error('The Sheet is not mounted.');
        return sheet.current;
    };

    // The read is handed over still to do, and takes its place in the Sheet's order now: what is typed while the file is
    // read waits, and lands on the Workbook it opens. Escape cancels it while the Sheet says so.
    const open = async (file: CsvFile | File): Promise<void> => {
        const [blob, options]: [Blob, CsvOpenOptions] = file instanceof File ? [file, {}] : [new Blob([file.text]), file.options];
        const read: { kept?: readonly string[] } = {};
        try {
            const opened = await api().open(async signal => {
                const result = await openCsvWorkbook(blob, culture, { ...options, signal });
                read.kept = keptLines(result.keptAsText);
                return result.document;
            });
            setSaid(opened ? `Opened ${file.name}.` : 'The opening was cancelled; the Workbook is as it was.');
            if (opened && read.kept !== undefined) setKept(read.kept);
            if (opened) setSaved(undefined);
        } catch (refused) {
            // Nothing opened: a refusal names the line, and a SheetRefusedError is a cell being edited.
            if (!(refused instanceof SnapshotError || refused instanceof SheetRefusedError)) throw refused;
            setSaid(refused.message);
        }
    };

    // Written from the Sheet shown, as the inputs before the save left it. The other Sheets, the Formulas and the formats
    // are not in a CSV.
    const save = async (): Promise<void> => {
        try {
            const written: { name?: string; file?: Blob } = {};
            await api().save(async workbook => {
                written.name = `${workbook.shown.name}.csv`;
                written.file = await saveCsvWorkbook(workbook);
            });
            const { name, file } = written;
            if (name === undefined || file === undefined) throw new Error('The save wrote no file.');
            const firstLines = (await file.text()).trimEnd().split('\r\n').slice(0, 5).join('\n');
            setSaved({ name, link: URL.createObjectURL(file), firstLines });
            setSaid(`Saved ${file.size.toLocaleString('en-US')} bytes.`);
        } catch (refused) {
            // A cell being edited, or a text no file can carry, named.
            if (!(refused instanceof ExportError || refused instanceof SheetRefusedError)) throw refused;
            setSaved(undefined);
            setSaid(refused.message);
        }
    };

    return { sheet, document, setDocument, said, kept, saved, open, save };
}
