// The public surface of @ex-grid/data-xlsx (ADR-0370, section 4): the cells of an .xlsx workbook read and written as
// a stream, as ExGrid.Data.Xlsx reads and writes them (ADR-0330), held to the same shared cases.

export { openXlsx, type XlsxReader, type XlsxWorksheet } from './reader';
export { batchSize, type XlsxSheetReader } from './sheet-reader';
export { defaultMaxCells, defaultMaxUncompressedBytes, type XlsxProgress, type XlsxReadOptions } from './pacer';
export { readXlsxSnapshot } from './worksheet-read';
export type { XlsxSchema, XlsxSchemaColumn } from './xlsx-schema';
export { XlsxSharedStrings } from './shared-strings';
export { XlsxError, type XlsxPlace, type XlsxRefusal } from './xlsx-error';
export { exportXlsx, type ExportXlsxOptions } from './export-xlsx';
export { createXlsxWriter, type XlsxDefinedNameInput, type XlsxSheetOptions, type XlsxSheetWriter, type XlsxWriteOptions, type XlsxWriter } from './writer';
export {
    type XlsxColorScalePoint, type XlsxColorScalePointType, type XlsxConditionalFormat, type XlsxConditionalFormatsRead, type XlsxConditionalFormatType,
    type XlsxConditionalOperator, type XlsxConditionalValue, type XlsxConditionalValueType, type XlsxDataBar, type XlsxDataBarAxisPosition,
    type XlsxDataBarDirection, type XlsxDifferentialFont, type XlsxDifferentialFormat, type XlsxIcon, type XlsxIconSet, type XlsxIconSetType,
    type XlsxTimePeriod,
} from './conditional-format';
export type { XlsxDataValidation, XlsxDataValidationErrorStyle, XlsxDataValidationsRead, XlsxDataValidationType } from './data-validation';
export type { XlsxComment, XlsxCommentsRead, XlsxCommentThread, XlsxNote, XlsxPerson } from './comments';
export { columnName, formatCell, maxColumns, maxRows, parseCell, type XlsxPlaceOfCell } from './cell-reference';
export {
    autoFilterReference, elementMaxChildren, elementMaxDepth, elementMaxText, isValidTableName, mergedCellReference, referenceOf, tableReference,
    type XlsxAutoFilter, type XlsxAutoFilterRead, type XlsxCell, type XlsxCustomFilter, type XlsxFilterColumn, type XlsxFilterOperator, type XlsxCellInput, type XlsxCellType, type XlsxColumn, type XlsxColumnInput, type XlsxDefinedName, type XlsxElement,
    type XlsxFormula, type XlsxFormulaInput, type XlsxFormulaKind, type XlsxFrozenPanes, type XlsxMergedCell, type XlsxOutline, type XlsxOutlineRun, type XlsxPivotTable, type XlsxRow, type XlsxRowHeightRun, type XlsxRowRun, type XlsxSheetInfo, type XlsxSheetKind,
    type XlsxSheetVisibility, type XlsxTable, type XlsxTableFormula, type XlsxTableRead, type XlsxTableStyle, type XlsxTableTotal, type XlsxTotalFunction,
} from './model';
export {
    automaticColor, defaultAlignment, defaultStyles, firstCustomNumberFormat, gray125Fill, indexedColor, noBorder, noBorderEdge, noFill,
    rgbColor, solidFill, themeColor,
    type XlsxAlignment, type XlsxProtection, type XlsxBorder, type XlsxBorderEdge, type XlsxBorderStyle, type XlsxCellFormat, type XlsxColor, type XlsxColorKind,
    type XlsxFill, type XlsxFont, type XlsxHorizontalAlignment, type XlsxStyles, type XlsxUnderline, type XlsxVerticalAlignment,
} from './styles';
export { applyTint, defaultIndexedColors, XlsxTheme } from './theme';
