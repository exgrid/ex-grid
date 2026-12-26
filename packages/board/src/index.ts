/**
 * ExBoard in TypeScript (ADR-0340, ADR-0370): a Board, JSON an AI composes once and a workflow runs without AI, read
 * and checked against its inputs' declarations before anything is drawn, each refusal naming its path in the words
 * ExBoard's C# reader uses.
 *
 * @packageDocumentation
 */
export type {
    BoardCell, BoardChartView, BoardFigureView, BoardGridView, BoardLink, BoardLinkBy, BoardOutputDeclaration, BoardPivotChartView, BoardPivotView, BoardReading, BoardRow,
    BoardSheetView, BoardView,
} from './board-spec';
export type { BoardChartSeries } from './chart-view';
export type { BoardPivotChartSpec } from './pivot-chart-spec';
export { boardDefaultRowHeight, boardInput, boardVersion, boardView, readBoard } from './board-spec';
export type { GridHighlight, GridLook, GridPaint } from './grid-highlight';
export type { GridTrend, GridTrendDrawing } from './grid-trend';
export type { GridViewSpecReading, ShapedAggregation, ShapedColumn, ShapedTone } from './grid-view-spec';
export { readGridViewSpec } from './grid-view-spec';
export type {
    DifferenceTone, FigureBound, FigureComparison, FigureCondition, FigureMeasure, FigurePart, FigureRange, FigureSpecReading, FigureTrend, TrendPeriod,
} from './figure-spec';
export type { FigureCompared, FigureShown, FigureText, FigureTrendPoint, FigureTrendShown } from './figure';
export type { SheetSpec, SheetSpecCell, SheetSpecFormat, SheetSpecWidth, SheetViewSpecReading } from './sheet-view-spec';
export type { SheetSpecHighlight } from './sheet-highlight';
export { readSheetViewSpec, sheetSpecMostCells } from './sheet-view-spec';
export type { ShapedDetailRow, ShapedGrid, ShapedGroupRow, ShapedRow, ShapedTotalRow } from './shaped-grid';
export {
    checkShapedPage, dateFormat, dateTimeFormat, fetchedColumns, integerFormat, shapedColumns, ShapedFigure, shapedGrid, shapedRowKind, shapedRows,
} from './shaped-grid';
export type { BoardRangeEnd, BoardRangeEnds } from './board-range';
export { BoardRange } from './board-range';
export type { BoardValue } from './link-condition';
export { LinkCondition, narrowedPositions, narrowedSnapshot } from './link-condition';
export { BoardOutput } from './board-output';
export type { BindBoardOptions, BindBoardThroughOptions, BoundView, SelectedRows } from './bound-board';
export { BoundBoard, BoundChartView, BoundFigureView, BoundGridView, BoundPivotChartView, BoundPivotView, bindBoard, bindBoardThrough, boardChartPixels } from './bound-board';
export { BoundSheetView } from './bound-sheet';
export type { BoardEntry } from './entered-input';
export type { TypedReading } from './entered-text';
export type { AskedColumn, BoardAi, BoardAsk } from './board-ask';
export { askColumn } from './board-ask';
export type { SheetTableRows } from './sheet-workbook';
export type { BoardCellsQuery, BoardChartQuery, BoardQuery, BoardSource, PivotCellItems, ShapedPage } from './board-source';
export { valuesUnder } from './board-source';
export type { AnswerBoardOptions, BoardSpecAnswer, BoardSpecTool } from './board-tool';
export { answerBoardSpec, boardChartViewId, boardDeclarationOf, boardOfChart, boardSpecTool, sayBoard } from './board-tool';
export { sayFigures } from './board-figures';
export type { DataDescriptionAnswer, DescribeDataTool } from './describe-data';
export { answerDescribeData, describeDataTool, describeSnapshot } from './describe-data';
export type { BoardCellRevision } from './sheet-revision';
export type { SheetReadingAnswer } from './sheet-reading';
export { answerReadSheet, readSheetTool } from './sheet-reading';
export type { BoardColumnKinds, BoardDiffParts, BoardDiffReading, BoardAnswer, BoardEnteredRow } from './board-diff';
export { BoardChartChange, BoardDiff, BoardEnteredChange, BoardGridChange, BoardGridGroups, BoardPivotChange, BoardSheetChange } from './board-diff';
export type { BoardChrome, BoardHandle, BoardMounts, BoardOptions } from './create-board';
export { boardGap } from './board-sight';
export { boardTitleHeight, createBoard, createBoardWith, familyMounts } from './create-board';
