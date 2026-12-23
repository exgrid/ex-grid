import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type HiddenPositions, type WorkbookDocument } from '@ex-grid/sheet-engine';

const regions = ['North', 'North East', 'East', 'South East', 'South', 'South West', 'West', 'North West'];

/** A quarter's sales by region, with the two branches closed this year (rows 5 and 6) and the working column F hidden. */
export function regionSales(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    ['Region', 'Jan', 'Feb', 'Mar', 'Q1', 'Cost basis'].forEach((heading, column) => {
        workbook.do(sheet, SheetEdit.enter(new CellAddress(0, column), heading));
    });
    regions.forEach((region, r) => {
        const row = r + 1;
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 0), region));
        for (let m = 0; m < 3; m++) workbook.do(sheet, SheetEdit.enter(new CellAddress(row, m + 1), String(1200 + ((r * 7 + m * 3) % 11) * 150)));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 4), `=SUM(B${String(row + 1)}:D${String(row + 1)})`));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 5), String(800 + r * 25)));
    });
    // SUM reads every row; SUBTOTAL 109 passes over the rows hidden, as Excel's does.
    workbook.do(sheet, SheetEdit.enter(CellAddress.parse('A11'), 'Every row'));
    workbook.do(sheet, SheetEdit.enter(CellAddress.parse('E11'), '=SUM(E2:E9)'));
    workbook.do(sheet, SheetEdit.enter(CellAddress.parse('A12'), 'Shown rows'));
    workbook.do(sheet, SheetEdit.enter(CellAddress.parse('E12'), '=SUBTOTAL(109,E2:E9)'));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 12));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B2:F12'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:F1'), CellRange.parse('A11:E12')], new CellFormatChange({ bold: true })));
    // Hidden rows and columns are the Sheet's, recorded in its document; hiding is no step on the undo stack.
    workbook.hideRows(sheet, 4, 2);
    workbook.hideColumns(sheet, 5, 1);
    return workbook.toDocument();
}

/** What a document's first Sheet hides, as the line above the Sheet says it: `rows 5–6; column F`. */
export function hiddenSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    const said = (hidden: HiddenPositions, name: (at: number) => string, what: string): string | undefined => {
        if (hidden.isEmpty) return undefined;
        const runs = hidden.runs.map(run => (run.first === run.last ? name(run.first) : `${name(run.first)}–${name(run.last)}`));
        return `${what}${hidden.count === 1 ? '' : 's'} ${runs.join(', ')}`;
    };
    const parts = [said(first.hiddenRows, at => String(at + 1), 'row'), said(first.hiddenColumns, at => CellAddress.columnName(at), 'column')]
        .filter(part => part !== undefined);
    return parts.length === 0 ? 'Nothing is hidden.' : `Hidden: ${parts.join('; ')}.`;
}
