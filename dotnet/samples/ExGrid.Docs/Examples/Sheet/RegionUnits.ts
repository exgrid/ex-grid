import { CellAddress, CellRange, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Region', 'Product', 'Units', '', 'Size', '', 'East and West', '=SUM(SUMIF(A2:A7,{"East","West"},C2:C7))'],
    ['East', 'Tea', '120', '', '=IF(C2:C7>=150,"Large","Small")', '', 'Best three', '=SUM(LARGE(C2:C7,{1,2,3}))'],
    ['West', 'Coffee', '310', '', '', '', 'Largest tea order', '=MAX(IF(B2:B7="Tea",C2:C7))'],
    ['East', 'Coffee', '95', '', '', '', 'Regions sold to', '=SUM(1/COUNTIF(A2:A7,A2:A7))'],
    ['North', 'Tea', '140', '', '', '', 'Names longer than 4', '=SUM(--(LEN(A2:A7)>4))'],
    ['West', 'Tea', '180'],
    ['South', 'Coffee', '225', '', '', '', '={"North","South"}'],
    ['', '', '', '', '', '', '=SUMIF(A2:A7,G7:H7,C2:C7)'],
];

/** Six orders in A1:C7, and beside them figures that give a function an array where it wants one Value. */
export function regionUnits(): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), ['Orders']);
    rows.forEach((typed, r) => {
        typed.forEach((text, c) => {
            workbook.do('Orders', SheetEdit.enter(new CellAddress(r, c), text));
        });
    });
    for (const [columns, width] of [['A:C', 8], ['D:D', 2], ['E:E', 8], ['F:F', 2], ['G:G', 19]] as const) {
        workbook.do('Orders', SheetEdit.setColumnWidth(CellRange.parse(columns), width));
    }
    return workbook.toDocument();
}
