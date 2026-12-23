import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { WorkbookDocument } from '@ex-grid/sheet-engine';
import { ExSheet, type ExSheetApi } from '@ex-grid/sheet-react';
import { hiddenSaid, regionSales } from './RegionSales';

export default function HiddenRows(): ReactElement {
    // A quarter's sales by region: rows 5 and 6, two branches closed this year, and the working column F are hidden.
    const opened = useMemo(regionSales, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => hiddenSaid(opened));

    // Raised when the user hides or shows from the menu or the keys, or your code does. Hidden rows and columns are the
    // Sheet's, recorded in its document, so a save keeps them and an .xlsx carries them.
    const heard = (document: WorkbookDocument): void => { setSaid(hiddenSaid(document)); };

    const api = (): ExSheetApi => {
        const current = sheet.current;
        if (current === null) throw new Error('The Sheet is not mounted.');
        return current;
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { api().hideRows(4, 2); }}>Hide rows 5 and 6 from code</button>
                <button type="button" onClick={() => { api().unhideRows(0, 12); api().unhideColumns(0, 6); }}>Show everything from code</button>
                <span>{said}</span>
            </div>
            <ExSheet ref={sheet} document={opened} onWorkbookChanged={heard}
                viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
