import { CellAddress, CellFormatChange, CellRange, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';

const cells: readonly (readonly [string, string])[] = [
    ['A1', 'Entry'],
    ['A2', 'A-1042 / Sato, Ken / 03-5555-0142'],
    ['A3', 'B-77 / Mori, Aya / 06-5555-0199'],
    ['A4', 'C-3150 / Ueda, Jun / no phone'],
    ['A6', 'Split at the slashes'],
    ['A7', '=TEXTSPLIT(A2," / ")'],
    ['A8', '=TEXTSPLIT(A3," / ")'],
    ['A9', '=TEXTSPLIT(A4," / ")'],
    ['A11', 'Before the comma'], ['B11', 'Phone'], ['C11', 'First name first'],
    ['A12', '=TEXTAFTER(TEXTBEFORE(A2,",")," / ")'], ['B12', '=IFNA(REGEXEXTRACT(A2,"\\d{2}-\\d{4}-\\d{4}"),"none")'], ['C12', '=REGEXREPLACE(B7,"(\\w+), (\\w+)","$2 $1")'],
    ['A13', '=TEXTAFTER(TEXTBEFORE(A3,",")," / ")'], ['B13', '=IFNA(REGEXEXTRACT(A3,"\\d{2}-\\d{4}-\\d{4}"),"none")'], ['C13', '=REGEXREPLACE(B8,"(\\w+), (\\w+)","$2 $1")'],
    ['A14', '=TEXTAFTER(TEXTBEFORE(A4,",")," / ")'], ['B14', '=IFNA(REGEXEXTRACT(A4,"\\d{2}-\\d{4}-\\d{4}"),"none")'], ['C14', '=REGEXREPLACE(B9,"(\\w+), (\\w+)","$2 $1")'],
];

/** Entries of an address book in one cell each, and the parts of each. */
export function contactEntries(): WorkbookDocument {
    const sheet = 'Sheet1';
    const workbook = new Workbook(Culture.of('en-US'), [sheet]);
    for (const [address, typed] of cells) workbook.do(sheet, SheetEdit.enter(CellAddress.parse(address), typed));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('A:A'), 34));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('B:B'), 16));
    workbook.do(sheet, SheetEdit.setColumnWidth(CellRange.parse('C:C'), 18));
    workbook.do(sheet, SheetEdit.setCellFormat([CellRange.parse('A1'), CellRange.parse('A6'), CellRange.parse('A11:C11')], new CellFormatChange({ bold: true })));
    return workbook.toDocument();
}
