import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetRefusedError } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { XlsxSaveError, saveXlsxWorkbook } from '@ex-grid/sheet-xlsx';
import { quoteFile } from './QuoteFile';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.

export default function UnreadCellsMantine(): ReactElement {
    const opened = useMemo(quoteFile, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState('');

    // A Formula that reads another workbook cannot be written: a save is refused, naming the cell, unless it may write
    // the Value the cell shows in the Formula's place.
    const save = async (unreadFormulas: 'refuse' | 'values'): Promise<void> => {
        if (sheet.current === null) throw new Error('The Sheet is not mounted.');
        try {
            await sheet.current.save(async workbook => {
                const file = await saveXlsxWorkbook(workbook, { unreadFormulas });
                setSaid(`Saved ${file.size.toLocaleString('en-US')} bytes, with the rates as values.`);
            });
        } catch (refused) {
            if (!(refused instanceof XlsxSaveError || refused instanceof SheetRefusedError)) throw refused;
            setSaid(refused.message);
        }
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { void save('refuse'); }}>Save as .xlsx</button>
                <button type="button" onClick={() => { void save('values'); }}>Save with the values shown</button>
                <span>{said}</span>
            </div>
            <MantineExSheet ref={sheet} document={opened} viewportHeight={280} viewportWidth="stretch" />
        </>
    );
}
