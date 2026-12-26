import { useMemo, useState, type ReactElement } from 'react';
import { CellAddress, CellFormatChange, CellRange, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { ExSheet } from '@ex-grid/sheet-react';
import { DemoNav } from '../demo-nav';
import { enUs } from '../sheet-cases';
import { useQuery } from '../router';

// A claim, and a summary that reads it with References qualified by the claim's name, as WorkbookPage.razor builds them.
function build(protect: boolean): WorkbookDocument {
    const workbook = new Workbook(enUs, ['Claim', 'Summary']);
    const claim = [
        ['Item', 'Qty', 'Unit cost', 'Amount'],
        ['Flights', '2', '1240', '=B2*C2'],
        ['Hotel, nights', '6', '289.5', '=B3*C3'],
        ['Taxis', '9', '38.25', '=B4*C4'],
        ['Total', '', '', '=SUM(D2:D4)'],
    ];
    const summary = [
        ['Claimed', '=Claim!D5'],
        ['Travel', '=Claim!D2+Claim!D4'],
    ];
    const fill = (sheet: string, rows: readonly (readonly string[])[]): void => {
        rows.forEach((cells, row) => {
            cells.forEach((typed, column) => {
                if (typed.length > 0) workbook.do(sheet, SheetEdit.enter(new CellAddress(row, column), typed));
            });
        });
    };
    fill('Claim', claim);
    fill('Summary', summary);
    // Rows enough on Claim to scroll it, so a test can see each Sheet keep its own position.
    for (let row = 40; row < 200; row++) workbook.do('Claim', SheetEdit.enter(new CellAddress(row, 0), `Row ${String(row + 1)}`));
    // ?protect=1 (ADR-0650): Claim's quantities and unit costs, B2:C4, unlocked, and Claim protected; Summary is not.
    if (protect) {
        workbook.do('Claim', SheetEdit.setCellFormat([CellRange.parse('B2:C4')], new CellFormatChange({ locked: false })));
        workbook.protect('Claim');
    }
    return workbook.toDocument();
}

// ?freeze=1 (ADR-0730): the default toolbar and a View row holding Freeze Panes, the page fixing no Pinned Rows or
// Pinned Columns, so the user's Frozen Panes are the Sheet's.
const freezeToolbar = ['default', { label: 'View', keyTip: 'W', items: ['freezePanes'] }] as const;

// ?rules=1 (ADR-0770, ADR-0773): the default toolbar and a Format row holding Conditional Formatting and Data Validation.
const rulesToolbar = ['default', { label: 'Format', items: ['conditionalFormat', 'dataValidation', 'comments'] }] as const;

/** The page /workbook of the Blazor hosts, WorkbookPage.razor: one ExSheet holding a Workbook of two Sheets behind
 * Sheet Tabs (ADR-0331). ?protect=1, the React host's alone, protects Claim with B2:C4 unlocked and offers Protect
 * and Unprotect in the tabs' menu (ADR-0650). ?freeze=1, the React host's alone, offers Freeze Panes on the toolbar
 * (ADR-0730). ?rules=1, the React host's alone, offers Conditional Formatting (ADR-0770) and Data Validation (ADR-0773) there. */
export function WorkbookDemo(): ReactElement {
    const protect = useQuery('protect') === '1';
    const freeze = useQuery('freeze') === '1';
    const rules = useQuery('rules') === '1';
    const document = useMemo(() => build(protect), [protect]);
    const [shown, setShown] = useState(document.shown);
    return (
        <>
            <DemoNav route="workbook" />
            <h1>Workbook — Sheets behind Sheet Tabs</h1>
            <p>
                One ExSheet holding a Workbook of two Sheets (ADR-0331): a claim, and a summary that reads it with
                References qualified by the claim&apos;s name. A tab for each Sheet stands under the grid; a press on one,
                or Ctrl+PageUp and Ctrl+PageDown, shows its Sheet, and each Sheet keeps its own Selection and scroll
                position.
            </p>
            <div id="workbook">
                <ExSheet document={document} allowSheetProtection={protect} showToolbar={freeze || rules} toolbar={freeze ? freezeToolbar : rules ? rulesToolbar : undefined} viewportHeight={360} viewportWidth={640} onWorkbookChanged={changed => { setShown(changed.shown); }} />
            </div>
            <p>Shown: <span id="workbook-shown">{shown}</span></p>
        </>
    );
}
