import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Rates desk, first quarter'],
    ['In thousands of US dollars. January to March 2026.'],
    [],
    ['Book', 'January', 'February', 'March', 'Quarter'],
    ['EUR swaps', '4182', '-965', '2310', '=SUM(B5:D5)'],
    ['USD swaps', '-1204', '3377', '1846', '=SUM(B6:D6)'],
    ['JPY bonds', '613', '742', '-88', '=SUM(B7:D7)'],
    ['Total', '=SUM(B5:B7)', '=SUM(C5:C7)', '=SUM(D5:D7)', '=SUM(E5:E7)'],
    [],
    ['Source: trade ledger, closed 31 March 2026. Unaudited.'],
];

/** A quarter's P&L laid out as a report: a large title, larger headings, and small print under it. It records the fonts
 * that are not the Workbook's own, and no height for the rows that grew to them. */
export function ratesReport(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    rows.forEach((row, r) => {
        row.forEach((typed, c) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(r, c), typed)); });
    });
    const format = (ranges: string, change: CellFormatChange): void => {
        workbook.do(sheet, SheetEdit.setCellFormat(ranges.split(' ').map((range) => CellRange.parse(range)), change));
    };
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 16));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:E'), 13));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B5:E8'), NumberFormat.parse('#,##0;[Red](#,##0)')));

    // Sizes are in points, against the Workbook's Normal Font, which is 11 here. Rows 1, 4 and 8 grow to theirs.
    format('A1', new CellFormatChange({ fontName: 'Georgia', fontSize: 24 }));
    format('A2 A10', new CellFormatChange({ fontSize: 9, italic: true }));
    format('A4:E4 A8:E8', new CellFormatChange({ fontSize: 14, bold: true }));
    format('B4:E4', new CellFormatChange({ alignment: 'right' }));
    return workbook.toDocument();
}
