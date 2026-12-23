import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const orders: readonly (readonly [string, string, number, number])[] = [
    ['West', 'Pears', 40, 3], ['North', 'apples', 25, 2], ['East', 'Plums', 12, 5], ['North', 'Apples', 60, 2],
    ['South', 'Cherries', 8, 9], ['East', 'Pears', 30, 3], ['West', 'Apples', 15, 2], ['South', 'Plums', 22, 5],
    ['North', 'Cherries', 5, 9], ['East', 'Apples', 45, 2],
];

/** A week's orders, in the order they came in, each row's Amount a Formula on its own row: A1:F11, a header row first. */
export function orderBook(): WorkbookDocument {
    return orderWorkbook().toDocument();
}

/** The same orders with an AutoFilter over A1:F11, so each header cell shows its button and nothing is filtered yet. */
export function filteredOrderBook(): WorkbookDocument {
    const workbook = orderWorkbook();
    workbook.setAutoFilter('Sheet1', orderRange);
    return workbook.toDocument();
}

function orderWorkbook(): Workbook {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    ['Order', 'Region', 'Product', 'Units', 'Price', 'Amount'].forEach((heading, column) => {
        workbook.do(sheet, SheetEdit.enter(new CellAddress(0, column), heading));
    });
    orders.forEach(([region, product, units, price], o) => {
        const row = o + 1;
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 0), String(1001 + o)));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 1), region));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 2), product));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 3), String(units)));
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 4), String(price)));
        // A Formula on its own row moves with the row, as in Excel.
        workbook.do(sheet, SheetEdit.enter(new CellAddress(row, 5), `=D${String(row + 1)}*E${String(row + 1)}`));
    });
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('E2:F11'), NumberFormat.parse('#,##0.00')));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:F1')], new CellFormatChange({ bold: true })));
    return workbook;
}

/** The orders' range with its header row. */
export const orderRange = CellRange.parse('A1:F11');

/** The order numbers top to bottom, as the line above the Sheet says them. */
export function orderSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    const numbers = orders.map((_, o) => {
        const entry = first.cells.find(cell => cell.address.row === o + 1 && cell.address.column === 0)?.entry;
        if (entry === undefined) throw new Error(`Row ${String(o + 2)} holds no order number.`);
        return entry.toString();
    });
    return `Orders, top to bottom: ${numbers.join(', ')}.`;
}

/** Which orders the AutoFilter leaves shown, as the line above the Sheet says them. */
export function shownSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    const shown = orders.map((_, o) => o + 1).filter(row => !first.filteredRows.has(row)).map(row => String(1000 + row));
    return `${String(shown.length)} of ${String(orders.length)} orders shown: ${shown.join(', ')}.`;
}
