// A chart laid out in CSS pixels as immutable pieces (ADR-0252): panels stacked down the chart, the
// horizontal axis under the last, and the Notes. The port of the C# engine's `ChartScene.Build`, held to it
// by the shared cases under tests/cases/chart/ (ADR-0370).
import { appearanceOf } from './appearance';
import { alongOf, broken, isLeftOut, valueAlong, worthOf, type LeftOut, type Unbroken } from './axis-breaks';
import { groupsOf, levelsOf, placeGroups, placeSpans, shareRoom, type PlacedGroup } from './axis-groups';
import type { Sessions } from './axis-spans';
import { momentText } from './day-numbers';
import { belowZeroNotes, writtenOn } from './back-to-back';
import { edgesOf } from './bin-edges';
import { barsOf, isBars, isHeld, lackOf, narrowestGap, placesOf, stackAt, stackedAt, standsBeside, stackOf, stacksOf, type BarRole, type DrawnBar, type Stack } from './bars';
import { layChord } from './chord-layout';
import type { ChartDefinition } from './definition';
import { packedSessions, volumePanelOf } from './definition';
import { boxesIn, placesTaken, Slots } from './price-boxes';
import { edgePixels, type DrawnEdge } from './edges';
import {
    eventNotes, frameGap, heightAt, layEvents, placeStrip, ringRadius, stripHeight, toneOf, type EventFrame, type EventRing, type EventStem, type EventStrip, type LaidEventMark, type ShownEvent,
} from './event-marks';
import { forecastAt, forecastLineStyle, forecastNotes, forecastReaches, narrowestOutlined, partLines } from './forecast';
import { grouped } from './invariant-text';
import { resolveMetrics, type Box, type ChartMetrics, type ChartMetricsResolved, type ChartView } from './metrics';
import type {
    AppearanceKeys, AxisBreak, AxisScale, AxisSide, CandlePeriod, ChartAxis, ChartSeries, EventMark, FlowDrawing, HeatMap, NodeDrawing, PartDrawing, PixelSummary, PolarDrawing, PriceBoxes, ProfileDrawing, ReferenceLine, RoundShape, SeriesInterval, SeriesKind, SeriesLook, StageDrawing,
} from './model';
import { defined, elementAt, unreachable } from './must';
import { greatest, least, lowerBound, roundToDigits } from './numbers';
import {
    DrawnColumns, labelHeight, labelNotes, labelledPoints, labelledTotals, placeLabels, type AskedLabels, type LabelCount, type LabelledPoint, type LabelRoom, type LabelSide,
    type LabelToPlace, type PlacedLabel, type Rect,
} from './point-labels';
import { bandCount, barWidth, keyColumnWidth, keyGap, maxRadius, pointKeys, pointScaleNotes, type ColourKey, type SizeKey } from './point-scales';
import { boxesOf, distributionNotes, isDotted, isOutlined, reachOf, type DrawnBox, type DrawnOutlinePlace } from './distributions';
import { lanesOf } from './swarm';
import { candlePeriods, candlesOf, countCandles, makes, periodName, rowsApart, type DrawnCandle } from './price-ranges';
import {
    endsOf, placeReferences, referenceNotes, sayPosition, sayReference, unlabelled, writeReference, type PlacedReferenceLine, type ReferencePiece, type ReferenceStroke,
} from './reference-lines';
import {
    heatCells, heatColumns, heatKey, heatRows, heatScale, heatStep, isParted, type HeatCell, type HeatKey, type HeatRow, type PlacedHeatMap,
} from './heat-map';
import { laySankey, type PlacedFlows } from './flow-layout';
import { layParts, type PlacedParts } from './part-layout';
import { layGauge, type PlacedGauge } from './gauge-layout';
import type { GaugeAsked } from './gauges';
import { layMap, type PlacedMap } from './map-layout';
import { layTasks, namesBeside, type PlacedTasks } from './task-layout';
import { countsDays, heldPositions, isMilestone, planOf, tasksOf, type HeldTasks } from './tasks';
import { mapColour, type HeldMap } from './maps';
import { layPolar, type PlacedPolar } from './polar-layout';
import { layStages, type PlacedStages } from './stage-layout';
import { layNetwork } from './network-layout';
import type { PlacedNodes } from './node-layout';
import { graphOfNodes, hasValues, nodesOf, valueOf } from './nodes';
import { layTree } from './tree-layout';
import { bandsOf, dotAt, layProfiles, plotDotRadius, wholeColour, profileNotes, profilesOf, startOfLine, type PlacedProfiles } from './profiles';
import { placeCircles, slicesAt, type AskedCircle, type PlacedCircle } from './round';
import { withoutShares, type Shares } from './shares';
import { drawSeries, marker, seriesDrawing, type Bounds, type DrawnMarker, type DrawnPoint, type DrawnWhisker, type SeriesDrawing } from './series-drawing';
import { heldEnds, reachOfSpan, spanNotes, spansOf, type DrawnSpan } from './spans';
import { pointOver, stairs } from './held';
import { isStackedLevel, standingAt, standingLevels, type StandingLevel, type StandingStack } from './stacked-areas';
import { alone, thin, thinnedLine, thinnedThrough } from './thinning';
import { measureShare, targetNotes } from './targets';
import { digitsOfStep, digitsOfTick, sharedCode, writeTick, writeWithin } from './tick-writing';
import { cut, decades, fitLabels, horizontalTicks, logSteps, nameTicks, nice, niceCounts, tenor, type AxisStyle, type AxisTicks, type NiceTicks } from './ticks';
import { axisWrites, standsAt, toNumber, writePoint, writePosition, writeValue } from './values';
import { walkBars, walkNotes, walkOf } from './walks';

/** Where a panel's legend sits (ADR-0271). */
export type LegendPosition =
    /** Above each panel's plot. */
    | 'top'
    /** Below it; under the horizontal axis for the last panel. */
    | 'bottom'
    /** Left of the plots. */
    | 'left'
    /** Right of the plots. */
    | 'right'
    /** No legend. */
    | 'none';

/** How a legend's entries align along its side (ADR-0271). */
export type LegendAlign = 'start' | 'centre' | 'end';

/** The Consumer's placement of the legend: a side and an alignment, never a pixel offset (ADR-0271). */
export interface LegendPlacement {
    /** The side; `top` by default. */
    readonly position?: LegendPosition;
    /** The alignment; `start` by default. */
    readonly align?: LegendAlign;
}

/** One legend entry, laid out. */
export interface LegendEntry {
    /** The key a click hides it by: the series' identity, which for quotes and their Interpolated curve is the quotes' and hides both (ADR-0257). */
    readonly id: string;
    /** Its name. */
    readonly name: string;
    /** Its look, which hiding does not change. */
    readonly look: SeriesLook;
    /** Its Series Kind, which says whether its swatch is a line or a bar's box (ADR-0750). */
    readonly kind: SeriesKind;
    /** Whether it is a Level that stands in a Stack, whose swatch is an area's (ADR-0900). */
    readonly stacked: boolean;
    /** Whether it is of Spans whose ends have names, whose swatch is an open and a filled circle (ADR-0908). */
    readonly paired: boolean;
    /** Whether its lines take their colour from a column and none is drawn in its own (ADR-0949), whose swatch has none either: it would be read as a value of the key. */
    readonly byColour: boolean;
    /** Whether it is of marks nothing joins, whose swatch is the marker alone: Observations (ADR-0290), unless their Interpolated curve shares the entry (ADR-0257). */
    readonly unjoined: boolean;
    /** Whether it is of Levels whose line has no marker on its points, whose swatch is the line alone (ADR-0256). */
    readonly unmarked: boolean;
    /** Whether it is hidden, which fades the entry. */
    readonly hidden: boolean;
    /** Where the entry sits, swatch first. */
    readonly box: Box;
}

/** What a way of filling a Change's bar means, said once beside a panel's legend and never a button (ADR-0751). */
export interface ChangeKeyEntry {
    /** Which of its bars: a rise, hollow; a fall, half filled; a total, solid. */
    readonly role: 'rise' | 'fall' | 'total';
    /** The word: `Increase`, `Decrease` or `Total`, or the caller's. */
    readonly name: string;
    /** The look of the panel's only Change, or `null` where it has several, whose key is in the text's colour. */
    readonly look: SeriesLook | null;
    /** Where it sits, swatch first. */
    readonly box: Box;
}

/** The words of a Change's key, for a caller whose reader does not read English. */
export type ChangeWords = Readonly<Record<ChangeKeyEntry['role'], string>>;

/** A tick of a vertical axis: its value, its height in pixels, and its label. */
export type VerticalTick = readonly [value: number, y: number, label: string];

/** A vertical axis, laid out; or, on a chart whose positions run down, an axis of values that lies along the plots' foot or head (ADR-0753). */
export interface VerticalAxis {
    /** Which side it stands on. */
    readonly side: AxisSide;
    /** The value at the plot's foot. */
    readonly min: number;
    /** The value at its top. */
    readonly max: number;
    /** Its ticks. */
    readonly ticks: readonly VerticalTick[];
    /** Whether it does not reach zero, which a break mark at its foot says (ADR-0253). */
    readonly broken: boolean;
    /** The stretches it leaves out between its `min` and its `max`, the lowest first (ADR-0945). */
    readonly leftOut: readonly LeftOut[];
    /** The pixels each of them takes, where the plot has room for them. */
    readonly gap: number;
    /** Whether it is logarithmic, its `min` and `max` then both above zero (ADR-0290). */
    readonly logarithmic: boolean;
    /**
     * Whether it lies, its least value at the plot's left: the left axis along the plot's foot and the right one along
     * its head (ADR-0753). A tick's height is then how far across it stands, and its label is empty where it was left
     * out so as not to touch the one before.
     */
    readonly lies: boolean;
    /** Whether its bars stand back to back, so that a tick's label says how long a bar is on either side of zero, and its value which side it is on (ADR-0955). */
    readonly backToBack: boolean;
    /** The format code that writes it, which the series on it share (ADR-0810); absent where it writes plain numbers. */
    readonly formatCode?: string;
}

/** A Price Range's candle in pixels (ADR-0300). */
export interface PlacedCandle {
    /** Its centre across. */
    readonly x: number;
    /** Half its body's width. */
    readonly halfWidth: number;
    /** Its open's height, or `null` for a High-Low-Close bar. */
    readonly openY: number | null;
    /** Its high's height. */
    readonly highY: number;
    /** Its low's height. */
    readonly lowY: number;
    /** Its close's height. */
    readonly closeY: number;
    /** Its close above its own open, drawn hollow. */
    readonly rising: boolean;
    /** Its close equal to its own open. */
    readonly unchanged: boolean;
    /** How many rows it stands for. */
    readonly rows: number;
    /** The first position it stands for. */
    readonly from: number;
    /** The last. */
    readonly to: number;
}

/** What a Price Range drawn in boxes draws of a run, in pixels (ADR-0943): a brick, an X or an O, or a bar for a whole column where those would be too small. */
export interface PlacedBrick {
    /** Its shape: a `bar`, hollow where it rises and filled where it falls, an `x` or an `o`. */
    readonly shape: 'bar' | 'x' | 'o';
    /** Its centre across. */
    readonly x: number;
    /** Half its width. */
    readonly halfWidth: number;
    /** Its top's height. */
    readonly topY: number;
    /** Its foot's. */
    readonly footY: number;
    /** Whether its run rises. */
    readonly rising: boolean;
    /** The position of its run. */
    readonly position: number;
}

/** A volume bar in pixels (ADR-0300). */
export interface PlacedVolume {
    /** Its centre across. */
    readonly x: number;
    /** Half its width. */
    readonly halfWidth: number;
    /** Its top's height. */
    readonly topY: number;
    /** Its base's height: zero's. */
    readonly baseY: number;
    /** Whether its candle rose. */
    readonly rising: boolean;
    /** Whether its candle was unchanged. */
    readonly unchanged: boolean;
    /** How many rows it stands for. */
    readonly rows: number;
    /** The first position it stands for. */
    readonly from: number;
    /** The last. */
    readonly to: number;
}

/** An Amount's or a Change's bar in pixels (ADR-0750, ADR-0751): a rectangle from its base to its end. */
export interface PlacedBar {
    /** Its centre across. */
    readonly x: number;
    /** Half its width. */
    readonly halfWidth: number;
    /** The height it starts at: zero's, or the end of the bar under it in its Stack. */
    readonly baseY: number;
    /** The height it ends at. */
    readonly endY: number;
    /** The index of the series' point it stands for, or -1 where it stands for a pixel's several. */
    readonly point: number;
    /** How many of the series' points it stands for. */
    readonly rows: number;
    /** The first position it stands for. */
    readonly from: number;
    /** The last. */
    readonly to: number;
    /** What it stands for. */
    readonly role: BarRole;
    /** Whether its value is a forecast (ADR-0812), or one of those it stands for is. */
    readonly forecast: boolean;
}

/** A Distribution's box in pixels (ADR-0907), cut at the plot's edges where its axis was narrowed. */
export interface PlacedBox {
    /** Its centre across. */
    readonly x: number;
    /** Half its width, with what is drawn about the box. */
    readonly halfWidth: number;
    /** Half the width of the box itself, which is narrow inside its outline (ADR-0947). */
    readonly bodyHalfWidth: number;
    /** The position it stands at. */
    readonly position: number;
    /** The index of the series' box it is. */
    readonly point: number;
    /** The heights of its quartiles, the lower first; `null` where the axis shows nothing between them. */
    readonly body: readonly [lower: number, upper: number] | null;
    /** The median's height, or `null` where the axis does not show it. */
    readonly medianY: number | null;
    /** Its whiskers, each from the box outwards. */
    readonly whiskers: readonly (readonly [from: number, to: number])[];
    /** The heights the whiskers end at. */
    readonly caps: readonly number[];
    /** The mean's height, or `null`. */
    readonly meanY: number | null;
    /** The heights of the values beyond the whiskers, one a device pixel. */
    readonly beyondY: readonly number[];
    /** The corners of its outline, closed from the last to the first; empty where it has none (ADR-0947). */
    readonly outline: readonly DrawnPoint[];
    /** Its values as dots, the lowest first, one a device pixel; empty where it does not hold them (ADR-0947). Those beyond the whiskers are open, and stand here in place of `beyondY`. */
    readonly dots: readonly PlacedDot[];
    /** Whether dots lie over one another, for want of room (ADR-0947). */
    readonly crowded: boolean;
}

/** One value of a Distribution's box in pixels (ADR-0947). */
export interface PlacedDot {
    /** Its centre across. */
    readonly x: number;
    /** Its height. */
    readonly y: number;
    /** Whether it lies beyond the whiskers. */
    readonly beyond: boolean;
}

/** A Span in pixels (ADR-0908), cut at the plot's edges where its axis was narrowed. */
export interface PlacedSpan {
    /** Its centre across. */
    readonly x: number;
    /** Half its width, which two circles have too for the pointer. */
    readonly halfWidth: number;
    /** The position it stands at. */
    readonly position: number;
    /** The index of the series' Span it is. */
    readonly point: number;
    /** The heights it lies between, the lower value's first; `null` where a pair has one value, or the axis shows nothing between them. */
    readonly body: readonly [lower: number, upper: number] | null;
    /** The height of its first value, or `null` where it has none or the axis does not show it. */
    readonly fromY: number | null;
    /** The height of its second value, or `null` where it has none or the axis does not show it. */
    readonly toY: number | null;
    /** Whether its ends have names, and are drawn as an open and a filled circle. */
    readonly paired: boolean;
}

/** The line across an Amount's bar at its target, in pixels (ADR-0909). */
export interface PlacedTarget {
    /** Its centre across, its bar's. */
    readonly x: number;
    /** Half its length, more than half its bar's width. */
    readonly halfWidth: number;
    /** The target's height. */
    readonly y: number;
    /** The position it stands at. */
    readonly position: number;
}

/** The line that joins the end of a Change's bar to the start of the next, in pixels (ADR-0751). */
export interface PlacedJoin {
    /** Where it leaves the one, across. */
    readonly from: number;
    /** Where it meets the next, across. */
    readonly to: number;
    /** Its height, where the walk stands between the two. */
    readonly y: number;
}

/** The line across a Stack that holds values of both signs, at the height of their total (ADR-0750). */
export interface PlacedTotal {
    /** The Stack's name. */
    readonly stack: string;
    /** The position it stands at. */
    readonly position: number;
    /** Its centre across. */
    readonly x: number;
    /** Half its width. */
    readonly halfWidth: number;
    /** Its height. */
    readonly y: number;
}

/** An area of a Level that stands in a Stack, in pixels (ADR-0900): what lies between its two edges, each straight from point to point. */
export interface PlacedArea {
    /** Its outer edge, which its series' line runs along. */
    readonly outer: readonly DrawnPoint[];
    /** Its edge at the area under it, or at zero, from the same first position to the same last. */
    readonly inner: readonly DrawnPoint[];
    /** Whether its values are a forecast (ADR-0812). */
    readonly forecast: boolean;
}

/** A marker of an Observation series as the pointer finds it (ADR-0290). */
export interface ChartMark {
    /** The series' identity. */
    readonly seriesId: string;
    /** The panel it stands in. */
    readonly panel: number;
    /** Its centre across, in pixels. */
    readonly x: number;
    /** Its centre down, in pixels. */
    readonly y: number;
    /** The index of the series' point it stands for, the first where it stands for more than one. */
    readonly point: number;
    /** How many of the series' points it stands for. */
    readonly count: number;
}

/** An edge as the pointer finds it (ADR-0321). */
export interface ChartEdgeMark {
    /** The series' identity. */
    readonly seriesId: string;
    /** The panel it is drawn in. */
    readonly panel: number;
    /** The edge as drawn, cut to the plot; its `index` names which of the series' edges it is. */
    readonly edge: DrawnEdge;
}

/** One series as the scene draws it: everything its component needs (ADR-0252). */
export interface SeriesPiece {
    /** The series' identity. */
    readonly id: string;
    /** Its name. */
    readonly name: string;
    /** The keys its look is chosen by (ADR-0256). */
    readonly keys: AppearanceKeys;
    /** The look they chose. */
    readonly look: SeriesLook;
    /** Its Series Kind. */
    readonly kind: SeriesKind;
    /** Whether it is the Consumer's interpolation (ADR-0257). */
    readonly interpolated: boolean;
    /** Its lines in pixels, each unbroken. */
    readonly lines: readonly (readonly DrawnPoint[])[];
    /** Its lines where the values are a forecast (ADR-0812), drawn in a pattern of their own. */
    readonly forecastLines: readonly (readonly DrawnPoint[])[];
    /** The line-style slot its forecast is drawn in, a bar's as its outline; 0 where it has none, or its bars are too narrow for one. */
    readonly forecastLineStyle: number;
    /** Its markers in pixels. */
    readonly markers: readonly DrawnMarker[];
    /** Its extrapolated ranges in pixels, drawn distinctly. */
    readonly extrapolated: readonly (readonly [from: number, to: number])[];
    /** What each thinned pixel holds (ADR-0254). */
    readonly thinned: readonly PixelSummary[];
    /** A Price Range's candles in pixels (ADR-0300). */
    readonly candles: readonly PlacedCandle[];
    /** What is drawn in place of its candles where it is drawn in boxes, each candle being a run of them (ADR-0943). */
    readonly bricks: readonly PlacedBrick[];
    /** The period its candles stand for: a row each, or the market period they were merged into (ADR-0302). */
    readonly period: CandlePeriod;
    /** A volume panel's bars in pixels (ADR-0300). */
    readonly volumes: readonly PlacedVolume[];
    /** Its Interval's whiskers in pixels (ADR-0303). */
    readonly whiskers: readonly DrawnWhisker[];
    /** Its Interval's bands in pixels, each a run of neighbours. */
    readonly bands: readonly (readonly DrawnWhisker[])[];
    /** What its Interval means, or `null` when it has none. */
    readonly intervalMeaning: string | null;
    /** Whether its markers' colour bands diverge from a centre (ADR-0320, ADR-0310). */
    readonly colourDiverging: boolean;
    /** Its edges in pixels, cut to the plot, drawn under its nodes (ADR-0321). */
    readonly edges: readonly DrawnEdge[];
    /** An Amount's bars in pixels, drawn under every line and mark of the panel (ADR-0750). */
    readonly bars: readonly PlacedBar[];
    /** The lines across them at what they are read against (ADR-0909). */
    readonly targets: readonly PlacedTarget[];
    /** A Distribution's boxes in pixels, drawn where bars are (ADR-0907). */
    readonly boxes: readonly PlacedBox[];
    /** A Span series' Spans in pixels, drawn where bars are (ADR-0908). */
    readonly spans: readonly PlacedSpan[];
    /** The lines that join a Change's bars (ADR-0751). */
    readonly joins: readonly PlacedJoin[];
    /** Whether it is a Level that stands in a Stack (ADR-0900): its lines and its markers are then at its areas' outer edge. */
    readonly stacked: boolean;
    /** Its areas in pixels, drawn under everything else of the panel (ADR-0900). */
    readonly areas: readonly PlacedArea[];
}

/** A panel: its plot's box, its vertical axes and its series. */
export interface PanelScene {
    /** The panel's name. */
    readonly name: string;
    /** The plot's box. */
    readonly plot: Box;
    /** The left axis, or `null` when no series reads on it. */
    readonly left: VerticalAxis | null;
    /** The right axis, or `null`. */
    readonly right: VerticalAxis | null;
    /** The height of zero in pixels, where the plot holds it, or `null`. */
    readonly zeroY: number | null;
    /** The visible series, in the definition's order. */
    readonly series: readonly SeriesPiece[];
    /** Its legend: every series of the panel, hidden ones included (ADR-0271). */
    readonly legend: readonly LegendEntry[];
    /** What each way its Changes' bars are filled means, after its legend's entries; none where it draws no Change (ADR-0751). */
    readonly changeKey: readonly ChangeKeyEntry[];
    /** The Price Range whose volume this panel draws, or `null` for a panel of the Consumer's (ADR-0300). */
    readonly volumeOf: string | null;
    /** The totals of its Stacks that hold values of both signs, drawn over their bars (ADR-0750). */
    readonly totals: readonly PlacedTotal[];
    /** The lines along the totals of its Stacks of Levels that hold values of both signs, over their areas (ADR-0900). */
    readonly totalLines: readonly (readonly DrawnPoint[])[];
    /** The labels written beside its series' points, over every line and mark (ADR-0813). */
    readonly labels: readonly PlacedLabel[];
    /** The Reference Lines it shows, drawn under its series and labelled over them (ADR-0814). */
    readonly referenceLines: readonly PlacedReferenceLine[];
    /** The lines the named Event Marks draw down through it, or to a point of one of its series (ADR-0815). */
    readonly eventStems: readonly EventStem[];
    /** The rings around the points of its series that Event Marks are about. */
    readonly eventRings: readonly EventRing[];
    /** The frames around the bars of its series that Event Marks are about. */
    readonly eventFrames: readonly EventFrame[];
}

/** A tick of the horizontal axis: its position, its pixel, and its label or `null`. */
export type HorizontalTick = readonly [position: number, x: number, label: string | null];

/** A position the pointer can be over, and its pixel. */
export type PointerPosition = readonly [position: number, x: number];

/**
 * A chart laid out in CSS pixels as immutable pieces (ADR-0252). Where its positions run down (ADR-0753), whatever is
 * placed by a position and a value has its `x` and its `y` changed places: `x` is where the position stands, down the
 * chart, and `y` where the value does, across it. A box is in the chart's own pixels either way.
 */
export interface ChartScene {
    /** Whether the positions run down the chart's left side, and the panels stand side by side (ADR-0753). */
    readonly down: boolean;
    /** Whether a down axis' positions rise, the first at its foot: numbers do, names and dates read from the top (ADR-0753). */
    readonly rises: boolean;
    /** The panels, top to bottom. */
    readonly panels: readonly PanelScene[];
    /** The circle its Stack of shares is drawn as, or `null` for a chart with axes (ADR-0902). */
    readonly round: RoundShape | null;
    /** Its circles, one a position; none for a chart with axes, or where they do not fit. */
    readonly circles: readonly PlacedCircle[];
    /** Its series as rows of colours, or `null` for a chart read by height (ADR-0906). */
    readonly heatMap: PlacedHeatMap | null;
    /** Its rows on a scale for each column, or `null` for a chart with an axis of positions (ADR-0949): its panels are then the plots of every two columns, or one over all the scales. */
    readonly profiles: PlacedProfiles | null;
    /** Its Parts within one another, or `null` for a chart that has none (ADR-0950): its one panel is then the whole of them. */
    readonly parts: PlacedParts | null;
    /** Its Flows and the Nodes they run between, or `null` for a chart that has none (ADR-0951): its one panel is then all of them. */
    readonly flows: PlacedFlows | null;
    /** Its Stages, or `null` for a chart that has none (ADR-0952): its one panel is then all of them. */
    readonly stages: PlacedStages | null;
    /** Its Nodes and the Edges between them, or `null` for a chart that has none (ADR-0954): its one panel is then all of them. */
    readonly nodes: PlacedNodes | null;
    /** What its series is on dials, or `null` for a chart read otherwise (ADR-0959): its one panel is then all of them. */
    readonly gauge: PlacedGauge | null;
    /** Its names around a middle and what its series are at them, or `null` for a chart drawn otherwise (ADR-0960): its one panel is then all of them. */
    readonly polar: PlacedPolar | null;
    /** Its names on a map, or `null` for a chart drawn otherwise (ADR-0961): its one panel is then all of it. */
    readonly map: PlacedMap | null;
    /** Its tasks in their rows and what joins them, or `null` for a chart that has none (ADR-0962): its one panel is then all of them, over the axis across. */
    readonly tasks: PlacedTasks | null;
    /** The horizontal axis' ticks, each with its pixel position. */
    readonly xTicks: readonly HorizontalTick[];
    /** The first position shown. */
    readonly xFrom: number;
    /** The last. */
    readonly xTo: number;
    /** The lines said under the chart: the Consumer's Notes, each Segment's method, and what the scene itself must say. */
    readonly notes: readonly string[];
    /** The positions the pointer can be over, each with its pixel position, left to right (ADR-0255). */
    readonly positions: readonly PointerPosition[];
    /** Whether a visible series is an Observation or a Profile: the pointer then finds the nearest mark (ADR-0290, ADR-0949). */
    readonly scatter: boolean;
    /** The Observation series' marks, in drawing order (ADR-0290), or the Profile series', one a line and one a dot of a matrix (ADR-0949). */
    readonly marks: readonly ChartMark[];
    /** The edges drawn, which the pointer finds the nearest of where no mark is within reach (ADR-0321). */
    readonly edgeMarks: readonly ChartEdgeMark[];
    /** The strip above the plots that names what happened, or `null` where the chart shows no Event Mark (ADR-0815). */
    readonly eventStrip: EventStrip | null;
    /** Whether the axis across is logarithmic as drawn (ADR-0290). */
    readonly logarithmicX: boolean;
    /** The colour bars of the visible series that take their colour from a column (ADR-0320). */
    readonly colourKeys: readonly ColourKey[];
    /** The size keys of the visible series that take their size from a column (ADR-0320). */
    readonly sizeKeys: readonly SizeKey[];
    /** The horizontal axis' title as drawn, with what the scene must add to it (ADR-0301, ADR-0302). */
    readonly xTitle: string;
    /** The angle the horizontal axis' labels are written at: the one asked for, or the one at which the names under bars fit (ADR-0750). */
    readonly xAngle: number;
    /** The groups the positions of a labels axis stand in, laid out: the outermost level first (ADR-0755). */
    readonly xGroups: readonly PlacedGroup[];
    /** How far the first and the last position stand inside the plot's edges, in pixels, so the bars there are whole (ADR-0750); 0 where there are none. */
    readonly xInset: number;
}

/** What a scene is laid out with, beside the definition and the metrics. */
export interface SceneOptions {
    /** What the viewer narrowed the chart to; everything by default. */
    readonly view?: ChartView;
    /** How the horizontal axis is ticked and labelled. */
    readonly style?: AxisStyle;
    /** The panels whose left and right axes the Consumer declared independent (ADR-0251). */
    readonly independentScales?: ReadonlySet<string> | readonly string[];
    /** Where each panel's legend sits (ADR-0271); top, at the start, by default. */
    readonly legend?: LegendPlacement;
    /** The words of a Change's key (ADR-0751); `Increase`, `Decrease` and `Total` by default. */
    readonly changeWords?: ChangeWords;
    /** @internal The chart this one is on its way to, laid out: it is drawn on that one's scales and in the same room (ADR-0963). */
    readonly towards?: { readonly definition: ChartDefinition; readonly scene: ChartScene };
}

// What each chart laid out along an axis took beside its plots, for one that is on its way to it.
const rooms = new WeakMap<ChartScene, AxisRoom>();

const englishChangeWords: ChangeWords = Object.freeze({ rise: 'Increase', fall: 'Decrease', total: 'Total' });

/** The height in pixels at which `value` stands on `plot`. */
export function yOf(axis: VerticalAxis, value: number, plot: Box): number {
    const length = axis.lies ? plot.width : plot.height;
    const share = axis.max === axis.min ? 0.5
        : axis.leftOut.length > 0 ? alongOf(axis, value, length) / length
        : axis.logarithmic ? Math.log(value / axis.min) / Math.log(axis.max / axis.min) : (value - axis.min) / (axis.max - axis.min);
    return axis.lies ? plot.x + share * plot.width : plot.y + plot.height - share * plot.height;
}

/** The value that stands at height `y` on `plot`. */
export function valueAt(axis: VerticalAxis, y: number, plot: Box): number {
    const share = axis.lies ? (plot.width === 0 ? 0.5 : (y - plot.x) / plot.width) : plot.height === 0 ? 0.5 : (plot.y + plot.height - y) / plot.height;
    if (axis.leftOut.length > 0) {
        const length = axis.lies ? plot.width : plot.height;
        return valueAlong(axis, share * length, length);
    }
    return axis.logarithmic ? axis.min * (axis.max / axis.min) ** share : axis.min + share * (axis.max - axis.min);
}

/** What a pixel is worth at height `y` on `plot`; beside a break as much as anywhere on its axis (ADR-0945). */
export function pixelWorth(axis: VerticalAxis, y: number, plot: Box): number {
    return axis.leftOut.length > 0 ? worthOf(axis, axis.lies ? plot.width : plot.height) : Math.abs(valueAt(axis, y - 0.5, plot) - valueAt(axis, y + 0.5, plot));
}

/**
 * The values between two heights of `plot`, the lower first: an end inside a break is the value the axis goes on from there (ADR-0945). `null` where both are
 * inside one, and nothing is between them.
 */
export function valuesBetween(axis: VerticalAxis, one: number, other: number, plot: Box): readonly [from: number, to: number] | null {
    const [a, b] = [valueAt(axis, one, plot), valueAt(axis, other, plot)];
    const [low, high] = a < b ? [a, b] : [b, a];
    const [under, over] = [axis.leftOut.find(s => low > s.from && low < s.to), axis.leftOut.find(s => high > s.from && high < s.to)];
    const [from, to] = [under === undefined ? low : under.to, over === undefined ? high : over.from];
    return under !== undefined && under === over ? null : [from, to];
}

/** The position that stands at `x` pixels along a proportional or logarithmic axis: across the chart, or down it where its positions run down. */
export function positionAt(scene: ChartScene, x: number): number {
    const first = scene.panels[0];
    if (first === undefined) {
        return scene.xFrom;
    }
    const { plot } = first;
    const [start, length] = scene.down ? [plot.y, plot.height] : [plot.x, plot.width];
    const width = length - 2 * scene.xInset;
    const along = width <= 0 ? 0.5 : (x - start - scene.xInset) / width;
    const share = scene.rises ? 1 - along : along;
    return scene.logarithmicX ? scene.xFrom * (scene.xTo / scene.xFrom) ** share : scene.xFrom + share * (scene.xTo - scene.xFrom);
}

/** Where `position` stands, in pixels, along the axis {@link positionAt} reads. */
export function pixelAt(scene: ChartScene, position: number): number {
    const { plot } = elementAt(scene.panels, 0);
    const [start, length] = scene.down ? [plot.y, plot.height] : [plot.x, plot.width];
    const { xFrom, xTo } = scene;
    const share = xTo === xFrom ? 0.5 : scene.logarithmicX ? Math.log(position / xFrom) / Math.log(xTo / xFrom) : (position - xFrom) / (xTo - xFrom);
    return start + scene.xInset + (scene.rises ? 1 - share : share) * (length - 2 * scene.xInset);
}

// A volume panel's height against a price panel's.
const volumeShare = 0.35;

// Past what fraction of the axis a lone Amount's bar takes its room, as the gap to neighbours it does not have.
const loneShare = 0.1;

// How far past the last position of a chart a task goes that has no end yet, as a share of what there is (ADR-0962).
const openShare = 0.04;

// The least a bin is wide, in pixels, for a pixel between its bar and the next (ADR-0903).
const leastParted = 4;

// A bar's widest, in lines of text (ADR-0750).
const widestBar = 4;

// The widest a box with an outline or its values is, in lines of text, and the part of a place that is left beside each group of them (ADR-0947).
const [widestShape, besideShapes] = [12, 0.25];

// The most of a down axis' chart its names may take across; one that would take more is cut (ADR-0753).
const widestNames = 0.4;

// And with the groups they stand in (ADR-0755).
const widestGrouped = 0.5;

// How far apart two levels of axis groups stand under the plot, in lines of text: a line, and the name under it (ADR-0755).
const groupLevel = 1.5;

// What a level of groups takes beside a down axis' names besides its name, in lines of text: the space on each side of its line.
const besideGroup = 0.75;

// The space a group's name keeps from the next one's.
const groupGap = 4;

// How many round steps an axis of values takes, about.
const usualSteps = 5;

// A candle's body against the width it stands for.
const bodyShare = 0.7;

type Map1 = (position: number) => number;

/** The axis as the viewer switched it, the visible series, the range shown, and the plot's span in pixels and device pixels. */
export interface Frame {
    readonly axis: ChartAxis;
    readonly visible: readonly ChartSeries[];
    readonly from: number;
    readonly to: number;
    readonly plotLeft: number;
    readonly plotWidth: number;
    readonly devicePixels: number;
    /** What a legend at the chart's side takes of its width. */
    readonly column: { readonly left: number; readonly right: number };
}

interface LaidOut {
    readonly scene: ChartScene;
    /** The width the last values' labels (ADR-0813), and the last tick's (ADR-0816), ask for at the plot's right. */
    readonly end: number;
}

interface PanelSpec {
    readonly name: string;
    readonly volumeOf: ChartSeries | null;
}

interface Merge {
    readonly candles: readonly DrawnCandle[];
    readonly period: CandlePeriod;
}

interface AxisRange {
    readonly lo: number;
    readonly hi: number;
    readonly step: number;
    readonly zero: boolean;
    /** Whether it is of shares (ADR-0901), which has no tick under 0% or over 100%. */
    readonly shares: boolean;
    /** Whether its ticks say lengths, on either side of zero (ADR-0955). */
    readonly lengths: boolean;
    /** What it leaves out (ADR-0945). */
    readonly leftOut?: readonly LeftOut[];
}

/**
 * Lays `definition` out at `metrics`, narrowed by the options' view. `independentScales` lists the panels
 * whose left and right axes the Consumer declared independent (ADR-0251); `legend` says where each panel's
 * legend sits (ADR-0271).
 */
export function buildScene(definition: ChartDefinition, metrics: ChartMetrics, asked: SceneOptions = {}): ChartScene {
    const m = resolveMetrics(metrics);
    // The declared scale is the view's where the page hands none beside it (ADR-0964). A view's `proportional` is the reader's word, which no declaration outranks.
    const options = definition.yScale !== 'logarithmic' || asked.view?.yScale !== undefined ? asked : { ...asked, view: { ...asked.view, yScale: definition.yScale } };
    if (definition.round !== undefined) {
        return roundScene(definition, definition.round, m, options);
    }
    if (definition.heatMap !== undefined) {
        return heatScene(definition, definition.heatMap, m, options);
    }
    if (definition.profiles !== undefined) {
        return profileScene(definition, definition.profiles, m, options);
    }
    if (definition.parts !== undefined) {
        return partScene(definition, definition.parts, m, options);
    }
    if (definition.flows !== undefined) {
        return flowScene(definition, definition.flows, m, options);
    }
    if (definition.gauge !== undefined) {
        return gaugeScene(definition, definition.gauge, m, options);
    }
    if (definition.polar !== undefined) {
        return polarScene(definition, definition.polar, m, options);
    }
    if (definition.map !== undefined) {
        return mapScene(definition, definition.map, m, options);
    }
    if (definition.stages !== undefined) {
        return stageScene(definition, definition.stages, m, options);
    }
    if (definition.nodes !== undefined) {
        return nodeScene(definition, definition.nodes, m, options);
    }
    if (definition.tasks !== undefined) {
        return taskScene(definition, definition.tasks, m, options);
    }
    if (options.towards !== undefined) {
        return layOut(definition, m, options, defined(rooms.get(options.towards.scene), 'the room beside the plots of the chart this one is on its way to')).scene;
    }
    const usual = usualRoom(m);
    const { scene, end } = layOut(definition, m, options, usual);
    // Laid out once more where a label did not fit beside the plot (ADR-0810). A narrower plot changes no tick's
    // label but a sampled series', so the room is not asked for again.
    const widest = (side: (p: PanelScene) => VerticalAxis | null): number => greatest([0, ...scene.panels.flatMap(p => {
        const axis = side(p);
        return axis === null ? [] : axis.ticks.map(t => m.textWidth(t[2]));
    })]) + m.padding;
    // The last values written at the plot's right take their room the same way (ADR-0813), and the last tick's label (ADR-0816).
    const room = { left: Math.max(usual.left, widest(p => p.left)), right: Math.max(usual.right, widest(p => p.right)), end };
    const isWider = room.left > usual.left || room.right > usual.right || room.end > usual.end;
    const laid = isWider ? layOut(definition, m, options, room).scene : scene;
    rooms.set(laid, isWider ? room : usual);
    return laid;
}

function layOut(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions, beside: AxisRoom): LaidOut {
    const { view = {}, style = {}, independentScales = [], legend = {}, changeWords = englishChangeWords } = options;
    const { position: legendPosition = 'top', align: legendAlign = 'start' } = legend;
    const { hidden: hiddenKeys = [] } = view;
    const hidden = new Set<string>(hiddenKeys);
    const independentPanels = new Set<string>(independentScales);
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const framed = frame(definition, m, view, hidden, legendPosition, changeWords, beside);
    const { axis, visible, from, to } = framed;
    const legendKeys = legendKeysOf(definition.series);
    const categories = axis.effectiveScale === 'categories';
    const logX = axis.effectiveScale === 'logarithmic';
    const scatter = visible.some(s => s.kind === 'observation');
    const lh = m.lineHeight;
    const pad = m.padding;
    const notes: string[] = [...definition.notes];
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    const keyOf = (s: ChartSeries): string => defined(legendKeys.get(s.id), `the legend key of '${s.id}'`);

    notes.push(...unmatched(definition, hidden));
    // A scale asked for and not drawn is said by name (ADR-0290).
    const way = axis.down ? 'down' : 'across';
    const bounded = visible.find(s => lowBound(s.xInterval) !== undefined);
    if (view.scale === 'logarithmic' && !logX && axis.values === 'numbers' && bounded !== undefined && !visible.some(reachesZeroAcross)) {
        const low = defined(lowBound(bounded.xInterval), 'the low bound');
        const meaning = defined(bounded.xInterval, 'the horizontal interval').meaning;
        notes.push(`The axis ${way} stays proportional: '${bounded.name}' has a bound of ${writeWithin(low[1], Math.abs(low[1]))} in its ${meaning} at ${writePosition(axis, low[0])}, which a logarithmic axis cannot place.`);
    } else if (view.scale === 'logarithmic' && !logX) {
        notes.push(axis.binWidth === undefined ? notLogarithmic(visible.find(s => reachesZeroAcross(s) || lowBound(s.xInterval) !== undefined), way, axis.values !== 'numbers')
            : `The axis ${way} stays proportional: it is divided into bins, each one width of its own units.`);
    }

    // Every series' panel, hidden ones included, so a panel whose series are all hidden keeps its legend
    // and can show them again.
    const panelNames = [...new Set(definition.series.map(s => s.panel))];
    const whereIn = (name: string): string => (panelNames.length > 1 && name.length > 0 ? `${name}: ` : '');
    const noteIn = (name: string) => (note: string): string => (whereIn(name) === '' ? note : `${whereIn(name)}${note.charAt(0).toLowerCase()}${note.slice(1)}`);
    // Each panel has its own answer to a logarithmic scale, so prices take it over a panel that cannot (ADR-0964).
    const logarithmicPanels = new Set<string>();
    for (const name of panelNames.filter(n => view.yScale !== 'proportional' && (definition.panelScales[n] ?? view.yScale) === 'logarithmic')) {
        const refusal = logarithmicRefusal(visible.filter(s => s.panel === name), visible, axis, from, to, framed.devicePixels) ?? referenceBelowZero(definition.referenceLines.filter(l => l.panel === name), visible, axis.down);
        if (refusal === undefined) {
            logarithmicPanels.add(name);
        } else {
            notes.push(noteIn(name)(refusal));
        }
    }
    // A visible Price Range with a volume column gets a panel of its own below its panel (ADR-0300).
    const specs: PanelSpec[] = [];
    for (const name of panelNames) {
        specs.push({ name, volumeOf: null });
        for (const s of visible.filter(v => v.panel === name && v.kind === 'priceRange' && v.bars.some(b => b.volume !== undefined && b.volume !== null))) {
            specs.push({ name: volumePanelOf(s), volumeOf: s });
        }
    }
    const entryWidth = (item: LegendItem): number => legendItemWidth(item, m);
    const itemsOf = (panel: string): readonly LegendItem[] => legendItems(definition.series, legendKeys, panel, changeWords);
    const rowsWithin = (width: number): readonly (readonly (readonly LegendItem[])[])[] =>
        specs.map(spec => (spec.volumeOf === null && (legendPosition === 'top' || legendPosition === 'bottom')
            ? legendRows(itemsOf(spec.name), entryWidth, width)
            : []));
    const bandOf = (count: number): number => (count === 0 ? 0 : count * lh + pad / 2);

    const slots = categorySlots(definition, axis, from, to);
    const points = new Set(visible.flatMap(s => s.points.map(p => p.x)));
    // Where the positions run down, the plots stand side by side and share their height (ADR-0753).
    const even = sessionsOf(axis, slots, from);
    const sessions = even === undefined ? barsAlong(axis, visible, from, to) : even;
    const lain = !axis.down ? undefined : layDown(framed, slots, points, sessions, style, m, specs.length, beside, width => {
        const bands = greatest([0, ...rowsWithin(width).map(r => bandOf(r.length))]);
        return { above: legendPosition === 'top' ? bands : 0, below: legendPosition === 'bottom' ? bands : 0 };
    });
    // Where the positions' axis starts, and how long it is.
    const plotLeft = lain === undefined ? framed.plotLeft : lain.top;
    const plotWidth = lain === undefined ? framed.plotWidth : lain.height;
    const devicePixels = lain === undefined ? framed.devicePixels : Math.ceil(plotWidth * m.devicePixelRatio);
    // Numbers rise on a down axis, as on every vertical axis of numbers; names and dates read down it (ADR-0753).
    const rises = axis.down && axis.values === 'numbers';

    // The map of the positions' axis: proportional, or categories evenly spaced, centred in their slots.
    const room = barRoom(visible, categories ? slots.places : undefined, logX, axis.binWidth, from, to, plotWidth, lh, m.devicePixelRatio);
    const inset = Math.max(room === undefined ? 0 : room.inset, categories ? 0 : candleInset(visible, from, to, plotWidth));
    const forward = positionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
    const map: Map1 = rises ? x => 2 * plotLeft + plotWidth - forward(x) : forward;

    const positions = positionsOf(visible, from, to, plotWidth, map, categories ? slots.positions : undefined, axis.binWidth === undefined ? undefined : definition.series);
    if (visible.length > 0 && positions.length === 0) {
        notes.push(`No series has a point between ${writePoint(axis, from)} and ${writePoint(axis, to)}.`);
    }

    const sessionAt = atSession(even);
    const tickMap: Map1 = x => map(sessionAt(x));
    const named = axis.values === 'labels';
    const { ticks: xTicks, groups: xGroups, band: ticksBand } = lain === undefined
        ? ticksUnder(axis, style, from, to, points, slots, map, tickMap, sessions, { start: plotLeft, length: plotWidth }, m)
        : ticksBeside(axis, style, from, to, points, slots, sessions, forward, { start: plotLeft, length: plotWidth }, lain, m);

    const rows = rowsWithin(lain === undefined ? plotWidth : lain.width);
    const band = (i: number): number => bandOf(elementAt(rows, i).length);
    const heights = definition.panelHeights;
    const heightOf = (name: string, usual: number): number => (Object.hasOwn(heights, name) ? defined(heights[name], 'a panel\'s height') : usual);
    // The volumes go with their prices, unless their own height is said (ADR-0941).
    const weight = ({ name, volumeOf }: PanelSpec): number => heightOf(name, volumeOf === null ? 1 : volumeShare * heightOf(volumeOf.panel, 1));

    // What happened, named above the first plot (ADR-0815): each mark at its position, or at the next session of an axis that has none there.
    const visibleIds = new Set(visible.map(s => s.id));
    const beyond: number[] = [];
    // One about a bar stands over the bar itself, which in a group is beside its position.
    const barLayouts = new Map(room === undefined ? [] : [...new Set(visible.filter(standsBeside).map(s => s.panel))].map(panel =>
        [panel, barLayout(visible.filter(s => s.panel === panel), room, plotLeft, m.devicePixelRatio, axis)] as const));
    const overBar = (mark: EventMark, at: number): number => {
        const of = visible.find(s => s.id === mark.series);
        const laid = of === undefined || !standsBeside(of) ? undefined : barLayouts.get(of.panel);
        return of === undefined || laid?.fits !== true || heightAt(of, axis, [], sessionAt(at)) === undefined ? 0 : laid.offset(of.id);
    };
    const shownEvents = (visible.length === 0 ? [] : definition.eventMarks).flatMap((mark, event): ShownEvent[] => {
        // One about a series is hidden with it.
        if (mark.series !== undefined && !visibleIds.has(mark.series)) {
            return [];
        }
        const at = standsAt(axis, mark.at);
        const x = at >= from && at <= to ? tickMap(at) : NaN;
        if (!Number.isFinite(x)) {
            beyond.push(event);
            return [];
        }
        return [{ event, x: x + overBar(mark, at) }];
    }).toSorted((a, b) => (a.x === b.x ? a.event - b.event : a.x - b.x));
    const events = layEvents(shownEvents, definition.eventMarks, { x: plotLeft, width: plotWidth }, lh, m.textWidth, m.height);
    const stripRoom = stripHeight(events.rows, lh);

    const bands = specs.reduce((sum, _, i) => sum + band(i), stripRoom);
    const unit = specs.length === 0 ? 0
        : Math.max(1, (m.height - 2 * pad - ticksBand - bands - m.panelGap * (specs.length - 1)) / specs.reduce((sum, spec) => sum + weight(spec), 0));

    // Candles merged into the market's own periods where the plot is too narrow for each (ADR-0302).
    const merged = new Map<string, Merge>();
    for (const s of visible.filter(v => v.kind === 'priceRange')) {
        const { candles, period, unfit } = s.inBoxes === undefined ? mergeCandles(s, from, to, devicePixels) : runsIn(s, s.inBoxes, slots, devicePixels);
        merged.set(s.id, { candles, period });
        if (unfit !== undefined) {
            notes.push(unfit);
        } else if (period !== 'row') {
            notes.push(`${s.name}: ${periodName(period).toLowerCase()} candles, merged from rows${s.mergeTo === undefined ? ' to fit' : ''}.`);
        }
    }
    const mergedOf = (s: ChartSeries): Merge => defined(merged.get(s.id), `the candles of '${s.id}'`);
    // An interval's meaning, in the legend and here (ADR-0303).
    for (const s of visible) {
        if (s.interval !== undefined) {
            notes.push(`${s.name}: the ${s.xInterval === undefined ? '' : 'vertical '}interval is ${s.interval.meaning}.`);
        }
    }
    for (const s of visible) {
        if (s.xInterval !== undefined) {
            notes.push(`${s.name}: the horizontal interval is ${s.xInterval.meaning}.`);
        }
    }
    const rowWidth = rowWidthOf(visible, map, from, to, plotWidth);
    // A run of boxes is as wide as its places, and a candle 70% of its row (ADR-0943).
    const acrossOf = (s: ChartSeries): Across => (s.inBoxes === undefined ? c => extent(c, map, rowWidth) : ({ from: x }) => [map(x), slots.widthOf(x) * plotWidth / Math.max(1, slots.places) / 2]);
    const inBoxes = definition.series.find(s => s.inBoxes !== undefined)?.inBoxes;
    if (axis.packed && inBoxes !== undefined) {
        notes.push(inBoxes.as === 'bricks' ? `Each place along the axis is a brick, and a ${axis.clock === 'day' ? 'day' : 'time'} that made none has no place.`
            : `Each place along the axis is a column, dated by when it began: the spacing is turns, not calendar time.`);
    } else if (axis.packed) {
        notes.push(`Dates are packed: the ${axis.clock === 'day' ? 'days' : 'hours and days'} nobody traded are left out, so the spacing is sessions, not calendar time.`);
    }
    const allNames = xTicks.ticks.length + xGroups.length;
    const unwritten = allNames - xTicks.labelled - xGroups.filter(group => group.label !== null).length;
    if (named && unwritten > 0) {
        notes.push(`${grouped(unwritten)} of ${grouped(allNames)} names do not fit ${lain === undefined ? 'under' : 'beside'} the plot; the tooltip says each.`);
    }

    const forecastStyleOf = (s: ChartSeries): number => (s.forecasts.length === 0 ? 0 : forecastLineStyle(s, definition.series, lookOf));
    const panels: PanelScene[] = [];
    const marks: ChartMark[] = [];
    const edgeMarks: ChartEdgeMark[] = [];
    const labelCounts: LabelCount[] = [];
    const outside: string[] = [];
    const unnamed: string[] = [];
    // What the Reference Lines the chart shows say of how they were made (ADR-0814).
    const stated: ReferenceLine[] = [];
    const onPositions = visible.length === 0 ? [] : definition.referenceLines.filter(l => l.axis === 'positions').flatMap((line): PositionLine[] => {
        const says = sayPosition(line, definition.axis);
        stated.push(line);
        const reach = positionReach(line, axis, from, to, map, categories ? slots : undefined, plotWidth);
        if (reach === undefined) {
            outside.push(says);
            return [];
        }
        return [{ line, says, ...reach }];
    });
    const panelOf = (s: ChartSeries): number => specs.findIndex(spec => spec.volumeOf === null && spec.name === s.panel);
    const { stems, afloat } = askedStems(events.marks, definition,
        at => sessionAt(standsAt(axis, at)), (s, at) => (isStackedLevel(s) ? standingAt(defined(stackOf(visible, s, definition.series), `the stack of '${s.id}'`), s.id, at)?.end : heightAt(s, axis, s.kind === 'priceRange' ? mergedOf(s).candles : [], at)));
    let eventStrip: EventStrip | null = null;
    const labelled = new Set<ReferenceLine>();
    const atRight = rightRoom(visible, beside);
    // The panel of that name in the chart this one is on its way to, whose scales it takes.
    const scaledAs = (name: string): PanelScene | undefined => options.towards?.scene.panels.find(p => p.name === name);
    let end = 0;
    let y = pad;
    for (let pi = 0; pi < specs.length; pi++) {
        const spec = elementAt(specs, pi);
        const { name, volumeOf } = spec;
        const panelHeight = weight(spec) * unit;
        const last = pi === specs.length - 1;
        let plotY: number;
        let legendY: number;
        const strip = pi === 0 ? stripRoom : 0;
        if (lain !== undefined) {
            plotY = lain.top;
            legendY = legendPosition === 'top' ? pad : lain.top + lain.height + lh * 1.5;
        } else if (legendPosition === 'top') {
            legendY = y;
            plotY = y + band(pi) + strip;
            y = plotY + panelHeight;
        } else {
            plotY = y + strip;
            legendY = plotY + panelHeight + (last ? ticksBand : pad / 2);
            y = plotY + panelHeight + band(pi);
        }
        y += m.panelGap;

        const plot: Box = Object.freeze(lain === undefined ? { x: plotLeft, y: plotY, width: plotWidth, height: panelHeight }
            : { x: lain.left + pi * (lain.width + lain.gap), y: plotY, width: lain.width, height: lain.height });
        if (pi === 0 && events.rows > 0) {
            eventStrip = placeStrip(events, definition.eventMarks, plot, plotY, lh);
        }
        const dots = pi === 0 && eventStrip !== null ? eventStrip.marks : [];
        // What the Event Marks draw in this panel (ADR-0815): a line to its foot, or to the point of the series one is about, and none past that panel.
        const happenedIn = (left: VerticalAxis | null, right: VerticalAxis | null, pieces: readonly SeriesPiece[]): Pick<PanelScene, 'eventStems' | 'eventRings' | 'eventFrames'> => {
            const eventStems: EventStem[] = [];
            const eventRings: EventRing[] = [];
            const eventFrames: EventFrame[] = [];
            for (const { x, tone, of, named: written } of stems) {
                const target = of === null ? specs.length : panelOf(of.series);
                const own = of === null || pi !== target ? null : of.series.axis === 'right' ? right : left;
                const barred = of !== null && standsBeside(of.series);
                const bar = barred ? barAt(pieces.find(p => p.id === of.series.id), of.at, lh) : undefined;
                const point = !barred && of !== null && own !== null && onAxis(own, of.height) ? yOf(own, of.height, plot) : null;
                // Where the line from the strip ends: at the ring or the frame, and not in it.
                let foot: number | null = null;
                if (point !== null) {
                    eventRings.push(Object.freeze({ x, y: point, tone }));
                    foot = point - ringRadius(lh);
                }
                if (bar !== undefined) {
                    const top = Math.min(bar.baseY, bar.endY) - frameGap;
                    const box = { x: bar.x - bar.halfWidth - frameGap, y: top, width: 2 * (bar.halfWidth + frameGap), height: Math.abs(bar.endY - bar.baseY) + 2 * frameGap };
                    eventFrames.push(Object.freeze({ box: Object.freeze(box), tone }));
                    foot = top;
                }
                if (written && pi <= target) {
                    const dot = dots.find(d => d.x === x);
                    eventStems.push(Object.freeze({ x, y1: dot === undefined ? plotY : dot.y, y2: foot === null ? plotY + panelHeight : Math.max(plotY, foot), tone }));
                }
            }
            return { eventStems: Object.freeze(eventStems), eventRings: Object.freeze(eventRings), eventFrames: Object.freeze(eventFrames) };
        };
        if (volumeOf !== null) {
            const across = onPositions.filter(u => u.line.panel === undefined).map(u => positionPiece(u, plot, false, axis.down));
            panels.push(volumePanel(name, volumeOf, lookOf(volumeOf), mergedOf(volumeOf).candles, acrossOf(volumeOf), plot, lh, across, happenedIn(null, null, []).eventStems, scaledAs(name)?.left));
            continue;
        }
        const members = visible.filter(s => s.panel === name);
        const stacks = stacksOf(members, definition.series);
        const standing = new Map(stacks.filter(stack => stack.kind === 'level').map(stack => [stack.name, standingLevels(stack, from, to)] as const));
        const standingOf = (s: ChartSeries): StandingLevel | undefined => (isStackedLevel(s) && s.stack !== undefined ? standing.get(s.stack)?.series.get(s.id) : undefined);
        const bars = barsOf(members, stacks);
        const drawings = new Map(members.map(s => [s.id, s.kind === 'priceRange'
            ? seriesDrawing([], [], { candles: mergedOf(s).candles })
            : s.kind === 'amount' ? seriesDrawing([], [], { bars: defined(bars.get(s.id), `the bars of '${s.id}'`) })
            : s.kind === 'change' ? seriesDrawing([], [], { bars: walkBars(s) })
            : s.kind === 'distribution' ? seriesDrawing([], [], { boxes: boxesOf(s) })
            : s.kind === 'span' ? seriesDrawing([], [], { spans: spansOf(s) })
            : isStackedLevel(s) ? standingDrawing(defined(standingOf(s), `the areas of '${s.id}'`))
            : drawSeries(s, axis, { from, to, pixels: devicePixels, quotes: quotesOf(s, visible) })] as const));
        const drawingOf = (s: ChartSeries): SeriesDrawing => defined(drawings.get(s.id), `the drawing of '${s.id}'`);
        // Whether the last values have no room of their own at the plot's right, and so stand in the plot.
        const inside = axis.down || members.some(s => s.axis === 'right') || (categories && !axis.packed);
        const partOfStack = (s: ChartSeries): boolean => stacks.some(stack => stack.members.length > 1 && stack.members.includes(s));
        const labelsOf = (s: ChartSeries, shown: (height: number) => boolean): LabelledPoint[] => labelledPoints(s, definition.axis,
            { candles: s.kind === 'priceRange' ? mergedOf(s).candles : [], bars: drawingOf(s).bars, stacked: partOfStack(s), standing: standingOf(s), inside,
                wholes: stacks.find(stack => stack.name === s.stack)?.shares?.wholes }, from, to, shown);
        const totalLabelsOf = (stack: Stack, shown: (height: number) => boolean): LabelledPoint[] => (definition.stackLabels === undefined ? []
            : labelledTotals(stack, definition.stackLabels, definition.axis, s => { const stands = standingOf(s); return stands === undefined ? drawingOf(s).bars : stands.points; }, inside, from, to, shown));
        // What a label takes past its point along the values' axis: its line, or where the bars lie its width.
        const headroom = (side: AxisSide): LabelHeadroom[] => {
            const roomFor = (reach: number) => ({ side: towards, height, text, atBar }: LabelledPoint): LabelHeadroom[] => (atBar === 'middle' ? []
                : [{ side: towards, height, room: reach + (axis.down ? m.textWidth(text) + (atBar === null ? lh / 4 : 0) : labelHeight(lh)) }]);
            return [
                ...members.filter(s => s.axis === side).flatMap(s => labelsOf(s, () => true).flatMap(roomFor(labelReach(s, lh)))),
                ...stacks.filter(stack => elementAt(stack.members, 0).axis === side).flatMap(stack => totalLabelsOf(stack, () => true).flatMap(roomFor(lh / 5))),
            ];
        };
        const axes = (count: number): VerticalAxes => verticalAxes(members, drawingOf, from, to, plot, independentPanels.has(name), logarithmicPanels.has(name), view.yFrom, view.yTo,
            axis.down, axis.binWidth !== undefined, count, side => sharedCode(definition.series, name, side), headroom,
            side => definition.referenceLines.filter(l => l.axis === side && l.panel === name && l.reach !== false).flatMap(valuesOf),
            { asked: side => definition.axisBreaks.filter(b => b.axis === side && b.panel === name), gap: lh * 1.25 });
        const held = scaledAs(name);
        const { left, right, independent, unbroken } = held !== undefined ? { left: held.left, right: held.right, independent: false, unbroken: [] }
            : lain === undefined ? withSteps(axes, a => [a.left, a.right], lh) : lyingAxes(axes, m.textWidth, lh);
        if (independent) {
            const apart = axis.down ? 'places' : 'heights';
            notes.push(panelNames.length > 1 && name.length > 0
                ? `${name}: the left and right axes put zero at different ${apart}.`
                : `The left and right axes put zero at different ${apart}.`);
        }
        notes.push(...breakNotes([left, right], unbroken, axis.down).map(noteIn(name)));
        const laid = barLayouts.get(name);
        const totals: PlacedTotal[] = [];
        if (laid !== undefined) {
            notes.push(...[...stackNotes(members, stacks, laid, from, to), ...targetNotes(members, from, to, placeFits(laid), laid.down), ...boxNotes(members, laid, from, to), ...members.filter(s => s.kind === 'change').flatMap(s => changeNotes(s, axis, axisFor(s, left, right), from, to))]
                .map(note => `${whereIn(name)}${note}`));
            totals.push(...totalsOf(stacks, laid, left, right, map, plot, from, to));
        }
        const totalLines: (readonly DrawnPoint[])[] = [];
        for (const stack of stacks.filter(k => k.kind === 'level')) {
            notes.push(...areaNotes(stack, from, to).map(note => `${whereIn(name)}${note}`));
            totalLines.push(...totalLinesOf(stack, defined(standing.get(stack.name), `the stack '${stack.name}'`), axisFor(elementAt(stack.members, 0), left, right), map, plot, from, to,
                m.devicePixelRatio));
        }
        const pieces = members.map(s => (s.kind === 'distribution' && laid !== undefined ? boxPiece(s, lookOf(s), drawingOf(s), axisFor(s, left, right), map, plot, from, to, laid, lh, densestShared(members, s.axis))
            : s.kind === 'span' && laid !== undefined ? spanPiece(s, lookOf(s), drawingOf(s), axisFor(s, left, right), map, plot, from, to, laid)
            : isBars(s) && laid !== undefined ? barPiece(s, lookOf(s), drawingOf(s), axisFor(s, left, right), map, plot, from, to, laid,
            s.kind === 'amount' && widthOfBars(s, laid) < narrowestOutlined ? 0 : forecastStyleOf(s))
            : isStackedLevel(s) && s.stack !== undefined ? areaPiece(s, lookOf(s), marked(s, visible), defined(standing.get(s.stack), `the stack '${s.stack}'`),
                axisFor(s, left, right), map, plot, from, to, m.devicePixelRatio, devicePixels, forecastStyleOf(s))
            : piece(s, lookOf(s), marked(s, visible), drawingOf(s),
            axisFor(s, left, right), map, plot, from, to, m.devicePixelRatio, devicePixels, acrossOf(s),
            maxRadius(lh), s.kind === 'priceRange' ? mergedOf(s).period : 'row', forecastStyleOf(s))));
        for (const { name: of, boxes } of pieces) {
            const crowded = boxes.filter(b => b.crowded).length;
            if (crowded > 0) {
                notes.push(`${whereIn(name)}${of}: the dots of ${crowded === 1 ? '1 box' : `${grouped(crowded)} boxes`} lie over one another, for want of room.`);
            }
        }
        const { eventStems, eventRings, eventFrames } = happenedIn(left, right, pieces);
        // A label stands clear of the ring around its own point (ADR-0815).
        const ringed = (px: number, py: number): number => (eventRings.some(r => Math.abs(r.x - px) < 0.5 && Math.abs(r.y - py) < 0.5) ? ringRadius(lh) : 0);
        // And past the end of a bar, of the frame around it.
        const aroundBar = (px: number, py: number): number => (eventFrames.some(({ box: b }) => px > b.x && px < b.x + b.width
            && (Math.abs(b.y + frameGap - py) < 0.5 || Math.abs(b.y + b.height - frameGap - py) < 0.5)) ? frameGap : 0);
        // A label at a pixel along the positions and one along the values, which change places on a down axis, and its sides with them (ADR-0817).
        const toPlace = (label: LabelledPoint, along: number, height: number, reach: number, across: number, bar: Rect | null): LabelToPlace => (axis.down
            ? { label, side: turned[label.side], x: height, y: along, reach: across, across: reach, bar }
            : { label, side: label.side, x: along, y: height, reach, across, bar });
        const boxed = (x: number, halfWidth: number, y0: number, y1: number): Rect => (axis.down
            ? { left: Math.min(y0, y1), top: x - halfWidth, right: Math.max(y0, y1), bottom: x + halfWidth }
            : { left: x - halfWidth, top: Math.min(y0, y1), right: x + halfWidth, bottom: Math.max(y0, y1) });
        const labelsOfSeries = (s: ChartSeries): AskedLabels => {
            const own = axisFor(s, left, right);
            const { bars: placedBars, areas } = defined(pieces.find(p => p.id === s.id), `the drawing of '${s.id}'`);
            const runs = runsOf(areas);
            const inPixels = (label: LabelledPoint): LabelToPlace[] => {
                const height = yOf(own, label.height, plot);
                if (label.atBar === 'middle' && isStackedLevel(s)) {
                    const box = insideArea(areas, runs, map(label.from), axis.down ? labelHeight(lh) : m.textWidth(label.text) + lh / 3, axis.down ? [plot.y, plot.y + plot.height] : [plot.x, plot.x + plot.width]);
                    return [toPlace(label, box.x, height, 0, 0, boxed(box.x, box.halfWidth, box.from, box.to))];
                }
                if (label.atBar !== null) {
                    // A bar with no device pixel of its own is drawn with others in one column (ADR-0750), which is not its height.
                    const b = placedBars.find(bar => bar.from <= label.from && label.from <= bar.to);
                    return b === undefined ? [] : [toPlace(label, b.x, height, lh / 5 + aroundBar(b.x, height), lh / 5, boxed(b.x, b.halfWidth, b.baseY, b.rows === 1 ? b.endY : height))];
                }
                const [x, across] = s.kind === 'priceRange' ? acrossOf(s)(label)
                    : [(map(label.from) + map(label.to)) / 2, (map(label.to) - map(label.from)) / 2 + labelReach(s, lh)];
                const ring = ringed(x, height);
                return [toPlace(label, x, height, Math.max(labelReach(s, lh), ring), Math.max(across, ring), null)];
            };
            return { name: s.name, series: s, labels: labelsOf(s, v => onAxis(own, v)).flatMap(inPixels) };
        };
        // What a Stack comes to stands past its end, over all of its bars (ADR-0817); its totals have their place before its parts.
        const labelsOfTotals = (stack: Stack): AskedLabels => {
            const first = elementAt(stack.members, 0);
            const own = axisFor(first, left, right);
            const inPixels = (label: LabelledPoint): LabelToPlace[] => {
                if (stack.kind === 'level') {
                    const [x, height] = [map(label.from), yOf(own, label.height, plot)];
                    const ring = Math.max(lh / 5, ringed(x, height));
                    return [toPlace(label, x, height, ring, ring, null)];
                }
                if (laid?.fits !== true) {
                    return [];
                }
                const [x, height] = [map(label.from) + laid.offset(first.id), yOf(own, label.height, plot)];
                return [toPlace(label, x, height, lh / 5 + aroundBar(x, height), lh / 5, boxed(x, laid.width / 2, yOf(own, 0, plot), height))];
            };
            return { name: stack.name, series: null, labels: totalLabelsOf(stack, v => onAxis(own, v)).flatMap(inPixels) };
        };
        const toLabel = [...stacks.map(labelsOfTotals).filter(a => a.labels.length > 0), ...members.filter(s => s.pointLabels !== undefined).map(labelsOfSeries)];
        const showsZero = (side: VerticalAxis): boolean => side.min <= 0 && side.max >= 0 && !isLeftOut(side, 0);
        const zero = left !== null && showsZero(left) ? yOf(left, 0, plot) : right !== null && showsZero(right) ? yOf(right, 0, plot) : null;
        const references = definition.referenceLines.filter(l => l.panel === name).flatMap((line): ReferencePiece[] => {
            const own = line.axis === 'positions' ? null : line.axis === 'right' ? right : left;
            if (own === null) {
                return [];
            }
            stated.push(line);
            const through = valuePiece(line, own, plot);
            if (through.lines.length === 0 && through.band === null) {
                outside.push(through.says);
                return [];
            }
            return [through];
        });
        for (const u of onPositions.filter(o => o.line.panel === undefined || o.line.panel === name)) {
            references.push(positionPiece(u, plot, !labelled.has(u.line), axis.down));
            labelled.add(u.line);
        }
        const drawn = toLabel.length === 0 && references.length === 0 ? [] : pieces;
        const columns = drawnColumns(drawn, plot, zero, axis.down);
        for (const { x1, y1, x2, y2 } of references.flatMap(r => r.lines)) {
            columns.line([{ x: x1, y: y1 }, { x: x2, y: y2 }]);
        }
        const upright = axis.down ? totalLines.map(l => l.map(({ x, y: height }) => ({ x: height, y: x }))) : totalLines;
        for (const l of upright) {
            columns.line(l);
        }
        for (const { x, y2 } of eventStems) {
            columns.line([{ x, y: plot.y }, { x, y: y2 }]);
        }
        const covered = markColumns(drawn, plot, lh, axis.down);
        // A value written on the line of the total would be read as the total.
        for (const l of upright) {
            covered.line(l);
        }
        for (const { x, y: centre } of eventRings) {
            const r = ringRadius(lh);
            covered.box(x - r, centre - r, x + r, centre + r);
        }
        // A frame's own lines, and not the bar inside them.
        for (const { box: { x, y: top, width, height } } of eventFrames) {
            for (const edge of [x, x + width]) {
                covered.box(edge - 1, top, edge + 1, top + height);
            }
            for (const edge of [top, top + height]) {
                covered.box(x, edge - 1, x + width, edge + 1);
            }
        }
        // Where a Stack's total stands among its parts, and a bar's target, the line across it with its halo.
        const across = boxOn(covered, axis.down);
        for (const t of [...totals, ...drawn.flatMap(p => p.targets)]) {
            across(t.x - t.halfWidth, t.y - 2.5, t.x + t.halfWidth, t.y + 2.5);
        }
        // A point whose series draws no marker is kept clear as one that has it.
        for (const l of toLabel.flatMap(a => a.labels).filter(own => own.bar === null)) {
            const reach = axis.down ? l.across : l.reach;
            covered.box(l.x - reach, l.y - reach, l.x + reach, l.y + reach);
        }
        let referenceLines: readonly PlacedReferenceLine[] = [];
        const placed = placeLabels(toLabel, {
            plot, drawn: columns, marks: covered, bars: barColumns(drawn, plot, axis.down), end: right === null ? atRight : 0,
            beside: inside, lineHeight: lh, textWidth: m.textWidth,
            between: taken => {
                const found = placeReferences(references, { plot, drawn: columns, marks: covered, taken, lineHeight: lh, textWidth: m.textWidth });
                referenceLines = found.placed;
                unnamed.push(...found.left);
                return found.boxes;
            },
        } satisfies LabelRoom);
        labelCounts.push(...placed.counts);
        end = Math.max(end, placed.end);
        if (scatter) {
            for (const p of pieces.filter(q => q.kind === 'observation')) {
                for (const mk of p.markers) {
                    marks.push(Object.freeze({ seriesId: p.id, panel: pi, x: mk.x, y: mk.y, point: mk.point, count: mk.count }));
                }
            }
        }
        for (const p of pieces) {
            for (const e of p.edges) {
                edgeMarks.push(Object.freeze({ seriesId: p.id, panel: pi, edge: e }));
            }
        }
        // At the chart's side the legends of plots side by side are one column.
        const above = lain === undefined ? 0 : specs.slice(0, pi).reduce((sum, p) => sum + itemsOf(p.name).length, 0);
        const column = lain === undefined ? undefined : { above, all: specs.reduce((sum, p) => sum + itemsOf(p.name).length, 0) };
        const places = placeLegend(itemsOf(name), elementAt(rows, pi), legendPosition, legendAlign, m, plot, legendY, entryWidth, column);
        const entries: LegendEntry[] = [];
        const changeKey: ChangeKeyEntry[] = [];
        for (const { item, box } of places) {
            if (item.role === undefined) {
                const { series: s } = item;
                const sharing = definition.series.filter(o => keyOf(o) === keyOf(s));
                const allHidden = sharing.every(o => !visibleIds.has(o.id));
                entries.push(Object.freeze({ id: keyOf(s), name: item.name, look: lookOf(s), kind: s.kind, stacked: isStackedLevel(s), paired: s.ends !== undefined, byColour: false, unjoined: sharing.every(o => o.kind === 'observation'), unmarked: sharing.every(o => isUnmarked(o, definition)), hidden: allHidden, box }));
            } else {
                changeKey.push(Object.freeze({ role: item.role, name: item.name, look: item.series === undefined ? null : lookOf(item.series), box }));
            }
        }
        panels.push(Object.freeze({
            name, plot, left, right, zeroY: zero, series: Object.freeze(pieces), legend: Object.freeze(entries), changeKey: Object.freeze(changeKey), volumeOf: null, totals: Object.freeze(totals), totalLines: Object.freeze(totalLines), labels: placed.labels, referenceLines: Object.freeze(referenceLines),
            eventStems, eventRings, eventFrames,
        }));
    }

    for (const s of visible) {
        for (const g of s.segments) {
            notes.push(`${s.name}: ${positionSaid(axis, style, g.from)}–${positionSaid(axis, style, g.to)} ${g.method}${g.extrapolated === true ? ' (extrapolated)' : ''}`);
        }
    }
    const drawnForecasts = new Map(panels.flatMap(p => p.series).filter(p => !isBars(p) || p.bars.length > 0).map(p => [p.id, p.forecastLineStyle] as const));
    notes.push(...forecastNotes(visible, s => drawnForecasts.get(s.id), x => positionSaid(axis, style, x), false));
    for (const s of visible) {
        notes.push(...pointScaleNotes(s));
    }
    if (inBoxes?.as === 'columns' && panels.some(p => p.series.some(s => s.bricks.some(b => b.shape === 'bar')))) {
        notes.push('An X or an O would be smaller than five pixels, so a column stands as a bar: hollow for X, filled for O.');
    }
    notes.push(...referenceNotes(outside, unnamed, stated), ...eventNotes(definition.eventMarks, definition.axis, beyond, afloat, events.unnamed), ...labelNotes(labelCounts, visible.filter(s => s.kind === 'amountPerPeriod')));
    const plots = panels.filter(p => p.volumeOf === null);
    const firstPlot = plots[0];
    const lastPlot = plots[plots.length - 1];
    const [colourKeys, sizeKeys] = firstPlot === undefined || lastPlot === undefined ? [[], []] : pointKeys(visible,
        plotLeft + plotWidth + atRight + keyGap(m),
        firstPlot.plot.y, lastPlot.plot.y + lastPlot.plot.height - firstPlot.plot.y, m);
    if (coloursRepeat) {
        notes.push(repeating);
    }

    const scene: ChartScene = Object.freeze({
        down: axis.down,
        rises,
        panels: Object.freeze(panels),
        round: null,
        circles: Object.freeze([]),
        heatMap: null,
        profiles: null,
        parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        xTicks: Object.freeze(xTicks.ticks
            .map(t => Object.freeze([t.position, tickMap(t.position), t.label] as const))
            .filter(t => Number.isFinite(t[1]))),
        xFrom: from,
        xTo: to,
        notes: Object.freeze(notes),
        positions: Object.freeze(positions),
        scatter,
        marks: Object.freeze(marks),
        edgeMarks: Object.freeze(edgeMarks),
        eventStrip,
        logarithmicX: logX,
        colourKeys: Object.freeze(colourKeys),
        sizeKeys: Object.freeze(sizeKeys),
        xTitle: titleOf(axis, inBoxes, [...merged].map(([id, mg]) => [mg.period, defined(visible.find(s => s.id === id), id).mergeTo !== undefined] as const)),
        xAngle: xTicks.angle, xGroups,
        xInset: inset,
    });
    return { scene, end: Math.max(end, lain !== undefined || named ? 0 : lastTicksRoom(scene.xTicks, scene.xAngle, { start: plotLeft, length: plotWidth }, atRight, m)) };
}

const repeating = 'Colours repeat: there are more series than colours. The legend and the tooltip name each series.';

// What no longer matches is said, not ignored (ADR-0272).
const unmatched = (definition: ChartDefinition, hidden: ReadonlySet<string>): string[] =>
    [...hidden].filter(k => definition.series.every(s => s.id !== k)).toSorted(ordinal).map(key => `"${key}" is hidden, but no series has that key.`);

// A Stack of shares drawn round (ADR-0902): its legend, and a circle at each name of the axis in what is left of the chart.
function roundScene(definition: ChartDefinition, shape: RoundShape, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {}, legend: { position = 'top', align = 'start' } = {} } = options;
    const { hidden: hiddenKeys = [] } = view;
    const hidden = new Set<string>(hiddenKeys);
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    const { axis, visible, from, to, plotLeft, plotWidth } = frame(definition, m, view, hidden, position, englishChangeWords, { left: 0, right: 0, end: 0 });
    const lh = m.lineHeight;
    const pad = m.padding;
    const keys = legendKeysOf(definition.series);
    const panel = definition.series[0]?.panel;
    const items = panel === undefined ? [] : legendItems(definition.series, keys, panel, englishChangeWords);
    const width = (item: LegendItem): number => legendItemWidth(item, m);
    const rows = position === 'top' || position === 'bottom' ? legendRows(items, width, plotWidth) : [];
    const band = rows.length === 0 ? 0 : rows.length * lh + pad / 2;
    const plot: Box = Object.freeze({ x: plotLeft, y: pad + (position === 'top' ? band : 0), width: plotWidth, height: Math.max(1, m.height - 2 * pad - band) });
    const notes: string[] = [...definition.notes, ...unmatched(definition, hidden)];
    if (view.yScale === 'logarithmic') {
        notes.push(`A ${shape} has no axis to be logarithmic.`);
    }

    const shown = categorySlots(definition, axis, from, to).positions;
    const [stack] = stacksOf(visible, definition.series);
    const [all] = stacksOf(definition.series, definition.series);
    const bars = barsOf(visible.filter(s => s.kind === 'amount'), stack === undefined ? [] : [stack]);
    const standing = stack?.kind === 'level' ? standingLevels(stack) : undefined;
    const drawnOf = (s: ChartSeries): readonly DrawnBar[] => (s.kind === 'amount' ? defined(bars.get(s.id), `the bars of '${s.id}'`) : []);
    const standingOf = (s: ChartSeries): StandingLevel | undefined => standing?.series.get(s.id);
    const said = new Map(visible.map(s => [s.id, new Map(labelledPoints(s, definition.axis,
        { candles: [], bars: drawnOf(s), stacked: true, standing: standingOf(s), inside: true, wholes: stack?.shares?.wholes }, from, to, () => true).map(l => [l.from, l.text] as const))] as const));
    const totals = new Map(stack === undefined || definition.stackLabels === undefined ? []
        : labelledTotals(stack, definition.stackLabels, definition.axis, s => { const stands = standingOf(s); return stands === undefined ? drawnOf(s) : stands.points; }, true, from, to, () => true)
            .map(l => [l.from, l.text] as const));
    const ids = new Set(visible.map(s => s.id));
    const asked = all === undefined ? [] : shown.map((x): AskedCircle => {
        const slices = slicesAt(all, x, ids);
        const total = totals.get(x);
        return {
            position: x, name: writePosition(definition.axis, x), whole: slices !== undefined, total: total === undefined ? null : total,
            slices: slices === undefined ? [] : slices.map(({ series: s, point, from: start, to: end }) => {
                const label = said.get(s.id)?.get(x);
                return { seriesId: s.id, look: lookOf(s), from: start, to: end, forecast: forecastAt(s, x) !== undefined, point, label: label === undefined ? null : label };
            }),
        };
    });
    const { circles: placed, labels, counts, thin: slivers, unnamed } = placeCircles(all === undefined ? '' : all.name, asked, shape, plot, lh, m.textWidth);
    // On its way to another chart its slices are in that one's circles, whose size its own labels do not say.
    const circles = options.towards === undefined ? placed : options.towards.scene.circles.map((c, i) => Object.freeze({ ...c, slices: elementAt(asked, i).slices }));
    if (all !== undefined && stack !== undefined) {
        notes.push(...shareNotes(stack, defined(all.shares, 'the shares of a round chart'), from, to));
        if (slivers > 0) {
            notes.push(`${all.name}: ${slivers === 1 ? '1 slice is' : `${grouped(slivers)} slices are`} too thin to see.`);
        }
    }
    if (circles.length < asked.length) {
        notes.push(asked.length === 1 ? 'The circle does not fit; widen the chart or make it taller.' : `The ${grouped(asked.length)} circles do not fit; narrow the range or widen the chart.`);
    }
    if (unnamed > 0) {
        notes.push(`${grouped(unnamed)} of ${grouped(asked.length)} names do not fit over the circles; the tooltip says each.`);
    }
    const styleOf = (s: ChartSeries): number => (s.forecasts.length === 0 ? 0 : forecastLineStyle(s, definition.series, lookOf));
    notes.push(...(circles.length === 0 ? [] : forecastNotes(visible, styleOf, x => writePosition(axis, x), true)),
        ...labelNotes(visible.flatMap(s => { const own = counts.get(s.id); return own === undefined ? [] : [{ name: s.name, series: s, asked: own.asked, left: own.left, none: false }]; }), []));
    if (coloursRepeat) {
        notes.push(repeating);
    }
    // A slice is filled as a bar is, whichever kind its series is of, and so is its key.
    const legend = placeLegend(items, rows, position, align, m, plot, position === 'top' ? pad : plot.y + plot.height + pad / 2, width).flatMap(entryAs('amount', definition, keys, lookOf, ids));
    return Object.freeze({
        down: false, rises: false, round: shape, circles, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze(panel === undefined ? [] : [Object.freeze({
            name: panel, plot, left: null, right: null, zeroY: null, legend: Object.freeze(legend), labels, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, { forecastLineStyle: styleOf(s) }))),
            changeKey: Object.freeze([]), totals: Object.freeze([]), totalLines: Object.freeze([]), referenceLines: Object.freeze([]), eventStems: Object.freeze([]), eventRings: Object.freeze([]), eventFrames: Object.freeze([]),
        })]),
        xTicks: Object.freeze([]), xFrom: from, xTo: to, notes: Object.freeze(notes), positions: Object.freeze(circles.map(c => Object.freeze([c.position, c.x] as const))),
        scatter: false, marks: Object.freeze([]), edgeMarks: Object.freeze([]), eventStrip: null, logarithmicX: false, colourKeys: Object.freeze([]), sizeKeys: Object.freeze([]),
        xTitle: axis.title, xAngle: 0, xGroups: Object.freeze([]), xInset: 0,
    });
}

// A legend's entry with the key of `kind`, of a chart with no Change, whose words would be entries of their own.
const entryAs = (kind: SeriesKind, definition: ChartDefinition, keys: ReadonlyMap<string, string>, lookOf: (s: ChartSeries) => SeriesLook, visible: ReadonlySet<string>) =>
    ({ item, box }: PlacedItem): readonly LegendEntry[] => {
        if (item.role !== undefined) {
            return [];
        }
        const key = defined(keys.get(item.series.id), item.series.id);
        const sharing = definition.series.filter(o => keys.get(o.id) === key);
        return [Object.freeze({ id: key, name: item.name, look: lookOf(item.series), kind, stacked: false, paired: false, byColour: (kind === 'profile' || kind === 'part') && item.series.colourBy !== undefined, unjoined: kind === 'observation', unmarked: sharing.every(o => isUnmarked(o, definition)), hidden: sharing.every(o => !visible.has(o.id)), box })];
    };

// What a chart with no axis has beside its marks: the legend, a key for each column a colour is read from over every series' values, and the box left for it.
interface Framed {
    readonly visible: readonly ChartSeries[];
    readonly lookOf: (s: ChartSeries) => SeriesLook;
    readonly coloursRepeat: boolean;
    readonly from: number;
    readonly to: number;
    readonly box: Box;
    readonly legendOf: (kind: SeriesKind) => readonly LegendEntry[];
    readonly colourKeys: readonly ColourKey[];
    readonly sizeKeys: readonly SizeKey[];
}

// What the keys beside a chart with no axis are of, where that is not what its series take from columns, and whether it has a legend.
interface KeysAsked {
    readonly keyed: readonly ChartSeries[];
    readonly hasLegend: boolean;
}

function framedPieces(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions, asked?: KeysAsked): Framed {
    const { view = {}, legend = {} } = options;
    const { position = 'top', align = 'start' } = asked?.hasLegend === false ? {} : legend;
    const { hidden: hiddenKeys = [] } = view;
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    // What it is of is read together, so no range of it is shown, whatever the view asks.
    const { visible, from, to, plotLeft, plotWidth: within } = frame(definition, m, { hidden: hiddenKeys }, new Set<string>(hiddenKeys), position, englishChangeWords, { left: 0, right: 0, end: 0 });
    // A key for each column a colour is read from, over the values of every series, where a scatter has one for each series.
    const keyed = asked !== undefined ? asked.keyed : visible.map((s): ChartSeries => { const colourBy = wholeColour(s, definition.series); return colourBy === undefined ? s : { ...s, colourBy }; })
        .filter((s, i, all) => all.findIndex(o => o.colourBy?.title === s.colourBy?.title && o.colourBy?.centre === s.colourBy?.centre) === i);
    const plotWidth = Math.max(1, within + keyColumnWidth(visible, m) - keyColumnWidth(keyed, m));
    const { lineHeight: lh, padding: pad } = m;
    const keys = legendKeysOf(definition.series);
    const items = asked?.hasLegend === false ? [] : legendItems(definition.series, keys, elementAt(definition.series, 0).panel, englishChangeWords);
    const width = (item: LegendItem): number => legendItemWidth(item, m);
    const rows = position === 'top' || position === 'bottom' ? legendRows(items, width, plotWidth) : [];
    const band = rows.length === 0 ? 0 : rows.length * lh + pad / 2;
    const box: Box = Object.freeze({ x: plotLeft, y: pad + (position === 'top' ? band : 0), width: plotWidth, height: Math.max(1, m.height - 2 * pad - band) });
    const entries = placeLegend(items, rows, position, align, m, box, position === 'top' ? pad : box.y + box.height + pad / 2, width);
    const [colourKeys, sizeKeys] = pointKeys(keyed, plotLeft + plotWidth + keyGap(m), box.y, box.height, m);
    return {
        visible, lookOf, coloursRepeat, from, to, box, colourKeys: Object.freeze(colourKeys), sizeKeys: Object.freeze(sizeKeys),
        legendOf: kind => Object.freeze(entries.flatMap(entryAs(kind, definition, keys, lookOf, new Set(visible.map(s => s.id))))),
    };
}

// Rows read on several columns (ADR-0949): the legend, and in what is left of the chart a scale for each column or a plot for every two.
function profileScene(definition: ChartDefinition, drawing: Required<ProfileDrawing>, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options);
    const { axis } = definition;
    const { lineHeight: lh, devicePixelRatio: dpr } = m;
    const { panel } = elementAt(definition.series, 0);
    const { profiles, plots, notes: unfit } = layProfiles({ axis, drawing, all: definition.series, visible, box, metrics: m });
    const matrix = drawing.as === 'matrix';
    const isDrawn = profiles.placed.length > 0;

    const bands = visible.map(s => bandsOf(profiles, s));
    const pieces = plots.map((plot, i) => visible.map(s => pieceOf(s, lookOf(s), s.name, false, {
        colourDiverging: s.colourBy?.centre !== undefined,
        markers: !matrix || !isDrawn ? [] : mergedMarks(profilesOf(s).flatMap((row, point) => {
            const at = dotAt(profiles, i, plot, row);
            const colour = elementAt(bands, visible.indexOf(s))(point);
            return at === null ? [] : [marker(at.x, at.y, colour !== null, { point, radius: plotDotRadius(plot, lh), ...(colour === undefined || colour === null ? {} : { band: colour }) })];
        }), dpr),
    })));
    const marks = matrix
        ? pieces.flatMap((own, i) => own.flatMap(p => p.markers.map((mk): ChartMark => Object.freeze({ seriesId: p.id, panel: i, x: mk.x, y: mk.y, point: mk.point, count: mk.count }))))
        : profiles.lines.map((line): ChartMark => Object.freeze({ seriesId: line.seriesId, panel: 0, ...startOfLine(profiles, line), point: line.point, count: line.count }));

    const notes: string[] = [...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...unfit, ...(isDrawn ? profileNotes(profiles, drawing, visible) : [])];
    if (view.scale === 'logarithmic' || view.yScale === 'logarithmic') {
        notes.push('Each column stays on a proportional scale of its own.');
    }
    if (coloursRepeat) {
        notes.push(repeating);
    }
    const legend = legendOf(matrix ? 'observation' : 'profile');
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze(plots.map((plot, i) => Object.freeze({
            // A plot of a matrix is known by its two columns, which are the axis' own names and none twice.
            name: isDrawn && matrix ? pairName(profiles, i) : panel, plot, left: null, right: null, zeroY: null, legend: i === 0 ? legend : none, labels: none, volumeOf: null,
            series: Object.freeze(elementAt(pieces, i)), changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        }))),
        xTicks: none, xFrom: from, xTo: to, notes: Object.freeze(notes), positions: none, scatter: true, marks: Object.freeze(marks), edgeMarks: none, eventStrip: null, logarithmicX: false,
        colourKeys, sizeKeys, xTitle: axis.title, xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Parts within one another (ADR-0950): the legend, and in what is left of the chart a rectangle or a ring for each.
function partScene(definition: ChartDefinition, drawing: Required<PartDrawing>, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options);
    const { parts, notes: said } = layParts({ axis: definition.axis, drawing, all: definition.series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('part'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, { colourDiverging: s.colourBy?.centre !== undefined }))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Flows between Nodes: the legend, and in what is left of the chart the Nodes in their columns with a band for each flow (ADR-0951), or around a ring (ADR-0953).
function flowScene(definition: ChartDefinition, drawing: Required<FlowDrawing>, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { flows, notes: said } = (drawing.as === 'chord' ? layChord : laySankey)({ axis: definition.axis, drawing, all: definition.series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('flow'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Stages one after another (ADR-0952): the legend, and in what is left of the chart a lane for each series with a bar at each stage.
function stageScene(definition: ChartDefinition, drawing: Required<StageDrawing>, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { stages, notes: said } = layStages({
        axis: definition.axis, drawing, visible, box, metrics: m, partedAs: options.towards?.definition.series.filter(s => visible.some(v => v.id === s.id)),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('stage'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// A series read on dials (ADR-0959): the legend, and in what is left of the chart a dial for each name, or a ring of one.
function gaugeScene(definition: ChartDefinition, drawing: GaugeAsked, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { gauge, notes: said } = layGauge({
        axis: definition.axis, drawing, series: visible[0], lines: definition.referenceLines, box, metrics: m, scaledAs: options.towards?.definition.series.find(s => s.id === visible[0]?.id),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('amount'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...(view.yScale === 'logarithmic' ? ['A gauge has no axis to be logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Names around a middle (ADR-0960): the legend, and in what is left of the chart the shapes of Levels, or the bars of Amounts.
function polarScene(definition: ChartDefinition, drawing: PolarDrawing, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { axis, series, referenceLines } = definition;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { polar, notes: said } = layPolar({
        axis, drawing, all: series, visible, lines: referenceLines, box, metrics: m, scaledAs: options.towards?.definition.series.filter(s => visible.some(v => v.id === s.id)),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf(elementAt(series, 0).kind), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...(view.yScale === 'logarithmic' ? ['The scale around a middle is not logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Names on a map (ADR-0961): the colour bar of its Level and the size key of its Amount, a legend where it has both, and in what is left of the chart the map.
function mapScene(definition: ChartDefinition, drawing: HeldMap, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { axis, series } = definition;
    const hidden = new Set<string>(view.hidden);
    const keyed = visibleOf(definition, hidden, legendKeysOf(series)).map((s): ChartSeries => (s.kind === 'level' ? { ...s, colourBy: mapColour(drawing, s) } : { ...s, sizeBy: { title: s.name, values: s.points.map(p => p.y) } }));
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options, { keyed, hasLegend: series.length > 1 });
    const { map, notes: said } = layMap({ axis, drawing, all: series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, labels: none, volumeOf: null,
            // A square of its colours stands for the Level, as for Parts coloured from a column.
            legend: Object.freeze(legendOf('part').map(e => Object.freeze(series.some(s => s.id === e.id && s.kind === 'level') ? { ...e, byColour: true } : { ...e, kind: 'amount' as const }))),
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, { colourDiverging: map.diverging }))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, hidden), ...(view.yScale === 'logarithmic' ? ['A map has no axis to be logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Nodes and the Edges between them (ADR-0954): the legend, the key of the dots' areas where a network's Nodes have values, and in what is left of the chart a tree or a network.
function nodeScene(definition: ChartDefinition, drawing: Required<NodeDrawing>, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {} } = options;
    const { series } = definition;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, sizeKeys } = framedPieces(definition, m, options, drawing.as === 'network' && hasValues(series) ? { keyed: [areaOf(drawing, series)], hasLegend: true } : undefined);
    const { nodes, notes: said } = (drawing.as === 'tree' ? layTree : layNetwork)({ drawing, all: series, visible, graph: graphOfNodes(series, drawing), box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('node'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// Tasks in rows down the page, over an axis of dates or numbers (ADR-0962): the legend, what happened above the plot, the rows' names beside it and the axis under it.
function taskScene(definition: ChartDefinition, drawing: HeldTasks, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {}, style = {}, legend = {} } = options;
    const { position = 'top', align = 'start' } = legend;
    const { scale, yScale, ...shown } = view;
    const { series } = definition;
    const { lineHeight: lh, padding: pad } = m;
    const hidden = new Set<string>(view.hidden);
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    const plan = planOf(series, drawing);

    // The names stand beside the plot as a heat map's do, none wider than its share of the chart.
    const widest = m.width * widestNames;
    const besides = plan.tasks.length === 0 ? 0 : greatest(namesBeside(plan, lh).map(({ name, indent }) => Math.min(widest, indent + m.textWidth(name))));
    const { axis, visible, from, to, plotLeft, plotWidth } = frame(definition, m, shown, hidden, position, englishChangeWords, { left: besides === 0 ? 0 : besides + lh / 2, right: 0, end: 0 });
    // A day is as wide as another, the first and the last whole; by the clock a diamond at either end is whole.
    const days = countsDays(axis);
    const hasMilestone = visible.some(s => tasksOf(s).some(isMilestone));
    const inset = days ? (to > from ? plotWidth / 2 / (to - from + 1) : 0) : hasMilestone ? Math.min(lh * 0.75, plotWidth / 4) : 0;
    const slots = categorySlots(definition, axis, from, to);
    const map = positionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
    const at: Map1 = days ? x => plotLeft + (x - from + 0.5) / (to - from + 1) * plotWidth : map;

    const keys = legendKeysOf(series);
    const items = series.length === 1 ? [] : legendItems(series, keys, elementAt(series, 0).panel, englishChangeWords);
    const width = (item: LegendItem): number => legendItemWidth(item, m);
    const rows = position === 'top' || position === 'bottom' ? legendRows(items, width, plotWidth) : [];
    const band = rows.length === 0 ? 0 : rows.length * lh + pad / 2;
    const under = ticksUnder(axis, style, from, to, new Set(visible.flatMap(heldPositions)), slots, map, map, undefined, { start: plotLeft, length: plotWidth }, m);
    // The tick of a month or a week stands where its first day begins, as the tasks of that day do, and one of every day in the middle of its own.
    const ticked = under.ticks.ticks.map(t => t.position);
    const begins = days && to > from && ticked.every((x, i) => i === 0 || x - elementAt(ticked, i - 1) > 1);
    const tickAt: Map1 = begins ? x => at(x - 0.5) : map;

    const beyond: number[] = [];
    const happened = (visible.length === 0 ? [] : definition.eventMarks).flatMap((mark, event): ShownEvent[] => {
        const stands = standsAt(axis, mark.at);
        if (stands < from || stands > to) {
            beyond.push(event);
            return [];
        }
        return [{ event, x: map(stands) }];
    }).toSorted((a, b) => (a.x === b.x ? a.event - b.event : a.x - b.x));
    const events = layEvents(happened, definition.eventMarks, { x: plotLeft, width: plotWidth }, lh, m.textWidth, m.height);

    const top = pad + (position === 'top' ? band : 0) + stripHeight(events.rows, lh);
    const plot: Box = Object.freeze({ x: plotLeft, y: top, width: plotWidth, height: Math.max(1, m.height - pad - under.band - (position === 'bottom' ? band : 0) - top) });
    const strip = events.rows === 0 ? null : placeStrip(events, definition.eventMarks, plot, plot.y, lh);
    const { tasks, notes: said } = layTasks({
        axis, plan, visible, box: plot, beside: { x: plotLeft - besides - lh / 2, width: widest }, from, to, at, metrics: m,
        grid: Object.freeze([...new Set(ticked.map(days ? x => at(x - 0.5) : map))].filter(x => x > plot.x && x < plot.x + plot.width)),
    });
    const entries = placeLegend(items, rows, position, align, m, plot, position === 'top' ? pad : plot.y + plot.height + under.band + pad / 2, width);
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot, left: null, right: null, zeroY: null, labels: none, volumeOf: null,
            legend: Object.freeze(entries.flatMap(entryAs('task', definition, keys, lookOf, new Set(visible.map(s => s.id))))),
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventRings: none, eventFrames: none,
            // One that has no name draws no line, so the lines are as few as the names (ADR-0815).
            eventStems: Object.freeze((strip === null ? [] : strip.marks).filter(mark => mark.label !== null).map(({ x, y, tone }) => Object.freeze({ x, y1: y, y2: plot.y + plot.height, tone }))),
        })]),
        xTicks: Object.freeze(under.ticks.ticks.map(t => Object.freeze([t.position, tickAt(t.position), t.label] as const))),
        xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, hidden),
            ...(scale === 'categories' || scale === 'logarithmic' ? ['The axis across stays proportional: a task is as long as it takes.'] : []), ...(yScale === 'logarithmic' ? ['The rows of a chart of tasks are on no axis to be logarithmic.'] : []),
            ...said, ...eventNotes(definition.eventMarks, definition.axis, beyond, [], events.unnamed), ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: strip, logarithmicX: false, colourKeys: none, sizeKeys: none,
        xTitle: titleOf(axis, undefined, []), xAngle: under.ticks.angle, xGroups: under.groups, xInset: inset,
    });
}

// What the area of a network's dots is read on: one key for the values of every series, written as they are where they all are alike.
function areaOf({ title }: Required<NodeDrawing>, series: readonly ChartSeries[]): ChartSeries {
    const { formatCode: _, ...first } = elementAt(series, 0);
    const code = sharedCode(series, first.panel, first.axis);
    return { ...first, sizeBy: { title, values: series.flatMap(s => nodesOf(s).map(valueOf)) }, ...(code === undefined ? {} : { formatCode: code }) };
}

/** Whether a chart has no axis its values are read on and is read piece by piece: one of Parts (ADR-0950), of Flows (ADR-0951), of Stages (ADR-0952), of Nodes (ADR-0954), read on dials (ADR-0959), drawn around a middle (ADR-0960), on a map (ADR-0961) or of tasks (ADR-0962). */
export const isOfPieces = (scene: ChartScene): boolean => scene.tasks !== null || standsAlongNone(scene);

/** Whether a chart read piece by piece stands along no axis, so that no range of it is narrowed: every one but a chart of tasks (ADR-0962). */
export const standsAlongNone = ({ parts, flows, stages, nodes, gauge, polar, map }: ChartScene): boolean => parts !== null || flows !== null || stages !== null || nodes !== null || gauge !== null || polar !== null || map !== null;

const pairName = ({ pairs, scales }: PlacedProfiles, panel: number): string => {
    const [across, up] = elementAt(pairs, panel);
    return `${elementAt(scales, up).name} by ${elementAt(scales, across).name}`;
};

// A chart whose series are rows of colours (ADR-0906): their names at its left, the colour bar at its right, and the positions' axis under them.
function heatScene(definition: ChartDefinition, heat: HeatMap, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const { view = {}, style = {} } = options;
    const { hidden: hiddenKeys = [] } = view;
    const hidden = new Set<string>(hiddenKeys);
    const { looks } = appearanceOf(definition, m.colourSlots);
    const lh = m.lineHeight;
    const pad = m.padding;
    const notes: string[] = [...definition.notes, ...unmatched(definition, hidden)];
    const names = visibleOf(definition, hidden, legendKeysOf(definition.series)).map(s => cut(s.name, m.width * widestNames, m.textWidth));
    const scale = heatScale(heat, definition.series);
    const [first] = definition.series;
    const code = first === undefined ? undefined : sharedCode(definition.series, first.panel, 'left');
    const keyed = (box: Box, title: Pick<HeatKey, 'title' | 'titleX' | 'titleAnchor'>): HeatKey | null => (scale.run === undefined ? null : heatKey(scale, scale.run, box, title, bandCount, lh, code));
    // What the bar's labels take is known before the bar stands.
    const measured = keyed({ x: 0, y: 0, width: barWidth, height: m.height }, { title: null, titleX: 0, titleAnchor: 'start' });
    const keyWidth = measured === null ? 0 : barWidth + lh / 3 + greatest([0, ...measured.ticks.map(t => m.textWidth(t.label))]);
    const { axis, visible, from, to, plotLeft, plotWidth } = frame(definition, m, view, hidden, 'top', englishChangeWords,
        { left: greatest([0, ...names.map(m.textWidth)]) + (names.length === 0 ? 0 : lh / 2), right: 0, end: keyWidth === 0 ? 0 : keyWidth + lh });
    if (view.scale === 'logarithmic') {
        notes.push('The axis across stays proportional: each column of a heat map is a step of its own units.');
    }
    if (view.yScale === 'logarithmic') {
        notes.push('A heat map has no vertical axis to be logarithmic.');
    }

    const categories = axis.effectiveScale === 'categories';
    const slots = categorySlots(definition, axis, from, to);
    const step = heatStep(definition.series);
    // Half a step is kept at each end, where the first and the last column reach past their positions; a bin's edges are the range's own.
    const inset = categories || axis.binWidth !== undefined || step === undefined || to === from ? 0 : plotWidth * step / 2 / (to - from + step);
    const map = positionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
    const points = new Set(visible.flatMap(s => s.points.map(p => p.x)));
    const shown = categories ? slots.positions : [...points].filter(x => x >= from && x <= to).toSorted(byNumber);
    if (visible.length > 0 && shown.length === 0) {
        notes.push(`No series has a point between ${writePoint(axis, from)} and ${writePoint(axis, to)}.`);
    }
    // A date's tick stands at the first column of its step, and never between two, and a number's names a column where it is as wide as a line of text.
    const sessions = categories || axis.values !== 'dates' ? sessionsOf(axis, slots, from) : { shown, before: [...points].filter(x => x < from).toSorted(byNumber).at(-1) };
    const sessionAt = atSession(sessions);
    const wide = step !== undefined && plotWidth * step / (to - from + step) >= lh;
    const { placement = 'auto' } = style;
    const named = axis.values === 'numbers' && !categories && axis.binWidth === undefined && axis.named.length === 0 && placement === 'auto' && wide;
    const under = ticksUnder(axis, named ? { ...style, placement: 'everyPoint' } : style, from, to, points, slots, map, x => map(sessionAt(x)), sessions, { start: plotLeft, length: plotWidth }, m);
    const unwritten = under.ticks.ticks.length + under.groups.length - under.ticks.labelled - under.groups.filter(g => g.label !== null).length;
    if (axis.values === 'labels' && unwritten > 0) {
        notes.push(`${grouped(unwritten)} of ${grouped(under.ticks.ticks.length + under.groups.length)} names do not fit under the plot; the tooltip says each.`);
    }

    const title = measured === null || heat.title === undefined || heat.title.trim() === '' ? null : cut(heat.title, m.width - 2 * pad, m.textWidth);
    const top = pad + (title === null ? 0 : lh * 1.5);
    const plot: Box = Object.freeze({ x: plotLeft, y: top, width: plotWidth, height: Math.max(1, m.height - pad - under.band - top) });
    const tops = heatRows(visible.length, plot, m.devicePixelRatio);
    const columns = tops === undefined ? [] : heatColumns({ positions: shown, categories, binWidth: axis.binWidth, step, map, plot, dpr: m.devicePixelRatio });
    const parted = tops !== undefined && isParted(tops, columns);
    if (tops === undefined) {
        notes.push(`The ${grouped(visible.length)} rows do not fit; hide some or make the chart taller.`);
    }
    const written = tops === undefined ? undefined : fitLabels(names.map((name, i) => [i, name] as const), 0, i => { const [y0, y1] = elementAt(tops, i); return (y0 + y1) / 2; }, () => lh, lh, 0);
    if (written !== undefined && written.labelled < names.length) {
        notes.push(`${grouped(names.length - written.labelled)} of ${grouped(names.length)} names do not fit beside the plot; the tooltip says each.`);
    }
    const rows = tops === undefined || written === undefined ? [] : visible.map((s, i): HeatRow => {
        const [y0, y1] = elementAt(tops, i);
        return Object.freeze({ seriesId: s.id, name: elementAt(written.ticks, i).label, y: y0, height: y1 - y0 });
    });
    const labels = { asked: 0, left: 0 };
    const bars = barsOf(visible, []);
    const cells = rows.flatMap(({ height }, i): readonly HeatCell[] => {
        const s = elementAt(visible, i);
        const own = heatCells(s, columns, scale);
        const drawn = s.kind === 'amount' ? defined(bars.get(s.id), `the bars of '${s.id}'`) : [];
        const texts = new Map(labelledPoints(s, definition.axis, { candles: [], bars: drawn, stacked: false, standing: undefined, inside: true, wholes: undefined }, from, to, () => true)
            .map(l => [l.point, l.text] as const));
        labels.asked += texts.size;
        return own.map((cell, c) => {
            const text = texts.get(cell.point);
            if (text === undefined || cell.count > 1 || height < labelHeight(lh) || elementAt(columns, c).width < m.textWidth(text) + lh / 3) {
                return cell;
            }
            labels.left--;
            return Object.freeze({ ...cell, label: text });
        });
    });
    labels.left += labels.asked;
    if (labels.left > 0) {
        notes.push(`${grouped(labels.left)} of ${grouped(labels.asked)} values do not fit in their cells; the tooltip says each.`);
    }
    const empty = cells.filter(c => c.band === null).length;
    if (empty > 0) {
        notes.push(`${empty === 1 ? '1 cell has' : `${grouped(empty)} cells have`} no value${parted ? `, crossed by a thin line` : ' and no colour'}.`);
    }
    if (columns.some(c => c.from !== c.to)) {
        notes.push(`The columns are narrower than a pixel: of the values that share one, the ${heat.centre === undefined ? 'highest' : `farthest from ${writeWithin(heat.centre, 0, code)}`} is shown.`);
    }

    const right = m.width - pad;
    const keyX = right - keyWidth;
    const over = title !== null && m.textWidth(title) > keyWidth;
    const key = keyed(Object.freeze({ x: keyX, y: top, width: barWidth, height: Math.min(10 * lh, plot.height) }), { title, titleX: over ? right : keyX, titleAnchor: over ? 'end' : 'start' });
    return Object.freeze({
        down: false, rises: false, round: null, circles: Object.freeze([]), profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        heatMap: Object.freeze({ rows: Object.freeze(rows), columns, cells: Object.freeze(cells), diverging: heat.centre !== undefined, parted, key }),
        panels: Object.freeze(definition.series.slice(0, 1).map(({ panel }) => Object.freeze({
            name: panel, plot, left: null, right: null, zeroY: null, legend: Object.freeze([]), labels: Object.freeze([]), volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, defined(looks.get(s.id), `the look of '${s.id}'`), s.name, false, {}))),
            changeKey: Object.freeze([]), totals: Object.freeze([]), totalLines: Object.freeze([]), referenceLines: Object.freeze([]), eventStems: Object.freeze([]), eventRings: Object.freeze([]), eventFrames: Object.freeze([]),
        }))),
        xTicks: Object.freeze(under.ticks.ticks.map(t => Object.freeze([t.position, map(sessionAt(t.position)), t.label] as const)).filter(t => Number.isFinite(t[1]))),
        xFrom: from, xTo: to, notes: Object.freeze(notes), positions: Object.freeze(columns.map(c => Object.freeze([c.from, c.x + c.width / 2] as const))),
        scatter: false, marks: Object.freeze([]), edgeMarks: Object.freeze([]), eventStrip: null, logarithmicX: false, colourKeys: Object.freeze([]), sizeKeys: Object.freeze([]),
        xTitle: titleOf(axis, undefined, []), xAngle: under.ticks.angle, xGroups: under.groups, xInset: inset,
    });
}

// The room at the plot's right that keeps the last tick's label in the chart (ADR-0816): what stands there now, and as much more as a plot
// narrower by it draws the label back. A label at an angle ends at its tick.
function lastTicksRoom(ticks: readonly HorizontalTick[], angle: number, plot: { readonly start: number; readonly length: number }, now: number, m: ChartMetricsResolved): number {
    const last = ticks.flatMap(([, x, label]) => (label === null ? [] : [{ x, half: m.textWidth(label) / 2 }])).at(-1);
    if (last === undefined || angle !== 0) {
        return 0;
    }
    const over = last.x + last.half - m.width;
    return over <= 0 ? 0 : now + over * plot.length / (last.x - plot.start);
}

/**
 * The identities of the series the legend entry keyed `key` stands for (ADR-0257): the quotes and their
 * Interpolated curves for a pair's entry, otherwise the series itself. Showing the entry again shows each
 * of them, however one came to be hidden.
 */
export function legendMembers(definition: ChartDefinition, key: string): readonly string[] {
    const keys = legendKeysOf(definition.series);
    return Object.freeze(definition.series.filter(s => keys.get(s.id) === key).map(s => s.id));
}

/** The key of the legend entry `id` stands under, or `undefined` for a series the definition does not have. */
export const legendKeyOf = (definition: ChartDefinition, id: string): string | undefined => legendKeysOf(definition.series).get(id);

const ordinal = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// Doubles in .NET's order, which puts NaN first.
function byNumber(a: number, b: number): number {
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }
    if (a === b) {
        return 0;
    }
    return Number.isNaN(a) ? (Number.isNaN(b) ? 0 : -1) : 1;
}

// A series a logarithmic axis across cannot place: a position at or below zero.
function reachesZeroAcross(s: ChartSeries): boolean {
    return s.points.some(p => !(p.x > 0)) || (s.sampler !== undefined && s.sampler.from <= 0);
}

function notLogarithmic(s: ChartSeries | undefined, which: string, notNumbers: boolean): string {
    if (notNumbers) {
        return `The axis ${which} stays proportional: only numbers can be placed on a logarithmic axis.`;
    }
    // The C# engine names no series where none of the visible ones has such a value (a hidden one does),
    // and the shared cases hold the two engines to one sentence.
    const name = s === undefined ? '' : s.name;
    return `The axis ${which} stays proportional: '${name}' has a value at or below zero, which a logarithmic axis cannot place.`;
}

// A vertical log axis is refused, by name, by a series with a value at or below zero, or one that always
// reaches zero (ADR-0290). A value is never dropped to make the axis fit.
function logarithmicRefusal(members: readonly ChartSeries[], visible: readonly ChartSeries[], axis: ChartAxis, from: number, to: number, devicePixels: number): string | undefined {
    const upright = valuesAxis(axis.down);
    for (const s of members) {
        if (s.kind === 'amountPerPeriod') {
            return `${upright} stays proportional: '${s.name}' is an Amount per period, which is drawn from zero.`;
        }
        if (s.kind === 'amount') {
            return `${upright} stays proportional: '${s.name}' is an Amount, which is drawn from zero.`;
        }
        if (isStackedLevel(s)) {
            return `${upright} stays proportional: '${s.name}' stands in the stack '${String(s.stack)}', which is drawn from zero.`;
        }
        if (s.kind === 'change') {
            return `${upright} stays proportional: '${s.name}' is a Change, whose bars' lengths add up.`;
        }
        if (s.distribution?.boxes.some(isOutlined) === true) {
            return `${upright} stays proportional: '${s.name}' has outlines, whose widths are densities a unit of the axis, and a logarithmic axis has no one unit.`;
        }
        const reaching = [...boxesOf(s).map(b => ({ x: b.x, lowest: reachOf(b)[0] })), ...spansOf(s).map(b => ({ x: b.x, lowest: reachOfSpan(b)[0] }))].find(b => !(b.lowest > 0));
        if (reaching !== undefined) {
            return `${upright} stays proportional: '${s.name}' reaches ${writeValue(s, reaching.lowest)} at ${writePosition(axis, reaching.x)}, which a logarithmic axis cannot place.`;
        }
        // A function is judged by the samples it would be drawn from, such as a fitted line that crosses
        // zero inside its range.
        if (s.sampler !== undefined) {
            const sample = drawSeries(s, axis, { from, to, pixels: devicePixels, quotes: quotesOf(s, visible) }).lines.flat().find(p => !(p.y > 0));
            if (sample !== undefined) {
                return `${upright} stays proportional: '${s.name}' reaches ${writeWithin(sample.y, Math.abs(sample.y))} at ${writePosition(axis, sample.x)}, which a logarithmic axis cannot place.`;
            }
        } else {
            const point = s.points.find(p => p.y !== null && !(toNumber(p.y) > 0));
            if (point !== undefined && point.y !== null) {
                return `${upright} stays proportional: '${s.name}' has ${writeValue(s, point.y)} at ${writePosition(axis, point.x)}, which a logarithmic axis cannot place.`;
            }
        }
        const low = lowBound(s.interval);
        if (low !== undefined) {
            const meaning = defined(s.interval, 'the interval').meaning;
            return `${upright} stays proportional: '${s.name}' has a bound of ${writeWithin(low[1], Math.abs(low[1]))} in its ${meaning} at ${writePosition(axis, low[0])}, which a logarithmic axis cannot place.`;
        }
    }
    return undefined;
}

/**
 * What both the scene and the files read (C#'s `ChartScene.Frame`): the frame of `definition` at `metrics`
 * narrowed by `view`, its plot as wide as with a legend above or below it, which is how the files take it.
 */
export function frameOf(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): Frame {
    const { hidden = [] } = view;
    // Only a legend at the left or the right narrows the plot; C#'s files pass none, which is the top's width.
    const m = resolveMetrics(metrics);
    return frame(definition, m, view, new Set<string>(hidden), 'top', englishChangeWords, usualRoom(m));
}

// The axis as the viewer switched it, the visible series, the range shown, and the plot's span in pixels
// and in device pixels.
function frame(definition: ChartDefinition, m: ChartMetricsResolved, view: ChartView, hidden: ReadonlySet<string>, legend: LegendPosition, words: ChangeWords,
    room: AxisRoom): Frame {
    const axis = axisOf(definition, view);
    const keys = legendKeysOf(definition.series);
    const visible = visibleOf(definition, hidden, keys);
    const [from, to] = domain(axis, visible, view);
    const pad = m.padding;
    const column = (legend === 'left' || legend === 'right') && definition.series.length > 0
        ? greatest([...new Set(definition.series.map(s => s.panel))].flatMap(panel => legendItems(definition.series, keys, panel, words)).map(item => legendItemWidth(item, m)))
        : 0;
    const plotLeft = pad + (legend === 'left' ? column : 0) + room.left;
    const plotRight = m.width - pad - (legend === 'right' ? column : 0)
        - rightRoom(visible, room)
        - keyColumnWidth(visible, m);
    const plotWidth = Math.max(1, plotRight - plotLeft);
    return { axis, visible, from, to, plotLeft, plotWidth, devicePixels: Math.ceil(plotWidth * m.devicePixelRatio),
        column: { left: legend === 'left' ? column : 0, right: legend === 'right' ? column : 0 } };
}

const visibleOf = (definition: ChartDefinition, hidden: ReadonlySet<string>, keys: ReadonlyMap<string, string>): readonly ChartSeries[] =>
    definition.series.filter(s => !hidden.has(s.id) && !hidden.has(defined(keys.get(s.id), s.id)));

// The axis with another scale, or another list of named positions.
function rescaled(axis: ChartAxis, scale: AxisScale, named: ChartAxis['named'] = axis.named): ChartAxis {
    return Object.freeze({ ...axis, scale, effectiveScale: scale, named });
}

/**
 * The axis as the viewer switched it (ADR-0251). A Number or Date axis drawn as categories with no named
 * positions takes each position a series has, written as the axis writes it.
 */
export function axisOf(d: ChartDefinition, view: ChartView): ChartAxis {
    let axis = d.axis;
    // A packed axis is the candles' positions as categories (ADR-0301); boxes stand on no other (ADR-0943).
    if (axis.packed && (view.scale !== 'proportional' || d.series.some(s => s.inBoxes !== undefined))) {
        return rescaled(axis, 'categories', Object.freeze(packedSessions(d.series).toSorted(byNumber)
            .map(x => Object.freeze([x, writePosition(d.axis, x)] as const))));
    }
    if (axis.packed) {
        axis = Object.freeze({ ...axis, packed: false });
    }
    const scale = view.scale;
    if (scale === undefined || scale === axis.effectiveScale || axis.values === 'labels') {
        return axis;
    }
    if (scale === 'categories' && d.series.some(s => s.sampler !== undefined || s.kind === 'observation')) {
        return axis;
    }
    if (scale === 'logarithmic' && (axis.values !== 'numbers' || d.heatMap !== undefined || axis.binWidth !== undefined
        || d.series.some(s => reachesZeroAcross(s) || lowBound(s.xInterval) !== undefined))) {
        return axis;
    }
    if (scale === 'categories' && axis.named.length === 0) {
        const named = axis;
        return rescaled(axis, scale, Object.freeze([...new Set(d.series.flatMap(s => s.points.map(p => p.x)))].toSorted(byNumber)
            .map(x => Object.freeze([x, writePosition(named, x)] as const))));
    }
    return rescaled(axis, scale);
}

// The positions the pointer can be over: each point a visible series has in range, every slot of a
// category axis, and for a sampled series one position per CSS pixel, which is as finely as the pointer
// can tell them apart. On an axis divided into bins they are the
// bins, those of the series the viewer hid where none is left, and a curve over them is read at each one's middle (ADR-0903).
function positionsOf(visible: readonly ChartSeries[], from: number, to: number, plotWidth: number, map: Map1, categories: readonly number[] | undefined,
    binned: readonly ChartSeries[] | undefined): PointerPosition[] {
    const held = (series: readonly ChartSeries[]): Set<number> => new Set(series.flatMap(s => s.points.map(p => p.x)).filter(x => x >= from && x <= to));
    const seen = held(visible);
    const xs = categories !== undefined ? new Set(categories) : seen.size === 0 && binned !== undefined ? held(binned) : seen;
    if (categories === undefined && binned === undefined) {
        for (const s of visible) {
            const f = s.sampler;
            if (f === undefined) {
                continue;
            }
            const n = Math.max(1, Math.ceil(plotWidth));
            for (let c = 0; c <= n; c++) {
                const x = to === from ? from : from + (to - from) * c / n;
                if (x >= f.from && x <= f.to) {
                    xs.add(x);
                }
            }
        }
    }
    return [...xs].map(x => Object.freeze([x, map(x)] as const)).toSorted((a, b) => (byNumber(a[1], b[1]) === 0 ? byNumber(a[0], b[0]) : byNumber(a[1], b[1])));
}

// What a panel's legend holds, in order: an entry for each series, then the key of its Changes' bars (ADR-0751).
type LegendItem =
    | { readonly role?: undefined; readonly name: string; readonly series: ChartSeries }
    // Its look is that of `series`, the panel's only Change; a key several Changes share has none.
    | { readonly role: ChangeKeyEntry['role']; readonly name: string; readonly series: ChartSeries | undefined };

interface PlacedItem {
    readonly item: LegendItem;
    readonly box: Box;
}

function legendItems(all: readonly ChartSeries[], keys: ReadonlyMap<string, string>, panel: string, words: ChangeWords): readonly LegendItem[] {
    const series = legendSeries(all, keys, panel);
    const items: LegendItem[] = series.map(s => ({ name: legendName(s), series: s }));
    const changes = series.filter(s => s.kind === 'change');
    if (changes.length === 0) return items;
    const only = changes.length === 1 ? changes[0] : undefined;
    // A walk that is handed no total and asks for none has no solid bar for the word to explain.
    const totals = changes.some(s => s.points.some(p => p.part !== undefined && p.part !== 'change'));
    const roles: readonly ChangeKeyEntry['role'][] = totals ? ['rise', 'fall', 'total'] : ['rise', 'fall'];
    return [...items, ...roles.map(role => ({ role, name: words[role], series: only }))];
}

const legendItemWidth = ({ name }: LegendItem, m: ChartMetricsResolved): number => m.lineHeight * 1.5 + m.padding / 2 + m.textWidth(name) + m.padding;

// Top and bottom legends wrap their entries into rows the plot's width.
function legendRows(items: readonly LegendItem[], width: (item: LegendItem) => number, plotWidth: number): LegendItem[][] {
    const rows: LegendItem[][] = [];
    let used = 0;
    for (const item of items) {
        const w = width(item);
        const current = rows[rows.length - 1];
        if (current === undefined || (used + w > plotWidth && current.length > 0)) {
            rows.push([item]);
            used = w;
            continue;
        }
        current.push(item);
        used += w;
    }
    return rows;
}

function placeLegend(items: readonly LegendItem[], rows: readonly (readonly LegendItem[])[], position: LegendPosition, align: LegendAlign, m: ChartMetricsResolved,
    plot: Box, legendY: number, width: (item: LegendItem) => number, shared?: { readonly above: number; readonly all: number }): readonly PlacedItem[] {
    const lh = m.lineHeight;
    const pad = m.padding;
    const placed: PlacedItem[] = [];
    const place = (item: LegendItem, x: number, y: number): void => {
        placed.push({ item, box: Object.freeze({ x, y, width: width(item), height: lh }) });
    };
    const offset = (space: number, used: number): number => {
        switch (align) {
            case 'centre':
                return (space - used) / 2;
            case 'end':
                return space - used;
            case 'start':
                return 0;
            default:
                return unreachable(align);
        }
    };
    switch (position) {
        case 'top':
        case 'bottom':
            rows.forEach((row, r) => {
                let x = plot.x + Math.max(0, offset(plot.width, row.reduce((sum, item) => sum + width(item), 0)));
                for (const item of row) {
                    place(item, x, legendY + r * lh);
                    x += width(item);
                }
            });
            break;
        case 'left':
        case 'right': {
            const column = items.length === 0 ? 0 : greatest(items.map(width));
            const x0 = position === 'left' ? pad : m.width - pad - column;
            const { above, all } = shared === undefined ? { above: 0, all: items.length } : shared;
            let y = plot.y + Math.max(0, offset(plot.height, all * lh)) + above * lh;
            for (const item of items) {
                place(item, x0, y);
                y += lh;
            }
            break;
        }
        case 'none':
            break;
        default:
            return unreachable(position);
    }
    return placed;
}

/** The width beside the plots each side's vertical axes write their labels in (ADR-0810), and the last values' labels at the right (ADR-0813). */
interface AxisRoom {
    readonly left: number;
    readonly right: number;
    readonly end: number;
}

// What stands at the plots' right: a right axis' labels, or the last values', whichever is wider.
const rightRoom = (visible: readonly ChartSeries[], room: AxisRoom): number => Math.max(visible.some(s => s.axis === 'right') ? room.right : 0, room.end);

// The least an axis is given, so a chart whose labels are short keeps its plot where it was.
function usualRoom(m: ChartMetricsResolved): AxisRoom {
    const width = m.textWidth('-0,000.00') + m.padding;
    return { left: width, right: width, end: 0 };
}

// The categories in range, each with its place: evenly spaced, in order, a run of bricks taking one for each (ADR-0943).
function categorySlots(definition: ChartDefinition, axis: ChartAxis, from: number, to: number): Slots {
    const positions = axis.values === 'labels' ? axis.labels.map((_, i) => i) : axis.named.map(n => n[0]);
    return new Slots(positions.filter(p => p >= from && p <= to).toSorted(byNumber), axis.packed ? placesTaken(definition.series) : () => 1);
}

function domain(axis: ChartAxis, visible: readonly ChartSeries[], view: ChartView): readonly [from: number, to: number] {
    if (axis.effectiveScale === 'categories') {
        // Positions stay in their own units; only the map spaces them evenly.
        const [first, last] = axis.values === 'labels' ? [0, Math.max(0, axis.labels.length - 1)]
            : axis.named.length === 0 ? [0, 0] : [least(axis.named.map(n => n[0])), greatest(axis.named.map(n => n[0]))];
        return [view.from ?? first, view.to ?? last];
    }
    const xs = visible.flatMap(s => [
        ...heldPositions(s),
        ...(s.sampler === undefined ? [] : [s.sampler.from, s.sampler.to]),
        ...boundValues(s.xInterval),
    ]);
    const log = axis.effectiveScale === 'logarithmic';
    let lo = xs.length > 0 ? least(xs) : log ? 1 : 0;
    let hi = xs.length > 0 ? greatest(xs) : log ? 10 : 1;
    // A scatter's marks are not drawn on the plot's edge: its bounds are rounded out, to whole decades on
    // a logarithmic axis (ADR-0290).
    if (visible.some(s => s.kind === 'observation') && axis.values === 'numbers') {
        const n = nice(lo, hi, 6);
        [lo, hi] = log ? decades(lo, hi) : [n.min, n.max];
    }
    // A task without an end goes on past the last there is, so that it is seen to (ADR-0962).
    if (visible.some(s => s.tasks?.some(t => t.to === null && !isMilestone(t)) === true)) {
        const further = hi === lo ? 1 : (hi - lo) * openShare;
        hi += countsDays(axis) ? Math.ceil(further) : further;
    }
    const [from, to] = [view.from ?? lo, view.to ?? hi];
    const { binWidth: width } = axis;
    if (width === undefined) {
        return [from, to];
    }
    // Every bin whose middle is in the range, whole, whatever a curve over the bars reaches to (ADR-0903).
    const middles = visible.flatMap(s => s.points.map(p => p.x)).filter(x => x >= from && x <= to);
    return middles.length === 0 ? [from, to] : [edgesOf(least(middles), width)[0], edgesOf(greatest(middles), width)[1]];
}

// The key each series' legend entry hides it by, by its identity (ADR-0257): the quotes and the
// Interpolated curves of one panel sharing a colour key are one entry, keyed by the quotes' identity, so no
// key can name another series; any other series is its own. Two quote series of one colour key are not
// guessed between: each keeps its entry, as its curves do (spine rule 1).
function legendKeysOf(all: readonly ChartSeries[]): Map<string, string> {
    const keys = new Map(all.map(s => [s.id, s.id] as const));
    const groups = new Map<string, ChartSeries[]>();
    for (const s of all) {
        // The panel and the colour key, joined by a character neither can hold unseen.
        const group = JSON.stringify([s.panel, s.effectiveKeys.colour]);
        const members = groups.get(group);
        if (members === undefined) {
            groups.set(group, [s]);
        } else {
            members.push(s);
        }
    }
    for (const shared of groups.values()) {
        const quotes = shared.filter(s => !s.interpolated);
        const only = quotes[0];
        if (shared.some(s => s.interpolated) && quotes.length === 1 && only !== undefined) {
            for (const s of shared) {
                keys.set(s.id, only.id);
            }
        }
    }
    return keys;
}

// The series a panel's legend has an entry for: one per legend key, the quotes standing for a pair.
function legendSeries(all: readonly ChartSeries[], keys: ReadonlyMap<string, string>, panel: string): ChartSeries[] {
    const order: string[] = [];
    for (const s of all) {
        const key = defined(keys.get(s.id), s.id);
        if (s.panel === panel && !order.includes(key)) {
            order.push(key);
        }
    }
    return order.map(key => defined(all.find(s => s.panel === panel && s.id === key), `the series '${key}'`));
}

/** The quotes an Interpolated series is paired with: the positions of the series that share its colour key. */
export function quotesOf(s: ChartSeries, visible: readonly ChartSeries[]): number[] {
    return s.sampler === undefined ? []
        : visible.filter(o => o.id !== s.id && !o.interpolated && o.effectiveKeys.colour === s.effectiveKeys.colour).flatMap(o => o.points.map(p => p.x));
}

// A panel's two axes of values, and whether their zeros stand apart.
interface VerticalAxes {
    readonly left: VerticalAxis | null;
    readonly right: VerticalAxis | null;
    readonly independent: boolean;
    // The breaks that are not drawn, a value standing inside each (ADR-0945).
    readonly unbroken: readonly Unbroken[];
}

// The map of the positions' axis, from `start` and `length` pixels long: proportional or logarithmic, or categories evenly
// spaced and centred in their slots.
function positionMap(axis: ChartAxis, slots: Slots, from: number, to: number, start: number, length: number, inset: number): Map1 {
    const span = length - 2 * inset;
    switch (axis.effectiveScale) {
        case 'categories':
            return x => {
                const room = slots.roomOf(x);
                return room === undefined ? NaN : start + (room[0] + room[1]) / 2 * length / Math.max(1, slots.places);
            };
        case 'logarithmic':
            return x => start + inset + (to === from ? 0.5 : Math.log(x / from) / Math.log(to / from)) * span;
        case 'proportional':
            return x => start + inset + (to === from ? 0.5 : (x - from) / (to - from)) * span;
        default:
            return unreachable(axis.effectiveScale);
    }
}

// A down axis' chart, laid out (ADR-0753): the plots side by side, sharing the names at their left and their height.
interface LaidDown {
    // The first plot's left.
    readonly left: number;
    // Every plot's top.
    readonly top: number;
    // One plot's width.
    readonly width: number;
    // Every plot's height.
    readonly height: number;
    // The space between two plots, a value label wide, so that two axes' ends do not touch.
    readonly gap: number;
    // The widest a name may be.
    readonly names: number;
    // For each level of groups, how far its line stands from the plot and the widest its names may be (ADR-0755).
    readonly groups: readonly { readonly away: number; readonly widest: number }[];
}

function layDown(framed: Frame, slots: Slots, points: ReadonlySet<number>, standing: Sessions | undefined, style: AxisStyle, m: ChartMetricsResolved, plots: number, usual: AxisRoom,
    legendBands: (plotWidth: number) => { readonly above: number; readonly below: number }): LaidDown {
    const { axis, visible, from, to, column } = framed;
    const lh = m.lineHeight;
    const pad = m.padding;
    const label = Math.max(usual.left, usual.right);
    const groups = groupsOf(axis, axis.values === 'labels' ? slots.positions : []);
    const levels = levelsOf(groups);
    const room = m.width * (levels === 0 ? widestNames : widestGrouped) - levels * besideGroup * lh;
    // As many ticks as the chart's whole height would take: the plot is lower, and takes no wider ones.
    const tall = positionMap(axis, slots, from, to, 0, m.height, 0);
    const written = axis.values === 'labels' ? slots.positions.map(i => elementAt(axis.labels, i))
        : besideTicks(axis, style, from, to, points, slots, standing, tall, m.textWidth, lh, room).ticks.flatMap(t => (t.label === null ? [] : [t.label]));
    // The names and each level's, the innermost first, each as wide as its widest and no more than its share.
    const wide = [greatest([0, ...written.map(m.textWidth)]),
        ...Array.from({ length: levels }, (_, i) => greatest([0, ...groups.filter(g => g.level === levels - 1 - i).map(g => m.textWidth(g.name))]))];
    const widest = shareRoom(wide, Math.max(0, room));
    const names = elementAt(widest, 0);
    // A cut name is a little narrower than its share.
    let reach = greatest([0, ...written.map(t => m.textWidth(cut(t, names, m.textWidth)))]) + lh / 2;
    const beside: { readonly away: number; readonly widest: number }[] = [];
    for (const share of widest.slice(1)) {
        reach += lh / 2;
        beside.unshift({ away: reach, widest: share });
        reach += lh / 4 + share;
    }
    // A value label stands centred at the plot's edge, so half of one is kept clear at each end.
    const left = pad + column.left + Math.max(reach, label / 2);
    const gap = Math.max(m.panelGap, label);
    const width = Math.max(1, (m.width - pad - column.right - label / 2 - left - gap * (plots - 1)) / Math.max(1, plots));
    const bands = legendBands(width);
    const top = pad + bands.above + (visible.some(s => s.axis === 'right') ? lh * 1.5 : 0);
    return { left, top, width, height: Math.max(1, m.height - pad - lh * 1.5 - bands.below - top), gap, names, groups: beside };
}

// The dates an axis spaces evenly, in order; `undefined` for any other axis.
function sessionsOf(axis: ChartAxis, slots: Slots, from: number): Sessions | undefined {
    if (axis.values !== 'dates' || axis.effectiveScale !== 'categories') {
        return undefined;
    }
    const earlier = axis.named.flatMap(([x]) => (x < from ? [x] : []));
    return { shown: slots.positions, before: earlier.length === 0 ? undefined : earlier.reduce((a, b) => Math.max(a, b)) };
}

// Where the bars and the candles of an axis in proportion to time stand, which its ticks are of (ADR-0946): a bar of 31 March is March's, and a tick at 1 April would lie
// under that bar. `undefined` where there are none, and for one alone, whose axis has no length.
function barsAlong(axis: ChartAxis, visible: readonly ChartSeries[], from: number, to: number): Sessions | undefined {
    if (axis.values !== 'dates' || axis.effectiveScale === 'categories' || axis.binWidth !== undefined || from === to) {
        return undefined;
    }
    const at = [...new Set(visible.flatMap(s => (s.kind === 'priceRange' ? s.bars : standsBeside(s) ? s.points : []).map(({ x }) => x)))].toSorted(byNumber);
    const shown = at.filter(x => x >= from && x <= to);
    const gap = narrowestGap(shown);
    return shown.length === 0 ? undefined : { shown, before: at[lowerBound(at, from) - 1], half: (gap === undefined ? loneShare * (to - from) : gap) / 2 };
}

// The ticks of a down axis (ADR-0753): a line of text each, one below the other. Every category is named, and any other
// axis is ticked as it is across, with a line's height for its labels' width.
function besideTicks(axis: ChartAxis, style: AxisStyle, from: number, to: number, points: ReadonlySet<number>, slots: Slots, sessions: Sessions | undefined, map: Map1,
    textWidth: (text: string) => number, lineHeight: number, widest: number): AxisTicks {
    const line = (): number => lineHeight;
    const ticks = axis.values === 'labels' ? fitLabels(slots.positions.map(i => [i, elementAt(axis.labels, i)] as const), 0, map, line, lineHeight, 0)
        : horizontalTicks(axis, { ...style, angle: 0 }, from, to, points, map, sessions, line, lineHeight);
    // No line under them says a time's day here, so each says its own (ADR-0816).
    const said = (position: number, label: string): string => (ticks.under === undefined ? label : momentText(position, axis.clock));
    return Object.freeze({
        depth: ticks.depth, labelled: ticks.labelled, angle: ticks.angle,
        ticks: Object.freeze(ticks.ticks.map(t => (t.label === null ? t : Object.freeze({ ...t, label: cut(said(t.position, t.label), widest, textWidth) })))),
    });
}

// The ticks of the positions' axis with the groups or the days that stand past them, and how much of the chart they take.
interface PositionTicks {
    readonly ticks: AxisTicks;
    readonly groups: readonly PlacedGroup[];
    readonly band: number;
}

const groupsBand = (ticks: AxisTicks, levels: number, lineHeight: number): number => ticks.depth + lineHeight / 2 + (ticks.under === undefined ? levels : 1) * groupLevel * lineHeight;

// Those under the plot, which `along` starts and is as long as.
function ticksUnder(axis: ChartAxis, style: AxisStyle, from: number, to: number, points: ReadonlySet<number>, slots: Slots, map: Map1, tickMap: Map1,
    sessions: Sessions | undefined, along: { readonly start: number; readonly length: number }, m: ChartMetricsResolved): PositionTicks {
    const lh = m.lineHeight;
    const { angle: asked = 0 } = style;
    const named = axis.values === 'labels';
    const groups = groupsOf(axis, named ? slots.positions : []);
    const levels = levelsOf(groups);
    const ticks = named ? nameTicks(slots.positions.map(i => [i, elementAt(axis.labels, i)] as const), asked, map, m.textWidth, lh, { width: m.width, depth: m.height / 3 })
        : horizontalTicks(axis, style, from, to, points, tickMap, sessions, m.textWidth, lh);
    return {
        ticks, band: groupsBand(ticks, levels, lh),
        groups: ticks.under !== undefined
            ? placeSpans(ticks.under, from, to, map, sessions, along, m.textWidth, ticks.depth + lh / 2, groupGap)
            : placeGroups(groups, along.start, along.length / Math.max(1, slots.places), m.textWidth,
                (level, length) => ({ away: ticks.depth + lh / 2 + (levels - 1 - level) * groupLevel * lh, widest: Math.max(0, length - groupGap) })),
    };
}

// Those beside the plots of a down axis (ADR-0753).
function ticksBeside(axis: ChartAxis, style: AxisStyle, from: number, to: number, points: ReadonlySet<number>, slots: Slots, sessions: Sessions | undefined, map: Map1,
    along: { readonly start: number; readonly length: number }, lain: LaidDown, m: ChartMetricsResolved): PositionTicks {
    const lh = m.lineHeight;
    const groups = groupsOf(axis, axis.values === 'labels' ? slots.positions : []);
    const ticks = besideTicks(axis, style, from, to, points, slots, sessions, map, m.textWidth, lh, lain.names);
    return {
        ticks, band: groupsBand(ticks, levelsOf(groups), lh),
        groups: placeGroups(groups, along.start, along.length / Math.max(1, slots.places), m.textWidth,
            (level, length) => ({ away: elementAt(lain.groups, level).away, widest: length < lh ? undefined : elementAt(lain.groups, level).widest })),
    };
}

// The map of an axis' ticks: on packed sessions a date tick (a month's start) stands at the first session on or after it (ADR-0301).
const atSession = (sessions: Sessions | undefined): Map1 => (sessions === undefined ? x => x : x => {
    const i = lowerBound(sessions.shown, x);
    return i < sessions.shown.length ? elementAt(sessions.shown, i) : NaN;
});

// Whether every tick of an axis is labelled; an axis there is none of lacks none.
const labelled = (axis: VerticalAxis | null): boolean => axis === null || axis.ticks.every(t => t[2] !== '');

// Whether the labels of an upright axis stand clear of one another: each is a line high (ADR-0941).
const standsClear = (axis: VerticalAxis | null, lineHeight: number): boolean =>
    axis === null || axis.ticks.every(([, at], i) => i === 0 || Math.abs(at - elementAt(axis.ticks, i - 1)[1]) >= lineHeight);

// What is made with as many round steps as its labels have room for above one another (ADR-0941).
function withSteps<T>(make: (count: number) => T, axesOf: (made: T) => readonly (VerticalAxis | null)[], lineHeight: number): T {
    for (let count = usualSteps; ; count--) {
        const made = make(count);
        if (count === 1 || axesOf(made).every(axis => standsClear(axis, lineHeight))) {
            return made;
        }
    }
}

// The axes with as many round steps as their labels have room for side by side (ADR-0753).
function lyingAxes(axes: (count: number) => VerticalAxes, textWidth: (text: string) => number, lineHeight: number): VerticalAxes {
    const gap = lineHeight / 2;
    // The labels that stand clear of the one before; those that do not are empty.
    const clear = (axis: VerticalAxis | null): VerticalAxis | null => {
        if (axis === null) {
            return null;
        }
        let end = -Infinity;
        return Object.freeze({ ...axis, ticks: Object.freeze(axis.ticks.map(tick => {
            const [value, at, label] = tick;
            const half = textWidth(label) / 2;
            if (at - half < end) {
                return Object.freeze([value, at, ''] as const);
            }
            end = at + half + gap;
            return tick;
        })) });
    };
    for (let count = usualSteps; ; count--) {
        const { left, right, ...rest } = axes(count);
        const [l, r] = [clear(left), clear(right)];
        if (count === 1 || (labelled(l) && labelled(r))) {
            return { left: l, right: r, ...rest };
        }
    }
}

function verticalAxes(members: readonly ChartSeries[], drawingOf: (s: ChartSeries) => SeriesDrawing, from: number, to: number, plot: Box,
    declaredIndependent: boolean, logarithmic: boolean, yFrom: number | undefined, yTo: number | undefined, lies: boolean, binned: boolean, count: number,
    codeOf: (side: AxisSide) => string | undefined,
    headroom: (side: AxisSide) => readonly LabelHeadroom[], reaching: (side: AxisSide) => readonly number[],
    breaks: { readonly asked: (side: AxisSide) => readonly AxisBreak[]; readonly gap: number }): VerticalAxes {
    const unbroken: Unbroken[] = [];
    const inRange = (x: number): boolean => x >= from && x <= to;
    const range = (side: AxisSide): AxisRange | undefined => {
        const ss = members.filter(s => s.axis === side);
        if (ss.length === 0) {
            return undefined;
        }
        const ys = ss.flatMap(s => {
            const d = drawingOf(s);
            return [
                ...d.lines.flat().filter(p => inRange(p.x)).map(p => p.y),
                ...d.markers.filter(mk => inRange(mk.x)).flatMap(mk => (mk.yBounds === undefined ? [mk.y] : [mk.y, mk.yBounds[0], mk.yBounds[1]])),
                ...d.candles.flatMap(c => reachIn(s.inBoxes, c, logarithmic)),
                // A walk that may leave zero is not held to it by its totals (ADR-0751).
                ...d.boxes.filter(b => inRange(b.x)).flatMap(reachOf),
                ...d.spans.filter(b => inRange(b.x)).flatMap(heldEnds),
                // And so is what a bar is read against (ADR-0909).
                ...(s.target === undefined ? [] : s.target.values.flatMap(t => (t.value === null || !inRange(t.x) ? [] : [toNumber(t.value)]))),
                ...d.bars.filter(b => inRange(b.x)).flatMap(b => (b.role === 'total' && !s.reachesZero ? [b.end] : [b.base, b.end])),
                ...[...d.whiskers, ...d.bands.flat()].filter(w => inRange(w.x)).flatMap(w => [w.lower, w.upper]),
            ];
        });
        const counts = binned && ys.every(Number.isInteger);
        // A line the values are read against is on the chart however far from them it lies (ADR-0814).
        ys.push(...reaching(side));
        let lo = ys.length > 0 ? least(ys) : logarithmic ? 1 : 0;
        let hi = ys.length > 0 ? greatest(ys) : logarithmic ? 10 : 1;
        // The left axis narrowed by a rectangle shows what was asked, unrounded (ADR-0290).
        const narrowed = side === 'left' && (yFrom !== undefined || yTo !== undefined);
        if (narrowed) {
            lo = yFrom ?? lo;
            hi = yTo ?? hi;
        }
        const shares = ss.some(s => s.share);
        const lengths = ss.some(s => s.backToBack);
        if (logarithmic) {
            const [dlo, dhi] = narrowed && lo > 0 && hi > lo ? [lo, hi] : decades(lo, hi);
            return { lo: dlo, hi: dhi, step: 0, zero: false, shares, lengths };
        }
        const asked = breaks.asked(side);
        const length = lies ? plot.width : plot.height;
        // Counts, and nothing between two of them (ADR-0903).
        const round = counts ? niceCounts : nice;
        // The axis without what it is asked to leave out, or `undefined` where it is whole (ADR-0945).
        const parted = (): Pick<AxisRange, 'lo' | 'hi' | 'step'> & Required<Pick<AxisRange, 'leftOut'>> | undefined => {
            if (asked.length === 0) {
                return undefined;
            }
            const within = [...ys, ...ss.flatMap(s => insideOf(drawingOf(s), inRange))].filter(v => v >= lo && v <= hi);
            const made = broken(asked, { lo, hi, exact: narrowed, values: within, labels: headroom(side), length, gap: breaks.gap, count, round });
            unbroken.push(...made.unbroken);
            return made.scale === null ? undefined : made.scale;
        };
        if (narrowed && hi > lo) {
            const left = parted();
            return left === undefined ? { lo, hi, step: nice(lo, hi, count).step, zero: lo <= 0 && hi >= 0, shares, lengths }
                : { ...left, zero: lo <= 0 && hi >= 0 && !isLeftOut(left, 0), shares, lengths };
        }
        if (shares) {
            const [plain, mirrored] = [ss.some(s => !s.mirrored), ss.some(s => s.mirrored)];
            // Two wholes back to back share the plot, and each has the room the labels past either need (ADR-0955).
            const end = roomOverWhole(headroom(side), plain && mirrored ? length / 2 : length);
            return { lo: mirrored ? -end : 0, hi: plain ? end : 0, step: nice(mirrored ? -1 : 0, plain ? 1 : 0, count).step, zero: true, shares, lengths };
        }
        if (ss.some(s => s.reachesZero)) {
            lo = Math.min(lo, 0);
            hi = Math.max(hi, 0);
        }
        const left = parted();
        const n = left === undefined ? niceWithLabels(lies ? round : orItsEnds(round), lo, hi, count, headroom(side), length) : { min: left.lo, max: left.hi, step: left.step };
        // Away from zero, a total that ends on the axis' foot, or its head where negative, would have no bar to
        // see: the axis goes one step further (ADR-0751).
        const ends = ss.flatMap(s => drawingOf(s).bars.filter(b => b.role === 'total' && inRange(b.x)).map(b => b.end));
        const min = n.min > 0 && ends.some(end => end - n.min < n.step / 2) ? Math.max(0, n.min - n.step) : n.min;
        const max = n.max < 0 && ends.some(end => n.max - end < n.step / 2) ? Math.min(0, n.max + n.step) : n.max;
        const leftOut = left === undefined ? [] : left.leftOut;
        return { lo: min, hi: max, step: n.step, zero: min <= 0 && max >= 0 && !isLeftOut({ leftOut }, 0), shares, lengths, leftOut };
    };
    let l = range('left');
    let r = range('right');
    // A logarithmic axis has no zero to align (ADR-0290).
    if (logarithmic) {
        return {
            left: l === undefined ? null : logAxis('left', l.lo, l.hi, plot, lies, codeOf('left')),
            right: r === undefined ? null : logAxis('right', r.lo, r.hi, plot, lies, codeOf('right')),
            independent: false, unbroken,
        };
    }
    let independent = false;
    if (l !== undefined && r !== undefined) {
        if (declaredIndependent || !l.zero || !r.zero) {
            independent = true;
        } else {
            // Zero at the same height on both sides (ADR-0251): each axis is stretched until its share
            // below zero is the larger of the two.
            const shares = [below(l.lo, l.hi), below(r.lo, r.hi)];
            // One wholly below zero would leave no height to the other's values above it: zero stands in the middle then.
            const share = greatest(shares) >= 1 && least(shares) < 1 ? 0.5 : greatest(shares);
            l = stretch(l, share);
            r = stretch(r, share);
        }
    }
    return {
        left: l === undefined ? null : linearAxis('left', l, plot, lies, codeOf('left'), breaks.gap),
        right: r === undefined ? null : linearAxis('right', r, plot, lies, codeOf('right'), breaks.gap),
        independent, unbroken,
    };
}

interface LabelHeadroom {
    readonly side: LabelledPoint['side'];
    readonly height: number;
    readonly room: number;
}

// Where there is room for one step alone, the ends of the usual scale, whose round steps no one step this long would keep to: from 0 to 300 and
// not to 500 (ADR-0941). It is a step from zero, so any other scale is as `round` has it.
const orItsEnds = (round: typeof nice): typeof nice => (lo, hi, count) => {
    const { min, max } = round(lo, hi, usualSteps);
    return count === 1 && (min === 0 || max === 0) ? { min, max, step: max - min } : round(lo, hi, count);
};

// Round steps from `lo` to `hi`, and as many more as the labels above the highest and below the lowest of the points
// need inside the plot (ADR-0813), never past zero for a label's sake.
function niceWithLabels(round: typeof nice, lo: number, hi: number, count: number, labels: readonly LabelHeadroom[], height: number): NiceTicks {
    let n = round(lo, hi, count);
    const above = labels.filter(l => l.side === 'above');
    const below = labels.filter(l => l.side === 'below');
    if (above.length + below.length === 0 || height <= 4 * greatest(labels.map(l => l.room))) {
        return n;
    }
    // A step more makes every pixel worth more, so the room is asked for again; three times settles it.
    for (let i = 0; i < 3; i++) {
        const pixel = (n.max - n.min) / height;
        const top = above.length === 0 ? hi : Math.max(hi, greatest(above.map(l => l.height + l.room * pixel)));
        const foot = below.length === 0 ? lo : Math.min(lo, least(below.map(l => l.height - l.room * pixel)));
        const [from, to] = [lo >= 0 ? Math.max(0, foot) : foot, hi <= 0 ? Math.min(0, top) : top];
        if (from >= n.min && to <= n.max) {
            break;
        }
        n = round(Math.min(from, n.min), Math.max(to, n.max), count);
    }
    return n;
}

// Where an axis of shares ends (ADR-0901): at the whole, or as far over it as the labels that stand there need, where they leave a plot to see.
function roomOverWhole(labels: readonly LabelHeadroom[], height: number): number {
    // A mirrored bar's label stands below it (ADR-0955).
    const past = labels.filter(l => (l.side === 'above' || (l.side === 'below' && l.height < 0)) && height > 4 * l.room);
    return greatest([1, ...past.map(l => (Math.abs(l.height) * height) / (height - l.room - clearOfFrame))]);
}

// What such a label keeps between itself and the plot's frame, in pixels.
const clearOfFrame = 4;

// How far what is drawn at a series' point reaches from it, which its label stands clear of.
const labelReach = (s: ChartSeries, lineHeight: number): number =>
    (s.sizeBy !== undefined ? maxRadius(lineHeight) : s.kind === 'priceRange' ? 0 : lineHeight / 5);

/** Whether the axis shows a height; one narrowed by a rectangle does not show every one (ADR-0290), and none shows what it leaves out (ADR-0945). */
export function onAxis(axis: VerticalAxis, height: number): boolean {
    const reach = Math.abs(axis.max - axis.min) * 1e-9;
    return height >= axis.min - reach && height <= axis.max + reach && !isLeftOut(axis, height);
}

// The values a Reference Line's axis reaches to (ADR-0814).
function valuesOf(line: ReferenceLine): number[] {
    const { from, to } = endsOf(line);
    return [from, to].filter(v => v !== undefined);
}

// The axis the values stand along, as a sentence names it.
const valuesAxis = (down: boolean): string => (down ? 'The values\' axis' : 'The vertical axis');

// A Reference Line at zero or below, which a logarithmic axis that must reach it cannot place.
function referenceBelowZero(lines: readonly ReferenceLine[], visible: readonly ChartSeries[], down: boolean): string | undefined {
    for (const line of lines.filter(l => l.axis !== 'positions' && l.reach !== false && visible.some(s => s.panel === l.panel && s.axis === l.axis))) {
        const value = valuesOf(line).find(v => !(v > 0));
        if (value !== undefined) {
            return `${valuesAxis(down)} stays proportional: '${line.name}' stands at ${writeReference(line, value, Math.abs(value), undefined)}, which a logarithmic axis cannot place.`;
        }
    }
    return undefined;
}

// The box between two places along an axis that runs across or, `standing`, up the plot, whichever of the two is the greater.
const bandBox = (standing: boolean, a: number, b: number, plot: Box): Box => Object.freeze(standing
    ? { x: Math.min(a, b), y: plot.y, width: Math.abs(b - a), height: plot.height }
    : { x: plot.x, y: Math.min(a, b), width: plot.width, height: Math.abs(b - a) });

// A line through the whole plot at `at`: from its head to its foot where it stands, or from side to side.
const throughPlot = (standing: boolean, at: number, plot: Box): ReferenceStroke => Object.freeze(standing
    ? { x1: at, y1: plot.y, x2: at, y2: plot.y + plot.height }
    : { x1: plot.x, y1: at, x2: plot.x + plot.width, y2: at });

// A Reference Line of a value axis on `plot`, which stands where the values run across (ADR-0753); with neither a line nor
// a band where the axis shows none of it.
function valuePiece(line: ReferenceLine, axis: VerticalAxis, plot: Box): ReferencePiece {
    const { from, to } = endsOf(line);
    const says = sayReference(line, v => writeReference(line, v, axis.max - axis.min, axis.formatCode));
    const lines = [...new Set(valuesOf(line))].filter(v => onAxis(axis, v)).map(v => throughPlot(axis.lies, yOf(axis, v, plot), plot));
    const away = lines.length === 0 && ((from !== undefined && from > axis.max) || (to !== undefined && to < axis.min)
        || (from !== undefined && to !== undefined && axis.leftOut.some(b => from > b.from && to < b.to)));
    const inside = (v: number): number => yOf(axis, Math.min(Math.max(v, axis.min), axis.max), plot);
    return { line, says, text: says, standing: axis.lies, lines, band: line.at !== undefined || away ? null : bandBox(axis.lies, inside(to ?? axis.max), inside(from ?? axis.min), plot) };
}

/** A Reference Line on the axis of the positions, in pixels along it. */
interface PositionLine {
    readonly line: ReferenceLine;
    readonly says: string;
    // A band's reach along the axis, or `null` for a line at one position.
    readonly band: readonly [first: number, last: number] | null;
    // The line, or a band's ends the range shows.
    readonly xs: readonly number[];
}

// Where a line stands along the positions' axis, or `undefined` where the range shows none of it: a position is a category's slot, the whole
// of it for a band, on an axis of categories.
function positionReach(line: ReferenceLine, axis: ChartAxis, first: number, last: number, map: Map1, slots: Slots | undefined, plotWidth: number):
    Pick<PositionLine, 'band' | 'xs'> | undefined {
    const ends = endsOf(line);
    const [from, to] = [ends.from, ends.to].map(at => (at === undefined ? undefined : standsAt(axis, at)));
    if (slots !== undefined) {
        const own = slots.positions.filter(x => (from === undefined || x >= from) && (to === undefined || x <= to));
        const [a, b] = [own[0], own[own.length - 1]];
        if (a === undefined || b === undefined) {
            return undefined;
        }
        const half = (x: number): number => slots.widthOf(x) * plotWidth / slots.places / 2;
        const band = [map(a) - half(a), map(b) + half(b)] as const;
        return line.at !== undefined ? { band: null, xs: [map(a)] } : { band, xs: shownEnds(from, to, first, last, band) };
    }
    if ((from !== undefined && from > last) || (to !== undefined && to < first)) {
        return undefined;
    }
    const inside = (x: number): number => map(Math.min(Math.max(x, first), last));
    const band = [inside(from ?? first), inside(to ?? last)] as const;
    return line.at !== undefined ? { band: null, xs: [band[0]] } : { band, xs: shownEnds(from, to, first, last, band) };
}

const shownEnds = (from: number | undefined, to: number | undefined, first: number, last: number, band: readonly [number, number]): number[] =>
    [...(from !== undefined && from >= first ? [band[0]] : []), ...(to !== undefined && to <= last ? [band[1]] : [])];

// One on the axis of the positions, which stands but where they run down.
function positionPiece({ line, says, band, xs }: PositionLine, plot: Box, labels: boolean, down: boolean): ReferencePiece {
    return {
        line, says, text: labels ? line.name : null, standing: !down,
        lines: xs.map(x => throughPlot(!down, x, plot)),
        band: band === null ? null : bandBox(!down, band[0], band[1], plot),
    };
}

// A line to draw down from the strip (ADR-0815): through every panel, or to the height a series holds there.
interface AskedStem {
    readonly x: number;
    readonly tone: EventStem['tone'];
    readonly of: { readonly series: ChartSeries; readonly at: number; readonly height: number } | null;
    // Whether its dot has a name: one that has none draws no line, so the lines are as few as the names.
    readonly named: boolean;
}

// What a strip's dots draw: a line for the marks of a dot that are about no series, and a point for each the others are about. A mark whose
// series holds no value there is drawn as one about none, and is answered in `afloat`.
function askedStems(dots: readonly LaidEventMark[], { series, eventMarks }: ChartDefinition, placeOf: Map1, heightOf: (s: ChartSeries, at: number) => number | undefined):
    { readonly stems: readonly AskedStem[]; readonly afloat: readonly number[] } {
    const stems: AskedStem[] = [];
    const afloat: number[] = [];
    for (const { events, text } of dots) {
        const named = text !== null;
        const through: ShownEvent[] = [];
        const points = new Map<string, { readonly first: ShownEvent; readonly own: EventMark[]; readonly of: NonNullable<AskedStem['of']> }>();
        for (const e of events) {
            const mark = elementAt(eventMarks, e.event);
            const of = series.find(s => s.id === mark.series);
            const at = placeOf(mark.at);
            const height = of === undefined ? undefined : heightOf(of, at);
            if (of === undefined || height === undefined) {
                through.push(e);
                if (of !== undefined) {
                    afloat.push(e.event);
                }
                continue;
            }
            // Two marks half a pixel apart end at one ring.
            const key = JSON.stringify([of.id, Math.floor(e.x * 2)]);
            const point = points.get(key);
            if (point === undefined) {
                points.set(key, { first: e, own: [mark], of: { series: of, at, height } });
            } else {
                point.own.push(mark);
            }
        }
        const [first] = through;
        if (first !== undefined) {
            stems.push({ x: first.x, tone: toneOf(through.map(e => elementAt(eventMarks, e.event))), of: null, named });
        }
        for (const p of points.values()) {
            stems.push({ x: p.first.x, tone: toneOf(p.own), of: p.of, named });
        }
    }
    return { stems, afloat };
}

// The panel's marks, by pixel column, which its labels never cover (ADR-0813): its markers, and the end of each bar, which says
// what the bar's value is.
function markColumns(pieces: readonly SeriesPiece[], plot: Box, lineHeight: number, down: boolean): DrawnColumns {
    const columns = new DrawnColumns(plot);
    const box = boxOn(columns, down);
    for (const p of pieces) {
        for (const mk of p.markers) {
            const r = mk.radius ?? lineHeight / 5;
            box(mk.x - r, mk.y - r, mk.x + r, mk.y + r);
        }
        for (const b of p.bars) {
            box(b.x - b.halfWidth, b.endY - 1, b.x + b.halfWidth, b.endY + 1);
        }
    }
    return columns;
}

// The panel's bars, by pixel column, no longer one of which a bar's label stands over (ADR-0817).
function barColumns(pieces: readonly SeriesPiece[], plot: Box, down: boolean): DrawnColumns {
    const columns = new DrawnColumns(plot);
    const box = boxOn(columns, down);
    for (const b of pieces.flatMap(p => p.bars)) {
        box(b.x - b.halfWidth, b.baseY, b.x + b.halfWidth, b.endY);
    }
    return columns;
}

// The sides of a point where the axis runs down (ADR-0817): what is larger stands to the right, and what is later below.
const turned: Readonly<Record<LabelSide, LabelSide>> = { above: 'right', below: 'left', left: 'above', right: 'below' };

// A box on the columns by its reach along the positions' axis and along the values', which change places on a down axis (ADR-0753).
const boxOn = (columns: DrawnColumns, down: boolean) => (x0: number, y0: number, x1: number, y1: number): void => {
    if (down) {
        columns.box(Math.min(y0, y1), x0, Math.max(y0, y1), x1);
    } else {
        columns.box(x0, y0, x1, y1);
    }
};

// What the panel's series draw and its line at zero, by pixel column, for its labels to cross the least of (ADR-0813).
function drawnColumns(pieces: readonly SeriesPiece[], plot: Box, zeroY: number | null, down: boolean): DrawnColumns {
    const columns = new DrawnColumns(plot);
    const box = boxOn(columns, down);
    if (pieces.length > 0 && zeroY !== null) {
        const { x1, y1, x2, y2 } = throughPlot(down, zeroY, plot);
        columns.line([{ x: x1, y: y1 }, { x: x2, y: y2 }]);
    }
    for (const p of pieces) {
        for (const l of [...p.lines, ...p.forecastLines]) {
            columns.line(down ? l.map(({ x, y }) => ({ x: y, y: x })) : l);
        }
        for (const b of p.bars) {
            box(b.x - b.halfWidth, b.baseY, b.x + b.halfWidth, b.endY);
        }
        for (const b of standingIn(p)) {
            box(b.x - b.halfWidth, b.top, b.x + b.halfWidth, b.foot);
        }
        for (const c of p.candles) {
            columns.box(c.x, c.highY, c.x, c.lowY);
            columns.box(c.x - c.halfWidth, c.openY ?? c.closeY, c.x + c.halfWidth, c.closeY);
        }
        for (const w of p.whiskers) {
            box(w.x, w.lower, w.x, w.upper);
        }
        for (const e of p.edges) {
            columns.line([{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }]);
        }
    }
    return columns;
}

// What a drawing holds between the ends its axis reaches to: the open and the close of a candle, and the quartiles of a box. A break hides none of them (ADR-0945).
const insideOf = ({ candles, boxes }: SeriesDrawing, inRange: (x: number) => boolean): number[] => [
    ...candles.flatMap(c => (c.open === null ? [c.close] : [c.open, c.close])),
    ...boxes.filter(b => inRange(b.x)).flatMap(b => [b.low, b.lowerQuartile, b.median, b.upperQuartile, b.high, ...(b.mean === null ? [] : [b.mean]), ...b.beyond, ...b.values,
        ...b.outline.filter(o => o.density > 0).map(o => o.value)]),
];

// What a panel's Notes say of the breaks on its axis, and of those it does not draw (ADR-0945).
function breakNotes(axes: readonly (VerticalAxis | null)[], unbroken: readonly Unbroken[], down: boolean): string[] {
    const [name, reach] = [valuesAxis(down), down ? 'lengths' : 'heights'];
    return axes.flatMap(axis => {
        if (axis === null) {
            return [];
        }
        const write = (v: number): string => writeTick(v, digitsOfTick(v), axis.formatCode);
        const says = axis.leftOut.map(b => `${write(b.from)} to ${write(b.to)}`);
        return [
            ...(says.length === 0 ? [] : [`${name} leaves out ${says.join(' and ')}: ${reach} across the ${says.length === 1 ? 'break' : 'breaks'} do not compare.`]),
            ...unbroken.map(b => `${name} is drawn whole from ${write(b.from)} to ${write(b.to)}: ${write(b.value)} stands there.`),
        ];
    });
}

// The axis a series reads on, which `verticalAxes` laid out because the series is there.
function axisFor(s: ChartSeries, left: VerticalAxis | null, right: VerticalAxis | null): VerticalAxis {
    const axis = s.axis === 'right' ? right : left;
    if (axis === null) {
        throw new Error(`Internal: '${s.id}' reads on the ${s.axis} axis, which was not laid out.`);
    }
    return axis;
}

const below = (lo: number, hi: number): number => (hi === lo ? 0 : -lo / (hi - lo));

function stretch(a: AxisRange, share: number): AxisRange {
    if (share >= 1) {
        return { ...a, lo: Math.min(a.lo, -a.step), hi: 0, zero: true };
    }
    if (below(a.lo, a.hi) < share) {
        return { ...a, lo: -share * a.hi / (1 - share), zero: true };
    }
    if (below(a.lo, a.hi) > share) {
        return { ...a, hi: -a.lo * (1 - share) / share, zero: true };
    }
    return a;
}

function linearAxis(side: AxisSide, a: AxisRange, plot: Box, lies: boolean, formatCode: string | undefined, gap = 0): VerticalAxis {
    const { leftOut = [] } = a;
    const bare: VerticalAxis = { side, min: a.lo, max: a.hi, ticks: [], broken: !a.zero, leftOut, gap: leftOut.length === 0 ? 0 : gap, logarithmic: false, lies, backToBack: a.lengths, ...(formatCode === undefined ? {} : { formatCode }) };
    const digits = digitsOfStep(a.step, a.lo, a.hi);
    const ticks: VerticalTick[] = [];
    // Each part of the axis on its own, so that what lies between them costs nothing (ADR-0945).
    for (let part = 0; part <= leftOut.length; part++) {
        const [before, after] = [leftOut[part - 1], leftOut[part]];
        const [from, to] = [before === undefined ? a.lo : before.to, after === undefined ? a.hi : after.from];
        const steps: number[] = [];
        for (let t = Math.ceil(from / a.step - 1e-9) * a.step; t <= to + a.step * 1e-9; t += a.step) {
            // Never "-0".
            steps.push(roundToDigits(t, 12) + 0);
        }
        // An end that was written need stand on no step. It is said all the same, and a step too near it gives way.
        const ends = [...(before === undefined ? [] : [from]), ...(after === undefined || lies ? [] : [to])].filter(end => steps.every(v => Math.abs(v - end) > a.step * 1e-9));
        const values = [...steps.filter(v => ends.every(end => Math.abs(v - end) > a.step * 0.499)), ...ends].toSorted((one, other) => one - other);
        for (const value of values) {
            // Side by side there is room for one label at a break: the one the axis goes on from.
            if ((a.shares && (value < (a.lengths ? -1 : 0) || value > 1)) || (lies && value === after?.from)) {
                continue;
            }
            const own = ends.includes(value) ? { ...digits, places: Math.max(digits.places, digitsOfTick(value).places) } : digits;
            ticks.push(Object.freeze([value, yOf(bare, value, plot), writeTick(writtenOn(bare, value), own, formatCode)] as const));
        }
    }
    return Object.freeze({ ...bare, ticks: Object.freeze(ticks) });
}

function logAxis(side: AxisSide, lo: number, hi: number, plot: Box, lies: boolean, formatCode: string | undefined): VerticalAxis {
    const bare: VerticalAxis = { side, min: lo, max: hi, ticks: [], broken: false, leftOut: [], gap: 0, logarithmic: true, lies, backToBack: false, ...(formatCode === undefined ? {} : { formatCode }) };
    const ticks = logSteps(lo, hi).map(t => Object.freeze([t, yOf(bare, t, plot), writeTick(t, digitsOfTick(t), formatCode)] as const));
    return Object.freeze({ ...bare, ticks: Object.freeze(ticks) });
}

// A level's points are marked when its marker key asks for it, or when they are the quotes an
// Interpolated series is drawn through, which the markers tell apart from the curve (ADR-0257). A step's
// ends are always marked: filled and open say which end takes the value (ADR-0253). A point no line reaches is marked
// whatever this says: it would not be on the chart at all.
function marked(s: ChartSeries, visible: readonly ChartSeries[]): boolean {
    return s.kind !== 'level' || s.keys?.marker !== undefined || s.interpolated
        || visible.some(o => o.id !== s.id && o.interpolated && o.effectiveKeys.colour === s.effectiveKeys.colour);
}

/**
 * Whether `s` is a line with no marker on its points, whatever is hidden, which its swatch shows it by. A Level of a Stack is an area,
 * and around a middle a shape has a dot at every name (ADR-0960).
 */
export const isUnmarked = (s: ChartSeries, { polar, series }: ChartDefinition): boolean => polar === undefined && !isStackedLevel(s) && !marked(s, series);

interface PieceParts {
    readonly lines?: readonly (readonly DrawnPoint[])[];
    readonly forecastLines?: readonly (readonly DrawnPoint[])[];
    readonly forecastLineStyle?: number;
    readonly markers?: readonly DrawnMarker[];
    readonly extrapolated?: readonly (readonly [number, number])[];
    readonly thinned?: readonly PixelSummary[];
    readonly candles?: readonly PlacedCandle[];
    readonly bricks?: readonly PlacedBrick[];
    readonly period?: CandlePeriod;
    readonly volumes?: readonly PlacedVolume[];
    readonly whiskers?: readonly DrawnWhisker[];
    readonly bands?: readonly (readonly DrawnWhisker[])[];
    readonly intervalMeaning?: string | null;
    readonly colourDiverging?: boolean;
    readonly edges?: readonly DrawnEdge[];
    readonly bars?: readonly PlacedBar[];
    readonly targets?: readonly PlacedTarget[];
    readonly boxes?: readonly PlacedBox[];
    readonly spans?: readonly PlacedSpan[];
    readonly joins?: readonly PlacedJoin[];
    readonly areas?: readonly PlacedArea[];
}

function pieceOf(s: ChartSeries, look: SeriesLook, name: string, interpolated: boolean, parts: PieceParts): SeriesPiece {
    const {
        lines = [], forecastLines = [], forecastLineStyle: forecastStyle = 0, markers = [], extrapolated = [], thinned = [], candles = [], bricks = [], period = 'row', volumes = [], whiskers = [], bands = [],
        intervalMeaning = null, colourDiverging = false, edges = [], bars = [], targets = [], boxes = [], spans = [], joins = [], areas = [],
    } = parts;
    return Object.freeze({
        id: s.id, name, keys: s.effectiveKeys, look, kind: s.kind, interpolated,
        lines: Object.freeze(lines), forecastLines: Object.freeze(forecastLines), forecastLineStyle: forecastStyle,
        markers: Object.freeze(markers), extrapolated: Object.freeze(extrapolated), thinned: Object.freeze(thinned),
        candles: Object.freeze(candles), bricks: Object.freeze(bricks), period, volumes: Object.freeze(volumes), whiskers: Object.freeze(whiskers), bands: Object.freeze(bands),
        intervalMeaning, colourDiverging, edges: Object.freeze(edges), bars: Object.freeze(bars), targets: Object.freeze(targets), boxes: Object.freeze(boxes), spans: Object.freeze(spans), joins: Object.freeze(joins),
        stacked: isStackedLevel(s), areas: Object.freeze(areas),
    });
}

function piece(s: ChartSeries, look: SeriesLook, isMarked: boolean, drawing: SeriesDrawing, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number,
    dpr: number, devicePixels: number, across: Across, radius: number, period: CandlePeriod, forecastStyle: number): SeriesPiece {
    const y = (v: number): number => yOf(axis, v, plot);
    if (s.kind === 'priceRange') {
        return pieceOf(s, look, s.name, s.interpolated, {
            period,
            bricks: s.inBoxes === undefined ? [] : bricksOf(s.inBoxes, drawing.candles, axis, plot, across, dpr),
            candles: drawing.candles.map(c => {
                const [x, half] = across(c);
                return Object.freeze({
                    x, halfWidth: half, openY: c.open === null ? null : y(c.open), highY: y(c.high), lowY: y(c.low), closeY: y(c.close),
                    rising: c.rising, unchanged: c.unchanged, rows: c.rows, from: c.from, to: c.to,
                });
            }),
        });
    }

    const inX = (x: number): boolean => x >= from && x <= to;
    // What the axis does not show is not drawn: a mark outside it is left out, and a line is cut at its
    // edge (a rectangle narrows the left axis, ADR-0290).
    const shown = (v: number): boolean => onAxis(axis, v);
    const inRange = seriesDrawing(
        drawing.lines.map(l => l.filter(p => inX(p.x))).filter(l => l.length > 1).flatMap(l => clipLine(l, axis.min, axis.max, axis.logarithmic)),
        drawing.markers.filter(mk => inX(mk.x) && shown(mk.y)));
    if (s.kind === 'observation') {
        const clampY = (v: number): number => y(Math.min(Math.max(v, axis.min), axis.max));
        const clampX = (v: number): number => map(Math.min(Math.max(v, from), to));
        return pieceOf(s, look, s.name, s.interpolated, {
            markers: mergedMarks(inRange.markers.map(mk => Object.freeze({
                ...mk,
                x: map(mk.x),
                y: y(mk.y),
                // A whisker stops at the plot's edge when the range is narrowed past it (ADR-0304).
                ...(mk.yBounds === undefined ? {} : { yBounds: ordered(clampY(mk.yBounds[0]), clampY(mk.yBounds[1])) }),
                ...(mk.xBounds === undefined ? {} : { xBounds: ordered(clampX(mk.xBounds[0]), clampX(mk.xBounds[1])) }),
                ...(mk.radius === undefined ? {} : { radius: Math.max(0.75, mk.radius * radius) }),
            })), dpr),
            colourDiverging: s.colourBy?.centre !== undefined,
            edges: edgePixels(s, map, y, plot),
        });
    }
    const start = axis.lies ? plot.y : plot.x;
    const toPixel = (x: number): number => (map(x) - start) * dpr;
    const thinned = thin(inRange, toPixel, devicePixels);
    const [whiskers, bands] = intervals(
        drawing.whiskers.filter(w => inX(w.x)),
        drawing.bands.map(b => b.filter(w => inX(w.x))).filter(b => b.length > 0),
        toPixel, devicePixels);
    const px = (p: DrawnPoint): DrawnPoint => Object.freeze({ x: map(p.x), y: y(p.y) });
    const wpx = (w: DrawnWhisker): DrawnWhisker => Object.freeze({ x: map(w.x), lower: y(w.lower), upper: y(w.upper) });
    // Parted after Thinning, so a pixel holds what it held whichever side of a forecast its points lie on (ADR-0812).
    const [measured, expected] = partLines(thinned.drawing.lines, forecastReaches(s));
    return pieceOf(s, look, s.name, s.interpolated, {
        lines: measured.map(l => Object.freeze(l.map(px))),
        forecastLines: expected.map(l => Object.freeze(l.map(px))),
        forecastLineStyle: forecastStyle,
        markers: (isMarked ? thinned.drawing.markers : alone(thinned.drawing)).map(mk => Object.freeze({
            ...mk, x: map(mk.x), y: y(mk.y),
            // A Level's forecast is an outline; a step's ends say which side the value is taken at (ADR-0253).
            ...(s.kind === 'level' && forecastAt(s, mk.x) !== undefined ? { filled: false } : {}),
        })),
        extrapolated: s.segments.filter(g => g.extrapolated === true).map(g => Object.freeze([map(Math.max(g.from, from)), map(Math.min(g.to, to))] as const)),
        thinned: thinnedThrough(s.thinned.filter(t => t.to >= from && t.from <= to), thinned.thinned, keptIn(s, inRange.lines)),
        whiskers: whiskers.map(wpx),
        bands: bands.map(b => Object.freeze(b.map(wpx))),
        intervalMeaning: s.interval === undefined ? null : s.interval.meaning,
    });
}

// The positions a series' lines have a point at: of stairs each once, and none where the range cuts them (ADR-0944).
function keptIn(s: ChartSeries, lines: readonly (readonly DrawnPoint[])[]): readonly number[] {
    const xs = lines.flatMap(l => l.map(p => p.x));
    if (s.held === undefined) {
        return xs;
    }
    const own = new Set(s.points.map(p => p.x));
    return [...new Set(xs)].filter(x => own.has(x));
}

// A stacked Level as the axes and the labels take it: a line and a marker at what it and the ones before it come to.
function standingDrawing({ points }: StandingLevel): SeriesDrawing {
    return seriesDrawing([points.map(p => Object.freeze({ x: p.x, y: p.end }))], points.filter(p => p.own).map(p => marker(p.x, p.end, true, { point: p.point })));
}

// Where a Stack's positions are in pixels, each a whole number along it and what is between two a fraction of the way (ADR-0900): straight there is
// straight on the chart, whatever the axis' scale.
const alongStack = ({ positions }: StandingStack, map: Map1): Map1 => at => {
    const k = Math.floor(at);
    const x = map(elementAt(positions, k));
    return at === k ? x : x + (at - k) * (map(elementAt(positions, k + 1)) - x);
};

// The first and the last of a Stack's positions from one to another.
const shownOf = ({ positions }: StandingStack, from: number, to: number): readonly [first: number, last: number] => {
    const past = lowerBound(positions, to);
    return [lowerBound(positions, from), positions[past] === to ? past : past - 1];
};

function areaPiece(s: ChartSeries, look: SeriesLook, isMarked: boolean, stack: StandingStack, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number,
    dpr: number, devicePixels: number, forecastStyle: number): SeriesPiece {
    const { points, areas } = defined(stack.series.get(s.id), `the areas of '${s.id}'`);
    const [first, last] = shownOf(stack, from, to);
    const start = axis.lies ? plot.y : plot.x;
    const along = alongStack(stack, map);
    const toPixel = (at: number): number => (along(at) - start) * dpr;
    const px = (p: DrawnPoint): DrawnPoint => Object.freeze({ x: along(p.x), y: yOf(axis, p.y, plot) });
    const shown = areas.map(knots => knots.flatMap(k => (k.at >= first && k.at <= last ? [Object.freeze({ x: k.at, y: k.end, base: k.base })] : []))).filter(knots => knots.length > 1);
    const standing = points.filter(p => p.own && p.x >= from && p.x <= to);
    const reaches = forecastReaches(s).map(([a, b]) => [lowerBound(stack.positions, a), lowerBound(stack.positions, b)] as const);
    const { drawing } = thin(seriesDrawing(
        shown.flatMap(knots => clipLine(knots, axis.min, axis.max, false)),
        standing.filter(p => onAxis(axis, p.end)).map(p => marker(lowerBound(stack.positions, p.x), p.end, forecastAt(s, p.x) === undefined, { point: p.point }))), toPixel, devicePixels);
    const [measured, expected] = partLines(drawing.lines, reaches);
    // Each edge is thinned by itself, so that two areas' shared one stays one.
    const edge = (line: readonly DrawnPoint[]): readonly DrawnPoint[] => Object.freeze(thinnedLine(heldLine(line, axis.min, axis.max), toPixel).map(px));
    const placed = partLines(shown, reaches).flatMap((parts, i) => parts.map((knots): PlacedArea =>
        Object.freeze({ outer: edge(knots), inner: edge(knots.map(({ x, base }) => ({ x, y: base }))), forecast: i === 1 })));
    // What a pixel holds is of the series' own values, and not of the heights they stand at.
    const own = thin(seriesDrawing([standing.map(p => Object.freeze({ x: p.x, y: toNumber(p.value) }))], []), x => (map(x) - start) * dpr, devicePixels).thinned;
    return pieceOf(s, look, s.name, false, {
        lines: measured.map(l => Object.freeze(l.map(px))),
        forecastLines: expected.map(l => Object.freeze(l.map(px))),
        forecastLineStyle: forecastStyle,
        markers: (isMarked ? drawing.markers : alone(drawing)).map(mk => Object.freeze({ ...mk, ...px(mk) })),
        thinned: own,
        areas: placed,
    });
}

// A line kept from `lo` to `hi`: where it leaves them it runs along the edge it crossed, as the area it bounds is cut there.
function heldLine(line: readonly DrawnPoint[], lo: number, hi: number): readonly DrawnPoint[] {
    const held = (y: number): number => Math.min(Math.max(y, lo), hi);
    return line.flatMap((p, i) => {
        const q = line[i - 1];
        const crossed = q === undefined ? [] : [lo, hi].filter(edge => (q.y < edge && p.y > edge) || (q.y > edge && p.y < edge))
            .map(edge => ({ x: q.x + (p.x - q.x) * (edge - q.y) / (p.y - q.y), y: edge })).toSorted((a, b) => a.x - b.x);
        return [...crossed, { x: p.x, y: held(p.y) }];
    });
}

/** Whether a pointer at `x` along the positions and `y` along the values is inside an area (ADR-0900). */
export function isInArea({ outer, inner }: PlacedArea, x: number, y: number): boolean {
    const [ends, starts] = [heightsWithin(outer, x, x).heights, heightsWithin(inner, x, x).heights];
    return ends.length > 0 && starts.length > 0 && y >= least([...ends, ...starts]) && y <= greatest([...ends, ...starts]);
}

// From where to where a series' areas follow one another without a gap, on either side of zero and measured or not.
function runsOf(areas: readonly PlacedArea[]): readonly (readonly [from: number, to: number])[] {
    const runs: [from: number, to: number][] = [];
    for (const [from, to] of areas.map(({ outer }) => [elementAt(outer, 0).x, elementAt(outer, outer.length - 1).x] as const).toSorted((p, q) => p[0] - q[0])) {
        const run = runs.at(-1);
        if (run === undefined || from > run[1]) {
            runs.push([from, to]);
        } else {
            run[1] = Math.max(run[1], to);
        }
    }
    return runs;
}

// The room inside a series' areas about `x` for a label that takes `length` along the positions, moved in from the ends of the plot and of the areas
// that go on there without a gap: from the lowest their upper edge comes to there to the highest their lower one does, and none where they are shorter than the label.
function insideArea(areas: readonly PlacedArea[], runs: ReturnType<typeof runsOf>, x: number, length: number, plotted: readonly [start: number, end: number]):
    { readonly x: number; readonly halfWidth: number; readonly from: number; readonly to: number } {
    const [first, last] = runs.find(([from, to]) => from <= x && x <= to) ?? plotted;
    const [start, end] = [Math.max(first, plotted[0]), Math.min(last, plotted[1])];
    const centre = Math.min(Math.max(x, start + length / 2), end - length / 2);
    const [a, b] = [centre - length / 2, centre + length / 2];
    let covered = 0;
    let [from, to] = [-Infinity, Infinity];
    for (const { outer, inner } of areas) {
        const [ends, starts] = [heightsWithin(outer, a, b), heightsWithin(inner, a, b)];
        if (ends.heights.length === 0 || starts.heights.length === 0) {
            continue;
        }
        covered += ends.length;
        const [upper, lower] = least(ends.heights) + greatest(ends.heights) <= least(starts.heights) + greatest(starts.heights) ? [ends, starts] : [starts, ends];
        from = Math.max(from, greatest(upper.heights));
        to = Math.min(to, least(lower.heights));
    }
    // Not for a hundredth of a pixel the ends were rounded by.
    return covered < length - 0.01 || to <= from ? { x: centre, halfWidth: length / 2, from: 0, to: 0 } : { x: centre, halfWidth: length / 2, from, to };
}

// The heights a line comes to from `a` to `b`, its own points' and those at the two ends, and how much of the way it reaches.
function heightsWithin(line: readonly DrawnPoint[], a: number, b: number): { readonly heights: readonly number[]; readonly length: number } {
    const heights: number[] = [];
    let length = 0;
    // The first of its points, which run from left to right, that is not before `a`.
    let i = 0;
    for (let high = line.length; i < high;) {
        const middle = Math.floor((i + high) / 2);
        if (elementAt(line, middle).x < a) {
            i = middle + 1;
        } else {
            high = middle;
        }
    }
    for (i = Math.max(i, 1); i < line.length; i++) {
        const [p, q] = [elementAt(line, i - 1), elementAt(line, i)];
        if (p.x > b) {
            break;
        }
        const [from, to] = [Math.max(p.x, a), Math.min(q.x, b)];
        const at = (x: number): number => (q.x === p.x ? q.y : p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x));
        heights.push(at(from), at(to));
        length += to - from;
    }
    return { heights, length };
}

// The lines along the total of a Stack of Levels, where values of both signs stand in it from `from` to `to`: none of its edges is the total there.
function totalLinesOf(stack: Stack, standing: StandingStack, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number, dpr: number): (readonly DrawnPoint[])[] {
    const at = new Map(stackedAt(stack).filter(a => a.x >= from && a.x <= to).map(a => [a.x, a] as const));
    if (stack.shares !== undefined || ![...at.values()].some(a => a.mixed && a.total !== null)) {
        return [];
    }
    const lines: DrawnPoint[][] = [[]];
    if (isHeld(stack)) {
        const { positions } = standing;
        const totalOf = (x: number): number | undefined => {
            const total = stackAt(stack, x)?.total;
            return total === undefined || total === null ? undefined : toNumber(total);
        };
        const over = (k: number): number | undefined => {
            const [a, b] = [elementAt(positions, k), elementAt(positions, k + 1)];
            return stack.members.some(s => pointOver(s, a, b) === undefined) ? undefined : totalOf(elementAt(stack.members, 0).held === 'preceding' ? b : a);
        };
        lines.push(...stairs(positions.length, over, k => totalOf(elementAt(positions, k))).map(run => run.map(({ at: x, held }) => ({ x, y: held }))));
    } else {
        standing.positions.forEach((x, k) => {
            const total = at.get(x)?.total;
            if (total === undefined || total === null) {
                lines.push([]);
            } else {
                elementAt(lines, lines.length - 1).push({ x: k, y: toNumber(total) });
            }
        });
    }
    const along = alongStack(standing, map);
    return lines.filter(l => l.length > 1).flatMap(l => clipLine(l, axis.min, axis.max, false))
        .map(l => Object.freeze(thinnedLine(l, k => along(k) * dpr).map(p => Object.freeze({ x: along(p.x), y: yOf(axis, p.y, plot) }))));
}

// What a Stack of Levels must say of itself (ADR-0900): where it is not drawn, and what the line across it is.
function areaNotes(stack: Stack, from: number, to: number): string[] {
    if (stack.shares !== undefined) {
        return shareNotes(stack, stack.shares, from, to);
    }
    const at = stackedAt(stack).filter(a => a.x >= from && a.x <= to);
    const lacking = at.filter(a => a.total === null).length;
    return [
        ...(lacking === 0 ? [] : [`${stack.name}: not drawn at ${lacking === 1 ? '1 position' : `${grouped(lacking)} positions`}, where a series has no value.`]),
        ...(at.some(a => a.mixed && a.total !== null) ? [`${stack.name}: the line across the stack is its total, where values of both signs stand in it.`] : []),
    ];
}

// The room the chart's bars have (ADR-0750): one width for all of them, from the narrowest gap between two
// positions that hold a bar and from the panel with the most bars side by side.
interface BarRoom {
    // One bar's width.
    readonly width: number;
    // Whether each bar has a device pixel, and the space beside a group too.
    readonly fits: boolean;
    // How far the first and the last position stand inside the plot.
    readonly inset: number;
}

function barRoom(visible: readonly ChartSeries[], categories: number | undefined, logarithmic: boolean, binWidth: number | undefined, from: number, to: number, plotWidth: number,
    lineHeight: number, dpr: number): BarRoom | undefined {
    const amounts = visible.filter(standsBeside);
    if (amounts.length === 0) {
        return undefined;
    }
    const groups = greatest([...new Set(amounts.map(s => s.panel))].map(panel => placesOf(amounts.filter(s => s.panel === panel)).count));
    // Outlines and dots are read across as well as up, and take more of a place than a bar (ADR-0947).
    const [widest, beside] = amounts.some(isShaped) ? [widestShape, besideShapes] : [widestBar, 1];
    const of = (slot: number, inset: number): BarRoom => ({ width: Math.min(slot / (groups + beside), widest * lineHeight), fits: slot * dpr >= groups + 1, inset });
    if (categories !== undefined) {
        return of(plotWidth / Math.max(1, categories), 0);
    }
    if (to === from) {
        return of(plotWidth, 0);
    }
    if (binWidth !== undefined) {
        // A bar is as wide as its bin, a pixel of the page between it and the next; several share the bin, half a bar's room beside them (ADR-0903).
        const slot = plotWidth * binWidth / (to - from);
        return { width: groups > 1 ? slot / (groups + 0.5) : slot >= leastParted ? slot - 1 : slot, fits: slot * dpr >= (groups > 1 ? groups + 1 : 1), inset: 0 };
    }
    const share = (x: number): number => (logarithmic ? Math.log(x / from) / Math.log(to / from) : (x - from) / (to - from));
    const gap = narrowestGap(amounts.flatMap(s => s.points.flatMap(p => (p.x >= from && p.x <= to ? [share(p.x)] : []))));
    // Half a position's room is kept at each end of the plot, and the rest is the axis.
    const between = gap === undefined ? loneShare : gap;
    const slot = plotWidth * between / (1 + between);
    return of(slot, slot / 2);
}

// How far the first and the last position stand inside the plot of an axis on calendar time for its candles to (ADR-0301): half of one row's width.
function candleInset(visible: readonly ChartSeries[], from: number, to: number, plotWidth: number): number {
    const xs = visible.filter(s => s.kind === 'priceRange').flatMap(s => s.bars.flatMap(b => (b.x >= from && b.x <= to ? [b.x] : [])));
    if (xs.length === 0 || to === from) {
        return 0;
    }
    const gap = narrowestGap(xs);
    const between = gap === undefined ? loneShare : gap / (to - from);
    return plotWidth * between / (1 + between) / 2;
}

// Where the bars of one panel stand: each Amount's place in the group centred on its position.
interface BarLayout {
    // Whether the bars lie (ADR-0753).
    readonly down: boolean;
    // Whether they stand in bins, where one that holds nothing shows no bar (ADR-0903).
    readonly binned: boolean;
    readonly width: number;
    readonly fits: boolean;
    readonly plotLeft: number;
    readonly dpr: number;
    // Whether one Amount stands alone at each position, or one on each side of it (ADR-0955), so that a pixel can stand for several of its bars.
    readonly alone: boolean;
    readonly offset: (id: string) => number;
}

function barLayout(members: readonly ChartSeries[], room: BarRoom, plotLeft: number, dpr: number, { down, binWidth }: ChartAxis): BarLayout {
    const { places, count } = placesOf(members);
    return {
        down, binned: binWidth !== undefined, width: room.width, fits: room.fits, plotLeft, dpr,
        alone: [false, true].every(side => members.filter(s => standsBeside(s) && s.mirrored === side).length < 2) && !members.some(s => s.kind === 'change'),
        offset: id => (defined(places.get(id), `the place of '${id}'`) - (count - 1) / 2) * room.width,
    };
}

function barPiece(s: ChartSeries, look: SeriesLook, drawing: SeriesDrawing, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number,
    laid: BarLayout, forecastStyle: number): SeriesPiece {
    // A bar is cut at the axis' edge where the range was narrowed (ADR-0290), and left out where it stands past it.
    const y = (v: number): number => yOf(axis, Math.min(Math.max(v, axis.min), axis.max), plot);
    const seen = (baseY: number, endY: number, negative: boolean): number => (laid.binned && endY === baseY ? endY : visibleEnd(baseY, endY, negative, plot, axis.lies));
    const shown = (b: DrawnBar): boolean => Math.max(b.base, b.end) >= axis.min && Math.min(b.base, b.end) <= axis.max;
    const bars = drawing.bars.filter(b => b.x >= from && b.x <= to && Number.isFinite(map(b.x)));
    if (laid.fits) {
        const offset = laid.offset(s.id);
        const width = widthOfBars(s, laid);
        const against = s.target === undefined || width === laid.width ? [] : s.target.values;
        return pieceOf(s, look, s.name, false, {
            forecastLineStyle: forecastStyle,
            targets: against.flatMap(({ x, value }) => {
                const at = value === null || x < from || x > to || !Number.isFinite(map(x)) ? undefined : toNumber(value);
                return at === undefined || !onAxis(axis, at) ? [] : [Object.freeze({ x: map(x) + offset, halfWidth: boxHalfWidth(laid), y: y(at), position: x })];
            }),
            bars: bars.filter(shown).map(b => {
                const baseY = y(b.base);
                return Object.freeze({
                    x: map(b.x) + offset, halfWidth: width / 2, baseY,
                    endY: s.stack === undefined ? seen(baseY, y(b.end), s.mirrored || b.end < b.base) : y(b.end), point: b.point, rows: 1, from: b.x, to: b.x,
                    role: b.role, forecast: forecastAt(s, b.x) !== undefined,
                });
            }),
            joins: s.kind === 'change' ? joinsOf(s, bars, axis, x => map(x) + offset, laid.width / 2, plot) : [],
        });
    }
    if (!laid.alone) {
        return pieceOf(s, look, s.name, false, {});
    }
    // Several bars on one device pixel are the column they would paint together: from the lowest to the
    // highest, zero included (ADR-0254).
    const columns = new Map<number, DrawnBar[]>();
    for (const b of bars.toSorted((p, q) => p.x - q.x)) {
        const column = Math.floor((map(b.x) - laid.plotLeft) * laid.dpr);
        const held = columns.get(column);
        if (held === undefined) {
            columns.set(column, [b]);
        } else {
            held.push(b);
        }
    }
    const placed: PlacedBar[] = [];
    const thinned: PixelSummary[] = [];
    for (const [column, held] of columns) {
        const ends = held.map(b => b.end);
        const first = elementAt(held, 0);
        const last = elementAt(held, held.length - 1);
        const lo = Math.min(0, least(ends));
        const hi = Math.max(0, greatest(ends));
        if (hi >= axis.min && lo <= axis.max) {
            const up = !s.mirrored && (hi > 0 || lo === 0);
            const baseY = y(up ? lo : hi);
            placed.push(Object.freeze({
                x: laid.plotLeft + (column + 0.5) / laid.dpr, halfWidth: 0.5 / laid.dpr, baseY, endY: seen(baseY, y(up ? hi : lo), !up),
                point: held.length === 1 ? first.point : -1, rows: held.length, from: first.x, to: last.x, role: 'amount',
                // A column that holds a forecast is drawn as one: a value expected is never drawn as one measured (ADR-0812).
                forecast: held.some(b => forecastAt(s, b.x) !== undefined),
            }));
        }
        if (held.length > 1) {
            const [min, max] = s.mirrored ? [0 - greatest(ends), 0 - least(ends)] : [least(ends), greatest(ends)];
            thinned.push(Object.freeze({ from: first.x, to: last.x, min, max, count: held.length }));
        }
    }
    return pieceOf(s, look, s.name, false, { forecastLineStyle: forecastStyle, bars: placed, thinned });
}

// The narrowest box whose median, whiskers and outline are told apart, in pixels (ADR-0907).
const narrowestBox = 3;

// The most two boxes side by side stand apart, in pixels, so that their outlines are two.
const widestApart = 4;

// A Distribution's boxes in their places (ADR-0907); none where they would be too narrow to read, since no two can be made one.
function boxPiece(s: ChartSeries, look: SeriesLook, drawing: SeriesDrawing, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number, laid: BarLayout, lineHeight: number,
    shared: number): SeriesPiece {
    if (!placeFits(laid)) {
        return pieceOf(s, look, s.name, false, {});
    }
    const halfWidth = boxHalfWidth(laid);
    const lanes = lanesAbout(s, halfWidth, lineHeight);
    const y = (v: number): number => yOf(axis, Math.min(Math.max(v, axis.min), axis.max), plot);
    const shown = (v: number): boolean => onAxis(axis, v);
    // Whether the axis shows any of what lies from one value up to another.
    const seen = (lower: number, upper: number): boolean => lower <= axis.max && upper >= axis.min;
    const placed = (b: DrawnBox): PlacedBox => {
        const whiskers = [[b.lowerQuartile, b.low], [b.upperQuartile, b.high]] as const;
        const pixels = new Set<number>();
        const x = map(b.x) + laid.offset(s.id);
        const densest = s.distribution?.widths === 'shared' ? shared : greatest([0, ...b.outline.map(o => o.density)]);
        const swarm = lanes.dots === null ? { dots: [], crowded: false }
            : swarmOf(b.values.filter(shown).map(v => ({ y: y(v), beyond: v < b.low || v > b.high })), x, lanes.dots, lineHeight, laid.dpr);
        return Object.freeze({
            x, halfWidth, bodyHalfWidth: lanes.body, position: b.x, point: b.point,
            outline: lanes.outline === null || b.outline.length === 0 ? Object.freeze([]) : outlineAbout(cutOutline(b.outline, axis.min, axis.max), x, lanes.outline, densest, y),
            dots: Object.freeze(swarm.dots), crowded: swarm.crowded,
            body: seen(b.lowerQuartile, b.upperQuartile) ? Object.freeze([y(b.lowerQuartile), y(b.upperQuartile)] as const) : null,
            medianY: shown(b.median) ? y(b.median) : null,
            whiskers: Object.freeze(whiskers.filter(([box, end]) => box !== end && seen(Math.min(box, end), Math.max(box, end))).map(([box, end]) => Object.freeze([y(box), y(end)] as const))),
            caps: Object.freeze(whiskers.filter(([, end]) => shown(end)).map(([, end]) => y(end))),
            meanY: b.mean !== null && shown(b.mean) ? y(b.mean) : null,
            // Those on one device pixel are one circle.
            beyondY: Object.freeze(b.beyond.filter(shown).map(y).filter(height => {
                const pixel = Math.floor(height * laid.dpr);
                return pixels.has(pixel) ? false : pixels.add(pixel).has(pixel);
            })),
        });
    };
    const boxes = drawing.boxes.filter(b => b.x >= from && b.x <= to && Number.isFinite(map(b.x)) && seen(...reachOf(b))).map(placed)
        .filter(b => b.body !== null || b.whiskers.length + b.beyondY.length > 0 || b.meanY !== null);
    return pieceOf(s, look, s.name, false, { boxes });
}

// A Span series' Spans in their places (ADR-0908); none where they would be too narrow to read, as boxes are.
function spanPiece(s: ChartSeries, look: SeriesLook, drawing: SeriesDrawing, axis: VerticalAxis, map: Map1, plot: Box, from: number, to: number, laid: BarLayout): SeriesPiece {
    if (!placeFits(laid)) {
        return pieceOf(s, look, s.name, false, {});
    }
    const y = (v: number): number => yOf(axis, Math.min(Math.max(v, axis.min), axis.max), plot);
    const shown = (v: number | null): number | null => (v !== null && onAxis(axis, v) ? y(v) : null);
    const placed = (b: DrawnSpan): PlacedSpan => {
        const [low, high] = reachOfSpan(b);
        return Object.freeze({
            x: map(b.x) + laid.offset(s.id), halfWidth: boxHalfWidth(laid), position: b.x, point: b.point,
            body: b.from !== null && b.to !== null && low <= axis.max && high >= axis.min ? Object.freeze([y(low), y(high)] as const) : null,
            fromY: shown(b.from), toY: shown(b.to), paired: s.ends !== undefined,
        });
    };
    return pieceOf(s, look, s.name, false, {
        spans: drawing.spans.filter(b => b.x >= from && b.x <= to && Number.isFinite(map(b.x))).map(placed).filter(b => b.body !== null || b.fromY !== null || b.toY !== null),
    });
}

// What a series draws in its place at a position: its bar there, or its box or Span with all that belongs to it.
function barAt(of: SeriesPiece | undefined, at: number, lineHeight: number): Pick<PlacedBar, 'x' | 'halfWidth' | 'baseY' | 'endY'> | undefined {
    const own = of === undefined ? undefined : standingIn(of).find(b => b.position === at);
    if (of === undefined || own === undefined) {
        const bar = of?.bars.find(b => b.from <= at && at <= b.to);
        const line = of?.targets.find(t => t.position === at);
        if (bar === undefined || line === undefined) {
            return bar;
        }
        // With the line it is read against (ADR-0909), which its frame would else run along or cut.
        const heights = [bar.baseY, bar.endY, line.y];
        return { x: bar.x, halfWidth: line.halfWidth, baseY: greatest(heights), endY: least(heights) };
    }
    const r = of.kind === 'distribution' ? beyondRadius(lineHeight) : of.spans.some(b => b.paired) ? endRadius(lineHeight) : 0;
    return { x: own.x, halfWidth: own.halfWidth, baseY: own.foot + r, endY: own.top - r };
}

/** The radius of the circle a value beyond the whiskers is, and half the cross a mean is (ADR-0907). */
export const beyondRadius = (lineHeight: number): number => lineHeight / 7;

/** The radius of the circles a Span's named ends are, where its place is wide enough (ADR-0908). */
export const endRadius = (lineHeight: number): number => lineHeight / 4;

/** What stands in a place of its own at a position beside bars, in pixels: a box with its whiskers and the values beyond them, or a Span. */
export interface StandingPiece {
    /** The position it stands at. */
    readonly position: number;
    /** Its centre across. */
    readonly x: number;
    /** Half its width. */
    readonly halfWidth: number;
    /** The height of its highest value. */
    readonly top: number;
    /** The height of its lowest. */
    readonly foot: number;
}

const between = ({ position, x, halfWidth }: PlacedBox | PlacedSpan, heights: readonly number[]): StandingPiece => ({ position, x, halfWidth, top: least(heights), foot: greatest(heights) });

/** The boxes and the Spans of a series, each with the heights it is drawn between. */
export function standingIn({ boxes, spans }: SeriesPiece): readonly StandingPiece[] {
    return [
        ...boxes.map(b => between(b, [...(b.body === null ? [] : b.body), ...b.whiskers.flat(), ...(b.meanY === null ? [] : [b.meanY]), ...b.beyondY, ...b.outline.map(o => o.y)])),
        ...spans.map(b => between(b, [...(b.body === null ? [] : b.body), b.fromY, b.toY].filter(y => y !== null))),
    ];
}

// Whether what is drawn in a bar's place beside the bar itself can be told from it: a box, a Span, a target's line.
const placeFits = (laid: BarLayout): boolean => laid.fits && laid.width >= narrowestBox;

// Whether a Distribution draws more than its boxes: an outline, or its values (ADR-0947).
const isShaped = ({ distribution }: ChartSeries): boolean => distribution !== undefined && distribution.boxes.some(b => isOutlined(b) || isDotted(b));

// The narrowest half of a box there is room about for its outline and its dots, in pixels (ADR-0947).
const narrowestShape = 6;

// The room of an outline or of the dots about a box's middle: where it begins, how far it goes, and whether to one side or to both (ADR-0947).
interface ShapeLane {
    readonly from: number;
    readonly room: number;
    readonly sides: 'before' | 'after' | 'both';
}

// Where a series' boxes, their outlines and their dots stand about the middle of a place (ADR-0947). An outline alone goes to both sides of a narrow box, and dots alone over
// one as wide as ever; both share the place, the outline before the box and the dots after it, or where the boxes lie above and below.
function lanesAbout({ distribution }: ChartSeries, halfWidth: number, lineHeight: number): { readonly body: number; readonly outline: ShapeLane | null; readonly dots: ShapeLane | null } {
    const boxes = distribution === undefined || halfWidth < narrowestShape ? [] : distribution.boxes;
    const [outlined, dotted] = [boxes.some(isOutlined), boxes.some(isDotted)];
    if (!outlined) {
        return { body: halfWidth, outline: null, dots: dotted ? { from: 0, room: halfWidth, sides: 'both' } : null };
    }
    const body = Math.max(1.5, Math.min(halfWidth / 6, lineHeight / 3));
    const beside = body + 2;
    return dotted
        ? { body, outline: { from: -beside, room: halfWidth - beside, sides: 'before' }, dots: { from: beside, room: halfWidth - beside, sides: 'after' } }
        : { body, outline: { from: 0, room: halfWidth, sides: 'both' }, dots: null };
}

// The densest place of all the outlines of a vertical axis that share their widths (ADR-0947).
const densestShared = (members: readonly ChartSeries[], side: AxisSide): number => greatest([0, ...members.filter(s => s.axis === side && s.distribution?.widths === 'shared')
    .flatMap(s => boxesOf(s).flatMap(b => b.outline.map(o => o.density)))]);

// An outline cut where its axis was narrowed, straight between two places.
function cutOutline(outline: readonly DrawnOutlinePlace[], lo: number, hi: number): readonly DrawnOutlinePlace[] {
    const at = (value: number): DrawnOutlinePlace[] => {
        const i = outline.findIndex(o => o.value > value);
        if (i < 1) {
            return [];
        }
        const [a, b] = [elementAt(outline, i - 1), elementAt(outline, i)];
        return [{ value, density: a.density + (b.density - a.density) * (value - a.value) / (b.value - a.value) }];
    };
    const inside = outline.filter(o => o.value > lo && o.value < hi);
    const [first, last] = [elementAt(outline, 0), elementAt(outline, outline.length - 1)];
    return [...(first.value >= lo ? outline.slice(0, first.value === lo ? 1 : 0) : at(lo)), ...inside, ...(last.value <= hi ? (last.value === hi ? [last] : []) : at(hi))];
}

// The corners of an outline about `x`: up its one side and down the other, or down the line it stands on.
function outlineAbout(outline: readonly DrawnOutlinePlace[], x: number, { from, room, sides }: ShapeLane, densest: number, y: (v: number) => number): readonly DrawnPoint[] {
    const sign = sides === 'before' ? -1 : 1;
    const out = outline.map(({ value, density }) => ({ x: x + from + sign * room * density / densest, y: y(value) }));
    const back = outline.length === 0 ? [] : sides === 'both' ? outline.map(({ value, density }) => ({ x: x + from - room * density / densest, y: y(value) }))
        : [elementAt(outline, 0), elementAt(outline, outline.length - 1)].map(({ value }) => ({ x: x + from, y: y(value) }));
    return Object.freeze([...out, ...back.toReversed()]);
}

/** The radius of the dot a value of a box is (ADR-0947). */
export const dotRadius = (lineHeight: number): number => lineHeight / 9;

// The values of a box as dots, each at its own height and in the nearest lane to the middle where it touches none (ADR-0947). Where they need more lanes than there is
// room for, the lanes stand closer, all of them alike, so that the swarm keeps its form.
function swarmOf(values: readonly { readonly y: number; readonly beyond: boolean }[], x: number, { from, room, sides }: ShapeLane, lineHeight: number, dpr: number): { readonly dots: readonly PlacedDot[]; readonly crowded: boolean } {
    const r = dotRadius(lineHeight);
    const apart = 2 * r + 0.5;
    const lanes = lanesOf(values.map(v => v.y), apart);
    // How many lanes from the first one a lane is: to one side, or 1, -1, 2, -2 to both.
    const away = (lane: number): number => (sides === 'both' ? (lane % 2 === 1 ? (lane + 1) / 2 : -lane / 2) : lane);
    const most = greatest([0, ...lanes.map(lane => Math.abs(away(lane)))]);
    const free = Math.max(0, room - (sides === 'both' ? r : 2 * r));
    const pitch = most * apart <= free ? apart : free / most;
    const pixels = new Set<string>();
    const dots = values.map(({ y, beyond }, i) => Object.freeze({ x: x + from + (sides === 'both' ? 0 : r) + pitch * away(elementAt(lanes, i)), y, beyond })).filter(dot => {
        const pixel = `${String(Math.floor(dot.x * dpr))} ${String(Math.floor(dot.y * dpr))} ${String(dot.beyond)}`;
        return pixels.has(pixel) ? false : pixels.add(pixel).has(pixel);
    });
    return { dots, crowded: pitch < apart };
}

// How wide the bars of a series are: all of their places, but for those a target's line runs across (ADR-0909).
const widthOfBars = (s: ChartSeries, laid: BarLayout): number => (s.target === undefined || !placeFits(laid) ? laid.width : laid.width * measureShare);

const boxHalfWidth = (laid: BarLayout): number => (laid.width - Math.min(widestApart, laid.width / 5)) / 2;

// What a panel's Distributions and Spans say of themselves, or where those are too narrow to be drawn that they are (ADR-0907, ADR-0908).
function boxNotes(members: readonly ChartSeries[], laid: BarLayout, from: number, to: number): string[] {
    if (placeFits(laid)) {
        const roomy = boxHalfWidth(laid) >= narrowestShape;
        const bare = roomy ? [] : members.filter(isShaped).map(s => `${s.name}: the boxes have no room about them, and are drawn alone.`);
        return [...distributionNotes(members, from, to, roomy), ...bare, ...spanNotes(members, from, to)];
    }
    const held = (of: (s: ChartSeries) => readonly { readonly x: number }[]): number => members.reduce((sum, s) => sum + of(s).filter(b => b.x >= from && b.x <= to).length, 0);
    return ([[held(boxesOf), 'box', 'boxes'], [held(spansOf), 'span', 'spans']] as const).filter(([count]) => count > 0).map(([count, one, many]) =>
        `${count === 1 ? `1 ${one} does` : `${grouped(count)} ${many} do`} not fit; narrow the range or ${laid.down ? 'make the chart taller' : 'widen the chart'}.`);
}

// The lines that join each bar of a walk to the next, where it stands between them; none over a change with no value,
// after which nobody knows (ADR-0751).
function joinsOf(s: ChartSeries, bars: readonly DrawnBar[], axis: VerticalAxis, across: Map1, half: number, plot: Box): PlacedJoin[] {
    const drawn = new Map(bars.map(b => [b.point, b] as const));
    const joins: PlacedJoin[] = [];
    let before: DrawnBar | undefined;
    for (const step of walkOf(s)) {
        const bar = drawn.get(step.point);
        if (step.part === 'change' && step.value === null) {
            before = undefined;
        }
        if (bar === undefined) {
            continue;
        }
        if (before !== undefined && before.end >= axis.min && before.end <= axis.max) {
            const [from, to] = [across(before.x), across(bar.x)];
            const way = to < from ? -half : half;
            joins.push(Object.freeze({ from: from + way, to: to - way, y: yOf(axis, before.end, plot) }));
        }
        before = bar;
    }
    return joins;
}

// What a walk says of itself, and that its totals' bars do not show their size on an axis away from zero (ADR-0751).
function changeNotes(s: ChartSeries, axis: ChartAxis, vertical: VerticalAxis, from: number, to: number): string[] {
    const shortened = (vertical.min > 0 || vertical.max < 0) && walkBars(s).some(b => b.role === 'total' && b.x >= from && b.x <= to);
    return [...walkNotes(s, axis, from, to), ...(shortened ? [`${s.name}: the axis does not reach zero, so its totals' bars do not show their size.`] : [])];
}

// A bar shorter than two pixels is drawn two long, so that zero stands out of the axis' line and is not taken for a
// missing value.
function visibleEnd(baseY: number, endY: number, negative: boolean, plot: Box, lies: boolean): number {
    if (Math.abs(endY - baseY) >= 2) {
        return endY;
    }
    if (lies) {
        return negative || baseY + 2 > plot.x + plot.width ? baseY - 2 : baseY + 2;
    }
    return negative || baseY - 2 < plot.y ? baseY + 2 : baseY - 2;
}

// What a panel's bars must say of themselves (ADR-0750): bars that do not fit, a Stack that lacks a value, and
// what the line across a Stack of both signs is.
function stackNotes(members: readonly ChartSeries[], stacks: readonly Stack[], laid: BarLayout, from: number, to: number): string[] {
    const inRange = (x: number): boolean => x >= from && x <= to;
    if (!laid.fits && !laid.alone) {
        const positions = new Set(members.filter(isBars).flatMap(s => s.points.map(p => p.x)).filter(inRange));
        return positions.size === 0 ? [] : [`The bars at ${grouped(positions.size)} positions do not fit; narrow the range or ${laid.down ? 'make the chart taller' : 'widen the chart'}.`];
    }
    // Elsewhere a zero shows a bar and a missing value none; in bins neither does, so the missing ones are said (ADR-0903).
    const missing = !laid.binned ? [] : members.filter(s => isBars(s) && s.stack === undefined).flatMap(s => {
        const count = s.points.filter(p => p.y === null && inRange(p.x)).length;
        return count === 0 ? [] : [`${s.name}: ${count === 1 ? '1 bin has no value.' : `${grouped(count)} bins have no value.`}`];
    });
    return [...missing, ...belowZeroNotes(members, inRange), ...stacks.filter(stack => stack.kind === 'amount').flatMap(stack => {
        if (stack.shares !== undefined) {
            return shareNotes(stack, stack.shares, from, to);
        }
        const at = stack.members.length < 2 ? [] : stackedAt(stack).filter(a => inRange(a.x));
        const lacking = at.filter(a => a.total === null).length;
        return [
            ...(lacking === 0 ? [] : [`${stack.name}: ${lacking === 1 ? `1 stack lacks a ${lackOf(stack)}, so it has no total.` : `${grouped(lacking)} stacks lack a ${lackOf(stack)}, so they have no total.`}`]),
            ...(at.some(a => a.mixed && a.total !== null) ? [`${stack.name}: the line across a stack marks its total, where values of both signs stand in it.`] : []),
        ];
    })];
}

// What the heights of a Stack of shares are, and where it has none and why (ADR-0901).
function shareNotes(stack: Stack, { of }: Shares, from: number, to: number): string[] {
    const without = stackedAt(of).filter(a => a.x >= from && a.x <= to).map(withoutShares);
    const why = [['missing', `where a series has no ${lackOf(of)}`], ['mixed', 'where values of both signs stand in it'], ['zero', 'where its total is zero']] as const;
    return [
        `${stack.name}: drawn as shares of its total${stack.members.length < of.members.length ? ', hidden series included' : ''}.`,
        ...why.flatMap(([reason, where]) => {
            const count = without.filter(w => w === reason).length;
            return count === 0 ? [] : [`${stack.name}: no shares at ${count === 1 ? '1 position' : `${grouped(count)} positions`}, ${where}.`];
        }),
    ];
}

function totalsOf(stacks: readonly Stack[], laid: BarLayout, left: VerticalAxis | null, right: VerticalAxis | null, map: Map1, plot: Box,
    from: number, to: number): PlacedTotal[] {
    if (!laid.fits) {
        return [];
    }
    return stacks.filter(stack => stack.kind === 'amount' && stack.members.length > 1 && stack.shares === undefined).flatMap(stack => {
        const first = elementAt(stack.members, 0);
        const axis = axisFor(first, left, right);
        return stackedAt(stack).flatMap(a => {
            const x = map(a.x) + laid.offset(first.id);
            if (!a.mixed || a.total === null || a.x < from || a.x > to || !Number.isFinite(x)) {
                return [];
            }
            const total = toNumber(a.total);
            return total < axis.min || total > axis.max ? []
                : [Object.freeze({ stack: stack.name, position: a.x, x, halfWidth: laid.width / 2, y: yOf(axis, total, plot) })];
        });
    });
}

// Past one point a device pixel, whiskers become the band, thinned to the lowest lower and the highest upper
// per pixel column, so no interval is dropped where markers are (ADR-0303).
function intervals(inWhiskers: readonly DrawnWhisker[], inBands: readonly (readonly DrawnWhisker[])[], toPixel: Map1, devicePixels: number):
    readonly [whiskers: readonly DrawnWhisker[], bands: readonly (readonly DrawnWhisker[])[]] {
    let whiskers = inWhiskers;
    let bands = inBands;
    if (whiskers.length > devicePixels) {
        bands = [whiskers];
        whiskers = [];
    }
    if (bands.reduce((sum, b) => sum + b.length, 0) <= devicePixels) {
        return [whiskers, bands];
    }
    return [whiskers, bands.map(b => {
        const columns = new Map<number, DrawnWhisker[]>();
        for (const w of b) {
            const column = Math.floor(toPixel(w.x));
            const group = columns.get(column);
            if (group === undefined) {
                columns.set(column, [w]);
            } else {
                group.push(w);
            }
        }
        return [...columns.values()].map(g => Object.freeze({
            x: (elementAt(g, 0).x + elementAt(g, g.length - 1).x) / 2,
            lower: least(g.map(w => w.lower)),
            upper: greatest(g.map(w => w.upper)),
        }));
    })];
}

// A candle centred on what it stands for, 70% as wide: one row's width, or a merged candle's rows from first
// to last (ADR-0302).
function extent(c: Pick<DrawnCandle, 'from' | 'to'>, map: Map1, rowWidth: number): readonly [x: number, half: number] {
    const a = map(c.from) - rowWidth / 2;
    const b = map(c.to) + rowWidth / 2;
    return [(a + b) / 2, Math.max(0.5, bodyShare / 2 * (b - a))];
}

// Where a candle, or a run of boxes, stands along the positions: its middle, and half of its width.
type Across = (c: Pick<DrawnCandle, 'from' | 'to'>) => readonly [x: number, half: number];

// From where to where a candle reaches up the axis. An X and an O are centred on their price, and reach half a box past it (ADR-0943).
function reachIn(boxes: PriceBoxes | undefined, { low, high }: DrawnCandle, logarithmic: boolean): readonly [low: number, high: number] {
    if (boxes?.as !== 'columns') {
        return [low, high];
    }
    const half = toNumber(boxes.size) / 2;
    return [logarithmic && low <= half ? low : low - half, high + half];
}

// The runs of boxes in range, or none where a brick or a column would have less than three device pixels (ADR-0943).
function runsIn(s: ChartSeries, { as }: PriceBoxes, slots: Slots, devicePixels: number): ReturnType<typeof mergeCandles> {
    const runs = s.bars.filter(b => slots.roomOf(b.x) !== undefined);
    return slots.places * 3 <= devicePixels
        ? { candles: runs.length === 0 ? [] : candlesOf(s, elementAt(runs, 0).x, elementAt(runs, runs.length - 1).x, 'row'), period: 'row', unfit: undefined }
        : { candles: [], period: 'row', unfit: `${s.name}: ${grouped(slots.places)} ${as} do not fit; narrow the range, widen the chart or take a larger box.` };
}

// What each run draws: its bricks one past the other, its column's marks, or the column as one bar where a mark has less than five device pixels either way.
function bricksOf({ size, as }: PriceBoxes, runs: readonly DrawnCandle[], axis: VerticalAxis, plot: Box, across: Across, dpr: number): PlacedBrick[] {
    const y = (v: number): number => yOf(axis, Math.min(Math.max(v, axis.min), axis.max), plot);
    const box = toNumber(size);
    const brick = (shape: PlacedBrick['shape'], x: number, halfWidth: number, a: number, b: number, run: DrawnCandle): PlacedBrick =>
        Object.freeze({ shape, x, halfWidth, topY: Math.min(a, b), footY: Math.max(a, b), rising: run.rising, position: run.from });
    if (as === 'bricks') {
        return runs.flatMap(run => {
            const [x, half] = across(run);
            const { open, close } = run;
            const [from, count] = [open ?? close, boxesIn(size, open ?? close, close)];
            const at = (i: number): number => y(from + (close - from) * i / count);
            return Array.from({ length: count }, (_, i) => brick('bar', x + half * ((2 * i + 1) / count - 1), half / count, at(i), at(i + 1), run));
        });
    }
    return runs.flatMap(run => {
        const [x, half] = across(run);
        const { open, close, rising } = run;
        const count = boxesIn(size, open ?? close, close) + 1;
        const [low, high] = [run.low - box / 2, run.high + box / 2];
        const at = (i: number): number => y(low + (high - low) * i / count);
        const height = Math.abs(at(count) - at(0)) / count;
        return 2 * half * dpr < leastMark || height * dpr < leastMark ? [brick('bar', x, half * bodyShare, at(0), at(count), run)]
            : Array.from({ length: count }, (_, i) => brick(rising ? 'x' : 'o', x, Math.min(half, height), at(i), at(i + 1), run));
    });
}

// The fewest device pixels an X or an O is told by, either way. One is at most twice as wide as it is high, past which rows of them read as stripes.
const leastMark = 5;

// The width of one row in pixels: the narrowest gap between neighbouring candles.
function rowWidthOf(visible: readonly ChartSeries[], map: Map1, from: number, to: number, plotWidth: number): number {
    const xs = [...new Set(visible.filter(s => s.kind === 'priceRange').flatMap(s => s.bars.map(b => b.x)).filter(x => x >= from && x <= to))].toSorted(byNumber);
    if (xs.length < 2) {
        return plotWidth / 10;
    }
    let gap = Infinity;
    for (let i = 1; i < xs.length; i++) {
        gap = Math.min(gap, map(elementAt(xs, i)) - map(elementAt(xs, i - 1)));
    }
    return Number.isFinite(gap) && gap > 0 ? gap : plotWidth / xs.length;
}

// The first of the market's periods whose candles fit three device pixels each, or the Consumer's fixed
// one, which says so when it does not fit (ADR-0302).
function mergeCandles(s: ChartSeries, from: number, to: number, devicePixels: number): { candles: readonly DrawnCandle[]; period: CandlePeriod; unfit: string | undefined } {
    const most = Math.max(1, Math.floor(devicePixels / 3));
    const drawn = (period: CandlePeriod): ReturnType<typeof mergeCandles> => ({ candles: candlesOf(s, from, to, period), period, unfit: undefined });
    const none = (period: CandlePeriod, why: string): ReturnType<typeof mergeCandles> => ({ candles: [], period, unfit: `${s.name}: ${why}` });
    if (s.mergeTo !== undefined) {
        const fixed = s.mergeTo;
        const what = fixed === 'row' ? 'rows' : `${periodName(fixed).toLowerCase()} candles`;
        if (!makes(s, fixed)) {
            return none(fixed, `rows ${rowsApart(s)} apart make no ${what}.`);
        }
        const count = countCandles(s, from, to, fixed, Infinity);
        return count <= most ? drawn(fixed) : none(fixed, `${grouped(count)} ${what} do not fit; narrow the range.`);
    }
    // A period is counted only until it is known not to fit, so a long run of minutes costs no candles that are not drawn.
    const fitting = candlePeriods.find(period => makes(s, period) && countCandles(s, from, to, period, most + 1) <= most);
    // Where not even years fit, nothing is drawn in slivers, and the chart says so (ADR-0302).
    return fitting !== undefined ? drawn(fitting)
        : none('year', `${grouped(countCandles(s, from, to, 'year', Infinity))} yearly candles do not fit; narrow the range or widen the chart.`);
}

function volumePanel(name: string, s: ChartSeries, look: SeriesLook, candles: readonly DrawnCandle[], acrossOf: Across, plot: Box, lineHeight: number,
    across: readonly ReferencePiece[], eventStems: readonly EventStem[], scaledAs: VerticalAxis | null | undefined): PanelScene {
    // A candle with no volume raises no bar, so it does not raise the axis either.
    const max = candles.length === 0 ? 1 : candles.reduce((most, c) => (c.volume === null ? most : Math.max(most, c.volume)), 0);
    // Its series' code is its prices', not its volume's (ADR-0810).
    const axis = scaledAs ?? withSteps(count => {
        const n = orItsEnds(nice)(0, max === 0 ? 1 : max, count);
        return linearAxis('left', { lo: n.min, hi: n.max, step: n.step, zero: true, shares: false, lengths: false }, plot, false, undefined);
    }, made => [made], lineHeight);
    const volumes = candles.flatMap(c => {
        if (c.volume === null) {
            return [];
        }
        const [x, half] = acrossOf(c);
        return [Object.freeze({
            x, halfWidth: half, topY: yOf(axis, Math.min(c.volume, axis.max), plot), baseY: yOf(axis, 0, plot), rising: c.rising, unchanged: c.unchanged, rows: c.rows, from: c.from, to: c.to,
        })];
    });
    const p = pieceOf(s, look, name, false, { volumes });
    return Object.freeze({
        name, plot, left: axis, right: null, zeroY: yOf(axis, 0, plot), series: Object.freeze([p]), legend: Object.freeze([]), changeKey: Object.freeze([]), volumeOf: s.id, totals: Object.freeze([]), totalLines: Object.freeze([]), labels: Object.freeze([]),
        referenceLines: Object.freeze(across.map(unlabelled)), eventStems, eventRings: Object.freeze([]), eventFrames: Object.freeze([]),
    });
}

function titleOf(axis: ChartAxis, boxes: PriceBoxes | undefined, periods: readonly (readonly [period: CandlePeriod, fixed: boolean])[]): string {
    let title = axis.title.length > 0 ? axis.title : boxes !== undefined ? (axis.clock === 'day' ? 'Date' : 'Time') : axis.packed ? (axis.clock === 'day' ? 'Trading days' : 'Trading hours') : periods.some(p => p[0] !== 'row') ? (axis.clock === 'day' ? 'Date' : 'Time') : '';
    if (boxes !== undefined) {
        title += boxes.as === 'bricks' ? ' (one place a brick)' : ' (one place a column)';
    } else if (axis.packed) {
        title += axis.clock === 'day' ? ' (closed days packed)' : ' (closed hours packed)';
    }
    const distinct = [...new Map(periods.flatMap(([period, fixed]) => (period === 'row' ? [] : [[`${period}|${String(fixed)}`, [period, fixed]] as const]))).values()];
    const only = distinct[0];
    if (distinct.length === 1 && only !== undefined) {
        title += ` · ${periodName(only[0])} (merged from rows${only[1] ? '' : ' to fit'})`;
    }
    return title;
}

// A series' name in its legend, with its interval's meaning (ADR-0303).
function legendName(s: ChartSeries): string {
    const y = s.interval?.meaning;
    const x = s.xInterval?.meaning;
    if (y === undefined) {
        return x === undefined ? s.name : `${s.name} (x: ${x})`;
    }
    if (x === undefined || x === y) {
        return `${s.name} (${y})`;
    }
    return `${s.name} (y: ${y}; x: ${x})`;
}

// The bounds a series hands in, with values (ADR-0303, ADR-0304).
function boundValues(interval: SeriesInterval | undefined): number[] {
    return interval === undefined ? [] : interval.bounds.flatMap(b => [b.lower, b.upper].flatMap(v => (v === null ? [] : [toNumber(v)])));
}

// A bound a logarithmic axis cannot place: one at or below zero (ADR-0304).
function lowBound(interval: SeriesInterval | undefined): readonly [x: number, bound: number] | undefined {
    if (interval === undefined) {
        return undefined;
    }
    for (const b of interval.bounds) {
        for (const v of [b.lower, b.upper]) {
            if (v !== null && !(toNumber(v) > 0)) {
                return [b.x, toNumber(v)];
            }
        }
    }
    return undefined;
}

const ordered = (a: number, b: number): Bounds => Object.freeze([Math.min(a, b), Math.max(a, b)] as const);

// Merged marks carry the union of their intervals, so none is dropped (ADR-0304).
function union(a: Bounds | undefined, b: Bounds | undefined): Bounds | undefined {
    if (a === undefined) {
        return b;
    }
    return b === undefined ? a : Object.freeze([Math.min(a[0], b[0]), Math.max(a[1], b[1])] as const);
}

// Past the pixels, an Observation's marks centred on one device pixel are one mark, which says how many it
// stands for (ADR-0290). The first point drawn there names it.
function mergedMarks(marks: readonly DrawnMarker[], dpr: number): DrawnMarker[] {
    const at = new Map<string, number>();
    const kept: DrawnMarker[] = [];
    for (const mk of marks) {
        // Marks merge only where they look alike, so no colour or size is lost to a merge (ADR-0320).
        const cell = JSON.stringify([Math.floor(mk.x * dpr), Math.floor(mk.y * dpr), mk.band === undefined ? null : mk.band, mk.radius === undefined ? null : mk.radius, mk.filled]);
        const i = at.get(cell);
        if (i === undefined) {
            at.set(cell, kept.length);
            kept.push(mk);
            continue;
        }
        const k = elementAt(kept, i);
        const yBounds = union(k.yBounds, mk.yBounds);
        const xBounds = union(k.xBounds, mk.xBounds);
        kept[i] = Object.freeze({
            ...k,
            count: k.count + mk.count,
            ...(yBounds === undefined ? {} : { yBounds }),
            ...(xBounds === undefined ? {} : { xBounds }),
        });
    }
    return kept;
}

// A line cut where it leaves [lo, hi], each piece ending on the edge it crosses. On a logarithmic axis the
// segment is straight in the logarithm, so the crossing is found there.
function clipLine(line: readonly DrawnPoint[], lo: number, hi: number, logarithmic: boolean): (readonly DrawnPoint[])[] {
    // An axis ends at its last tick, which a value as computed may stand a rounding error past: 2.5 a fifth of a year is 12.500000000000002 a year.
    const reach = Math.abs(hi - lo) * 1e-9;
    const inside = (p: DrawnPoint): boolean => p.y >= lo - reach && p.y <= hi + reach;
    if (line.every(inside)) {
        return [line];
    }
    const t = (v: number): number => (logarithmic ? Math.log(v) : v);
    const cross = (a: DrawnPoint, b: DrawnPoint, edge: number): DrawnPoint =>
        Object.freeze({ x: a.x + (b.x - a.x) * (t(edge) - t(a.y)) / (t(b.y) - t(a.y)), y: edge });
    const pieces: (readonly DrawnPoint[])[] = [];
    let current: DrawnPoint[] = [];
    line.forEach((p, i) => {
        const pIn = inside(p);
        const q = line[i - 1];
        if (q !== undefined) {
            const qIn = inside(q);
            if (qIn && !pIn) {
                current.push(cross(q, p, p.y > hi ? hi : lo));
            } else if (!qIn && pIn) {
                current.push(cross(q, p, q.y > hi ? hi : lo));
            } else if ((q.y < lo && p.y > hi) || (q.y > hi && p.y < lo)) {
                current.push(cross(q, p, q.y > hi ? hi : lo));
                current.push(cross(q, p, q.y > hi ? lo : hi));
            }
        }
        if (pIn) {
            current.push(p);
        } else if (current.length > 0) {
            if (current.length > 1) {
                pieces.push(Object.freeze(current));
            }
            current = [];
        }
    });
    if (current.length > 1) {
        pieces.push(Object.freeze(current));
    }
    return pieces;
}

function positionSaid(axis: ChartAxis, { placement }: AxisStyle, x: number): string {
    return placement === 'tenors' && !axisWrites(axis) && axis.values === 'numbers' && axis.named.every(n => n[0] !== x) ? tenor(x) : writePosition(axis, x);
}
