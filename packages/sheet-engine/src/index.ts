/**
 * ExSheet's formula engine in TypeScript (ADR-0370, section 2): a Workbook of Sheets of Entries, Excel's formula
 * syntax, a declared set of functions that answer as Excel does or refuse, incremental recalculation, number
 * formats, Cell Formats, the edits a Sheet takes with their undo steps, and the documents that carry a Sheet and a
 * Workbook. It is held to the same cases as ExSheet.Engine.
 *
 * @packageDocumentation
 */
export { CellAddress, columnCount, rowCount } from './cell-address';
export {
    BorderLine, CellBorders, CellColour, CellFill, CellFont, CellFormat, isFontName, isFontSize, listedFontSizes, maxIndent, NormalFont, TextPlacement,
    type BorderLineStyle, type CellDisplay, type CellFontParts, type HorizontalAlignment, type RangeEdgeLines, type TextPlacementParts, type VerticalAlignment,
} from './cell-format';
export { BorderChange, CellFormatChange, type BorderChangeParts, type CellFormatChangeParts } from './cell-format-change';
export { CellRange } from './cell-range';
export {
    ConditionalFormat, ConditionalLook, conditionOperators, conditionPeriods, conditionTextOperators,
    type ColourScalePoint, type ConditionalFormatOptions, type ConditionalLookParts, type ConditionOperator, type ConditionPeriod,
    type ConditionTextOperator, type FormatCondition,
} from './conditional-format';
export type { ShownDrawing } from './conditional-judge';
export { readConstant, type ConstantReading, type KeptAsText } from './constant-reading';
export { Culture } from './culture';
export {
    DataBar, dataBarAxes, dataBarDirections,
    type DataBarAxis, type DataBarDirection, type DataBarEnd, type DataBarParts, type ScalePlace, type ShownDataBar,
} from './data-bar';
export {
    annotationTextLimit, sameAnnotation, sameCommentAuthor,
    type AnnotatedCell, type CellAnnotation, type CellComment, type CellNote, type CommentAuthor, type CommentThread,
} from './annotation';
export {
    DataValidation, validationAlertStyles, validationLimits, validationNumberKinds,
    type DataValidationOptions, type ValidationAlert, type ValidationAlertStyle, type ValidationMessage, type ValidationNumberKind,
    type ValidationRule,
} from './data-validation';
export { serialFromDate } from './date-serial';
export {
    checkCustomFunctions,
    type CustomArgument, type CustomArgumentKind, type CustomFunction, type CustomFunctionCall, type CustomFunctionFailure, type CustomFunctionResult,
    type CustomFunctionValue,
} from './custom-function';
export { DeclaredFunction } from './declared-function';
export { DocumentChanges } from './document-changes';
export { Entry, type TableReference } from './entry';
export { entryText } from './entry-text';
export {
    completeFormula, constantText, cycleReference, formulaHintAt, formulaPointAt, formulaReferences, LinkedTableColumn,
    lookupFinds, lookupText, moveReference, referenceText, structuredReferenceText,
    type ArgumentHint, type CompletionCandidate, type CompletionKind, type CompletionTable, type FormulaCompletion, type FormulaReference,
    type PointSite, type ReferenceCycle,
} from './formula-entry';
export { FormatError } from './format-error';
export { FormulaSyntaxError } from './formula-syntax-error';
export type { SheetDay, SheetMoment } from './formulas/cell-reader';
export { whyNotADefinedName, whyNotStoodFor } from './formulas/defined-name';
export type { ArgumentValue } from './formulas/function-definition';
export { NumberFormat, numberFormatColourRgb, type NumberFormatColour, type NumberFormatFill, type NumberFormatReading } from './number-format';
export { maxRowHeight, SheetRowHeights, type SheetRowHeightRun } from './row-heights';
export { MergedCells } from './merged-cells';
export { LinkedTable, Sheet, SheetBlock, SheetCopy, SheetStep, type EntryOfCell, type FillDirection, type MergeOptions, type TypedCell, type ValidationChoice } from './sheet';
export {
    RepeatedKeyError, SheetChange, SheetColumnWidth, SheetRefusal, SheetRefusedError,
    type SheetColumnWidthKind, type SheetRefusalReason,
} from './sheet-change';
export { SheetDocument, type SheetDocumentLayout } from './sheet-document';
export { SheetDocumentAxisFormat, SheetDocumentCell, SheetDocumentColumnWidth, SheetDocumentError, SheetDocumentTable } from './sheet-document-parts';
export { SheetEdit, type SheetTableOptions } from './sheet-edit';
export { SheetSize } from './sheet-size';
export { whyNotASheetTableName, whyNotATable, type SheetTable, type SheetTableStyle } from './sheet-table';
export type { SortLevel, SortOptions } from './sort-order';
export { iconCount, IconSet, iconSetNames, type IconSetName, type IconSetParts, type IconStep, type SetIcon } from './icon-set';
export { HiddenPositions, type HiddenRun } from './hidden-positions';
export { OutlineLevels, type OutlineRun } from './outline-levels';
export {
    autoFilterOperators, criterionKeeps, SheetAutoFilter, type AutoFilterCell, type AutoFilterCondition, type AutoFilterCriterion, type AutoFilterNumberReader,
    type AutoFilterOperator,
} from './auto-filter';
export { readCellFormatChange, readLinkedRows, readSheetEdit, writeCellFormat, writeCustomFunctionResults, writeLinkedRows, writeRepeatedKey } from './sheet-wire';
export { UnreadFormula, type UnreadEntered, type UnreadMark, type UnreadReason } from './unread-formula';
export { namesInUnread } from './formulas/unread-text';
export { Value, type ErrorValue, type ValueKind } from './value';
export { Workbook, WorkbookChange, WorkbookStep, type DefinedName } from './workbook';
export { WorkbookDocument } from './workbook-document';
