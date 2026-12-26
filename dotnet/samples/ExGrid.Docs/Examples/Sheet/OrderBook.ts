import {
    CellAddress, CellColour, CellFill, CellFormatChange, CellRange, ConditionalFormat, ConditionalLook, Culture, DataValidation, NumberFormat,
    SheetEdit, Workbook, type WorkbookDocument,
} from '@ex-grid/sheet-engine';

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

/** The same orders with three rules on their Sheet, the first one first. */
export function ruledOrderBook(): WorkbookDocument {
    const workbook = orderWorkbook();
    workbook.do('Sheet1', SheetEdit.setConditionalFormats([
        // Units of 12 or fewer: Excel's Light Red Fill with Dark Red Text.
        ConditionalFormat.of([CellRange.parse('D2:D11')], { kind: 'cell', operator: 'lessThanOrEqual', first: '=12' }, { look: lightRed }),
        // Each Amount in a colour between red, yellow and green, by where it stands among the ten.
        ConditionalFormat.of([amountCells], {
            kind: 'colourScale',
            points: [
                { at: 'min', colour: CellColour.fromRgb(0xF8696B) },
                { at: 'percentile', value: 50, colour: CellColour.fromRgb(0xFFEB84) },
                { at: 'max', colour: CellColour.fromRgb(0x63BE7B) },
            ],
        }),
        // A Formula is written for the ranges' first cell, A2, and follows each cell from there: the whole order in bold.
        ConditionalFormat.of([CellRange.parse('A2:C11')], { kind: 'formula', formula: '=$B2="North"' }, { look: new ConditionalLook({ bold: true }) }),
    ]));
    return workbook.toDocument();
}

/** The same orders with room for three more, the products on the list in H, and what may be typed into each column. */
export function validatedOrderBook(): WorkbookDocument {
    const workbook = orderWorkbook();
    ['Products', 'Apples', 'Pears', 'Plums', 'Cherries'].forEach((product, row) => {
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 7), product));
    });
    workbook.do('Sheet1', SheetEdit.setDataValidations([
        // A list written out in the rule.
        DataValidation.of([CellRange.parse('B2:B14')], { kind: 'list', items: ['North', 'South', 'East', 'West'] }),
        // A list read from cells: what H2:H5 hold when it opens.
        DataValidation.of([CellRange.parse('C2:C14')], { kind: 'listFrom', source: '=$H$2:$H$5' }),
        unitsUpTo(100),
        // A Warning asks whether to go on, and Yes enters the price.
        DataValidation.of([CellRange.parse('E2:E14')], { kind: 'decimal', operator: 'lessThanOrEqual', first: '=10' }, {
            errorAlert: { style: 'warning', title: 'Price', text: 'The highest price on the list is 10.' },
        }),
    ]));
    return workbook.toDocument();
}

/** What the Units may be: a whole number from 1 to `most`, said as a cell is selected and again when it is not. */
export function unitsUpTo(most: number): DataValidation {
    return DataValidation.of([CellRange.parse('D2:D14')], { kind: 'whole', operator: 'between', first: '=1', second: `=${String(most)}` }, {
        inputMessage: { title: 'Units', text: `A whole number from 1 to ${String(most)}.` },
        errorAlert: { style: 'stop', title: 'Units', text: `One order holds 1 to ${String(most)} units.` },
    });
}

/** What the Units may be, as the line above the Sheet reads it from the document. */
export function unitsSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    const units = first.dataValidations.find(validation => validation.covers(CellAddress.parse('D2')));
    if (units === undefined) return 'Units: anything.';
    return units.inputMessage.text === '' ? 'Units: a rule with no Input Message.' : `Units: ${units.inputMessage.text}`;
}

/** The same orders as they come back from a review: a Note on one figure, a question with its answer on another, and one that is resolved. */
export function reviewedOrderBook(): WorkbookDocument {
    const workbook = orderWorkbook();
    const [mai, ken] = [{ name: 'Mai Ito' }, { name: 'Ken Sato' }];
    workbook.do('Sheet1', SheetEdit.setAnnotations([
        // A Note begins with its author's name on a line of its own, as Excel's does; the name it is signed with stands beside the text.
        { address: CellAddress.parse('D5'), annotation: { kind: 'note', author: 'Mai Ito', text: 'Mai Ito:\nCounted twice.' } },
        // The first Comment asks, and the others answer it. A moment is in UTC.
        {
            address: CellAddress.parse('E4'),
            annotation: {
                kind: 'thread', resolved: false,
                comments: [
                    { author: ken, posted: '2026-12-21T09:05:00Z', text: 'Is this before the discount?' },
                    { author: mai, posted: '2026-12-21T09:40:00Z', text: 'Yes. The invoice says 4.50.' },
                ],
            },
        },
        {
            address: CellAddress.parse('C3'),
            annotation: { kind: 'thread', resolved: true, comments: [{ author: mai, posted: '2026-12-18T15:20:00Z', text: 'Capital A?' }] },
        },
    ]));
    return workbook.toDocument();
}

/** What is said on the Sheet, as the line above it counts it from the document. */
export function reviewSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    const said = first.annotations.map(({ annotation }) => (annotation.kind === 'note' ? 'note' : annotation.resolved ? 'resolved' : 'open'));
    const count = (kind: string): string => String(said.filter(each => each === kind).length);
    return `Notes: ${count('note')}. Open threads: ${count('open')}. Resolved: ${count('resolved')}.`;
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

/** The Amounts. */
export const amountCells = CellRange.parse('F2:F11');

/** Excel's Light Red Fill with Dark Red Text. */
export const lightRed = new ConditionalLook({ fill: CellFill.solid(CellColour.fromRgb(0xFFC7CE)), fontColour: CellColour.fromRgb(0x9C0006) });

/** Where the Sheet's rules apply, the first one first, as the line above the Sheet says it. */
export function rulesSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    if (first.conditionalFormats.length === 0) return 'No rules.';
    return `Rules, the first one first: ${first.conditionalFormats.map(rule => rule.ranges.join(' ')).join('; ')}.`;
}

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
