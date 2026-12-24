import { CellAddress, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

/** An invoice whose Formulas read their rates and amounts by Defined Names: Invoice reads TaxRate and Discount from
 * Rates, and its own lines as Amounts. */
export function invoiceNames(): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), ['Invoice', 'Rates']);
    const fill = (sheet: string, rows: readonly (readonly string[])[], row = 0, column = 0): void => {
        rows.forEach((typed, r) => {
            typed.forEach((text, c) => {
                workbook.do(sheet, SheetEdit.enter(new CellAddress(row + r, column + c), text));
            });
        });
    };
    fill('Rates', [['Tax rate', '8%'], ['Discount', '5%']]);
    workbook.do('Rates', SheetEdit.defineName('TaxRate', '=$B$1'));
    workbook.do('Rates', SheetEdit.defineName('Discount', '=$B$2'));

    fill('Invoice', [
        ['Item', 'Units', 'Price', 'Amount'],
        ['Desk', '4', '320', '=B2*C2'],
        ['Chair', '12', '85', '=B3*C3'],
        ['Lamp', '9', '42', '=B4*C4'],
    ]);
    workbook.do('Invoice', SheetEdit.defineName('Amounts', '=$D$2:$D$4'));
    // A name stands for any Formula, other names in it.
    workbook.do('Invoice', SheetEdit.defineName('Net', '=SUM(Amounts)*(1-Discount)'));
    fill('Invoice', [['Sum', '=SUM(Amounts)'], ['Net', '=Net'], ['Tax', '=Net*TaxRate'], ['Due', '=Net*(1+TaxRate)']], 5, 2);
    workbook.do('Invoice', SheetEdit.setNumberFormat(CellRange.parse('C2:D9'), NumberFormat.parse('#,##0.00')));
    return workbook.toDocument();
}

/** What the document's names stand for, in a line. */
export function namesSaid(document: WorkbookDocument): string {
    return document.names.filter(n => n.hidden !== true).map(n => n.name + n.refersTo).join('   ');
}
