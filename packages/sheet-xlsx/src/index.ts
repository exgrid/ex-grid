// @ex-grid/sheet-xlsx: an ExSheet Workbook opened from and saved to .xlsx (ADR-0330, ADR-0370 section 5), as ExSheet.Xlsx
// opens and saves it, over @ex-grid/data-xlsx. Held by the shared cases under tests/cases/sheet-xlsx, which the .NET runner
// runs against ExSheet.Xlsx too. A CSV is opened and saved here as well (ADR-1003), over @ex-grid/data's records and writer.
export { openCsvWorkbook, type CsvKeptAsText, type CsvOpenOptions, type CsvOpenResult } from './csv-open';
export { saveCsvWorkbook, type CsvSaveOptions } from './csv-save';
export { openXlsxWorkbook, type XlsxOpenOptions } from './reader';
export { maxFormulaLength, maxLinkedTableRows, maxTextLength, saveXlsxWorkbook } from './writer';
export { XlsxOpenError, type XlsxOpenPlace, type XlsxOpenRefusal } from './open-error';
export { OpenReport, type NotCarried, type NotCarriedKind, type UnreadCellRead, type UnsupportedFunctionCell, type XlsxOpenResult } from './open-report';
export { XlsxSaveError, type XlsxSaveOptions, type XlsxSavePlace, type XlsxSaveProgress, type XlsxSaveRefusal } from './save-error';
