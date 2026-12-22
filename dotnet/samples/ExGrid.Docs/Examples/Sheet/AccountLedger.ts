import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A year of 60 accounts by month: taller and wider than the window, with row 1 and columns A and B frozen. */
export function accountLedger(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    workbook.do(sheet, SheetEdit.enter(new CellAddress(0, 0), 'Account'));
    workbook.do(sheet, SheetEdit.enter(new CellAddress(0, 1), 'Name'));
    months.forEach((month, m) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(0, m + 2), month)); });
    workbook.do(sheet, SheetEdit.enter(new CellAddress(0, 14), 'Year'));
    for (let a = 0; a < 60; a++) {
        const row = a + 1;
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 0), String(4000 + a * 10)));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 1), `Account ${String(a + 1)}`));
        months.forEach((_, m) => {
            workbook.do(sheet, SheetEdit.enter(new CellAddress(row, m + 2), String(1000 + ((a * 37 + m * 11) % 90) * 100)));
        });
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 14), `=SUM(C${String(row + 1)}:N${String(row + 1)})`));
    }
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:B'), 14));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C2:O61'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:O1')], new CellFormatChange({ bold: true })));
    // The headings stay in view: row 1 and columns A and B, as Freeze Panes at C2 keeps them. The panes are the Sheet's,
    // recorded in its document; freezing is no step on the undo stack.
    workbook.freezePanes(sheet, 1, 2);
    return workbook.toDocument();
}
