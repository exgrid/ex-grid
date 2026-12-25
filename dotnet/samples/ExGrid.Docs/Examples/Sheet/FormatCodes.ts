import { CellAddress, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const lines: readonly { readonly name: string; readonly code: string; readonly typed: readonly string[] }[] = [
    { name: 'Accounting', code: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)', typed: ['1234.5', '-86.4', '0'] },
    { name: 'Accounting, euro', code: '_-* #,##0.00 [$€-407]_-;-* #,##0.00 [$€-407]_-;_-* "-"?? [$€-407]_-;_-@_-', typed: ['1234.5', '-86.4', '0'] },
    { name: 'Dots to the edge', code: '"p."*.0', typed: ['7', '42', '128'] },
    { name: 'Thousands above 1,000', code: '[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', typed: ['1250000', '8600', '320'] },
    { name: 'Hours worked', code: '[h]:mm', typed: ['1.75', '0.4', '2.3125'] },
    { name: 'Lap time', code: 'mm:ss.00', typed: ['0.00098', '0.00102', '0.00095'] },
    { name: 'Fraction', code: '# ?/?', typed: ['0.5', '2.75', '1.3333'] },
    { name: 'Sixteenths', code: '# ??/16', typed: ['0.5', '2.75', '1.3125'] },
    { name: 'Japanese era', code: '[$-411]ggge"年"m"月"d"日"', typed: ['43585', '43586', '46380'] },
    { name: 'Engineering', code: '##0.0E+0', typed: ['12345', '0.00082', '6800000'] },
];

/** Number Formats as workbooks from Excel carry them, one to a row: its name, its code and three figures in it. */
export function formatCodes(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    lines.forEach(({ name, code, typed }, row) => {
        const figures = new CellRange(new CellAddress(row, 1), new CellAddress(row, typed.length));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 0), name));
        typed.forEach((figure, c) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(row, c + 1), figure)); });
        workbook.do(sheet, SheetEdit.setNumberFormat(figures, NumberFormat.parse(code)));
        // An apostrophe keeps a code a text, as in Excel.
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 4), `'${code}`));
    });
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 21));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:D'), 16));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('E:E'), 60));
    return workbook.toDocument();
}
