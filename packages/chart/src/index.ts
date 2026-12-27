/**
 * ExChart in TypeScript (ADR-0370): a chart's definition, checked when it is made, and the scene it is
 * laid out as in CSS pixels — panels, axes, ticks, each series' lines, markers, candles, boxes and intervals —
 * what its tooltip, its summary and its files say, the fits and interpolations a Consumer hands in, and a 3D
 * surface as the mesh its entry draws and the 2D charts its slices are; the Chart Spec, a chart said in JSON as
 * an AI writes it and a Board holds it, read against the tables its Data Handles name and answered as the tool an
 * AI calls answers (ADR-0320); its Script
 * Core, `createChart` and `createSurface`, which draw a chart as SVG into an element and hear the pointer, the
 * legend and Chart Filters, free of any UI framework; and the selection bridge, `GridChartBridge`, which charts
 * a grid's selection from its context menu and keeps the rows it was made from (ADR-0258). A Framework Adapter
 * mounts it; the C# engine and this package are held to one another by the shared cases under
 * `tests/cases/chart/`.
 *
 * @packageDocumentation
 */
export type {
    AppearanceKeys, AxisBreak, AxisClock, AxisScale, AxisSide, AxisValues, CandlePeriod, ChartAxis, ChartAxisOptions, ChartEdge, ChartFlow, ChartNode, ChartPart, ChartPeriod, ChartPeriodChoice, ChartPeriodUnit, ChartPoint, ChartProfile, ChartSeries,
    ChartSeriesOptions, ChartSpan, ChartTask, ChartUpdate, ChartValue, Distribution, DistributionBox, EventMark, FlowDrawing, FlowShape, ForecastPart, GaugeDrawing, GaugeShape, HeatMap, MapDrawing, MapExtent, MapOutline, MapPlace, IntervalBound, IntervalStyle, LabelAt, LabelText, MarkerShape, NamedPosition, NodeDrawing, NodeEdge, NodeShape, OutlinePlace, OutlineWidths, PartDrawing, PartShape, PixelSummary,
    PointColour, PointDetail, PointLabels, PointSize, PolarDrawing, PriceBar, PriceBoxes, ProfileColumn, ProfileDrawing, ProfileShape, ReferenceAxis, ReferenceLine, ReferenceTone, RoundShape, Segment, SeriesInterval, SeriesKind, SeriesLook, SeriesSampler, SeriesTarget, SpanEnds, StageDrawing, StageShape, StepSide, TargetValue, TaskDrawing, TaskLink, WalkPart,
} from './model';
export type { LeftOut } from './axis-breaks';
export type { BarRole } from './bars';
export { ChartDefinition, meanLine, medianLine } from './definition';
export type { ChartDefinitionOptions } from './definition';
export type { ChartMotion } from './motion';
export { ChartRefusedError } from './values';
export type { Box, ChartMetrics, ChartView } from './metrics';
export { datePosition } from './date-position';
export { tenor } from './ticks';
export type { AxisStyle, DateLabel, TickPlacement } from './ticks';
export type { Bounds, DrawnMarker, DrawnPoint, DrawnWhisker } from './series-drawing';
export type { DrawnEdge } from './edges';
export type { LabelLeader, PlacedLabel } from './point-labels';
export type { PlacedReferenceLine, ReferenceLabel, ReferenceStroke } from './reference-lines';
export type { EventFrame, EventRing, EventStem, EventStrip, PlacedEventMark, ShownEvent } from './event-marks';
export type { ColourKey, KeyTick, SizeEntry, SizeKey } from './point-scales';
export { legendMembers, positionAt, valueAt, yOf } from './scene';
export { buildScene } from './whole-scene';
export type {
    ChangeKeyEntry, ChangeWords, ChartEdgeMark, ChartMark, ChartScene, HorizontalTick, LegendAlign, LegendEntry, LegendPlacement, LegendPosition, PanelScene,
    PlacedBar, PlacedBox, PlacedBrick, PlacedCandle, PlacedDot, PlacedJoin, PlacedSpan, PlacedTarget, PlacedTotal, PlacedVolume, PointerPosition, SceneOptions, SeriesPiece, VerticalAxis, VerticalTick,
} from './scene';
export type { PlacedGroup } from './axis-groups';
export { readingAt, readingOfCell, readingOfEdge, readingOfEvents, readingOfFlow, readingOfGauge, readingOfMap, readingOfMark, readingOfNode, readingOfPart, readingOfPolar, readingOfSlice, readingOfStage, readingOfTask } from './reading';
export type { FlowRibbon, RingStretch } from './ribbons';
export type { FlowStop, FlowText, PlacedFlow, PlacedFlowNode, PlacedFlows } from './placed-flows';
export type { FlowSide } from './flows';
export type { GaugeArc, GaugeRim, GaugeText, PlacedDial, PlacedGauge, PlacedGaugeLine, PlacedGaugeReading } from './placed-gauge';
export type { GaugeAsked } from './gauges';
export { mapOutlines } from './map-outlines';
export type { MapLine, MapShape, PlacedMap, PlacedMapDisc, PlacedMapName } from './placed-map';
export type { HeldMap } from './maps';
export type { PlacedPolar, PlacedPolarLine, PlacedPolarPiece, PlacedPolarShape, PolarRing, PolarText } from './placed-polar';
export type { PolarShape } from './polars';
export type { PlacedStage, PlacedStages, StageCorner, StageText } from './placed-stages';
export type { PlacedTask, PlacedTaskGroup, PlacedTaskLink, PlacedTasks, TaskFill, TaskName, TaskText } from './placed-tasks';
export type { HeldTasks, TaskLinkState } from './tasks';
export type { NodePlace, NodeText, PlacedNode, PlacedNodeEdge, PlacedNodes } from './placed-nodes';
export type { PartArc, PartText, PlacedPart, PlacedParts } from './placed-parts';
export type { PartWhole } from './parts';
export type { PlacedProfile, PlacedProfiles, PlacedScale, ProfileColours, ProfileScale, ProfileTitle } from './profiles';
export type { PlacedCircle, PlacedSlice } from './round';
export type { HeatCell, HeatColumn, HeatKey, HeatRow, PlacedHeatMap } from './heat-map';
export type { ChartReading, ReadingCell, ReadingColumn, ReadingEvent, ReadingLine, ReadingTotal } from './reading';
export { chartFigures, chartSummary } from './summary';
export { chartCsvLong, chartCsvWide, chartTable } from './written-chart';
export type { ChartCsvOptions, ChartTable } from './csv';
export { SurfaceAxis, SurfaceDefinition, defaultSurfaceView, surfaceBandCount, surfaceSides, trianglesMethod } from './surface';
export type {
    SurfaceAxisOptions, SurfaceColour, SurfaceColourOptions, SurfaceCompared, SurfaceComparedOptions, SurfaceGridOptions, SurfaceLevel, SurfaceNode, SurfacePoint, SurfacePointsOptions, SurfaceQuote, SurfaceSampledOptions, SurfaceScaleOptions,
    SurfaceSide, SurfaceSlice, SurfaceSliceAxis, SurfaceTriangle, SurfaceTrianglesOptions, SurfaceValue, SurfaceView,
} from './surface';
export { surfaceFigures, surfaceMesh, surfaceSlicePath, surfaceSummary } from './surface-mesh';
export { chartDataOf } from './chart-data';
export type { ChartData } from './chart-data';
export { snapshotChartData } from './snapshot-chart-data';
export type { SnapshotChartData } from './snapshot-chart-data';
export { ChartSpecReading, ChartSpecRefusedError, chartSpecVersion, checkChartSpec, readChartSpec, readChartSpecThrough } from './spec';
export type { ChartPointRows, ChartSourceReading, ChartSpecReadingOptions, ReadChartSpecOptions } from './spec';
export { chartSourceOver, thinChartData } from './chart-source';
export type { ChartSource, ChartSourceAnswer, ChartSourceQuery } from './chart-source';
export { answerChartSpec } from './spec-answer';
export type { ChartSpecAnswer } from './spec-answer';
export type { SurfaceColourBar, SurfaceFace, SurfaceMesh, SurfaceMeshNode, SurfaceMeshPoint, SurfaceTick } from './surface-mesh';
export { Bins, binsOf } from './bins';
export type { BinRule } from './bins';
export { distributionOf } from './distributions';
export type { DistributionGroup, DistributionRule, OutlineRule } from './distributions';
export { indicatorOf } from './indicators';
export type { Indicator, IndicatorKind, IndicatorRule } from './indicators';
export { marketDepthOf } from './market-depth';
export type { DepthRow, MarketDepth, OrderBook } from './market-depth';
export { priceFormOf } from './price-forms';
export type { PriceForm, PriceFormKind, PriceFormRule } from './price-forms';
export { cumulativeOf, rankingOf } from './ranking';
export type { Cumulative, Ranking, RankingRule } from './ranking';
export { FittedCurve, fitLeastSquares, fitPolynomial, fitTheilSen, theilSenLimit } from './fitting';
export type { FitSpace, FittedCurveOptions } from './fitting';
export {
    Interpolant1D, Interpolant2D, interpolateBilinear, interpolateLinear, interpolateNaturalCubicSpline, interpolateTriangles,
} from './interpolation';
export type { InterpolatedSurfaceOptions, Interpolant1DOptions, Interpolant2DOptions, MeshPoint } from './interpolation';
export { createChart } from './dom/create-chart';
export type { ChartHandle } from './dom/create-chart';
export type { ChartOptions, ChartPointClick, ChartRange, SeriesVisibility } from './dom/chart-element';
export { isPeriod, periodStart } from './periods';
export type { ChartZoom } from './dom/chart-gestures';
export { ChartSync } from './dom/chart-sync';
export type { SelectedPoint } from './selected-points';
export { checkSketches, sketchKinds, sketchesSaid } from './sketches';
export type { Sketch, SketchEnd, SketchKind } from './sketches';
export type { ChartFileFormat } from './dom/chart-files';
export type {
    ChartChrome, ChartChromeSlot, ChartCommand, ChartFiltersSlotContext, ChartMenuSlotContext, ChartToolbarSlotContext,
} from './dom/chart-chrome';
export { createSurface } from './dom/create-surface';
export type { SurfaceHandle } from './dom/create-surface';
export type { SurfaceOptions } from './dom/surface-element';
export { chartWordIdList, chartWordIds, japaneseChartWords } from './dom/chart-words';
export type { ChartLabel } from './dom/chart-words';
export { GridChartBridge, gridChartCommandIds, gridChartCommandLabel } from './bridge/grid-chart-bridge';
export type { GridChartBridgeOptions, GridChartGrid, GridSelectionPlacement } from './bridge/grid-chart-bridge';
export { gridChartRowKeys } from './bridge/grid-chart';
export type {
    ChartOrientation, ChartTarget, ColumnSeries, GridCell, GridChart, GridChartSeries, KeyedPosition, RowSeries,
} from './bridge/grid-chart';
export type { GridChartDeclarations } from './bridge/grid-chart-declarations';
