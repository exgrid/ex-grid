import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { salesTable, tableSaid } from './SalesTable';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.

export default function SheetTablesMui(): ReactElement {
    const opened = useMemo(salesTable, []);
    const sheet = useRef<ExSheetApi>(null);
    // The table is the Sheet's, recorded in its document, so a save keeps it and an .xlsx carries it.
    const [said, setSaid] = useState(() => tableSaid(opened));

    // One undo step: every Formula that reads the table is rewritten.
    const renameTable = (): void => {
        if (sheet.current === null) throw new Error('The Sheet is not mounted.');
        sheet.current.do('Fruit', SheetEdit.renameTable('Sales', 'Orders'));
    };

    return (
        <>
            <div className="bar">
                <button type="button" disabled={!said.startsWith('Sales is')} onClick={renameTable}>Rename the table to Orders</button>
                <span>{said}</span>
            </div>
            <MuiExSheet ref={sheet} document={opened} onWorkbookChanged={document => { setSaid(tableSaid(document)); }}
                viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
