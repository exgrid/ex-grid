import { CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Revenue by desk in thousands of US dollars, third quarter and fourth-quarter forecast'],
    ['Source: desk returns filed on 23 December 2026'],
    [],
    ['', 'Q3 2026', '', '', 'Q4 2026 (forecast)'],
    ['Desk', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Note', 'Checked'],
    ['Rates', '4120', '3875', '4410', '4300', '4350', '3900', 'Restated for the Paris book'],
    ['Credit', '2980', '3110', '2870', '2900', '3050', '2600', 'Includes a one-off fee on the Harbour Bank issue', 'K. Mori'],
    ['Equities', '3540', '2990', '3720', '3600', '3800', '3100'],
    ['Total', '=SUM(B6:B8)', '=SUM(C6:C8)', '=SUM(D6:D8)', '=SUM(E6:E8)', '=SUM(F6:F8)', '=SUM(G6:G8)'],
];

/** A quarter's revenue as a report heads it: a title and notes longer than their cells, and two headings each centred
 * across three months. */
export function quarterReport(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    rows.forEach((row, r) => {
        row.forEach((typed, c) => { if (typed !== '') workbook.do(sheet, SheetEdit.enter(new CellAddress(r, c), typed)); });
    });
    const format = (ranges: string, change: CellFormatChange): void => {
        workbook.do(sheet, SheetEdit.setCellFormat(ranges.split(' ').map((range) => CellRange.parse(range)), change));
    };
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:G'), 9));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B6:G9'), NumberFormat.parse('#,##0')));
    format('A1 A5:I5 A9:G9', new CellFormatChange({ bold: true }));
    format('B5:G5', new CellFormatChange({ alignment: 'right' }));

    // Nothing is merged: B4 is centred across the empty cells after it that are aligned the same, and so is E4.
    format('B4:G4', new CellFormatChange({ bold: true, alignment: 'centerAcross' }));
    format('B4:D4', new CellFormatChange({ fill: CellFill.solid(CellColour.fromRgb(0xDDEBF7)) }));
    format('E4:G4', new CellFormatChange({ fill: CellFill.solid(CellColour.fromRgb(0xE2EFDA)) }));
    return workbook.toDocument();
}
