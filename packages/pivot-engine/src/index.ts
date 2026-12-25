/**
 * ExPivot's engine in TypeScript (ADR-0370, section 2): Excel's PivotTable over a Snapshot or records in
 * memory. A Pivot Source answers a question with the Leaf Aggregates; the engine builds from them the row
 * and column trees and every total, exactly where the numbers are exact (ADR-0060), and lays them out into
 * a Pivot Report in the Compact, Outline or Tabular form. It is the C# engine's port, held to it by shared
 * cases and a differential run.
 *
 * @packageDocumentation
 */
export {
    customAggregationsEqual as pivotCustomAggregationsEqual, expressionReads as pivotExpressionReads, pivotCustomAggregation, readsOwnField as pivotReadsOwnField,
    type ExpressionRead as PivotExpressionRead, type PivotCustomAggregation, type PivotExpression, type PivotExpressionCall, type PivotFieldAggregate,
} from './aggregates/expression';
export {
    pivotFormulaFunctions, pivotFormulaName, readPivotFormula, renamePivotFormula, type PivotFormulaReading, type PivotFormulaRefusal,
} from './aggregates/formula';
export {
    calculatedFieldsEqual as pivotCalculatedFieldsEqual, calculatedReading as pivotCalculatedFieldsReading, calculatedReads as pivotCalculatedFieldReads,
    calculatedProblem as pivotCalculatedFieldUncomputable, pivotCalculatedField, type PivotCalculatedField,
} from './layout/calculated-field';
export { calculatedFieldProblem as pivotCalculatedFieldProblem, removeCalculatedField, setCalculatedField, type PivotCalculatedFieldProblem } from './layout/layout-edits';
export type { PivotLabel } from './words/pivot-words';
export {
    aggregationNameId as pivotAggregationNameId, captionId as pivotCaptionId, fillWord as fillPivotWord, japanesePivotWords, pivotWordIdList,
    pivotWordIds, resolveWord as pivotWord, showValuesAsNameId as pivotShowValuesAsNameId, unitedKingdomPivotWords,
} from './words/pivot-words';
export { pivotLocales } from './culture/culture-data';
export { formatPivotCount, formatPivotNumber } from './text/number-text';
export { formatPivotFigure } from './text/general';
export { foldedText as pivotFoldedText } from './text/casing';
export { formatPivotDetailValue } from './text/detail-text';
export { excelFormatCode } from './text/excel-format-code';
export { PivotFormatError, PivotOrderKeyError, PivotVersionError } from './errors';
export type {
    PivotAggregation, PivotArea, PivotAxis, PivotColumnRole, PivotDateComparison, PivotDatePart, PivotFieldType, PivotItemKind, PivotLabelComparison, PivotReportForm, PivotRowRole,
    PivotShowValuesAs, PivotSlicer, PivotSortDirection, PivotTimeLevel, PivotTopBasis, PivotValueComparison,
} from './layout/pivot-enums';
export {
    aggregationTitle, isPivotPercentage, isPivotTimeline, pivotAggregations, pivotDateComparisons, pivotDateOperands, pivotItemKinds, pivotLabelComparisons, pivotShowValuesAsList, pivotTakesBaseField, pivotSlicers, pivotTimeLevels,
    pivotTakesBaseItem, pivotTopBases, pivotValueComparisons,
} from './layout/pivot-enums';
export type { PivotItemKey } from './items/item-key';
export {
    blankItemKey, booleanItemKey, dateItemKey, errorItemKey, itemKeysEqual, numberItemKey, pivotErrorText, pivotItemKey, publicKeyId as pivotItemKeyId,
    pivotItemValue, textItemKey,
} from './items/item-key';
export { pivotItemKeyAt, pivotItemKeyOf } from './items/snapshot-item';
export type {
    PivotAverageRule, PivotCellComparison, PivotCellRule, PivotColourScaleRule, PivotConditionalCells, PivotConditionalFormat, PivotConditionalFormatInput, PivotConditionalLook,
    PivotDataBarRule, PivotErrorRule, PivotIconSetName, PivotIconSetRule, PivotIconStep, PivotScalePlace, PivotScalePoint, PivotTopRule,
} from './layout/conditional-format';
export { conditionalFormatsEqual as pivotConditionalFormatsEqual, pivotCellComparisons, pivotConditionalFormat, pivotIconCount, pivotIconSets, pivotStartingSteps } from './layout/conditional-format';
export type { PivotConditionalScale } from './report/conditional-scales';
export { isTotalColumn as pivotIsTotalColumn, isTotalRow as pivotIsTotalRow } from './report/conditional-scales';
export type {
    PivotBaseItem, PivotDateFilter, PivotFieldPlacement, PivotFieldPlacementInput, PivotLabelFilter, PivotLayout, PivotLayoutInput, PivotSort, PivotValueField, PivotValueFieldInput,
    PivotValueFilter,
} from './layout/pivot-layout';
export {
    createPivotFieldPlacement, createPivotLayout, createPivotValueField, dateFiltersEqual, emptyPivotLayout, filtersCarried, isEmptyLayout, isItemCollapsed, labelFiltersEqual, pivotDateFilter, pivotDay, pivotLabelFilter, pivotSort,
    pivotValueFilter, placementOf, placementsIn, placesField, sortsEqual, valueFieldsEqual, valueFiltersEqual,
} from './layout/pivot-layout';
export { pivotLayoutJsonNewestVersion, pivotLayoutJsonVersion, readPivotLayoutJson, writePivotLayoutJson } from './layout/layout-json';
export type { PivotEditResult, PivotEntry, PivotFieldInfo, PivotGrouping, PivotGroupingProblem, PivotLayoutChoice, PivotRefusal } from './layout/layout-edits';
export {
    carriesSeveralFilters, chooseLayout, clearFilters, defaultAggregation, entriesIn, groupingOf, isLayoutChosen, isValuesPseudoField, layoutChoiceChanges, moveEntry, pivotGroupingProblem, pivotLayoutChoices, pivotValueCaptions,
    placeField, refusalWord, removeEntry, setCollapsed, setDateFilter, setFieldCollapsed, setGrouping, setHiddenItems, setLabelFilter, setEmptyCells, setMultipleFilters, setShowItemsWithNoData, setSlicer, setSort, setSubtotals, setValueField, setValueFilter, tickField,
    untickField, valuesPseudoField,
} from './layout/layout-edits';
export type {
    PivotField, PivotFieldInput, PivotOrderKey, PivotOrderKeyValue, PivotRecordField, PivotRecordFieldInput,
} from './fields/pivot-field';
export { pivotFieldsUnder } from './fields/grouped-fields';
export type { PivotDateGroup, PivotDateUnit, PivotFieldGroup, PivotFieldGroupInput, PivotRangeGroup } from './layout/field-group';
export { fieldGroupsEqual, mostGroupDays, pivotDateUnits, pivotFieldGroup } from './layout/field-group';
export { datePartField, numberFormatProblem as pivotNumberFormatProblem, pivotField, pivotRecordField } from './fields/pivot-field';
export type {
    PivotDetailsQuery, PivotFieldItem, PivotItemsQuery, PivotLevelOrder, PivotLevelRule, PivotLevelRuleInput, PivotLevels, PivotLevelWindow,
    PivotLevelWindowInput, PivotPart, PivotQuery, PivotQueryField, PivotQueryFieldInput, PivotQueryInput, PivotQueryValue, PivotWindowStart,
} from './cube/query';
export {
    defaultMaxItems, defaultMaxLeaves, isLevelExpanded, levelQueryForLayout, levelsOfLayout, pivotDetailsQuery, pivotItemsQuery, pivotLevelRule, pivotParts,
    pivotQuery, queryForLayout,
} from './cube/query';
export type { PivotAnswerRest, PivotAnswerWindow, PivotNumber, PivotRestSide, PivotSourceRefusal, PivotSourceRefusalKind } from './cube/answer';
export { PivotAnswer, PivotAnswerAxis, PivotAnswerBuilder, PivotAnswerValues, PivotLeafTotal, PivotRefusals, pivotNumberAverage, pivotNumberCanonical, pivotNumberValue } from './cube/answer';
export { PivotCube } from './cube/cube';
export type {
    PivotDetailRecord, PivotDetailValue, PivotFetchers, PivotServerChangeBatch, PivotServerChanged, PivotServerNotice, PivotSource, PivotSourceChanged,
} from './source/pivot-source';
export type { PivotSlicing } from './source/slicing';
export {
    FetchingPivotSource, PivotDetailPage, PivotItemCounts, PivotItemPage, PivotSourceFeatures, RecordPivotSource, SnapshotPivotSource,
} from './source/pivot-source';
export { pivotLeafBound, pivotLeafBoundMost } from './source/leaf-bound';
export { PivotJson } from './source/pivot-json';
export { formatPivotDay, pivotReportNumbers, type PivotOptions } from './report/labels';
export { dayPassesDateFilter, layoutReadsToday, localToday } from './report/date-filter';
export type { PivotValue } from './report/value';
export type { PivotHeaderSpan, PivotLabelColumn, PivotRowLabel, PivotToggle } from './report/report';
export { PivotReport, PivotReportColumn, PivotReportRow, PivotRowKey } from './report/report';
export type { PivotItemInfo } from './engine';
export {
    aggregatePivot, computePivot, computeSnapshotPivot, itemsOfCube, itemsOfPage, pivotCube, pivotCubeAsync, pivotReport, pivotReportAsync, recordsBehind, rowsShown, validateLayout,
} from './engine';
export type {
    PivotDisplayColumn, PivotDisplayRow, PivotReportAnswer, PivotReportCopyBlock, PivotReportCopyCell, PivotReportCopyQuery, PivotReportCopyResult,
    PivotReportItemsQuery, PivotReportItemsResult, PivotReportMetadata, PivotReportRange, PivotReportRefusal, PivotReportRefusalKind,
    PivotReportRefused, PivotReportRequest, PivotReportSettings, PivotReportState, PivotReportSummaryQuery, PivotReportSummaryResult,
    PivotReportUpdate, PivotReportWindow,
} from './reports/contract';
export { pivotReportDetailsQuery } from './reports/contract';
export type { PivotLabelMetrics } from './reports/label-metrics';
export { estimateLabelPx } from './reports/label-metrics';
export { PivotChangeTimes } from './reports/change-times';
export type { LocalPivotReportSourceOptions, PivotReportSource, PivotReportUpdateMode } from './reports/local-report-source';
export { LocalPivotReportSource } from './reports/local-report-source';
export type { PivotReportTable, PivotReportTableOptions, PivotTableFilter, PivotTableHeader, PivotTableLabel, PivotTableRow, PivotTableValue } from './files/report-table';
export { pivotReportFilterText, pivotReportTable, PivotTableError } from './files/report-table';
export type { PivotCsvDelimiter, PivotCsvOptions } from './files/report-csv';
export { pivotReportCsv } from './files/report-csv';
export type { PivotHtmlOptions, PivotPaper, PivotPaperOrientation } from './files/report-html';
export { pivotReportHtml } from './files/report-html';
