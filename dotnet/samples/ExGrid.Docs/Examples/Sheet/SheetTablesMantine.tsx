import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { salesTable, tableSaid } from './SalesTable';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.

export default function SheetTablesMantine(): ReactElement {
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
            <MantineExSheet withBorder ref={sheet} document={opened} onWorkbookChanged={document => { setSaid(tableSaid(document)); }}
                viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
