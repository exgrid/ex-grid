import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { invoiceNames, namesSaid } from './InvoiceNames';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.

export default function DefinedNamesMui(): ReactElement {
    const opened = useMemo(invoiceNames, []);
    const sheet = useRef<ExSheetApi>(null);
    // The names are the Workbook's, recorded in its document, so a save keeps them and an .xlsx carries them.
    const [said, setSaid] = useState(() => namesSaid(opened));

    // One undo step, as a name typed into the Name Box is.
    const defineUnits = (): void => {
        if (sheet.current === null) throw new Error('The Sheet is not mounted.');
        sheet.current.do('Invoice', SheetEdit.defineName('Units', '=$B$2:$B$4'));
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={defineUnits}>Define Units from code</button>
                <span>{said}</span>
            </div>
            <MuiExSheet ref={sheet} document={opened} onWorkbookChanged={document => { setSaid(namesSaid(document)); }}
                viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
