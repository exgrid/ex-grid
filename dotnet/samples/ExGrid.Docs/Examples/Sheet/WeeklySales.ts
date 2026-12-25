import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Week'], ['B1', 'Visits'], ['C1', 'Sales'], ['E1', 'Figure'], ['F1', 'Sales'], ['H1', 'Up to'], ['I1', 'Weeks'],
    ['A2', '1'], ['B2', '120'], ['C2', '2400'], ['E2', 'First quartile'], ['F2', '=QUARTILE.INC(C2:C13,1)'], ['H2', '2500'], ['I2', '=FREQUENCY(C2:C13,H2:H5)'],
    ['A3', '2'], ['B3', '135'], ['C3', '2810'], ['E3', '90th percentile'], ['F3', '=PERCENTILE.INC(C2:C13,0.9)'], ['H3', '3000'],
    ['A4', '3'], ['B4', '98'], ['C4', '1950'], ['E4', 'Standard deviation'], ['F4', '=STDEV.S(C2:C13)'], ['H4', '3500'],
    ['A5', '4'], ['B5', '160'], ['C5', '3300'], ['E5', 'Trimmed mean, 20%'], ['F5', '=TRIMMEAN(C2:C13,0.2)'], ['H5', '4000'],
    ['A6', '5'], ['B6', '142'], ['C6', '2900'], ['E6', 'Geometric mean'], ['F6', '=GEOMEAN(C2:C13)'], ['H6', 'More'],
    ['A7', '6'], ['B7', '175'], ['C7', '3650'], ['E7', 'Correlation with visits'], ['F7', '=CORREL(C2:C13,B2:B13)'],
    ['A8', '7'], ['B8', '155'], ['C8', '3100'], ['E8', 'Sales per visit'], ['F8', '=SLOPE(C2:C13,B2:B13)'],
    ['A9', '8'], ['B9', '190'], ['C9', '4020'], ['E9', 'Forecast at 250 visits'], ['F9', '=FORECAST.LINEAR(250,C2:C13,B2:B13)'],
    ['A10', '9'], ['B10', '168'], ['C10', '3400'], ['E10', 'Rank of week 6'], ['F10', '=RANK.AVG(C7,C2:C13)'],
    ['A11', '10'], ['B11', '205'], ['C11', '4300'], ['E11', 'Percent rank of week 6'], ['F11', '=PERCENTRANK.INC(C2:C13,C7)'],
    ['A12', '11'], ['B12', '182'], ['C12', '3800'],
    ['A13', '12'], ['B13', '210'], ['C13', '4450'],
];

/** Twelve weeks of visits and sales, and the statistics over them: quartiles, a trimmed mean, a regression line and a frequency table that spills. */
export function weeklySales(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:C'), 7));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('D:D'), 2));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('E:E'), 22));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('F:F'), 9));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('G:G'), 2));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('H:I'), 7));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C2:C13'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F2:F6'), NumberFormat.parse('#,##0.0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F7'), NumberFormat.parse('0.000')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F8'), NumberFormat.parse('0.00')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F9'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('F11'), NumberFormat.parse('0.0%')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:C1'), CellRange.parse('E1:F1'), CellRange.parse('H1:I1')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
