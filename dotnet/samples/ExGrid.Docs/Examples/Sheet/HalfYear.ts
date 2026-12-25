import { CellAddress, CellRange, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const rows: readonly (readonly string[])[] = [
    ['Month', 'Tea', 'Coffee', 'Milk', '', 'Months so far', '3'],
    ['Jan', '120', '310', '95', '', 'Tea to date', '=SUM(B2:INDEX(B2:B7,G1))'],
    ['Feb', '135', '295', '90', '', 'Best of tea and milk', '=LARGE((B2:B7,D2:D7),1)'],
    ['Mar', '150', '280', '105', '', 'Coffee in March', '=B4:D4 C2:C7'],
    ['Apr', '140', '260', '98', '', 'Weighted June', '=SUMPRODUCT(B7:D7*{0.5,0.3,0.2})'],
    ['May', '165', '240', '110', '', 'Tea on this row', '=@B2:B7'],
    ['Jun', '180', '225', '120'],
    ['', '', '', '', '', '={"Quarter 1","Quarter 2"}'],
    ['', '', '', '', '', '=SUM(B2:D4)', '=SUM(B5:D7)'],
];

/** Six months of sales in A1:D7, and beside them figures that read them by an array constant, each reference operator and `@`. */
export function halfYear(): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), ['Half year']);
    rows.forEach((typed, r) => {
        typed.forEach((text, c) => {
            workbook.do('Half year', SheetEdit.enter(new CellAddress(r, c), text));
        });
    });
    for (const [columns, width] of [['A:D', 7], ['E:E', 2], ['F:F', 19]] as const) {
        workbook.do('Half year', SheetEdit.setColumnWidth(CellRange.parse(columns), width));
    }
    return workbook.toDocument();
}
