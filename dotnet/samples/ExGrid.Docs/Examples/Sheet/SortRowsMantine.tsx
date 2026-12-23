import { useMemo, useRef, useState, type ReactElement } from 'react';
import { SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { orderBook, orderRange, orderSaid } from './OrderBook';

// Sort is Excel's Home tab's Sort & Filter less its filter: a Data row, KeyTip A, holds it, so Alt, A, S opens it.
const toolbar = ['default', { label: 'Data', keyTip: 'A', items: ['sort'] }] as const;

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function SortRowsMantine(): ReactElement {
    // A week's orders, in the order they came in.
    const opened = useMemo(orderBook, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => orderSaid(opened));

    // Raised when the user sorts, or your code does, and on an undo. A sort rewrites the Sheet's cells, so the document
    // holds the rows in their new order.
    const heard = (document: WorkbookDocument): void => { setSaid(orderSaid(document)); };

    // From code a sort takes the range given exactly: no current region, no header guess, no Sort Warning.
    const sort = (edit: SheetEdit): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(edit);
    };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={() => { sort(SheetEdit.sort(orderRange, [{ column: 5, descending: true }], { header: true })); }}>
                    Sort by Amount, largest first, from code
                </button>
                <button type="button" onClick={() => { sort(SheetEdit.sort(orderRange, [{ column: 1, descending: false }, { column: 2, descending: false }], { header: true })); }}>
                    Sort by Region, then Product, from code
                </button>
                <span>{said}</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
