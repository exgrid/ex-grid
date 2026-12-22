import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { accountLedger } from './AccountLedger';

// Freeze Panes is Excel's View tab's command: a row of its own, KeyTip W, holds it, so Alt, W, F opens it.
const toolbar = ['default', { label: 'View', keyTip: 'W', items: ['freezePanes'] }] as const;

const count = (n: number, what: string): string => (n === 1 ? `1 ${what}` : `${String(n)} ${what}s`);

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function FrozenPanesMantine(): ReactElement {
    // A year of 60 accounts, frozen at C2: row 1 and columns A and B stay in view.
    const opened = useMemo(accountLedger, []);
    const sheet = useRef<ExSheetApi>(null);
    const [frozen, setFrozen] = useState<readonly [number, number]>([1, 2]);

    // Raised when the user freezes from the menu, or your code does. The panes are the Sheet's, recorded in its
    // document, so a save keeps them and an .xlsx carries them.
    const heard = (document: WorkbookDocument): void => {
        const [first] = document.sheets;
        if (first !== undefined) setFrozen([first.frozenRows, first.frozenColumns]);
    };

    const freeze = (rows: number, columns: number): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.freezePanes(rows, columns);
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { freeze(1, 2); }}>Freeze the headings from code</button>
                <button type="button" onClick={() => { freeze(0, 0); }}>Unfreeze from code</button>
                <span>Frozen: {count(frozen[0], 'row')}, {count(frozen[1], 'column')}.</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={420} viewportWidth="stretch" />
        </>
    );
}
