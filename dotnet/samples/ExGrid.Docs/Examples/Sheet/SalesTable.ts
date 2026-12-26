import { CellAddress, CellRange, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

/** Four fruits as a Sheet Table: Sales over A1:D5, whose Profit reads its own row, and totals beside it that read its
 * columns by name. */
export function salesTable(): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), ['Fruit']);
    const fill = (rows: readonly (readonly string[])[], row = 0, column = 0): void => {
        rows.forEach((typed, r) => {
            typed.forEach((text, c) => {
                workbook.do('Fruit', SheetEdit.enter(new CellAddress(row + r, column + c), text));
            });
        });
    };
    fill([
        ['Item', 'Revenue', 'Cost', 'Profit'],
        ['Apples', '1200', '700'],
        ['Pears', '800', '520'],
        ['Plums', '450', '310'],
        ['Figs', '640', '200'],
    ]);
    workbook.do('Fruit', SheetEdit.defineTable('Sales', CellRange.parse('A1:D5')));
    // Inside the table a Formula may leave the table's name out; it is kept as =Sales[@Revenue]-Sales[@Cost].
    fill([['=[@Revenue]-[@Cost]'], ['=[@Revenue]-[@Cost]'], ['=[@Revenue]-[@Cost]'], ['=[@Revenue]-[@Cost]']], 1, 3);
    fill([
        ['Revenue', '=SUM(Sales[Revenue])'],
        ['Profit', '=SUM(Sales[Profit])'],
        ['Items', '=ROWS(Sales)'],
        ['Best', '=XLOOKUP(MAX(Sales[Profit]),Sales[Profit],Sales[Item])'],
    ], 0, 5);
    return workbook.toDocument();
}

/** The document's tables, in a line. */
export function tableSaid(document: WorkbookDocument): string {
    return document.sheets.flatMap(s => s.tables).map(t => `${t.name} is ${t.range.toString()}: ${t.columns.join(', ')}`).join('   ');
}
