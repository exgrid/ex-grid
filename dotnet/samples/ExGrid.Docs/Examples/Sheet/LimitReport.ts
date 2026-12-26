import {
    BorderChange, BorderLine, CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument,
} from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Risk limits by desk, 23 December 2026'],
    ['Desk', 'Book', 'VaR (USD)', '', 'Stress (USD)', ''],
    ['', '', 'Used', 'Limit', 'Used', 'Limit'],
    ['Rates', 'EUR swaps', '418200', '600000', '1950000', '2500000'],
    ['', 'USD swaps', '265400', '400000', '1120000', '1500000'],
    ['', 'Bunds', '96500', '250000', '610000', '1000000'],
    ['Credit', 'Financials', '152750', '300000', '2240000', '2500000'],
    ['', 'Industrials', '61300', '200000', '480000', '1000000'],
    ['All desks', '', '=SUM(C4:C8)', '=SUM(D4:D8)', '=SUM(E4:E8)', '=SUM(F4:F8)'],
    ['Financials stand at 90% of their stress limit. The desk has until 29 December to bring them under 80%, or to ask for a new one.'],
];

/** The day's use of each desk's limits, as a report is laid out: a title over the whole table, a heading over each pair of
 * columns, each desk's name beside its books, and a note under it all. */
export function limitReport(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    rows.forEach((row, r) => {
        row.forEach((typed, c) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(r, c), typed)); });
    });
    const over = (ranges: string): readonly CellRange[] => ranges.split(' ').map((range) => CellRange.parse(range));
    const format = (ranges: string, change: CellFormatChange): void => { workbook.do(sheet, SheetEdit.setCellFormat(over(ranges), change)); };
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:B'), 13));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('C:F'), 12));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C4:F9'), NumberFormat.parse('#,##0')));

    // Merge & Centre over the title and the headings, Merge Cells over the desks' names and the note.
    workbook.do(sheet, SheetEdit.mergeCells(over('A1:F1 A2:A3 B2:B3 C2:D2 E2:F2'), { center: true }));
    workbook.do(sheet, SheetEdit.mergeCells(over('A4:A6 A7:A8 A9:B9 A10:F11')));

    const line = new BorderLine('thin', CellColour.fromRgb(0x9a_a5_b1));
    format('A2:F9', new CellFormatChange({ borders: new BorderChange({ top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }) }));
    format('A2:F3', new CellFormatChange({ bold: true, fill: CellFill.solid(CellColour.fromRgb(0xdc_e6_f1)), verticalAlignment: 'center' }));
    format('A4:A8', new CellFormatChange({ bold: true, verticalAlignment: 'top' }));
    format('A9:F9', new CellFormatChange({ bold: true, fill: CellFill.solid(CellColour.fromRgb(0xf2_f2_f2)) }));
    format('A1', new CellFormatChange({ bold: true, fontSize: 14 }));
    format('C3:F3', new CellFormatChange({ alignment: 'right' }));
    // A merged cell's text wraps in the room its rows give it: they do not grow to it, so the note stands on two.
    format('A10', new CellFormatChange({ wrap: true, verticalAlignment: 'top' }));
    return workbook.toDocument();
}
