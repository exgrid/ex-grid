import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Item'], ['B1', 'Ordered'], ['C1', 'Carton'], ['D1', 'Full'], ['E1', 'Left'], ['F1', 'To order'],
    ['A2', 'Bolts'], ['B2', '1250'], ['C2', '48'], ['D2', '=QUOTIENT(B2,C2)'], ['E2', '=MOD(B2,C2)'], ['F2', '=CEILING(B2,C2)'],
    ['A3', 'Hinges'], ['B3', '310'], ['C3', '24'], ['D3', '=QUOTIENT(B3,C3)'], ['E3', '=MOD(B3,C3)'], ['F3', '=CEILING(B3,C3)'],
    ['A4', 'Handles'], ['B4', '96'], ['C4', '12'], ['D4', '=QUOTIENT(B4,C4)'], ['E4', '=MOD(B4,C4)'], ['F4', '=CEILING(B4,C4)'],
    ['A5', 'Brackets'], ['B5', '505'], ['C5', '40'], ['D5', '=QUOTIENT(B5,C5)'], ['E5', '=MOD(B5,C5)'], ['F5', '=CEILING(B5,C5)'],
    ['A7', '2 small and 3 large boxes weigh'], ['B7', '2'], ['C7', '3'], ['D7', '31'],
    ['A8', '4 small and 1 large box weigh'], ['B8', '4'], ['C8', '1'], ['D8', '27'],
    ['A9', 'A small box, a large box'], ['B9', '=TRANSPOSE(MMULT(MINVERSE(B7:C8),D7:D8))'],
    ['A11', 'Formula'], ['B11', 'Answer'],
    ['A12', '=FORMULATEXT(B12)'], ['B12', '=COMBIN(4,2)'],
    ['A13', '=FORMULATEXT(B13)'], ['B13', '=GCD(C2:C5)'],
    ['A14', '=FORMULATEXT(B14)'], ['B14', '=ROMAN(2026)'],
    ['A15', '=FORMULATEXT(B15)'], ['B15', '=DEC2HEX(1250,4)'],
    ['A16', '=FORMULATEXT(B16)'], ['B16', '=BASE(1250,36)'],
    ['A17', '=FORMULATEXT(B17)'], ['B17', '=DOLLAR(1234.567)'],
    ['A18', '=FORMULATEXT(B18)'], ['B18', '=ARRAYTOTEXT(A2:A3)'],
    ['A19', '=FORMULATEXT(B19)'], ['B19', '=ENCODEURL("nuts & bolts")'],
];

/** Orders packed into cartons, two unknown weights solved, and some conversions. */
export function packingPlan(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 25));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:B'), 17));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('C:F'), 7));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B2:B5'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F2:F5'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:F1'), CellRange.parse('A11:B11')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
