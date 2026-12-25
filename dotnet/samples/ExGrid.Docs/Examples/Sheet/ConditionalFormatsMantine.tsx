import { useMemo, useRef, useState, type ReactElement } from 'react';
import { CellColour, CellFill, ConditionalFormat, ConditionalLook, SheetEdit, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { ExSheetApi } from '@ex-grid/sheet-react';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { amountCells, ruledOrderBook, rulesSaid } from './OrderBook';

// Conditional Formatting is Excel's Home tab's, KeyTip L; the default row leaves it out, so a Format row holds it here.
const toolbar = ['default', { label: 'Format', keyTip: 'M', items: ['conditionalFormat'] }] as const;

// The Amount's own look for the three largest. Added first, it decides those cells' Fill before the colour scale.
const largestThree = ConditionalFormat.of([amountCells], { kind: 'top', rank: 3, percent: false, bottom: false }, {
    look: new ConditionalLook({ fill: CellFill.solid(CellColour.fromRgb(0x305496)), fontColour: CellColour.fromRgb(0xFFFFFF), bold: true }),
});

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded: the toolbar's menu is Mantine's.
export default function ConditionalFormatsMantine(): ReactElement {
    // A week's orders with three rules: small Units in red, a colour scale over the Amounts, the North's orders in bold.
    const opened = useMemo(ruledOrderBook, []);
    const sheet = useRef<ExSheetApi>(null);
    const [said, setSaid] = useState(() => rulesSaid(opened));

    // Raised when the user changes a rule or a cell, or your code does: the document records the rules, the first one first.
    const heard = (document: WorkbookDocument): void => { setSaid(rulesSaid(document)); };

    const change = (edit: SheetEdit): void => {
        const api = sheet.current;
        if (api === null) throw new Error('The Sheet is not mounted.');
        api.do(edit);
    };

    // Each is one step on the undo stack, as New Rule and Clear Rules from Selected Cells are.
    const largest = (): void => { change(SheetEdit.addConditionalFormat(largestThree)); };
    const clearAmounts = (): void => { change(SheetEdit.clearConditionalFormats([amountCells])); };

    return (
        <>
            <div className="bar">
                <button type="button" onClick={largest}>The three largest Amounts, from code</button>
                <button type="button" onClick={clearAmounts}>Clear the Amounts&apos; rules, from code</button>
                <span>{said}</span>
            </div>
            <MantineExSheet withBorder ref={sheet} document={opened} showToolbar toolbar={[...toolbar]}
                onWorkbookChanged={heard}
                viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
