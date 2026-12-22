import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { WorkbookDocument } from '@ex-grid/sheet-engine';
import { ExSheet, type ExSheetApi } from '@ex-grid/sheet-react';
import { tabbedExpenses, tabsSaid } from './Expenses';

export default function TabColours(): ReactElement {
    // The claim and its summary, coloured, and a third Sheet, Limits, that the summary reads and that is hidden.
    const opened = useMemo(tabbedExpenses, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => tabsSaid(opened));

    // A tab's colour and a hidden Sheet are recorded in the document, so a save keeps them and an .xlsx carries them.
    // Neither is a step on the undo stack: the document is raised, and Ctrl+Z leaves them as they are.
    const heard = (document: WorkbookDocument): void => { setSaid(tabsSaid(document)); };

    const api = (): ExSheetApi => {
        const current = sheet.current;
        if (current === null) throw new Error('The Sheet is not mounted.');
        return current;
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { api().setTabColour('#C00000', 'Summary'); }}>Colour Summary red from code</button>
                <button type="button" onClick={() => { api().unhideSheet('Limits'); }}>Unhide Limits from code</button>
                <span>{said}</span>
            </div>
            <ExSheet ref={sheet} document={opened} onWorkbookChanged={heard}
                viewportHeight={280} viewportWidth="stretch" />
        </>
    );
}
