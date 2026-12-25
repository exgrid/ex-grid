// The second script Blazor's ExBoard ships (ADR-0803): ExSheet's Script Core and its engine, as a Board's sheet views ask
// for them, which the first (index.ts) imports once a Board or a Board Diff holds a sheet, and never for one that holds none.

export {
    BorderChange, BorderLine, CellAddress, CellColour, CellFill, CellFormatChange, CellRange, ConditionalFormat, ConditionalLook, Culture, DataBar, Entry,
    FormulaSyntaxError, NumberFormat, Sheet,
    SheetDocumentError, SheetEdit, Value, Workbook, WorkbookDocument, formulaReferences, referenceText, serialFromDate,
} from '@ex-grid/sheet-engine';
export { createSheet } from '@ex-grid/sheet';

/** The SHA-256 of what this script was built from. The build writes it in. */
declare const EX_SOURCE_SHA256: string;

/** Answers the script's stamp (ADR-0123), which the Board's own script was built knowing. */
export function sheetStamp(): string {
    return EX_SOURCE_SHA256;
}
