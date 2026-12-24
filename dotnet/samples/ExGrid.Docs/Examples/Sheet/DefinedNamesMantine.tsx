import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetEdit } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { invoiceNames, namesSaid } from './InvoiceNames';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.

export default function DefinedNamesMantine(): ReactElement {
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
            <MantineExSheet withBorder ref={sheet} document={opened} onWorkbookChanged={document => { setSaid(namesSaid(document)); }}
                viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
