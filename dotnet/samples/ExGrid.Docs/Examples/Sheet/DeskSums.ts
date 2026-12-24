import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Trade'], ['B1', 'Desk'], ['C1', 'Fee'], ['D1', 'ISIN'], ['E1', 'Valid'],
    ['A2', '1250000'], ['B2', 'standard'], ['C2', '=DESK.FEE(A2,B2)'], ['D2', 'US0378331005'], ['E2', '=DESK.ISIN(D2)'],
    ['A3', '80000'], ['B3', 'client'], ['C3', '=DESK.FEE(A3,B3)'], ['D3', 'US0378331006'], ['E3', '=DESK.ISIN(D3)'],
    ['A4', '2400000'], ['B4', 'house'], ['C4', '=DESK.FEE(A4,B4)'], ['D4', 'JP3435000009'], ['E4', '=DESK.ISIN(D4)'],
    ['A6', 'Loan'], ['B6', 'Payments'],
    ['A7', '12000'], ['B7', '4'],
    ['A9', 'Payment'], ['B9', 'Amount'], ['C9', 'Left'],
    ['A10', '=DESK.REPAY(A7,B7)'],
];

/** A desk's fees, identifiers and repayments, computed by functions of the page's own. */
export function deskSums(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:E'), 15));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('A2:A4'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C2:C4'), NumberFormat.parse('#,##0.00')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('A7'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B10:C21'), NumberFormat.parse('#,##0.00')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:E1'), CellRange.parse('A6:B6'), CellRange.parse('A9:C9')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
