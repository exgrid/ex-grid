import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Desk commentary, 23 December 2026'],
    ['Desk', 'P&L', 'What happened'],
    ['Rates', '=SUM(B4:B5)', 'Quiet into the holiday; the curve steepened late in the afternoon.'],
    ['EUR swaps', '418200', 'Long the ten-year point. Repriced twice at the close: the broker sent the 23 December curve again at 17:40, and ours is the later one.'],
    ['USD swaps', '-96500', 'Hedge rolled to March.'],
    ['Credit', '=SUM(B7:B8)', 'Two names moved it:\nHarbour Bank, new five-year issue\nNorthline, spread 12 tighter'],
    ['Financials', '152750'],
    ['Industrials', '61300', 'Flat.'],
    ['Total', '=B3+B6'],
];

/** A day's P&L with what each desk says of it: a tall title, an outline by indent, and text wrapped in its column. It
 * records which cells wrap, and no height for the rows that grew to them. */
export function deskCommentary(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    rows.forEach((row, r) => {
        row.forEach((typed, c) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(r, c), typed)); });
    });
    const format = (ranges: string, change: CellFormatChange): void => {
        workbook.do(sheet, SheetEdit.setCellFormat(ranges.split(' ').map((range) => CellRange.parse(range)), change));
    };
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 18));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:B'), 12));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('C:C'), 42));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B3:B9'), NumberFormat.parse('#,##0;[Red](#,##0)')));

    // The title's row is 36 points tall, set by hand, and its text stands in the middle of it.
    workbook.do(sheet, SheetEdit.setRowHeight(CellRange.parse('1:1'), 36));
    format('A1', new CellFormatChange({ bold: true, verticalAlignment: 'center' }));
    format('A2:C2 A3:B3 A6:B6 A9:B9', new CellFormatChange({ bold: true }));

    // The text wraps, and what stands beside them is read from the top. No height is set: each row is as tall as its text.
    format('C:C', new CellFormatChange({ wrap: true }));
    format('A3:C9', new CellFormatChange({ verticalAlignment: 'top' }));
    format('A4:A5 A7:A8', new CellFormatChange({ indent: 2 }));
    return workbook.toDocument();
}
