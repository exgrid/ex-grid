import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Rep'], ['B1', 'East'], ['C1', 'West'], ['E1', 'Rep'], ['F1', 'East'], ['G1', 'West'],
    ['A2', 'Aoki'], ['B2', '120'], ['C2', '95'], ['E2', 'Doi'], ['F2', '64'], ['G2', '150'],
    ['A3', 'Baba'], ['B3', '88'], ['C3', '130'], ['E3', 'Endo'], ['F3', '101'], ['G3', '99'],
    ['A4', 'Chiba'], ['B4', '142'], ['C4', '71'],
    ['A6', 'VSTACK, then CHOOSECOLS'], ['E6', 'The last two'],
    ['A7', '=CHOOSECOLS(VSTACK(A2:C4,E2:G3),1,3)'], ['E7', '=TAKE(VSTACK(A2:C4,E2:G3),-2)'],
    ['E10', 'WRAPROWS'],
    ['E11', '=WRAPROWS(TOCOL(B2:C4),3)'],
    ['E14', 'East share'],
    ['E15', '=PERCENTOF(VSTACK(B2:B4,F2:F3),VSTACK(B2:C4,F2:G3))'],
];

/** Two teams' tables stacked into one, and the same figures in other shapes. */
export function stackingTables(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 26));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:C'), 7));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('D:D'), 3));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('E:E'), 10));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('F:G'), 9));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('E15'), NumberFormat.parse('0.0%')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:C1'), CellRange.parse('E1:G1'), CellRange.parse('A6'), CellRange.parse('E6'), CellRange.parse('E10'), CellRange.parse('E14')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
