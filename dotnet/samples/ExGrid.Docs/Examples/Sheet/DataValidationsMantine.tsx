import { useMemo, useRef, useState, type ReactElement } from 'react';
import { CellAddress, SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { unitsSaid, unitsUpTo, validatedOrderBook } from './OrderBook';

// Data Validation is Excel's Data tab's: a Data row, KeyTip A, holds it, so Alt, A, V opens its menu.
const toolbar = ['default', { label: 'Data', keyTip: 'A', items: ['dataValidation'] }] as const;

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function DataValidationsMantine(): ReactElement {
    // A week's orders, with a Data Validation on each of Region, Product, Units and Price.
    const opened = useMemo(validatedOrderBook, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => unitsSaid(opened));

    // Raised when the user changes a validation or a cell, or your code does: the document records the validations.
    const heard = (document: WorkbookDocument): void => { setSaid(unitsSaid(document)); };

    const change = (edit: SheetEdit): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(edit);
    };

    // Only what the user types is judged, as in Excel: an edit of your own code goes in, and Circle Invalid Data marks it.
    const unchecked = (): void => { change(SheetEdit.enter(CellAddress.parse('D3'), '250')); };
    // One step on the undo stack, as OK in the dialog is. A cell has one validation, so this one takes the other's place.
    const allowMore = (): void => { change(SheetEdit.setDataValidation(unitsUpTo(500))); };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={unchecked}>250 Units on order 1002, from code</button>
                <button type="button" onClick={allowMore}>Allow 500 Units, from code</button>
                <span>{said}</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
