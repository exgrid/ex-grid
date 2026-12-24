import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Region'], ['B1', 'Jan'], ['C1', 'Feb'], ['D1', 'Mar'], ['E1', 'Total'], ['F1', 'Best month'], ['G1', 'Growth'], ['H1', 'Commission'],
    ['A2', 'North'], ['B2', '120'], ['C2', '135'], ['D2', '150'], ['E2', '=BYROW(B2:D5,SUM)'], ['F2', '=BYROW(B2:D5,LAMBDA(row,XLOOKUP(MAX(row),row,B1:D1)))'], ['G2', '=BYROW(B2:D5,LAMBDA(row,TAKE(row,,-1)/TAKE(row,,1)-1))'], ['H2', '=LET(pay,LAMBDA(sales,[bonus],sales*B10+MAX(sales-B11,0)*(B12-B10)+IF(ISOMITTED(bonus),0,bonus)),MAP(E2#,LAMBDA(total,IF(total>B13,pay(total,B14),pay(total)))))'],
    ['A3', 'South'], ['B3', '90'], ['C3', '80'], ['D3', '95'],
    ['A4', 'East'], ['B4', '200'], ['C4', '240'], ['D4', '180'],
    ['A5', 'West'], ['B5', '60'], ['C5', '75'], ['D5', '110'],
    ['A6', 'All regions'], ['B6', '=BYCOL(B2:D5,SUM)'],
    ['A7', 'Running total'], ['B7', '=SCAN(0,B6#,LAMBDA(sum,month,sum+month))'],
    ['A9', 'Commission'],
    ['A10', 'Rate'], ['B10', '5%'],
    ['A11', 'Higher from'], ['B11', '300'],
    ['A12', 'Higher rate'], ['B12', '8%'],
    ['A13', 'Bonus above'], ['B13', '500'],
    ['A14', 'Bonus'], ['B14', '10'],
];

/** Sales by region and month, worked out by functions the Formulas write themselves. */
export function regionTargets(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 12));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:D'), 7));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('E:E'), 8));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('F:F'), 11));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('G:G'), 8));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('H:H'), 10));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('G2:G5'), NumberFormat.parse('0.0%')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('H2:H5'), NumberFormat.parse('0.00')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B10'), NumberFormat.parse('0%')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B12'), NumberFormat.parse('0%')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:H1'), CellRange.parse('A6:A7'), CellRange.parse('A9')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
