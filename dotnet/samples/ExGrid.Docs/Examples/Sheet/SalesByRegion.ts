import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Region'], ['B1', 'Product'], ['C1', 'Quarter'], ['D1', 'Sales'], ['F1', '=GROUPBY(A1:A13,D1:D13,SUM,3,,-2)'],
    ['A2', 'North'], ['B2', 'Tea'], ['C2', 'Q1'], ['D2', '120'],
    ['A3', 'North'], ['B3', 'Coffee'], ['C3', 'Q1'], ['D3', '210'],
    ['A4', 'South'], ['B4', 'Tea'], ['C4', 'Q1'], ['D4', '90'],
    ['A5', 'South'], ['B5', 'Coffee'], ['C5', 'Q1'], ['D5', '160'],
    ['A6', 'West'], ['B6', 'Tea'], ['C6', 'Q1'], ['D6', '75'],
    ['A7', 'North'], ['B7', 'Tea'], ['C7', 'Q2'], ['D7', '135'],
    ['A8', 'North'], ['B8', 'Coffee'], ['C8', 'Q2'], ['D8', '190'], ['F8', '=PIVOTBY(A2:A13,C2:C13,D2:D13,SUM)'],
    ['A9', 'South'], ['B9', 'Tea'], ['C9', 'Q2'], ['D9', '110'],
    ['A10', 'South'], ['B10', 'Coffee'], ['C10', 'Q2'], ['D10', '175'],
    ['A11', 'West'], ['B11', 'Tea'], ['C11', 'Q2'], ['D11', '60'],
    ['A12', 'West'], ['B12', 'Coffee'], ['C12', 'Q3'], ['D12', '95'],
    ['A13', 'North'], ['B13', 'Coffee'], ['C13', 'Q3'], ['D13', '230'],
    ['F14', '=GROUPBY(A2:B13,D2:D13,HSTACK(SUM,PERCENTOF),0,2)'],
];

/** Sales by region, product and quarter, and three Formulas that group them. */
export function salesByRegion(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:B'), 7));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('C:C'), 8));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('D:D'), 6));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('E:E'), 1));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('F:F'), 11));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('G:G'), 7));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('H:H'), 5));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('I:I'), 10));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('J:J'), 5));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('I15:I24'), NumberFormat.parse('0.0%')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:D1'), CellRange.parse('F1:G1'), CellRange.parse('G8:J8'), CellRange.parse('F12:J12'), CellRange.parse('G14:I14'), CellRange.parse('F24:I24')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
