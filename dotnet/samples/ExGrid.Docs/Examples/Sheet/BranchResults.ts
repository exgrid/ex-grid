import {
    CellAddress, CellColour, CellFormatChange, CellRange, ConditionalFormat, Culture, DataBar, IconSet, NumberFormat, SheetEdit, Workbook,
    type FormatCondition, type WorkbookDocument,
} from '@ex-grid/sheet-engine';

const branches: readonly (readonly [string, number, number, number, number])[] = [
    ['Aldgate', 48200, 0.124, 4.6, 0.98], ['Bank', 61750, 0.052, 3.9, 0.91], ['Camden', 27300, -0.081, 2.8, 0.74],
    ['Euston', 39900, 0.017, 4.1, 0.88], ['Kew', 12650, -0.143, 3.2, 0.62], ['Mayfair', 70400, 0.208, 4.8, 0.99],
    ['Soho', 33100, -0.026, 2.4, 0.35], ['Temple', 21850, 0.069, 3.6, 0.80],
];

/** The ratings. */
export const ratings = CellRange.parse('D2:D9');

/** A month's results by branch, two columns with a Data Bar and two with an Icon Set: A1:E9, a header row first. */
export function branchResults(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    ['Branch', 'Sales', 'On last year', 'Rating', 'Delivered'].forEach((heading, column) => {
        workbook.do(sheet, SheetEdit.enter(new CellAddress(0, column), heading));
    });
    branches.forEach((cells, r) => {
        cells.forEach((value, column) => { workbook.do(sheet, SheetEdit.enter(new CellAddress(r + 1, column), String(value))); });
    });
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('B2:B9'), NumberFormat.parse('#,##0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('C2:C9'), NumberFormat.parse('0.0%')));
    workbook.do(sheet, SheetEdit.setNumberFormat(ratings, NumberFormat.parse('0.0')));
    workbook.do(sheet, SheetEdit.setNumberFormat(CellRange.parse('E2:E9'), NumberFormat.parse('0%')));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:E'), 16));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1:E1')], new CellFormatChange({ bold: true })));

    const blue = CellColour.fromRgb(0x638EC6);
    const green = CellColour.fromRgb(0x63C384);
    const red = CellColour.fromRgb(0xFF0000);
    workbook.do(sheet, SheetEdit.setConditionalFormats([
        // The bars of one rule share their ends: 0 and the largest of the Sales, unless you say otherwise.
        ConditionalFormat.of([CellRange.parse('B2:B9')], { kind: 'dataBar', bar: new DataBar({ colour: blue, borderColour: blue }) }),
        // Numbers of both signs grow from an axis that stands where 0 is among them.
        ConditionalFormat.of([CellRange.parse('C2:C9')], { kind: 'dataBar', bar: new DataBar({ colour: green, gradient: false, negativeColour: red }) }),
        // Traffic lights at limits of your own: yellow from 3, green from 4.
        ConditionalFormat.of([ratings], {
            kind: 'iconSet',
            icons: new IconSet({ set: '3TrafficLights1', steps: [{ at: 'number', value: 3 }, { at: 'number', value: 4 }] }),
        }),
        // Without steps a set is parted evenly, here at 20, 40, 60 and 80 percent of the way from the lowest to the highest.
        ConditionalFormat.of([CellRange.parse('E2:E9')], { kind: 'iconSet', icons: new IconSet({ set: '5Quarters' }) }),
    ]));
    return workbook.toDocument();
}

/** What the Sheet's rules draw, the first one first, as the line above the Sheet says it. */
export function drawingsSaid(document: WorkbookDocument): string {
    const [first] = document.sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    if (first.conditionalFormats.length === 0) return 'No rules.';
    return `Rules, the first one first: ${first.conditionalFormats.map(rule => `${rule.ranges.join(' ')} ${said(rule.condition)}`).join('; ')}.`;
}

function said(condition: FormatCondition): string {
    if (condition.kind === 'dataBar') return 'bars';
    if (condition.kind === 'iconSet') return condition.icons.showsValue ? 'icons' : 'icons alone';
    return 'a look';
}
