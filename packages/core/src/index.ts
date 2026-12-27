/**
 * ExGrid's Script Core: the grid's state and what each input means, in TypeScript and free of any UI
 * framework (ADR-0350). A Framework Adapter, `@ex-grid/react` or Blazor's ExGrid, mounts it.
 *
 * @packageDocumentation
 */
export type { CellPosition, GridDirection, GridExtent } from './selection/cell';
export type { SelectionRange } from './selection/range';
export type { GridSelection } from './selection/selection';
export { createGrid } from './dom/create-grid';
export type { GridHandle } from './dom/create-grid';
export type { GridPopoverContext, GridPopoverPlace } from './dom/consumer-popover';
export type { GridTurn } from './dom/pending-commit';
export type { FontProblem, GridDeclaredKeyPress, GridHeaderGroup, GridOptions, GridViewRead, ViewPlace, ViewportHeight, ViewportSize } from './dom/grid-options';
export { gridInputRoot, joinInputRoot } from './dom/input-root';
export type { HeaderGroupToggle, HiddenMark } from './columns/header-groups';
export type { GridHeaderBox, GridHeaderButton, GridHeaderButtonPress, GridHeaderPlace } from './dom/header-button';
export { cellTextMeasure, type CellPaintOptions, type GridCellButton, type GridCellLayout, type GridVerticalAlign } from './dom/cell-paint';
export { formulaBarHeight, type FormulaBarOptions } from './dom/formula-bar';
export type { GroupPanelOptions } from './dom/group-panel';
export { referenceColour, referencePaletteLength, type GridEditorReference, type ReferenceColour, type ReferenceKeyColour } from './cells/reference-colouring';
export type { GridOutlinedColumn } from './dom/reference-outlines';
export type { GridEditorRewrite, GridPointState } from './dom/point-mode';
export { EditorCompletion, EditorHint, type CompletionCandidate } from './cells/editor-text';
export type { CompleteEditorText } from './dom/completion';
export { GridPointedAt } from './dom/pointed-at';
export type {
    GridPointArrow, GridPointDashes, GridPointedPress, GridPointedPressKind, GridPointedStep, GridPointedStepKind, PointedAtGrid,
} from './dom/pointed-at';
export type { BorderStyle, CellAppearance, CellBorder, CellTextMeasure, EdgeBorderOf, FilledText } from './cells/cell-appearance';
export type { CellBar, CellBarAxis, CellIcon, CellIconPath, CellMark, CellSparkline } from './cells/cell-drawing';
export { cellSparkline, type CellSparklineKind, type CellSparklineMarks, type CellSparklineOptions } from './cells/cell-sparkline';
export { cellColourScale, type CellColourPoint, type CellColourScale } from './cells/cell-colour-scale';
export type { CheckboxEditor, ChoiceEditor, ColumnEditor, DateEditor, NumberEditor } from './dom/column-editor';
export { columnEditorLabelIds } from './chrome/column-editor-words';
export { cellIconDrawings, cellIconSets, type CellIconDrawing, type CellIconSetName } from './cells/icon-drawings';
export type { ActionRefusalReason, FindRefusalReason, GridRefusal, HistoryRefusalReason, PlacementRefusalReason } from './dom/grid-refusal';
export type { GridColumnWidthChange } from './dom/column-gestures';
export type { GridRowHeightChange } from './dom/row-gestures';
export type { GridCommand, GridContextMenuContext } from './dom/grid-command';
export { builtInCommandLabel, builtInLabelIds } from './chrome/command-labels';
export type {
    CellEditorView, FindPanelView, FormulaBarTextView, GridCellEditorSlotContext, GridCellMessageSlotContext, GridChrome, GridChromeSlot, GridChromeStylesheet,
    GridColumnMenuSlotContext, GridContextMenuSlotContext, GridEditorCompletionSlotContext, GridFilterPanelSlotContext, GridFindPanelSlotContext,
    GridFormulaBarTextSlotContext, GridLoadingIndicatorSlotContext, GridMenuSlotContext, GridNameBoxSlotContext, GridSelectionSummarySlotContext,
} from './dom/grid-chrome';
export { gridChromeSlotNames } from './dom/grid-chrome';
export {
    answerMenuKey, answerValueListKey, completionAttributes, editorFieldAttribute, filterPanelAttributes, findPanelAttributes, formulaBarFieldAttribute,
    menuItemAttribute, nameBoxFieldAttribute, takeFilterFocus, takeFindFocus, takeMenuFocus, wireCellEditor, wireEditorCompletion, wireFilterPanel,
    wireFindPanel, wireFormulaBarText, wireMenuItems, wireNameBox, type MenuItemKeyEvent, type ValueListKeyEvent,
} from './dom/slot-wiring';
export type {
    FilterPanelCondition, FilterPanelConditions, FilterPanelEntry, FilterPanelValueList, FilterPanelView,
} from './chrome/filter-panel-model';
export type { SelectAllState } from './chrome/filter-panel-choices';
export type { MenuKey, MenuKeyKind } from './chrome/menu-keys';
export { gridCommandIds, gridLabelIds, reloadNoticeLabelIds } from './chrome/command-ids';
export { markLabelIds } from './chrome/mark-words';
export { selectionLabelIds } from './chrome/selection-words';
export { emptyLabelIds } from './chrome/empty-words';
export { copyNoticeLabelIds } from './chrome/copy-words';
export { rowLabelIds, rowsRefusalLabelIds } from './chrome/row-words';
export { columnPanelLabelIds } from './chrome/column-panel-words';
export type { ColumnChoice, ColumnPanelOptions, ColumnsChosen } from './dom/column-choice';
export { filterBuilderLabelIds } from './chrome/filter-builder-words';
export { filterPanelLabelIds, operatorLabelId, periodLabelId } from './chrome/filter-panel-words';
export { findOutcomeText, findPanelLabelIds, type FindOutcome, type FindPanelRefusedCell } from './chrome/find-panel-labels';
export { columnPlaceholder as refusalColumnPlaceholder, rowPlaceholder as refusalRowPlaceholder, copyRefusalLabelIds, pasteRefusalLabelIds, shapeMismatchMaySpillLabelId } from './chrome/refusal-words';
export { japaneseGridWords } from './chrome/japanese-grid-words';
export type { CopyOrientation, CopyPlan, CopyRefusalReason, PastePlan, PasteRefusalReason, PasteShape, SourceCell } from './clipboard/clipboard-rules';
export { assembleCopy, assembleCopySteps, invariantMarker, markAttribute, type CopyFlavours, type CopyValues, type GridCopyAnswer, type GridCopyRequest } from './clipboard/clipboard-data';
export { parseClipboard } from './clipboard/clipboard-parse';
export type { PasteFieldOrigin } from './clipboard/clipboard-parse';
export type { GridPasteIntent } from './clipboard/paste-intent';
export type { GridFillIntent } from './selection/fill-intent';
export type { GridClearIntent } from './clipboard/clear-intent';
export type { GridDeleteRowsIntent, GridInsertRowsIntent, RowsAdded, RowsRefusalReason } from './rows/row-intents';
export type { CommitRefusalReason, EditDiscardReason, EditVerdict, GridEditIntent, GridOverwriteNotice } from './cells/edit-intent';
export { GridRuleset, type Breach, type BreachCell, type GridErrorCount, type GridErrorCountRequest, type GridErrorStepRequest, type RuleViolation } from './cells/grid-ruleset';
export { actionColumn, markColumn } from './dom/grid-column';
export type {
    ActionColumnOptions, AutoColumnWidth, FixedColumnWidth, GridAction, GridActionEvent, GridCellButtonPress, GridRowToggled, GridColumn, GridColumnWidth, GridColumnWrap, GridTemplate, GridTemplateCell, HeadingGap,
} from './dom/grid-column';
export type { FilterUi } from './dom/filter-panel';
export type { TemporalLike } from './chrome/operand-reading';
export { readTypedValue, typedValueText, type ReadTypedValueOptions, type TypedValue } from './chrome/typed-value';
export { GridSource, type GridRowsReading } from './source/grid-source';
export { gridTable, readGridTable } from './source/grid-table';
export type { GridTableOptions, ReadGridTableOptions } from './source/grid-table';
export type { ColumnType, DateType, QueryColumn } from './query/columns';
export { foldCase } from '../../shared/src/text-casing';
export type { CellAlign, CellState, CellTone } from './paint/cell-classes';
export { GridMetrics, type GridDensity, type GridHeaderDisplay, type GridMetricsOptions, type HeaderOptions } from './grid-metrics';
export {
    CellTextMetrics, type CellTextMetricsOptions, type CellWidthsEveryClass, type CellWidthsFourClasses, type CellWidthsThreeClasses, type CellWidthsUniform,
    type CellWidthsWithBold,
} from './columns/cell-text-metrics';
export { GlyphWidthTable } from './columns/glyph-width-table';
export type { FontKey, GridFont } from './columns/measured-font';
export { GridPresentationDefaults, type GridPresentationDefaultsOptions } from './grid-presentation-defaults';
export { densityText } from './density-text';
export type { DensityText } from './density-text';
export { gridCellMetrics, gridCellTextMeasure, gridHeaderRequiredPx, gridPaintedFont, gridTextGeometry, onGridCellFontLoaded, onGridFontLoaded } from './text-geometry';
export type { GridTextGeometry, GridTextOptions } from './text-geometry';
export type { BeyondRow, DistinctValues, GridSourceState, GroupSpan, GroupSpans } from './source/grid-source';
export { findMatches, findStep, type GridFindRequest, type GridFindResult } from './finding/find';
export { FindAllMatches, findAll, findAllPage, type GridFindAllMatch, type GridFindAllPage, type GridFindAllRequest } from './finding/find-all';
export type { GridFindAllLine, GridFindAllList } from './dom/find-all-list';
export { displayText, textOf } from './cells/display-text';
export { applyQuery } from './query/query-engine';
export { answeredSummary, declinedSummary, GridSummaryCells, summaryOf, type GridSummaryRequest, type GridSummaryResult } from './summary/grid-summary';
export type { SelectionSummary, SelectionSummaryStatus, SummaryFigureShown } from './dom/selection-summary';
export { summaryLabelIds } from './chrome/summary-words';
export { columnWidthLabelIds } from './chrome/column-width-words';
export { computedColumnLabelIds } from './chrome/computed-column-words';
export { changeComputedColumns, withComputedColumns } from './columns/computed-columns';
export type {
    ColumnsWithComputed, ComputedColumnChange, ComputedColumnDefinition, ComputedColumnOptions, ComputedColumnRefusal,
} from './columns/computed-columns';
export { rowHeightLabelIds } from './chrome/row-height-words';
export { errorCountLabelIds } from './chrome/error-count-words';
export type { MarkRefusalReason, RowMarkHeaderState, RowMarks } from './rows/row-marks';
export { RowHeights } from './viewport/row-heights';
export { MergedRanges } from './selection/merged-ranges';
export type { RowHeightRun } from './viewport/row-heights';
export type { RowRange } from './viewport/row-range';
export type { GridRowFit, GridRowFitColumn, GridRowFitTerms } from './source/row-fit';
export type { RowKeyOf } from './source/row-key';
export { searchWords, type GridFilter, type GridSearch } from './query/filter';
export type { SortSpec } from './query/sort';
export type { GridRowPlace, InMemorySourceOptions } from './source/in-memory-source';
export { InMemoryGridSource } from './source/in-memory-source';
export type { FetchingSourceOptions, GridPage, GridQuery, GridRestoredPage } from './source/fetching-source';
export { FetchingGridSource } from './source/fetching-source';
export { defaultSummaryFigures, summaryFigureOrder, type AggregateResult, type SummaryFigure } from './summary/summary-accumulator';
export type { CellChangedAt } from './source/cell-change-times';
export type { FetchFailedEvent, FetchingSourceState, QueryInForce } from './source/fetching-source';
export type { FilterSpec } from './query/filter';
export type { GridChangeBatch, GridChangeBy, GridChangeOptions } from './source/change-batch';
export { historyLabelIds, type StepLabelIds } from './chrome/history-words';
export type { GridHistory, GridStepDirection, GridStepOutcome, GridStepRefusal } from './history/grid-history';
export { GridUndoStack, type GridUndoStackOptions, type GridUndoStep } from './history/undo-stack';
export type { GridRestored, GridRestoredCells, GridRestoredRow, GridRestoredRun } from './history/restored';
export { systemClock, type GridClock } from './source/grid-clock';
export { defaultChangeHighlightMs } from './cells/change-highlight';
export type { GridFindPattern } from './finding/find';
export { refusedCells, replacedCells, replacedEntry, type GridReplaceAnswer, type GridReplaceRequest, type GridReplaceWrite } from './finding/replace';
export { InMemoryRowMarks } from './source/in-memory-row-marks';
export { FetchingRowMarks } from './source/fetching-row-marks';
export type { FetchingMarksHost, RowMarkAdapter } from './source/fetching-row-marks';
export { RowMarkState } from './rows/row-mark-state';
export type { RowMarkSnapshot, RowMarkStep } from './rows/row-mark-state';
export type { RowKey } from './source/row-key';
export type { RowKind } from './paint/row-classes';
export { RowMarkCounts } from './rows/row-marks';
export type { RowMarkIntent } from './rows/row-marks';
export type { SortDirection } from './query/sort';
export type { AggregateErrorKind } from './summary/summary-accumulator';
export type { ExactDecimal } from './summary/exact-decimal';
export type { FilterClause, FilterCombinator, FilterOperator } from './query/filter';
export { filterGroupDepth, isFilterGroup, mapFilterSpecs, type ColumnCondition, type FilterCondition, type FilterGroup } from './query/filter-group';
export { filterPeriodDays, filterPeriods, type FilterPeriod, type FilterPeriodDays } from './query/filter-periods';
export type { IsoDay } from './query/dates';
export type { GridReplaceResult, GridReplacedRow } from './finding/replace';
export type { MarksHost } from './source/in-memory-row-marks';
export type { EditableDeclaration, GridReplaceRefusedCell } from './finding/replace';
export { FormatCode } from './shaped/format-code';
export type { FormatCodeReading, FormatCodeValue } from './shaped/format-code';
export { GridViewState, sameGridFilter, sameGridQuery } from './view-state/view-state';
export { engineFilterOf, exactDecimalDigits, gridNumberOf, instantOf, plainDateOf, plainDateTimeOf, significantDigits } from './view-state/engine-values';
export type { FilteredColumn } from './view-state/engine-values';
export { taggedFilterOf } from './view-state/tagged-filter';
export type {
    ColumnViewState, ColumnViewStateWidth, GridViewStateOptions, ViewStateColumnSource, ViewStateDateTimeKind, ViewStateIntegerType,
    ViewStateOperand,
} from './view-state/view-state';
export {
    GridViewStateJson, GridViewStateJsonError, readGridQueryJson, readGridViewStateJson, writeGridQueryJson, writeGridViewStateJson,
} from './view-state/view-state-json';
export type { ViewStateColumnDeclaration } from './view-state/view-state-json';
export type { GridRowGroup, GridRowGrouping, RowGroups } from './source/row-groups';
export type { GridRowTree, GridTreeNode, RowTree } from './source/row-tree';
export type { GroupedGridSource, TrackedGridSource, TreeGridSource, RowPanelsGridSource } from './source/in-memory-source';
export { UnsavedChanges, type RebaseRow, type UnsavedRow, type UnsavedRows } from './source/unsaved-changes';
export type { GridRowPanels, RowPanels } from './source/row-panels';
export type { GridRowPanel, GridRowPanelContent, GridRowPanelContext } from './dom/row-panel-slots';
export type { Aggregation } from '@ex-grid/data';
