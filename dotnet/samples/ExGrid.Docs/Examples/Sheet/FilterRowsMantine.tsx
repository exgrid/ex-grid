import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { AutoFilterCriterion, WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { filteredOrderBook, orderRange, shownSaid } from './OrderBook';

// Filter is Excel's Data tab's Filter: a Data row, KeyTip A, holds it, so Alt, A, T turns the AutoFilter on and off.
const toolbar = ['default', { label: 'Data', keyTip: 'A', items: ['filter'] }] as const;

// A value list keeps the rows whose shown text is checked; conditions compare as Excel's Custom AutoFilter does.
const northAndEast: AutoFilterCriterion = { kind: 'values', values: ['North', 'East'], blanks: false };
const amountOver50: AutoFilterCriterion = { kind: 'conditions', conditions: [{ operator: 'greaterThan', operand: '50' }], join: 'and' };

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function FilterRowsMantine(): ReactElement {
    // A week's orders with an AutoFilter over A1:F11: each header cell shows its button.
    const opened = useMemo(filteredOrderBook, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => shownSaid(opened));

    // Raised when the user filters, or your code does: the document records the AutoFilter and the rows it leaves out.
    const heard = (document: WorkbookDocument): void => { setSaid(shownSaid(document)); };

    const mounted = (): ExSheetApi => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        return api;
    };

    // From code, a column's criterion is set as its OK sets it: the rows are filtered again by every criterion held.
    const byRegion = (): void => { mounted().filterColumn(1, northAndEast); };
    const byAmount = (): void => { mounted().filterColumn(5, amountOver50); };
    const again = (): void => { mounted().setAutoFilter(orderRange); };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={byRegion}>Region North or East, from code</button>
                <button type="button" onClick={byAmount}>Amount over 50, from code</button>
                <button type="button" onClick={again}>A new AutoFilter, nothing filtered</button>
                <span>{said}</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
