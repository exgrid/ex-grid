import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetRefusedError } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { XlsxSaveError, saveXlsxWorkbook } from '@ex-grid/sheet-xlsx';
import { quoteFile } from './QuoteFile';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.

export default function UnreadCellsMui(): ReactElement {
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
            <MuiExSheet ref={sheet} document={opened} viewportHeight={280} viewportWidth="stretch" />
        </>
    );
}
