import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Region'], ['B1', 'Visits'], ['C1', 'Sales'],
    ['A2', 'North'], ['B2', '>45'],
    ['A3', 'South'], ['B3', '>50'],
    ['A5', 'Month'], ['B5', 'Region'], ['C5', 'Visits'], ['D5', 'Sales'],
    ['A6', 'Jan'], ['B6', 'North'], ['C6', '42'], ['D6', '310'],
    ['A7', 'Jan'], ['B7', 'South'], ['C7', '38'], ['D7', '295'],
    ['A8', 'Feb'], ['B8', 'North'], ['C8', '47'], ['D8', '342'],
    ['A9', 'Feb'], ['B9', 'South'], ['C9', '41'], ['D9', '301'],
    ['A10', 'Mar'], ['B10', 'North'], ['C10', '55'], ['D10', '398'],
    ['A11', 'Mar'], ['B11', 'South'], ['C11', '44'], ['D11', '325'],
    ['A12', 'Apr'], ['B12', 'North'], ['C12', '61'], ['D12', '431'],
    ['A13', 'Apr'], ['B13', 'South'], ['C13', '52'], ['D13', '377'],
    ['A15', 'Formula'], ['B15', 'Answer'],
    ['A16', '=FORMULATEXT(B16)'], ['B16', '=DSUM(A5:D13,"Sales",A1:B3)'],
    ['A17', '=FORMULATEXT(B17)'], ['B17', '=DCOUNT(A5:D13,"Sales",A1:B3)'],
    ['A18', '=FORMULATEXT(B18)'], ['B18', '=DMAX(A5:D13,"Sales",A1:B2)'],
    ['A19', '=FORMULATEXT(B19)'], ['B19', '=LINEST(D6:D13,C6:C13)'],
    ['A20', '=FORMULATEXT(B20)'], ['B20', '=TREND(D6:D13,C6:C13,70)'],
];

/** Sales by month and region, summed under criteria, and the line through them. */
export function visitRecords(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 32));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:D'), 12));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B19:C19'), NumberFormat.parse('0.00')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B20'), NumberFormat.parse('0.0')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:C1'), CellRange.parse('A5:D5'), CellRange.parse('A15:B15')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
