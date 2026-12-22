import { CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

/** A quarter's travel and expenses claim: what the Examples open on. Entries only: the Values are computed when the
 * Sheet opens. */
export function expenses(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    const rows = [
        ['Item', 'Qty', 'Unit cost', 'Amount'],
        ['Flights LHR-JFK', '2', '1240', '=B2*C2'],
        ['Hotel, nights', '6', '289.5', '=B3*C3'],
        ['Client dinner', '1', '412.8', '=B4*C4'],
        ['Taxis', '9', '38.25', '=B5*C5'],
        ['Conference pass', '1', '1650', '=B6*C6'],
        ['Total', '', '', '=SUM(D2:D6)'],
    ];
    rows.forEach((row, r) => {
        row.forEach((typed, c) => {
            if (typed !== '') workbook.do(sheet, SheetEdit.enter(new CellAddress(r, c), typed));
        });
    });

    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 18));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C2:D7'), NumberFormat.parse('#,##0.00')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:D1'), CellRange.parse('A7:D7')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}

/** The claim as an application hands it over: the quantities and unit costs are the inputs, unlocked and given a Fill
 * so that they show, and the Sheet is protected. */
export function protectedExpenses(): WorkbookDocument {
    const workbook = Workbook.open(expenses());
    const sheet = 'Sheet1';
    // Every cell is Locked until a format says otherwise, as in Excel. Locked is not painted: the Fill is what tells
    // the user where to type.
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('B2:C6')],
        new CellFormatChange({ locked: false, fill: CellFill.solid(CellColour.fromRgb(0xFFF2CC)) })));
    // Protection is the Sheet's state, recorded in its document. It is no step on the undo stack.
    workbook.protect(sheet);
    return workbook.toDocument();
}

/** The claim and a summary that reads it, as a Workbook Document of two Sheets. */
export function expensesWorkbook(): WorkbookDocument {
    const workbook = Workbook.open(expenses());
    workbook.do('Sheet1', SheetEdit.rename('Claim'));
    workbook.do('Claim', SheetEdit.insertSheet('Summary'));
    const rows = [
        ['Claimed', '=Claim!D7'],
        ['Travel', '=Claim!D2+Claim!D5'],
        ['Approved limit', '6000'],
        ['Over the limit', '=MAX(0, B1-B3)'],
    ];
    rows.forEach((row, r) => {
        row.forEach((typed, c) => {
            workbook.do('Summary', SheetEdit.enter(new CellAddress(r, c), typed));
        });
    });
    workbook.do('Summary', SheetEdit.setColumnWidth(CellRange.parse('A:A'), 18));
    workbook.do('Summary', SheetEdit.setNumberFormat(CellRange.parse('B1:B4'), NumberFormat.parse('#,##0.00')));
    return workbook.toDocument();
}

/** The claim and its summary with coloured tabs, the summary reading its limit from a third Sheet, Limits, which is
 * hidden (ADR-0735). */
export function tabbedExpenses(): WorkbookDocument {
    const workbook = Workbook.open(expensesWorkbook());
    workbook.do('Summary', SheetEdit.insertSheet('Limits'));
    workbook.do('Limits', SheetEdit.enter(new CellAddress(0, 0), 'Approved limit'));
    workbook.do('Limits', SheetEdit.enter(new CellAddress(0, 1), '6000'));
    workbook.do('Limits', SheetEdit.setColumnWidth(CellRange.parse('A:A'), 18));
    workbook.do('Summary', SheetEdit.enter(new CellAddress(2, 1), '=Limits!B1'));
    // A tab's colour and whether its Sheet is hidden are the Sheet's, recorded in its document. Neither is a step on
    // the undo stack.
    workbook.setTabColour('Claim', '#00B050');
    workbook.setTabColour('Summary', '#0070C0');
    workbook.setTabColour('Limits', '#FFC000');
    workbook.hideSheet('Limits');
    return workbook.toDocument();
}

/** What the tabs carry, read from a Workbook Document: the Sheets hidden and each tab's colour. */
export function tabsSaid(document: WorkbookDocument): string {
    const hidden = document.sheets.filter(sheet => sheet.isHidden).map(sheet => sheet.name);
    const coloured = document.sheets.flatMap(sheet => (sheet.tabColour === undefined ? [] : [`${sheet.name} ${sheet.tabColour}`]));
    return `Hidden: ${hidden.length === 0 ? 'none' : hidden.join(', ')}. Colours: ${coloured.length === 0 ? 'none' : coloured.join(', ')}.`;
}
