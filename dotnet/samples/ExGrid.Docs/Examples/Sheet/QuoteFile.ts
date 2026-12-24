import {
    CellAddress, CellRange, Culture, Entry, NumberFormat, SheetEdit, UnreadFormula, Value, Workbook, type WorkbookDocument,
} from '@ex-grid/sheet-engine';

/** A quote as its .xlsx opens: its rates are another workbook's, and one amount has a format ExSheet does not read. This is
 * the document `openXlsxWorkbook` answers for such a file, made here without one. */
export function quoteFile(): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), ['Quote']);
    const typed = [
        ['Item', 'EUR', 'Rate', 'JPY'],
        ['Keyboard', '120', '', '=B2*C2'],
        ['Monitor', '480', '', '=B3*C3'],
        ['Total', '=SUM(B2:B3)', '', '=SUM(D2:D3)'],
        ['Deposit', '150'],
    ];
    typed.forEach((row, r) => {
        row.forEach((text, c) => { workbook.do('Quote', SheetEdit.enter(new CellAddress(r, c), text)); });
    });

    // What the file holds in C2 and C3: a Formula that reads another workbook, and the Value Excel saved for it.
    const rate = Entry.fromUnread('=[1]Rates!$B$2', new UnreadFormula('otherWorkbook', [[Value.fromNumber(162.5)]]));
    workbook.do('Quote', SheetEdit.setEntries([[CellAddress.parse('C2'), rate], [CellAddress.parse('C3'), rate]]));
    workbook.do('Quote', SheetEdit.setNumberFormat(CellRange.parse('B5'), NumberFormat.unread('[Color10]#,##0.00')));
    return workbook.toDocument();
}
