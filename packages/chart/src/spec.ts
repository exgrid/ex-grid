// The Chart Spec (ADR-0320): a chart said in JSON, as an AI writes it and as a Board holds it as one of its
// views (ADR-0340). It names Data Handles and their columns and holds none of their values; a limit, a target or what
// happened may be written in it, which the chart then says (ADR-0814, ADR-0815); each series says its Series Kind; what cannot be drawn is refused
// with the path and the reason. The port of the C# engine's
// `ChartSpec.Read`, held to it by the shared cases under tests/cases/chart/ (ADR-0370, sections 2 and 3):
// the same refusals, at the same paths, in the same words, checked in the same order.
import {
    JsonNumber, JsonTextError, decimalText, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, readJsonText, ticksOfTemporal,
    type JsonObject, type JsonValue, type SnapshotDecimal,
} from '@ex-grid/data';
import { linePatterns, markerShapes } from './appearance';
import { ExactTotal, exactSum } from './bars';
import { binsOf, mostBins, type BinRule, type Bins } from './bins';
import type { ChartData } from './chart-data';
import type { ChartSource, ChartSourceAnswer, ChartSourceQuery } from './chart-source';
import { clockOf, dateOf, finerThanMillisecond, isoDate, momentText, positionOfTicks, readMoment } from './day-numbers';
import { ChartDefinition, chartSeries, checkAxisCode, checkSeriesCode, checkedEventMark, checkedReferenceLine, clockOfSeries, crosshairRefusal, groupedRefusal, meanLine, medianLine, navigatorRefusal } from './definition';
import { distributionOf, listed, type DistributionRule } from './distributions';
import { priceFormKinds, priceFormOrRefusal, type PriceForm, type PriceFormKind, type PriceFormRule } from './price-forms';
import { indicatorOf, indicatorRecipes, indicatorRefusal, numbersOf, type IndicatorKind, type IndicatorRule } from './indicators';
import { grouped, roundTrip } from './invariant-text';
import type {
    AxisBreak, AxisScale, AxisSide, AxisValues, CandlePeriod, ChartAxisOptions, ChartEdge, ChartFlow, ChartNode, ChartPart, ChartPeriod, ChartPeriodChoice, ChartPoint, ChartProfile, ChartSeries, ChartSeriesOptions, ChartSpan, ChartValue, EventMark, FlowShape, ForecastPart, HeatMap, IntervalBound,
    IntervalStyle, LabelAt, LabelText, NodeEdge, NodeShape, OutlineWidths, PartShape, PointColour, PointDetail, PointLabels, PriceBar, ProfileColumn, ProfileDrawing, ReferenceAxis, ReferenceLine, ReferenceTone, RoundShape, SeriesInterval, SeriesKind,
    GaugeDrawing, GaugeShape, ChartTask, MapDrawing, MapExtent, MapOutline, MapPlace, PolarDrawing, SeriesTarget, SpanEnds, StageDrawing, StageShape, StepSide, TaskLink,
} from './model';
import { LabelPositions, gathered } from './label-positions';
import { heldOutlines, heldPlaces, ringsInText } from './map-outlines';
import { otherNamesSaid } from './maps';
import { depthNote, drawnAs, middleOf, sideDepthOf, type DepthRow, type DepthSide, type SideDepth } from './market-depth';
import { elementAt, itemAt } from './must';
import { isPeriod, isPeriodChoice, periodIn, periodsAreWritten } from './periods';
import { candlePeriods } from './price-ranges';
import { columnCodeRefusal } from './profiles';
import { writePath } from './parts';
import { figure, rankOrder, rankingNote, reachedAlong, reachedNote } from './ranking';
import type { SelectedPoint } from './selected-points';
import { hasTwoEnds, sketchKinds, type Sketch, type SketchEnd, type SketchKind } from './sketches';
import {
    SurfaceDefinition, checkZCode, surfaceWriter, type SurfaceAxisOptions, type SurfaceLevel, type SurfaceNode, type SurfaceQuote, type SurfaceScaleOptions, type SurfaceSide, type SurfaceSlice, type SurfaceSliceAxis,
    type SurfaceTriangle, type SurfaceValue,
} from './surface';
import { ChartRefusedError, readCode, toNumber, writePosition } from './values';

/**
 * A Chart Spec that cannot be drawn (ADR-0320): its message names the path in the spec and the reason, in
 * one sentence a host returns to the AI that wrote it, so the AI can correct the spec. The counterpart of
 * C#'s `ChartSpecRefusedException`.
 */
export class ChartSpecRefusedError extends Error {
    /** Where in the spec it was refused, such as `series[1].kind`; empty for the spec as a whole. */
    readonly path: string;

    /** A refusal at `path`, said by `message`. */
    constructor(path: string, message: string) {
        super(message);
        this.name = 'ChartSpecRefusedError';
        this.path = path;
    }
}

/** A Chart Spec read: its title, and the Chart Definition or the 3D surface it describes. */
export type ChartSpecReadingOptions =
    | {
        /** The chart's title, or empty when the spec gives none. */
        readonly title: string;
        /** The chart, its points read from the tables the spec names. */
        readonly definition: ChartDefinition;
        /** What reading the spec against its tables found to say (ADR-0812), which the chart's Notes say too; none by default. */
        readonly remarks?: readonly string[];
        /** What answers {@link ChartSpecReading.rowsAt} (ADR-0936): the reader's own, over the tables it read. */
        readonly rowsAt?: (point: SelectedPoint) => ChartPointRows;
        /** What was opened to come to it, as it was handed in (ADR-0937); none by default. */
        readonly opened?: readonly string[];
        /** The columns its positions still open into, in order; none by default. */
        readonly opensInto?: readonly string[];
        /** Every row under what was opened (ADR-0937); none by default. */
        readonly rowsOpened?: readonly ChartPointRows[];
        /** The Chart Period it opens at (ADR-0939); the whole by default. */
        readonly shows?: ChartPeriod;
        /** What the spec draws on the chart (ADR-0966); left out, it says nothing of drawing. */
        readonly sketches?: readonly Sketch[];
    }
    | {
        /** The surface's title, or empty when the spec gives none. */
        readonly title: string;
        /** The surface, its points read from the tables the spec names (ADR-0274). */
        readonly surface: SurfaceDefinition;
        /** What reading the spec against its tables found to say (ADR-0812), which the surface's Notes say too; none by default. */
        readonly remarks?: readonly string[];
    };

/** A Chart Spec read: its title, and the Chart Definition or the 3D surface it describes. */
export class ChartSpecReading {
    readonly #title: string;
    readonly #definition: ChartDefinition | undefined;
    readonly #surface: SurfaceDefinition | undefined;
    readonly #remarks: readonly string[];
    readonly #rowsAt: ((point: SelectedPoint) => ChartPointRows) | undefined;
    readonly #opened: readonly string[];
    readonly #opensInto: readonly string[];
    readonly #rowsOpened: readonly ChartPointRows[];
    readonly #shows: ChartPeriod | undefined;
    readonly #sketches: readonly Sketch[] | undefined;

    /** A spec of series, or of a 3D surface, read. */
    constructor(options: ChartSpecReadingOptions) {
        this.#title = options.title;
        if ('surface' in options) {
            this.#definition = undefined;
            this.#surface = options.surface;
            this.#remarks = Object.freeze(options.remarks === undefined ? [] : [...options.remarks]);
            this.#rowsAt = undefined;
            this.#opened = Object.freeze([]);
            this.#opensInto = Object.freeze([]);
            this.#rowsOpened = Object.freeze([]);
            this.#shows = undefined;
            this.#sketches = undefined;
        } else {
            this.#definition = options.definition;
            this.#surface = undefined;
            this.#remarks = Object.freeze(options.remarks === undefined ? [] : [...options.remarks]);
            this.#rowsAt = options.rowsAt;
            this.#opened = Object.freeze(options.opened === undefined ? [] : [...options.opened]);
            this.#opensInto = Object.freeze(options.opensInto === undefined ? [] : [...options.opensInto]);
            this.#rowsOpened = Object.freeze(options.rowsOpened === undefined ? [] : [...options.rowsOpened]);
            this.#shows = options.shows;
            this.#sketches = options.sketches === undefined ? undefined : Object.freeze([...options.sketches]);
        }
    }

    /** The chart's title, or empty when the spec gives none. */
    get title(): string {
        return this.#title;
    }

    /**
     * The chart of series, its points read from the tables the spec names. A spec of a 3D surface, which
     * {@link ChartSpecReading.surface} holds, throws an `Error`: a chart of series read from it would be no
     * chart at all (spine rule 1).
     */
    get definition(): ChartDefinition {
        if (this.#definition === undefined) {
            throw new Error('This Chart Spec is of a 3D surface: draw its Surface with ExSurface; it has no chart of series.');
        }
        return this.#definition;
    }

    /** The 3D surface a spec of one describes (ADR-0274); `undefined` for a spec of series. */
    get surface(): SurfaceDefinition | undefined {
        return this.#surface;
    }

    /**
     * What reading the spec against its tables found to say (ADR-0812): a value a `forecast` names that no row holds.
     * The chart's Notes say each too, after the spec's own.
     */
    get remarks(): readonly string[] {
        return this.#remarks;
    }

    /**
     * What the spec draws on the chart (ADR-0966), as the chart takes it in its `sketches`: each known by `s` and its place in the spec's list, so that none has the identity of
     * one the user draws. Empty where the spec asks for a chart its user draws on, and `undefined` where it says nothing of drawing.
     */
    get sketches(): readonly Sketch[] | undefined {
        return this.#sketches;
    }

    /**
     * The names of the positions opened to come to this chart, outermost first (ADR-0937), as {@link readChartSpec} was handed them: what the chart takes as
     * its `opened`.
     */
    get opened(): readonly string[] {
        return this.#opened;
    }

    /** The columns its positions still open into, in order (ADR-0937): those of the axis' `drill` below the one it stands by; none where they open no further. */
    get opensInto(): readonly string[] {
        return this.#opensInto;
    }

    /**
     * Every row under {@link ChartSpecReading.opened} (ADR-0937), by the table it is in, those of the bars the axis' `order` leaves out among them: what a page
     * beside the chart is narrowed to. None where nothing was opened.
     */
    get rowsOpened(): readonly ChartPointRows[] {
        return this.#rowsOpened;
    }

    /**
     * The Chart Period the chart opens at, the axis' `shows` (ADR-0939); `undefined` for the whole. It is what a reader is shown first and not what the
     * data are, so the definition does not say it: a page hands it on as the range the chart starts with, `{ period: reading.shows }`.
     */
    get shows(): ChartPeriod | undefined {
        return this.#shows;
    }

    /**
     * Where a name of the chart is on no region and at no place of its map (ADR-0961), what the map calls others, said to whoever wrote the spec: the one meant is often among
     * them. Nothing where every name is there, or the chart is no map.
     */
    otherNamesInWords(): readonly string[] {
        const definition = this.#definition;
        return definition?.map === undefined ? [] : otherNamesSaid(definition.axis, definition.map);
    }

    /**
     * The period the chart opens at, the buttons over it (ADR-0939) and the Navigator under it (ADR-0934), said to whoever wrote the spec: the days the period
     * comes to, and which buttons the data are too short for. None where the axis says none of them. `isCut` where it was read over a part of the data, which cannot say either.
     */
    periodsInWords(isCut = false): readonly string[] {
        if (this.#definition === undefined) {
            return [];
        }
        const definition = this.#definition;
        const { periods, clock, navigator, crosshair } = definition.axis;
        const [shows, said] = [this.#shows, new Array<string>()];
        if (shows !== undefined) {
            const stretch = isCut ? undefined : periodIn(shows, definition);
            said.push(isCut ? `It opens at "${shows}".` : stretch === undefined ? `It opens at "${shows}", which leaves nothing out.`
                : `It opens at "${shows}", ${momentText(stretch.from, clock)} to ${momentText(stretch.to, clock)}; what is said here is of the whole.`);
        }
        if (periods.length > 0) {
            said.push(`It has buttons for ${periods.map(period => `"${period}"`).join(', ')}.`);
            const idle = isCut ? [] : periods.filter(period => period !== 'all' && periodIn(period, definition) === undefined);
            if (idle.length > 0) {
                said.push(`The data are too short for ${idle.map(period => `"${period}"`).join(', ')}, which cannot be pressed.`);
            }
        }
        if (navigator) {
            said.push('A navigator under it draws the whole and frames what is shown.');
        }
        if (crosshair) {
            said.push('Its axes say the value and the position under the pointer.');
        }
        for (const { axis: side = 'left', panel = '', from, to } of definition.axisBreaks) {
            const where = `${side} axis${panel === '' ? '' : ` of the panel "${panel}"`}`;
            said.push(from === undefined || to === undefined ? `Its ${where} leaves out the widest stretch with nothing in it, where the rest could not be read beside it, and the chart says which.`
                : `Its ${where} leaves out ${roundTrip(toNumber(from))} to ${roundTrip(toNumber(to))}, unless a value stands there, and the chart says so.`);
        }
        return said;
    }

    /**
     * The rows `point`, one the user selected in this chart, was read from (ADR-0936), and the table they are in: the row at
     * its position, those its bin counts, its box is worked out from or its axis' `drill` adds up, or every row of the walk its last bar adds up.
     * None for a 0 the spec reads where there is no row, and where the chart has no such point. A series the chart does
     * not have is refused with a `RangeError`; a spec of a 3D surface, and a reading made with no tables, with an `Error`.
     */
    rowsAt(point: SelectedPoint): ChartPointRows {
        if (this.#rowsAt === undefined) {
            throw new Error(this.#surface === undefined ? 'This reading was made with no tables, so it cannot say which rows a point was read from.'
                : 'This Chart Spec is of a 3D surface, whose points are not selected.');
        }
        return this.#rowsAt(point);
    }

    /**
     * This chart, read from a part of the rows `whole` was read from, with each series looking as it does there (ADR-0936): a
     * desk narrowed to alone keeps its colour, and does not take the first one's. A spec of a 3D surface throws an `Error`.
     */
    withLooksOf(whole: ChartSpecReading): ChartSpecReading {
        return this.#withDefinition(this.definition.withFirstKeys(whole.definition.series.map(s => s.effectiveKeys)));
    }

    /** @internal This chart, read from its sources over a range, with `whole`, read from them over everything, as what it is a part of (ADR-0934). */
    asPartOf(whole: ChartSpecReading): ChartSpecReading {
        return this.#withDefinition(this.definition.withWhole(whole.definition));
    }

    #withDefinition(definition: ChartDefinition): ChartSpecReading {
        return new ChartSpecReading({
            title: this.#title,
            definition,
            remarks: this.#remarks,
            opened: this.#opened,
            opensInto: this.#opensInto,
            rowsOpened: this.#rowsOpened,
            ...(this.#shows === undefined ? {} : { shows: this.#shows }),
            ...(this.#sketches === undefined ? {} : { sketches: this.#sketches }),
            ...(this.#rowsAt === undefined ? {} : { rowsAt: this.#rowsAt }),
        });
    }
}

/** The rows a point of a Chart Spec's chart was read from (ADR-0936). */
export interface ChartPointRows {
    /** The Data Handle of the table they are in. */
    readonly data: string;
    /** The table, as the spec was read from it. */
    readonly table: ChartData;
    /** Their positions in it, in its order: none for a 0 the spec reads where there is no row (ADR-0905). */
    readonly rows: readonly number[];
}

/** The version of the Chart Spec this reader reads. */
export const chartSpecVersion = 1;

const rootKeys = ['version', 'title', 'axis', 'series', 'referenceLines', 'axisBreaks', 'eventMarks', 'stackLabels', 'round', 'heatMap', 'matrix', 'parts', 'flows', 'stages', 'nodes', 'directed', 'across', 'gauge', 'polar', 'map', 'yScale', 'panelScales', 'panelHeights', 'sketches', 'surface', 'notes'];
const heatMapKeys = ['centre', 'title'];
const surfaceKeys = [
    'data', 'x', 'y', 'z', 'xTitle', 'yTitle', 'zTitle', 'xScale', 'yScale', 'zScale', 'centre', 'flat', 'contours', 'method', 'interpolated', 'key', 'triangles',
    'xFormat', 'yFormat', 'zFormat', 'colour', 'wireframe', 'floorContours', 'compared', 'difference', 'quotes', 'levels', 'slices', 'seenFrom',
];
const surfaceColourKeys = ['column', 'title', 'format', 'centre'];
const surfaceComparedKeys = ['data', 'column', 'title'];
const surfaceQuoteKeys = ['data', 'x', 'y', 'z', 'name'];
const surfaceLevelKeys = ['value', 'name', 'tone'];
const surfaceSliceKeys = ['axis', 'values'];
const triangleKeys = ['data', 'a', 'b', 'c'];
const axisKeys = ['values', 'title', 'scale', 'packed', 'down', 'format', 'groups', 'bins', 'order', 'drill', 'periods', 'shows', 'navigator', 'crosshair', 'grouped'];
const sketchKeys = ['kind', 'from', 'to', 'text', 'tone', 'panel', 'axis'];
const sketchEndKeys = ['at', 'value', 'series', 'price'];
const binKeys = ['width', 'count'];
const orderKeys = ['by', 'first', 'most'];
const seriesKeys = [
    'id', 'name', 'kind', 'data', 'x', 'y', 'open', 'high', 'low', 'close', 'volume', 'mergeTo', 'label', 'panel', 'stack', 'share', 'total', 'sum', 'axis', 'fromZero', 'step', 'held', 'colour',
    'size', 'key', 'edges', 'tooltip', 'interval', 'xInterval', 'format', 'split', 'line', 'marker', 'colourAs', 'forecast', 'pointLabels', 'cumulative', 'indicators', 'form', 'depth', 'noRow', 'whiskers', 'outline', 'dots',
    'from', 'to', 'ends', 'target', 'columns', 'levels', 'mirrored', 'under', 'detail', 'text', 'task', 'done', 'milestone', 'group', 'after', 'links',
];
// What is said of a chart of Profiles, of its axis and of its series, which stand on scales of their own and at no positions (ADR-0949).
const profileRootKeys = ['version', 'title', 'axis', 'series', 'matrix', 'notes'];
const profileAxisKeys = ['values', 'title'];
const profileSeriesKeys = ['id', 'name', 'kind', 'data', 'columns', 'split', 'label', 'key', 'colour', 'line', 'marker', 'colourAs'];
const profileColumnKeys = ['column', 'title', 'format', 'reversed', 'names'];
// What is said of a chart of Parts and of its series, whose places are a tree of names (ADR-0950).
const partRootKeys = ['version', 'title', 'axis', 'series', 'parts', 'notes'];
const partSeriesKeys = ['id', 'name', 'kind', 'data', 'levels', 'y', 'colour', 'key', 'format'];
const levelKeys = ['column', 'title'];
const partColourKeys = ['column', 'scale', 'centre', 'title', 'adds'];
// What is said of a chart of Flows and of its series, whose names stand in columns (ADR-0951).
const flowRootKeys = ['version', 'title', 'axis', 'series', 'flows', 'notes'];
const flowSeriesKeys = ['id', 'name', 'kind', 'data', 'from', 'to', 'levels', 'y', 'split', 'key', 'format'];
// What is said of a chart of Stages, of its axis and of its series, whose bars stand on no axis of values (ADR-0952).
const stageRootKeys = ['version', 'title', 'axis', 'series', 'stages', 'notes'];
const stageAxisKeys = ['values', 'title', 'down'];
const stageSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'y', 'split', 'colourAs', 'key', 'format'];
// What is said of a chart of Nodes that Edges join, and of its series, which stand where the chart puts them (ADR-0954).
const nodeRootKeys = ['version', 'title', 'axis', 'series', 'nodes', 'directed', 'across', 'notes'];
const nodeSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'detail', 'y', 'under', 'edges', 'from', 'to', 'text', 'split', 'key', 'format'];
// What is said of a series read on dials, and of its axis, whose names each have one (ADR-0959).
const gaugeRootKeys = ['version', 'title', 'axis', 'series', 'gauge', 'referenceLines', 'notes'];
const gaugeAxisKeys = ['values', 'title', 'order'];
const gaugeSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'y', 'noRow', 'target', 'key', 'format'];
const gaugeKeys = ['as', 'from', 'to'];
// What is said of names that stand around a middle, and of the series read outward from it (ADR-0960).
const polarRootKeys = ['version', 'title', 'axis', 'series', 'polar', 'referenceLines', 'notes'];
const polarAxisKeys = ['values', 'title', 'order'];
const polarSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'y', 'split', 'stack', 'sum', 'noRow', 'colourAs', 'key', 'format'];
const polarKeys = ['fill', 'from', 'to'];
const mapRootKeys = ['version', 'title', 'axis', 'series', 'map', 'notes'];
const mapAxisKeys = ['values', 'title', 'order'];
const mapSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'y', 'noRow', 'colourAs', 'key', 'format'];
const mapKeys = ['outlines', 'places', 'centre', 'title', 'extent'];
const outlineTableKeys = ['data', 'name', 'shape'];
const placeTableKeys = ['data', 'name', 'longitude', 'latitude'];
// What is said of a chart of tasks, of its axis and of its series, which run across it in rows of their own names (ADR-0962).
const taskRootKeys = ['version', 'title', 'axis', 'series', 'eventMarks', 'notes'];
const taskAxisKeys = ['values', 'title', 'format', 'periods', 'shows'];
const taskSeriesKeys = ['id', 'name', 'kind', 'data', 'task', 'from', 'to', 'done', 'milestone', 'group', 'label', 'after', 'links', 'key', 'split', 'colourAs'];
const doneKeys = ['column', 'of'];
const formKeys = ['kind', 'box', 'reversal', 'read'];
const depthKeys = ['of', 'within', 'where'];
const indicatorKeys = ['kind', 'periods', 'width', 'fast', 'slow', 'signal', 'smoothed', 'restarts'];
const targetKeys = ['name', 'column', 'data', 'x', 'values'];
const targetValueKeys = ['at', 'value'];
const endKeys = ['column', 'values'];
const forecastKeys = ['column', 'values', 'meaning'];
const pointLabelKeys = ['at', 'text'];
const labelAts: readonly LabelAt[] = ['first', 'last', 'highest', 'lowest', 'all'];
const labelTexts: readonly LabelText[] = ['series', 'name', 'value'];
const axisBreakKeys = ['axis', 'panel', 'from', 'to'];
const referenceLineKeys = ['name', 'at', 'from', 'to', 'axis', 'panel', 'tone', 'reach'];
const eventRowKeys = ['data', 'x', 'label', 'text', 'where', 'series', 'tone'];
const eventKeys = ['at', 'name', 'text', 'series', 'tone'];
const cellKeys = ['data', 'column', 'where'];
const whereKeys = ['column', 'equals'];
const edgeKeys = ['data', 'from', 'to'];
const nodeEdgeKeys = [...edgeKeys, 'text'];
const colourKeys = ['column', 'scale', 'centre', 'title'];
const sizeKeys = ['column', 'title'];
const intervalKeys = ['lower', 'upper', 'meaning', 'style'];
const priceColumns = ['open', 'high', 'low', 'close', 'volume'] as const;

// The choices a key takes, in the order a refusal lists them.
const kinds: ReadonlyMap<string, SeriesKind> = new Map([
    ['level', 'level'], ['rateOverInterval', 'rateOverInterval'], ['amountPerPeriod', 'amountPerPeriod'], ['amount', 'amount'], ['change', 'change'],
    ['observation', 'observation'], ['priceRange', 'priceRange'], ['distribution', 'distribution'], ['span', 'span'], ['profile', 'profile'], ['part', 'part'],
    ['flow', 'flow'], ['stage', 'stage'], ['node', 'node'], ['task', 'task'],
]);
const stageShapes: ReadonlyMap<string, StageShape> = new Map([['funnel', 'funnel'], ['pyramid', 'pyramid']]);
const gaugeShapes: ReadonlyMap<string, GaugeShape> = new Map([['dials', 'dials'], ['rings', 'rings']]);
const nodeShapes: ReadonlyMap<string, NodeShape> = new Map([['tree', 'tree'], ['network', 'network']]);
// How flows are drawn: in columns, or around a ring for flows both ways (ADR-0953).
const flowShapes: ReadonlyMap<string, FlowShape> = new Map([['sankey', 'sankey'], ['chord', 'chord']]);
const partShapes: ReadonlyMap<string, PartShape> = new Map([['treemap', 'treemap'], ['sunburst', 'sunburst']]);
const axisValueChoices: ReadonlyMap<string, AxisValues> = new Map([['dates', 'dates'], ['numbers', 'numbers'], ['labels', 'labels']]);
// What a series may say having no row means (ADR-0905); a value that is missing has a row, and stays missing.
const noRowChoices: ReadonlyMap<string, 'zero'> = new Map([['zero', 'zero']]);
const indicatorKinds: ReadonlyMap<string, IndicatorKind> = new Map([...indicatorRecipes.keys()].map(k => [k, k] as const));
const formKinds: ReadonlyMap<string, PriceFormKind> = new Map(priceFormKinds.map(k => [k, k] as const));
const depthSides: ReadonlyMap<string, DepthSide> = new Map([['bids', 'bids'], ['asks', 'asks']]);
const figureReadings: ReadonlyMap<string, 'highLow' | 'close'> = new Map([['highLow', 'highLow'], ['close', 'close']]);
const restartChoices: ReadonlyMap<string, 'daily' | 'never'> = new Map([['daily', 'daily'], ['never', 'never']]);
const firstChoices: ReadonlyMap<string, 'largest' | 'smallest'> = new Map([['largest', 'largest'], ['smallest', 'smallest']]);
const roundChoices: ReadonlyMap<string, RoundShape> = new Map([['pie', 'pie'], ['donut', 'donut']]);
const valueScaleChoices: ReadonlyMap<string, AxisScale> = new Map([['proportional', 'proportional'], ['logarithmic', 'logarithmic']]);
const axisScaleChoices: ReadonlyMap<string, AxisScale> = new Map([['proportional', 'proportional'], ['categories', 'categories'], ['logarithmic', 'logarithmic']]);
const surfaceScaleChoices: ReadonlyMap<string, AxisScale> = new Map([['categories', 'categories'], ['proportional', 'proportional'], ['logarithmic', 'logarithmic']]);
const sliceAxisChoices: ReadonlyMap<string, SurfaceSliceAxis> = new Map([['x', 'x'], ['y', 'y']]);
const seenFromChoices: ReadonlyMap<string, SurfaceSide> = new Map([['front', 'front'], ['side', 'side'], ['above', 'above']]);
const zScaleChoices: ReadonlyMap<string, AxisScale> = new Map([['proportional', 'proportional'], ['logarithmic', 'logarithmic']]);
const sideChoices: ReadonlyMap<string, AxisSide> = new Map([['left', 'left'], ['right', 'right']]);
const periodChoices: ReadonlyMap<string, CandlePeriod> = new Map(candlePeriods.flatMap(p => (p === 'row' ? [] : [[p, p] as const])));
const stepChoices: ReadonlyMap<string, StepSide> = new Map([['preceding', 'preceding'], ['following', 'following']]);
const colourScaleChoices: ReadonlyMap<string, boolean> = new Map([['sequential', false], ['diverging', true]]);
const lineChoices: ReadonlyMap<string, string> = new Map(linePatterns.map(p => [p, p]));
const markerChoices: ReadonlyMap<string, string> = new Map(markerShapes.map(m => [m, m]));
const referenceAxisChoices: ReadonlyMap<string, ReferenceAxis> = new Map([['left', 'left'], ['right', 'right'], ['positions', 'positions']]);
const sketchKindChoices: ReadonlyMap<string, SketchKind> = new Map(sketchKinds.map(kind => [kind, kind]));
const priceChoices: ReadonlyMap<string, 'open' | 'high' | 'low' | 'close'> = new Map([['open', 'open'], ['high', 'high'], ['low', 'low'], ['close', 'close']]);
const toneChoices: ReadonlyMap<string, ReferenceTone> = new Map([['negative', 'negative'], ['positive', 'positive']]);
const intervalStyleChoices: ReadonlyMap<string, IntervalStyle> = new Map([['whiskers', 'whiskers'], ['band', 'band']]);

/** How a Chart Spec is read, beside its tables. */
export interface ReadChartSpecOptions {
    /**
     * What the user has opened, outermost first (ADR-0937), as the chart's `onOpenedChanged` hands it: names of positions, one for each column of the axis'
     * `drill` gone into; none by default. More of them than the spec has columns for is refused with a `RangeError`. One no row is under is a chart of nothing.
     */
    readonly opened?: readonly string[];
}

// A spec's JSON, or why it is none.
function rootOf(text: string): JsonValue {
    try {
        return readJsonText(text);
    } catch (error) {
        if (error instanceof JsonTextError) {
            throw new ChartSpecRefusedError('', `The Chart Spec is not JSON: ${error.message}`);
        }
        throw error;
    }
}

/**
 * Reads `text`, a Chart Spec, into a Chart Definition or a 3D surface, taking each Data Handle's table from
 * `tables`, which answers `undefined` for a handle it does not know: the counterpart of C#'s
 * `ChartSpec.Read`. A spec that cannot be drawn throws a {@link ChartSpecRefusedError}, whose message says
 * where and why.
 */
export function readChartSpec(text: string, tables: (handle: string) => ChartData | undefined, options: ReadChartSpecOptions = {}): ChartSpecReading {
    const { opened = [] } = options;
    return new Reader(tables, undefined, opened).read(rootOf(text));
}

/**
 * Checks `text`, a Chart Spec, against the columns of its tables and none of their rows (ADR-0965): the counterpart of C#'s `ChartSpec.Check`. What no data would
 * mend throws as {@link readChartSpec} throws it, so a host that knows its columns before its data hears of it at once; what is said of rows, such as that
 * they form no grid to stand a surface on, is said when the spec is read.
 */
export function checkChartSpec(text: string, tables: (handle: string) => ChartData | undefined): void {
    new Reader(handle => {
        const table = tables(handle);
        return table === undefined ? undefined : {
            columns: table.columns,
            rowCount: 0,
            value: (_, row) => {
                throw new RangeError(`Row ${String(row)}: a spec is checked against its tables' columns alone.`);
            },
        };
    }).check(rootOf(text));
}

/** A Chart Spec read through Chart Sources (ADR-0344): its reading, and the version each Data Handle was read at. */
export interface ChartSourceReading {
    /** The title and the definition. */
    readonly reading: ChartSpecReading;
    /** The version each Data Handle's answers named. */
    readonly versions: ReadonlyMap<string, bigint>;
}

/**
 * Reads `text`, a Chart Spec, through Chart Sources (ADR-0344): each series asks its Data Handle's source for its own
 * column, from `from` to `to` at `pixels` columns, all at once, and is read from the points the source kept, carrying
 * what each thinned pixel held. What a thinned point cannot stand for — a surface, a labels axis, a series that is not
 * a line from `x` and `y` — is refused by path before any source is asked, and so is a reading whose answers for one
 * Data Handle name different versions of its data: one chart is never drawn from two moments (spine rule 6).
 * `period` in place of the two ends reads the last stretch of the data (ADR-0939): the whole is asked for first, which says
 * where the data end, and then again from where the period begins, unless it leaves nothing out. A chart whose axis has a Navigator (ADR-0934) is read over
 * everything beside its range, as its definition's `whole`. The counterpart of C#'s `ChartSpec.ReadAsync`.
 */
export async function readChartSpecThrough(text: string, sources: (handle: string) => ChartSource | undefined, pixels: number,
    options: { readonly from?: number | null; readonly to?: number | null; readonly period?: ChartPeriod; readonly signal?: AbortSignal } = {}): Promise<ChartSourceReading> {
    if (!Number.isInteger(pixels) || pixels < 1) throw new RangeError(`A chart is read through its sources at one pixel or more, not ${String(pixels)}.`);
    const { from = null, to = null, period, signal = new AbortController().signal } = options;
    for (const end of [from, to]) {
        if (end !== null && !Number.isFinite(end)) throw new RangeError(`A chart is read through its sources over a range of finite positions, not ${String(end)}.`);
        if (end !== null && period !== undefined) throw new RangeError(`A chart is read through its sources over a period or between two ends, not both. (period: '${period}')`);
    }
    if (period !== undefined && !isPeriod(period)) throw new RangeError(`A period is written ${periodsAreWritten} (ADR-0939). (period: '${String(period)}')`);
    const root = rootOf(text);
    const { values, series } = askedOf(root);
    // Every source is found before any is asked, so a Data Handle no source answers for leaves no question in flight.
    const found = series.map((asked, i) => {
        const source = sources(asked.data);
        if (source === undefined) {
            throw new ChartSpecRefusedError(`series[${String(i)}].data`, `series[${String(i)}].data "${asked.data}" is not known: name a Data Handle a capability returned.`);
        }
        return source;
    });
    const read = (first: number | null, last: number | null, stop: AbortSignal): Promise<ChartSourceReading> =>
        readBetween(root, series.map((asked, i) => ({ ...asked, source: elementAt(found, i), query: { ...asked, values, from: first, to: last, pixels } })), stop);
    if (from !== null || to !== null) {
        const readings = await together(signal, stop => [read(from, to, stop), ...(hasNavigator(root) ? [read(null, null, stop)] : [])]);
        return partOf(elementAt(readings, 0), readings[1]);
    }
    const whole = await read(null, null, signal);
    const stretch = period === undefined || whole.reading.surface !== undefined ? undefined : periodIn(period, whole.reading.definition);
    if (stretch === undefined) {
        return whole;
    }
    return partOf(await read(stretch.from, null, signal), hasNavigator(root) ? whole : undefined);
}

// Whether the chart draws everything there is beside its range (ADR-0934). One whose axis says it wrongly is refused by the reader.
const hasNavigator = (root: JsonValue): boolean => {
    const axis = isJsonObject(root) ? jsonMember(root, 'axis') : undefined;
    return isJsonObject(axis) && jsonMember(axis, 'navigator') === true;
};

// The versions are those of what the plots show: no value is read on the Navigator, which may be a version apart until the next question.
const partOf = ({ reading, versions }: ChartSourceReading, whole: ChartSourceReading | undefined): ChartSourceReading =>
    Object.freeze({ reading: whole === undefined ? reading : reading.asPartOf(whole.reading), versions });

// The answers to several questions, called off together: when the caller stops waiting, and when one fails, since what is read of them then fails whole.
async function together<T>(signal: AbortSignal, ask: (stop: AbortSignal) => readonly Promise<T>[]): Promise<readonly T[]> {
    const asking = new AbortController();
    const stop = () => { asking.abort(signal.reason); };
    signal.addEventListener('abort', stop, { once: true });
    try {
        return await Promise.all(ask(asking.signal));
    } catch (error) {
        asking.abort(error);
        throw error;
    } finally {
        signal.removeEventListener('abort', stop);
    }
}

// The spec read from what its sources answer to one question a series.
async function readBetween(root: JsonValue, series: readonly { readonly data: string; readonly source: ChartSource; readonly query: ChartSourceQuery }[], signal: AbortSignal): Promise<ChartSourceReading> {
    const answers = await together(signal, stop => series.map(async ({ source, query }) => source.thin(query, stop)));
    const versions = new Map<string, bigint>();
    series.forEach((asked, i) => {
        const answer = answers[i];
        if (answer === undefined) throw new Error(`Internal: series ${String(i)} has no answer.`);
        const seen = versions.get(asked.data);
        if (seen !== undefined && seen !== answer.version) {
            throw new ChartSpecRefusedError(`series[${String(i)}].data`, `series[${String(i)}].data "${asked.data}" answered version ${String(answer.version)}, `
                + `and an earlier series of it version ${String(seen)}: one chart is never drawn from two moments of its data.`);
        }
        versions.set(asked.data, answer.version);
    });
    const reading = new Reader(() => undefined, series.length === 0 ? undefined : answers).read(root);
    return Object.freeze({ reading, versions });
}

// The keys a series read from a Chart Source may carry: its line, read from x and y (ADR-0344), and how it is written.
const sourcedSeriesKeys = ['id', 'name', 'kind', 'data', 'x', 'y', 'panel', 'axis', 'fromZero', 'step', 'held', 'format', 'line', 'marker', 'colourAs', 'pointLabels'];
// The kinds a thinned line stands for.
const sourcedKinds = ['level', 'rateOverInterval', 'amountPerPeriod'];

// What a spec asks of its sources, checked before any is asked (ADR-0344): C#'s `ChartSource.Asked`. Anything else
// wrong with the spec is the reader's to refuse, once the answers are in.
function askedOf(root: JsonValue): { readonly values: AxisValues; readonly series: readonly { readonly data: string; readonly x: string; readonly y: string }[] } {
    if (isJsonObject(root) && jsonMember(root, 'surface') !== undefined) {
        throw refuse('surface', 'surface needs every point of its grid or its mesh, which a Chart Source does not thin; a chart read from one draws series.');
    }
    if (isJsonObject(root) && jsonMember(root, 'heatMap') !== undefined) {
        throw refuse('heatMap', 'heatMap draws a cell for each row, and a Chart Source leaves rows out; a chart read from one draws lines.');
    }
    const axis = isJsonObject(root) ? jsonMember(root, 'axis') : undefined;
    const series = isJsonObject(root) ? jsonMember(root, 'series') : undefined;
    if (!isJsonObject(axis) || !isJsonArray(series)) return { values: 'numbers', series: [] };
    const valuesMember = jsonMember(axis, 'values');
    const values = typeof valuesMember === 'string' ? valuesMember : undefined;
    if (values === 'labels') {
        throw refuse('axis.values', 'axis.values "labels" needs every category, which only the whole column knows; a chart read from a Chart Source places dates or numbers.');
    }
    const asked = series.map((s, i) => {
        const path = `series[${String(i)}]`;
        if (!isJsonObject(s)) throw refuse(path, `${path} is not an object: each series names its id, name, kind, data, x and y.`);
        for (const name of jsonMemberNames(s)) {
            // What a distribution's whiskers reach, what a span lies between, and what a task says of itself, are refused with their kinds, below, or by the reader where they are said of another.
            if (!sourcedSeriesKeys.includes(name) && seriesKeys.includes(name) && !['whiskers', 'outline', 'dots', 'from', 'to', 'ends', 'columns', 'levels', 'mirrored', 'task', 'done', 'milestone', 'group', 'after', 'links'].includes(name)) {
                throw refuse(`${path}.${name}`, name === 'stack'
                    ? `${path}.stack adds up the values its series hold at one position, and a Chart Source keeps other rows of each in a pixel.`
                    : name === 'noRow' ? `${path}.noRow says what a row that is not there means, and a Chart Source leaves out rows that are.`
                    : `${path}.${name} is one value a point, and a point read from a Chart Source stands for every row of its pixel; a series read from one draws its line from x and y.`);
            }
        }
        const kindMember = jsonMember(s, 'kind');
        const kind = typeof kindMember === 'string' ? kindMember : undefined;
        // A kind no Chart Spec knows is the reader's to refuse; one it knows and a thinned line cannot stand for, here.
        if (kind !== undefined && !sourcedKinds.includes(kind) && kinds.has(kind)) {
            throw refuse(`${path}.kind`, kind === 'observation'
                ? `${path}.kind "observation" draws each row as a point of its own, which a Chart Source does not thin; a series read from one is a level, a rateOverInterval or an amountPerPeriod.`
                : kind === 'distribution' ? `${path}.kind "distribution" needs every value of its boxes, and a Chart Source leaves rows out; a series read from one is a level, a rateOverInterval or an amountPerPeriod.`
                : `${path}.kind "${kind}" does not draw a line a Chart Source can thin; a series read from one is a level, a rateOverInterval or an amountPerPeriod.`);
        }
        const column = (key: string): string => {
            const member = jsonMember(s, key);
            if (typeof member !== 'string') {
                throw refuse(`${path}.${key}`, `${path}.${key} names a column, and is needed: a series read from a Chart Source is asked for its "data", its "x" and its "y".`);
            }
            return member;
        };
        return Object.freeze({ data: column('data'), x: column('x'), y: column('y') });
    });
    const lines = isJsonObject(root) ? jsonMember(root, 'referenceLines') : undefined;
    (isJsonArray(lines) ? lines : []).forEach((l, i) => {
        for (const key of ['at', 'from', 'to']) {
            if (isJsonObject(l) && isJsonObject(jsonMember(l, key))) {
                const path = `referenceLines[${String(i)}].${key}`;
                throw refuse(path, `${path} is read from every row of its data, and a Chart Source answers only the points of a line it keeps: write the value itself.`);
            }
        }
    });
    const events = isJsonObject(root) ? jsonMember(root, 'eventMarks') : undefined;
    (isJsonArray(events) ? events : []).forEach((m, i) => {
        const path = `eventMarks[${String(i)}]`;
        if (isJsonObject(m) && jsonMember(m, 'data') !== undefined) {
            throw refuse(`${path}.data`, `${path}.data is a table of events, and a Chart Source answers only the points of a line it keeps: write each event itself, with at and name.`);
        }
        if (isJsonObject(m) && jsonMember(m, 'series') !== undefined) {
            throw refuse(`${path}.series`, `${path}.series marks one point of a line, and a Chart Source may leave that point out: leave series out.`);
        }
    });
    const sketches = isJsonObject(root) ? jsonMember(root, 'sketches') : undefined;
    (isJsonArray(sketches) ? sketches : []).forEach((m, i) => {
        for (const key of ['from', 'to']) {
            const end = isJsonObject(m) ? jsonMember(m, key) : undefined;
            if (isJsonObject(end) && jsonMember(end, 'series') !== undefined) {
                const path = `sketches[${String(i)}].${key}.series`;
                throw refuse(path, `${path} takes the value of one point of a line, and a Chart Source may leave that point out: write the value.`);
            }
        }
    });
    return { values: values === 'dates' ? 'dates' : 'numbers', series: asked };
}

// What a grid axis places: numbers, dates as their day numbers, or labels.
type PlacedKind = 'numbers' | 'dates' | 'labels';

interface GridValues {
    // The axis' values: numbers and dates in order, labels as the data first shows them.
    readonly values: readonly (number | string)[];
    // Each row's value among them.
    readonly of: readonly (number | string)[];
    readonly kind: PlacedKind | undefined;
}

// Where a row stands on an axis of `index`'s values. A day the axis does not hold is between none of its days, which are categories: it is handed on as it is written.
function placeIn(index: ReadonlyMap<number | string, number>, { of, kind }: GridValues, r: number): number | string {
    const v = elementAt(of, r);
    return kind === 'dates' && !index.has(v) ? writePlaced(v, kind) : v;
}

// The most series one `split` makes (ADR-0811).
const mostSplit = 50;

// The most values of a column a remark lists (ADR-0812).
const mostHeld = 5;

// The rows of one value of a `split`: the value as its series is named by it, and the rows in the table's order.
interface SplitValue {
    readonly value: string;
    readonly rows: readonly number[];
}

// A series as the spec says it, before its split is drawn as a series a value and its look is chosen (ADR-0811).
interface SeriesRead {
    readonly series: ChartSeriesOptions;
    readonly split: readonly SplitValue[] | undefined;
    readonly line: string | undefined;
    readonly marker: string | undefined;
    readonly colourAs: string | undefined;
    readonly sum: string | undefined;
    readonly positions: readonly number[];
    // What each row's value is where it is a forecast (ADR-0812); absent where the spec marks none.
    readonly expected: readonly (string | undefined)[] | undefined;
    // What each row holds, where the series is a count of its rows in bins (ADR-0903), which has no points until every series is read.
    readonly counted: readonly (ChartValue | null)[] | undefined;
    // What each row holds, and what the whiskers reach, where the rows at a position are the values of one box (ADR-0907).
    readonly spread: { readonly values: readonly (ChartValue | null)[]; readonly rule: DistributionRule } | undefined;
    // What the line that says how much of the whole is reached is called, where an amount asks for one (ADR-0904).
    readonly cumulative: string | undefined;
    // What it asks to have computed along it (ADR-0940).
    readonly indicators: readonly IndicatorAsked[];
    // The form its price is drawn in where it is not its own rows' (ADR-0943).
    readonly form: FormAsked | undefined;
    // The side of an order book its rows are, which are added up into its points (ADR-0944).
    readonly depth: DepthRead | undefined;
    // What the series says having no row means (ADR-0905).
    readonly noRow: 'zero' | undefined;
    // The values of its split whose bars run the other way from zero (ADR-0955).
    readonly mirrored?: readonly string[];
    // What it is read against where that is not in its own rows (ADR-0909): the values of another table or of the spec, by position, found a place once every series' rows are read.
    readonly against: TargetElsewhere | undefined;
    // The Data Handle its rows are of.
    readonly handle: string;
    // Where those rows are, and what says which point each was read into (ADR-0936).
    readonly origin: SeriesOrigin;
}

// An indicator a series asks for, and where the spec does.
interface IndicatorAsked {
    readonly path: string;
    readonly rule: IndicatorRule;
}

// Another form a series asks for of its price, and where the spec does.
interface FormAsked {
    readonly path: string;
    readonly rule: PriceFormRule;
}

// A side of an order book as a series asks for it, and which rows are of it: every one where `where` is not said.
interface DepthAsked {
    readonly path: string;
    readonly side: DepthSide;
    readonly within: number | undefined;
    readonly meant: readonly boolean[];
}

// The same with its rows, the prices and what is bid or offered at each.
interface DepthRead extends DepthAsked {
    readonly rows: readonly DepthRow[];
}

// The table a series was read from, and the columns that say which of its points a row was read into; `x` is absent where its rows are the slices of one
// circle, named by `stack` (ADR-0902).
interface SeriesOrigin {
    readonly table: ChartData;
    readonly x: string | undefined;
    readonly split: string | undefined;
    readonly key: string | undefined;
    readonly stack: string | undefined;
    // Which end of a Span each row is, or `null` for a row that is neither and so none of the series' (ADR-0908).
    readonly endOf: readonly ('from' | 'to' | null)[] | undefined;
    // Where its bars add rows up (ADR-0937), the table those are in, and which of them each row of `table` is.
    readonly summed: { readonly table: ChartData; readonly rows: readonly (readonly number[])[] } | undefined;
}

// A column a series of Profiles is read on (ADR-0949): where the spec names it, and what it says of its scale.
interface ProfileColumnAsked {
    readonly at: string;
    // Where the column itself is named, which a value that cannot be read is refused at.
    readonly path: string;
    readonly column: string;
    readonly title: string;
    readonly format: string | undefined;
    readonly reversed: boolean | undefined;
    readonly names: readonly string[] | undefined;
}

// A series of Profiles as the spec says it.
interface ProfileAsked {
    readonly path: string;
    readonly id: string;
    readonly name: string;
    readonly handle: string;
    readonly table: ChartData;
    readonly columns: readonly ProfileColumnAsked[];
    readonly label: string | undefined;
    readonly key: string | undefined;
    readonly split: string | undefined;
    readonly line: string | undefined;
    readonly marker: string | undefined;
    readonly colourBy: PointColour | undefined;
    readonly colourAs: string | undefined;
}

// The columns a labels axis' positions open into, in order, and the names opened so far (ADR-0937).
interface Drill {
    readonly columns: readonly string[];
    readonly opened: readonly string[];
}

// The rows of a series that one of its points was read from: all of them, and those at each position and of each Row Key.
interface RowsOfPoints {
    readonly all: number[];
    readonly at: Map<number, number[]>;
    readonly keyed: Map<unknown, number[]>;
}

// The values of a target that a series' own rows do not hold (ADR-0909).
interface TargetElsewhere {
    readonly name: string;
    // Each with the place it was read at, a category's name or a position.
    readonly values: readonly { readonly place: string | number; readonly said: string; readonly value: ChartValue }[];
    // The table they are of, or `undefined` where the spec writes them.
    readonly rows: string | undefined;
}

// The order an axis of labels asks for (ADR-0904): by which series, which value first, and how many names are kept.
interface AxisOrder {
    readonly by: string | undefined;
    readonly first: 'largest' | 'smallest';
    readonly most: number | undefined;
}

// A series of the chart, and the path of the spec's series it was read from.
interface PlacedSeries {
    readonly series: ChartSeriesOptions;
    readonly path: string;
    /** The bar a walk asks to have added up after its last row (ADR-0751). */
    readonly sum: string | undefined;
    /** What the rows hold that it counts in bins (ADR-0903). */
    readonly counted: readonly (ChartValue | null)[] | undefined;
    /** The series of the spec it is, and of its split the value: `undefined` for one with no split, and for a line of the whole's shares. */
    readonly own: SeriesRead;
    readonly value: string | undefined;
}

// A surface as a spec asks for it: its tables, their columns, and how it is drawn.
interface SurfaceAsked {
    readonly path: string;
    readonly handle: string;
    readonly table: ChartData;
    readonly x: string;
    readonly y: string;
    readonly z: string;
    readonly xTitle: string;
    readonly yTitle: string;
    readonly zTitle: string;
    readonly xScale: AxisScale | undefined;
    readonly yScale: AxisScale | undefined;
    readonly xFormat: string | undefined;
    readonly yFormat: string | undefined;
    readonly scaled: {
        readonly zScale: AxisScale; readonly centre?: number; readonly flat: boolean; readonly contours?: readonly number[]; readonly zFormatCode?: string;
        readonly wireframe: boolean; readonly floorContours: boolean; readonly seenFrom?: SurfaceSide;
    };
    /** Another value its faces are coloured by: the column that holds it, and how it is said (ADR-0967). */
    readonly colour: undefined | { readonly column: string; readonly title: string; readonly formatCode?: string; readonly centre?: number };
    /** The surface it is compared with: a column of its own rows, or of another table whose rows stand at the same places (ADR-0968). */
    readonly compared: undefined | { readonly at: string; readonly handle: string; readonly table: ChartData; readonly isOwn: boolean; readonly column: string; readonly title: string };
    readonly difference: boolean;
    /** The points it is held against, a row each. */
    readonly quotes: undefined | {
        readonly at: string; readonly handle: string; readonly table: ChartData; readonly x: string; readonly y: string; readonly z: string; readonly name: string | undefined;
    };
    /** The values it is read against. */
    readonly levels: readonly SurfaceLevel[];
    /** The slices first drawn beside it, all on one axis (ADR-0969): the values as they are written, found on the axis once its rows are read. */
    readonly slices: undefined | { readonly axis: SurfaceSliceAxis; readonly values: readonly (number | string)[] };
    /** Of a grid: how the values it marks interpolated were made, and the column that marks them. */
    readonly method: string | undefined;
    readonly interpolated: string | undefined;
    /** Of the Consumer's triangles: the column that keys the nodes, and the table of the triangles with their corners' columns. */
    readonly mesh: undefined | {
        readonly at: string;
        readonly key: string;
        readonly handle: string;
        readonly table: ChartData;
        readonly corners: readonly { readonly key: 'a' | 'b' | 'c'; readonly column: string }[];
    };
}

class Reader {
    readonly #tables: (handle: string) => ChartData | undefined;
    // A reader through Chart Sources is handed each series' answer, in the series' order (readChartSpecThrough).
    readonly #answers: readonly ChartSourceAnswer[] | undefined;
    #answered = 0;
    // A label axis' categories, in the order the data first shows them (ADR-0251), and the columns of the groups they stand in (ADR-0755).
    #labels = new LabelPositions();
    #groupColumns: readonly string[] = [];
    #drill: Drill | undefined;
    // Every row under what was opened, once for each table and column across that a series reads.
    readonly #rowsOpened = new Map<string, ChartPointRows>();
    readonly #opened: readonly string[];
    // Whether the groups' rows were gathered, so that the axis runs in another order than they do.
    #gathered = false;
    // What the reading's remarks say, each once (ADR-0812).
    readonly #remarks = new Set<string>();

    constructor(tables: (handle: string) => ChartData | undefined, answers?: readonly ChartSourceAnswer[], opened: readonly string[] = []) {
        this.#tables = tables;
        this.#answers = answers;
        this.#opened = opened;
    }

    read(root: JsonValue): ChartSpecReading {
        if (!isJsonObject(root)) {
            throw refuse('', 'The Chart Spec is a JSON object.');
        }
        const title = this.#begin(root);
        const surfaceElement = jsonMember(root, 'surface');
        if (surfaceElement !== undefined) {
            // The notes are read before the surface, as C# reads its arguments.
            const notes = notesOf(root);
            if (this.#opened.length > 0) {
                throw notOpened(this.#opened, 0);
            }
            const surface = this.#surface(this.#surfaceAsked(surfaceElement, 'surface'), notes);
            return new ChartSpecReading({ title, surface, remarks: [...this.#remarks] });
        }
        const axisElement = objectMember(root, 'axis', '');
        known(axisElement, 'axis', axisKeys);
        const values = choice(axisElement, 'values', 'axis', axisValueChoices, 'what the positions across are');
        const scale = jsonMember(axisElement, 'scale') === undefined
            ? undefined
            : choice(axisElement, 'scale', 'axis', axisScaleChoices, 'how the positions are placed');
        const seriesArray = jsonMember(root, 'series');
        if (!isJsonArray(seriesArray) || seriesArray.length === 0) {
            throw refuse('series', 'series is missing: a Chart Spec lists at least one series.');
        }
        if (seriesArray.some(saysProfile)) {
            return this.#profileChart(root, axisElement, values, seriesArray, title);
        }
        if (seriesArray.some(saysPart)) {
            return this.#partChart(root, axisElement, values, seriesArray, title);
        }
        if (jsonMember(root, 'parts') !== undefined) {
            throw refuse('parts', 'parts says how the parts of a whole are drawn, and no series here is of kind "part".');
        }
        if (seriesArray.some(saysFlow)) {
            return this.#flowChart(root, axisElement, values, seriesArray, title);
        }
        if (jsonMember(root, 'flows') !== undefined) {
            throw refuse('flows', 'flows says how flows between names are drawn, and no series here is of kind "flow".');
        }
        if (seriesArray.some(saysNode)) {
            return this.#nodeChart(root, axisElement, values, seriesArray, title);
        }
        for (const key of ['nodes', 'directed', 'across']) {
            if (jsonMember(root, key) !== undefined) {
                throw refuse(key, `${key} says how names that edges join are drawn, and no series here is of kind "node".`);
            }
        }
        if (seriesArray.some(saysTask)) {
            return this.#taskChart(root, axisElement, values, seriesArray, title);
        }
        const stages = seriesArray.some(saysStage) ? stagesAsked(root, axisElement, values, seriesArray) : undefined;
        if (stages === undefined && jsonMember(root, 'stages') !== undefined) {
            throw refuse('stages', 'stages says how the stages something goes through are drawn, and no series here is of kind "stage".');
        }
        if (jsonMember(root, 'matrix') !== undefined) {
            throw refuse('matrix', 'matrix draws the rows of a profile against every two of its columns, and no series here is one.');
        }
        const gauge = jsonMember(root, 'gauge') === undefined ? undefined : gaugeAsked(root, axisElement, values, seriesArray);
        const polar = jsonMember(root, 'polar') === undefined ? undefined : polarAsked(root, axisElement, values, seriesArray);
        const map = jsonMember(root, 'map') === undefined ? undefined : this.#mapAsked(root, axisElement, values, seriesArray);
        const round = jsonMember(root, 'round') === undefined ? undefined : choice(root, 'round', '', roundChoices, 'the shape a stack of shares is drawn in');
        if (round !== undefined) {
            checkRound(round, root, axisElement, values, seriesArray);
        }
        const heatElement = jsonMember(root, 'heatMap');
        const heatMap = heatElement === undefined ? undefined : heatMapOf(heatElement, root, axisElement, scale, seriesArray);
        this.#groupColumns = groupColumnsOf(axisElement, values);
        const { periods, shows } = periodsOfAxis(axisElement, values);
        const navigator = optionalBool(axisElement, 'navigator', 'axis') === true;
        const crosshair = optionalBool(axisElement, 'crosshair', 'axis') === true;
        const inGroups = optionalBool(axisElement, 'grouped', 'axis') === true;
        const rule = binsOfAxis(axisElement, values, scale, seriesArray);
        const order = orderOfAxis(axisElement, values, seriesArray);
        this.#drill = drillOf(root, axisElement, values, seriesArray, this.#opened);
        this.#gather(seriesArray);
        const read = this.#ordered(this.#targeted(this.#filled(seriesArray.map((s, i) => this.#series(s, `series[${String(i)}]`, values, round !== undefined ? 'stack' : gauge !== undefined ? 'name' : undefined, rule)))), order);
        const { placed: deep, lines: middles } = this.#addedUpInDepth(placedSeries(read));
        const { bins, placed: counted } = this.#counted(this.#summed(deep), rule);
        // Every name's value, as a mean and a line of the shares reached are of, and then the names that are kept (ADR-0904).
        const whole = this.#reached(counted, read);
        const { placed, lines, panelHeights: ownHeights, panelScales: ownScales } = this.#indicated(this.#kept(whole, order));
        const notes = notesOf(root);
        const axisTitle = optionalString(axisElement, 'title', 'axis');
        const packed = optionalBool(axisElement, 'packed', 'axis');
        const down = optionalBool(axisElement, 'down', 'axis');
        const noNavigator = navigatorRefusal({ navigator, down: down === true }, round);
        if (noNavigator !== undefined) {
            throw refuse('axis.navigator', `axis.navigator: ${noNavigator}`);
        }
        const noCrosshair = crosshairRefusal(crosshair, round, heatMap);
        if (noCrosshair !== undefined) {
            throw refuse('axis.crosshair', `axis.crosshair: ${noCrosshair}`);
        }
        const noGroups = groupedRefusal({ grouped: inGroups, down: down === true, values }, round);
        if (noGroups !== undefined) {
            throw refuse('axis.grouped', `axis.grouped: ${noGroups}`);
        }
        const formatCode = optionalString(axisElement, 'format', 'axis');
        const opensInto = this.#drill === undefined ? [] : this.#drill.columns.slice(this.#opened.length);
        const axis: ChartAxisOptions = {
            values,
            // Below the first level the axis is of the column gone into, and its own title names another (ADR-0937).
            title: this.#drill !== undefined && this.#opened.length > 0 ? elementAt(this.#drill.columns, this.#opened.length - 1) : axisTitle === undefined ? '' : axisTitle,
            ...(scale === undefined ? {} : { scale }),
            labels: this.#labels.labels,
            ...(this.#groupColumns.length === 0 ? {} : { groups: this.#labels.groups }),
            // Bricks and columns are no stretches of time, and stand on no other axis (ADR-0943).
            packed: packed === undefined ? read.some(s => s.form !== undefined && s.form.rule.kind !== 'heikinAshi') : packed,
            // Stages are read down the page unless the spec says otherwise (ADR-0952).
            down: down === undefined ? stages !== undefined : down,
            ...(bins === undefined ? {} : { binWidth: bins.width }),
            ...(opensInto.length === 0 ? {} : { opens: this.#labels.labels.map((_, i) => i) }),
            ...(formatCode === undefined ? {} : { formatCode }),
            periods,
            navigator,
            crosshair,
            grouped: inGroups,
        };
        // A format code is refused at its own path (ADR-0810).
        defined('axis.format', () => { checkAxisCode(axis, clockOfSeries(placed.map(p => ({ points: [], ...p.series })))); });
        // One series of a chart of times may hold days alone, which a code of the time says nothing of.
        const { formatCode: _, ...uncoded } = axis;
        const ranges = placed.map(p => p.series).filter(s => s.kind === 'priceRange');
        // Each series is checked on its own first, so a refusal names the series it belongs to.
        const first = new Map<string, string>();
        for (const { series: own, path } of placed) {
            const duplicate = first.get(own.id);
            if (duplicate !== undefined) {
                throw refuse(`${path}.id`, `${path}.id "${own.id}" is ${duplicate}'s too: each series needs an identity of its own.`);
            }
            first.set(own.id, path);
            defined(`${path}.format`, () => { checkSeriesCode(own); });
            defined(path, () => new ChartDefinition({ axis: { ...uncoded, packed: axis.packed === true && (own.kind === 'priceRange' || ranges.length === 0) }, series: [own] }));
        }
        // The sessions of a packed axis are its Price Ranges', so what stands beside them is checked with them (ADR-0301).
        for (const { series: own, path } of axis.packed === true && ranges.length > 0 ? placed : []) {
            if (own.kind !== 'priceRange') {
                defined(path, () => new ChartDefinition({ axis: uncoded, series: [...ranges, own] }));
            }
        }
        const series = placed.map(p => p.series);
        const shaped = { ...(round === undefined ? {} : { round }), ...(heatMap === undefined ? {} : { heatMap }), ...(gauge === undefined ? {} : { gauge }), ...(polar === undefined ? {} : { polar }), ...(map === undefined ? {} : { map }) };
        if (round !== undefined) {
            defined('round', () => new ChartDefinition({ axis, series, round }));
        }
        if (gauge !== undefined) {
            defined('gauge', () => new ChartDefinition({ axis, series, gauge }));
        }
        if (polar !== undefined) {
            defined('polar', () => new ChartDefinition({ axis, series, polar }));
        }
        if (map !== undefined) {
            defined('map', () => new ChartDefinition({ axis, series, map }));
        }
        if (heatMap !== undefined) {
            defined('heatMap', () => new ChartDefinition({ axis, series, heatMap }));
        }
        const scales = verticalScalesOf(root, placed, ownScales);
        if (jsonMember(root, 'panelScales') !== undefined) {
            const chart = defined('', () => new ChartDefinition({ axis, series }));
            defined('panelScales', () => new ChartDefinition({ axis, series: chart.series, panelScales: scales.panelScales }));
        }
        const panelHeights = { ...ownHeights, ...panelHeightsOf(root) };
        if (jsonMember(root, 'panelHeights') !== undefined) {
            const chart = defined('', () => new ChartDefinition({ axis, series }));
            defined('panelHeights', () => new ChartDefinition({ axis, series: chart.series, panelHeights }));
        }
        const linesElement = jsonMember(root, 'referenceLines');
        const referenceLines = [...middles, ...lines, ...(linesElement === undefined ? [] : this.#referenceLines(linesElement, values, read, whole.map(p => p.series), defined('', () => new ChartDefinition({ axis, series }))))];
        const breaksElement = jsonMember(root, 'axisBreaks');
        const axisBreaks = breaksElement === undefined ? [] : axisBreaksOf(breaksElement);
        if (axisBreaks.length > 0) {
            const chart = defined('', () => new ChartDefinition({ axis, series }));
            defined('axisBreaks', () => new ChartDefinition({ axis, series: chart.series, axisBreaks }));
        }
        const eventsElement = jsonMember(root, 'eventMarks');
        const eventMarks = eventsElement === undefined ? [] : this.#eventMarks(eventsElement, values, read, defined('', () => new ChartDefinition({ axis, series })));
        const sketchesElement = jsonMember(root, 'sketches');
        const totalsElement = jsonMember(root, 'stackLabels');
        const stackLabels = totalsElement === undefined ? undefined : pointLabelsOf(totalsElement, 'stackLabels', 'amount', 'the total of a stack');
        const totals = stackLabels === undefined ? {} : { stackLabels };
        if (stackLabels !== undefined) {
            const chart = defined('', () => new ChartDefinition({ axis, series }));
            defined('stackLabels', () => new ChartDefinition({ axis, series: chart.series, ...totals }));
        }
        const sketches = sketchesElement === undefined ? undefined : this.#sketches(sketchesElement, values, read, defined('', () => new ChartDefinition({ axis, series })));
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined('', () => new ChartDefinition({ axis, series, notes: [...notes, ...remarks], referenceLines, axisBreaks, eventMarks, panelHeights, ...scales, ...totals, ...shaped, ...(stages === undefined ? {} : { stages }) })),
            remarks,
            ...(sketches === undefined ? {} : { sketches }),
            rowsAt: this.#rowsUnder(placed, bins, values),
            opened: this.#opened,
            opensInto,
            rowsOpened: [...this.#rowsOpened.values()],
            ...(shows === undefined ? {} : { shows }),
        });
    }

    // How a spec's names stand on a map (ADR-0961), once what they have no place for is refused. Its rows are read as a line's or a bar's are, and the outlines and the places from tables
    // of their own.
    #mapAsked(root: JsonObject, axis: JsonObject, values: AxisValues, list: readonly JsonValue[]): MapDrawing {
        if (values !== 'labels') {
            throw refuse('axis.values', `axis.values is "${values}", and map has a place for each name of an axis of labels.`);
        }
        for (const key of rootKeys.filter(k => !mapRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said beside map, which has no axis to read a value on: a level is a colour there, and an amount a disc.`);
        }
        for (const key of axisKeys.filter(k => !mapAxisKeys.includes(k) && jsonMember(axis, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said beside map: its names stand where they are, and along no axis.`);
        }
        for (const [i, s] of list.entries()) {
            if (!isJsonObject(s)) {
                continue;
            }
            const path = `series[${String(i)}]`;
            known(s, path, seriesKeys);
            const kind = jsonMember(s, 'kind');
            if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level') {
                throw refuse(`${path}.kind`, `${path}.kind "${kind}" does not stand on a map: a level, such as a rate, is the colour of its region, and an amount, such as sales, a disc as large as it is.`);
            }
            for (const key of seriesKeys.filter(k => !mapSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside map, which draws one level and one amount, a value of each at each name in x.`);
            }
        }
        const asked = jsonMember(root, 'map');
        if (!isJsonObject(asked)) {
            throw refuse('map', 'map is an object of "outlines", a table with a region in each row, such as {"data": "countries", "name": "country", "shape": "outline"}, or of "places", one with a longitude and a latitude, or of both.');
        }
        known(asked, 'map', mapKeys);
        const [outlines, places] = [this.#outlinesAsked(asked), this.#placesAsked(asked)];
        if (outlines === undefined && places === undefined) {
            throw refuse('map', 'map says where its names stand: in "outlines", a table with a region in each row, or in "places", one with a longitude and a latitude.');
        }
        const [centre, title, extent] = [endAsked(asked, 'map', 'centre', 'the value the colours diverge from, such as 0'), optionalString(asked, 'title', 'map'), extentAsked(asked)];
        return {
            ...(outlines === undefined ? {} : { outlines }), ...(places === undefined ? {} : { places }),
            ...(centre === undefined ? {} : { centre }), ...(title === undefined ? {} : { title }), ...(extent === undefined ? {} : { extent }),
        };
    }

    // The regions of a map, a row each: its name, blank for one that no name is, and its GeoJSON geometry in a column of text; a row without one is no region.
    #outlinesAsked(asked: JsonObject): readonly MapOutline[] | undefined {
        const at = 'map.outlines';
        const own = jsonMember(asked, 'outlines');
        if (own === undefined) {
            return undefined;
        }
        if (!isJsonObject(own)) {
            throw refuse(at, `${at} is a JSON object, such as {"data": "countries", "name": "country", "shape": "outline"}.`);
        }
        known(own, at, outlineTableKeys);
        const handle = requiredString(own, 'data', at, 'the Data Handle of the table that has the regions');
        const table = this.#table(handle, `${at}.data`);
        const [name, shape] = [requiredColumn(own, 'name', at, handle, table), requiredColumn(own, 'shape', at, handle, table)];
        return defined(at, () => heldOutlines(rowsIn(table).flatMap((r): readonly MapOutline[] => {
            const geometry = cell(table, shape, r, handle);
            if (geometry === null) {
                return [];
            }
            if (typeof geometry !== 'string') {
                throw refuse(`${at}.shape`, `${at}.shape: row ${String(r + 1)} of "${handle}" holds ${cellText(geometry)} in "${shape}", and an outline is a text of GeoJSON.`);
            }
            const called = regionName(table, name, r, handle, `${at}.name`);
            return geometry.trim() === '' ? [] : [{ name: called, rings: ringsInText(geometry, `Row ${String(r + 1)} of "${handle}"${called === '' ? '' : `, '${called}',`}`) }];
        })));
    }

    // The places of a map: a name, and where it is. A table may name one in many rows, as the series' own does, as long as they all say the same of it.
    #placesAsked(asked: JsonObject): readonly MapPlace[] | undefined {
        const at = 'map.places';
        const own = jsonMember(asked, 'places');
        if (own === undefined) {
            return undefined;
        }
        if (!isJsonObject(own)) {
            throw refuse(at, `${at} is a JSON object, such as {"data": "offices", "name": "city", "longitude": "lon", "latitude": "lat"}.`);
        }
        known(own, at, placeTableKeys);
        const handle = requiredString(own, 'data', at, 'the Data Handle of the table that has the places');
        const table = this.#table(handle, `${at}.data`);
        const name = requiredColumn(own, 'name', at, handle, table);
        const [longitudes, latitudes] = (['longitude', 'latitude'] as const).map(key => columnValues(table, requiredColumn(own, key, at, handle, table), `${at}.${key}`, handle));
        const places = new Map<string, { readonly place: MapPlace; readonly row: number }>();
        for (const r of rowsIn(table)) {
            const called = regionName(table, name, r, handle, `${at}.name`);
            const [longitude, latitude] = [longitudes, latitudes].map(of => { const v = of?.[r]; return v === null || v === undefined ? undefined : toNumber(v); });
            if (called === '' || longitude === undefined || latitude === undefined) {
                continue;
            }
            const before = places.get(called);
            if (before !== undefined && (before.place.longitude !== longitude || before.place.latitude !== latitude)) {
                throw refuse(`${at}.name`, `${at}.name: rows ${String(before.row + 1)} and ${String(r + 1)} of "${handle}" are both called "${called}" and stand at two places.`);
            }
            if (before === undefined) {
                places.set(called, { place: { name: called, longitude, latitude }, row: r });
            }
        }
        return defined(at, () => heldPlaces([...places.values()].map(({ place }) => place)));
    }

    // A chart of rows read on several columns (ADR-0949): what stands along its axis is the columns' names, and nothing else is said of it.
    #profileChart(root: JsonObject, axisElement: JsonObject, values: AxisValues, list: readonly JsonValue[], title: string): ChartSpecReading {
        for (const [i, s] of list.entries()) {
            if (!saysProfile(s)) {
                throw refuse(`series[${String(i)}].kind`, `series[${String(i)}].kind is not "profile": the rows of a profile stand on a scale for each column, and nothing else is drawn beside them.`);
            }
        }
        if (values !== 'labels') {
            throw refuse('axis.values', 'axis.values is "labels" where a series is a profile: what stands along its axis is the names of its columns.');
        }
        for (const key of rootKeys.filter(k => !profileRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said of a chart of profiles: each of its columns has a scale of its own, and none has positions along it.`);
        }
        for (const key of axisKeys.filter(k => !profileAxisKeys.includes(k) && jsonMember(axisElement, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of profiles, whose axis is the names of its columns: what is said of a column stands in series[0].columns.`);
        }
        if (this.#opened.length > 0) {
            throw notOpened(this.#opened, 0);
        }
        const asked = list.filter(isJsonObject).map((s, i) => this.#profileAsked(s, `series[${String(i)}]`));
        const columns = this.#profileColumns(asked);
        const axisTitle = optionalString(axisElement, 'title', 'axis');
        const axis: ChartAxisOptions = { values, title: axisTitle === undefined ? '' : axisTitle, labels: elementAt(asked, 0).columns.map(c => c.title) };
        const profiles: ProfileDrawing = { as: optionalBool(root, 'matrix', '') === true ? 'matrix' : 'lines', columns };
        const placed = placedSeries(asked.map(own => profileRead(own, columns)));
        const first = new Map<string, string>();
        for (const { series: own, path } of placed) {
            const duplicate = first.get(own.id);
            if (duplicate !== undefined) {
                throw refuse(`${path}.id`, `${path}.id "${own.id}" is ${duplicate}'s too: each series needs an identity of its own.`);
            }
            first.set(own.id, path);
            defined(path, () => new ChartDefinition({ axis, series: [own], profiles }));
        }
        const notes = notesOf(root);
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined('', () => new ChartDefinition({ axis, series: placed.map(p => p.series), notes: [...notes, ...remarks], profiles })),
            remarks,
            rowsAt: this.#rowsUnder(placed, undefined, values),
        });
    }

    // A chart of the parts of one whole (ADR-0950): one series, whose first level names the chart's own, and whose levels are the names along its axis.
    #partChart(root: JsonObject, axisElement: JsonObject, values: AxisValues, list: readonly JsonValue[], title: string): ChartSpecReading {
        const [s] = list;
        const beside = list.findIndex(own => !saysPart(own));
        if (beside >= 0) {
            throw refuse(`series[${String(beside)}].kind`, `series[${String(beside)}].kind is not "part": the parts of one whole fill the chart, and nothing else is drawn beside them.`);
        }
        if (list.length > 1 || !isJsonObject(s)) {
            throw refuse('series[1]', 'series[1] is a second whole, and a chart of parts draws one: the names of its first level are its series, each in a colour of its own.');
        }
        if (values !== 'labels') {
            throw refuse('axis.values', 'axis.values is "labels" where a series is of parts: the names they are under are series[0].levels.');
        }
        for (const key of rootKeys.filter(k => !partRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said of a chart of parts, which are read by their area or their angle and stand along no axis.`);
        }
        for (const key of axisKeys.filter(k => k !== 'values' && jsonMember(axisElement, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of parts, which stand along no axis: the names they are under are series[0].levels.`);
        }
        if (this.#opened.length > 0) {
            throw notOpened(this.#opened, 0);
        }
        const as = jsonMember(root, 'parts') === undefined ? 'treemap' : choice(root, 'parts', '', partShapes, 'how the parts of a whole are drawn');
        const { read, levels } = this.#partsAsked(s, 'series[0]');
        const axis: ChartAxisOptions = { values, labels: levels };
        const placed = placedSeries([read]);
        const notes = notesOf(root);
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined('series[0]', () => new ChartDefinition({ axis, series: placed.map(p => p.series), notes: [...notes, ...remarks], parts: { as, title: read.series.name } })),
            remarks,
            rowsAt: this.#rowsUnder(placed, undefined, values),
        });
    }

    // The rows of a series of parts, those of one path added up into one part.
    #partsAsked(s: JsonObject, path: string): { readonly read: SeriesRead; readonly levels: readonly string[] } {
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !partSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, key === 'x' || key === 'split'
                ? `${path}.${key} is not a part's: the names of what it is in are the columns in levels, the first of which has a colour for each.`
                : `${path}.${key} is not a part's, which is a value and its place among the names: it says levels, y, colour, key and format.`);
        }
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'what the values are, such as Market value, said in the tooltip and beside the total');
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const table = this.#table(handle, `${path}.data`);
        const levels = levelsOf(s, path, handle, table, 1, `${path}.levels lists the columns that hold what a part is in, outermost first and its own name last, such as ["desk", "product", "trade"].`);
        const y = requiredColumn(s, 'y', path, handle, table);
        const key = optionalColumn(s, 'key', path, handle, table);
        const formatCode = optionalString(s, 'format', path);
        const colour = jsonMember(s, 'colour');
        const colourBy = colour === undefined ? undefined : colourOf(colour, `${path}.colour`, handle, table, partColourKeys);
        const adds = isJsonObject(colour) && optionalBool(colour, 'adds', `${path}.colour`) === true;

        const all = new Map<string, { readonly names: readonly string[]; readonly rows: number[] }>();
        for (let r = 0; r < table.rowCount; r++) {
            const names = levels.map(l => orBlank(rowName(cell(table, l.column, r, handle), l.path, handle, r, 'the names of a level')));
            const at = JSON.stringify(names);
            const own = all.get(at);
            if (own === undefined) {
                all.set(at, { names, rows: [r] });
            } else {
                own.rows.push(r);
            }
        }
        const parts = [...all.values()];
        const several = parts.find(p => p.rows.length > 1);
        if (several !== undefined && colourBy !== undefined && !adds) {
            throw refuse(`${path}.colour`, `${path}.colour: ${grouped(several.rows.length)} rows are added up into "${writePath(several.names)}", which has one colour: say "adds": true where "${colourBy.title}" adds up too, as a P&L does, or name a level more.`);
        }
        if (several !== undefined) {
            this.#remarks.add(`${name}: ${grouped(table.rowCount)} rows are added up into ${grouped(parts.length)} ${parts.length === 1 ? 'part' : 'parts'}.`);
        }
        const values = columnValues(table, y, `${path}.y`, handle);
        const lacking = parts.filter(p => p.rows.length > 1 && p.rows.some(r => elementAt(values, r) === null)).length;
        if (lacking > 0) {
            this.#remarks.add(`${name}: ${grouped(lacking)} of ${grouped(parts.length)} parts ${lacking === 1 ? 'has' : 'have'} no value, a row under ${lacking === 1 ? 'it' : 'each'} having none in "${y}".`);
        }
        const first = elementAt(levels, 0).column;
        const stood: ChartData = Object.freeze({
            columns: table.columns,
            rowCount: parts.length,
            value(column: string, row: number): unknown {
                if (column !== first) {
                    throw new Error(`Internal: a part that adds rows up was asked for "${column}", which it does not hold.`);
                }
                return elementAt(elementAt(parts, row).names, 0);
            },
        });
        return {
            levels: levels.map(l => l.title),
            read: {
                series: {
                    id, name, kind: 'part',
                    parts: parts.map(({ names, rows }): ChartPart => ({
                        path: names.slice(1), value: addedUp(values, rows),
                        // A part of several rows is none of them.
                        ...(key === undefined || rows.length > 1 ? {} : { row: keyOf(cell(table, key, elementAt(rows, 0), handle), `${path}.key`, handle, elementAt(rows, 0)) }),
                    })),
                    ...(colourBy === undefined ? {} : { colourBy: { ...colourBy, values: parts.map(p => addedUp(colourBy.values, p.rows)) } }),
                    ...(formatCode === undefined ? {} : { formatCode }),
                },
                split: splitValues(stood, first, elementAt(levels, 0).path, handle, () => true),
                line: undefined, marker: undefined, colourAs: undefined, handle, positions: [...parts.keys()],
                sum: undefined, expected: undefined, counted: undefined, spread: undefined, cumulative: undefined, indicators: [], form: undefined, depth: undefined, noRow: undefined, against: undefined,
                origin: { table: stood, x: undefined, split: first, key: undefined, stack: undefined, endOf: undefined, summed: { table, rows: parts.map(p => p.rows) } },
            },
        };
    }

    // A chart of flows between names (ADR-0951): one series, a row of which is a flow, or runs through a name in each of its levels, which are then the columns.
    #flowChart(root: JsonObject, axisElement: JsonObject, values: AxisValues, list: readonly JsonValue[], title: string): ChartSpecReading {
        const [s] = list;
        const beside = list.findIndex(own => !saysFlow(own));
        if (beside >= 0) {
            throw refuse(`series[${String(beside)}].kind`, `series[${String(beside)}].kind is not "flow": the names flows run between fill the chart, and nothing else is drawn beside them.`);
        }
        if (list.length > 1 || !isJsonObject(s)) {
            throw refuse('series[1]', 'series[1] is a second table of flows, and a chart of flows reads one: the column in split tells its series apart, each in a colour of its own.');
        }
        if (values !== 'labels') {
            throw refuse('axis.values', 'axis.values is "labels" where a series is of flows: the names they run between are read from its rows.');
        }
        for (const key of rootKeys.filter(k => !flowRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said of a chart of flows, which are read by how wide they are and stand along no axis.`);
        }
        for (const key of axisKeys.filter(k => k !== 'values' && jsonMember(axisElement, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of flows, which stand along no axis: the names they run between are read from the rows of series[0].`);
        }
        if (this.#opened.length > 0) {
            throw notOpened(this.#opened, 0);
        }
        const as = jsonMember(root, 'flows') === undefined ? 'sankey' : choice(root, 'flows', '', flowShapes, 'how flows between names are drawn');
        const { read, labels, groups } = this.#flowsAsked(s, 'series[0]', as);
        const axis: ChartAxisOptions = { values, labels, ...(groups === undefined ? {} : { groups }) };
        const placed = placedSeries([read]);
        const notes = notesOf(root);
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined('series[0]', () => new ChartDefinition({ axis, series: placed.map(p => p.series), notes: [...notes, ...remarks], flows: { as, title: read.series.name } })),
            remarks,
            rowsAt: this.#rowsUnder(placed, undefined, values),
        });
    }

    // The rows of a series of flows, those of one series between the same two names added up into one flow, with the names they run between.
    #flowsAsked(s: JsonObject, path: string, as: FlowShape): { readonly read: SeriesRead; readonly labels: readonly string[]; readonly groups: readonly (readonly string[])[] | undefined } {
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !flowSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, key === 'x'
                ? `${path}.x is not a flow's: the names it runs between are the columns in from and to, or in levels.`
                : `${path}.${key} is not a flow's, which is a value and the names it runs between: it says from and to, or levels, and y, split, key and format.`);
        }
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'what the values are, such as Amount, said in the tooltip and the summary');
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const table = this.#table(handle, `${path}.data`);
        const { levels, steps } = flowSteps(s, path, handle, table);
        if (as === 'chord' && levels !== undefined) {
            throw refuse(`${path}.levels`, `${path}.levels is not said of a chord diagram, whose names stand around one ring: a row is one flow, with a column for each of its ends in from and to.`);
        }
        const y = requiredColumn(s, 'y', path, handle, table);
        const asked = optionalColumn(s, 'split', path, handle, table);
        const key = optionalColumn(s, 'key', path, handle, table);
        if (key !== undefined && levels !== undefined) {
            throw refuse(`${path}.key`, `${path}.key is not said beside levels: a row there runs through all of them, and is of more than one flow.`);
        }
        const formatCode = optionalString(s, 'format', path);

        // Each step is a column of names where the levels say them, and otherwise all the names are one another's.
        const nameAt = ({ column, path: at }: Pick<Level, 'column' | 'path'>, row: number): string => orBlank(rowName(cell(table, column, row, handle), at, handle, row, 'the names flows run between'));
        const columns = levels === undefined ? [] : levels.map(l => ({ title: l.title, names: new Set(rowsIn(table).map(r => nameAt(l, r))) }));
        const labels = levels === undefined ? [...new Set(rowsIn(table).flatMap(r => steps.flatMap(([from, to]) => [nameAt(from, r), nameAt(to, r)])))] : columns.flatMap(c => [...c.names]);
        // A name in two columns is told apart as the axis writes it.
        const nodeAt = (step: number, own: string): string => {
            const column = columns[step];
            return column === undefined || columns.filter(c => c.names.has(own)).length < 2 ? own : `${column.title} / ${own}`;
        };
        const first = levels === undefined ? undefined : elementAt(levels, 0);
        const seriesAt = (row: number): string => (asked !== undefined ? splitText(cell(table, asked, row, handle), `${path}.split`, handle, row) : first === undefined ? '' : nameAt(first, row));
        const all = new Map<string, { readonly series: string; readonly from: string; readonly to: string; readonly rows: number[] }>();
        for (const [step, [from, to]] of steps.entries()) {
            for (const r of rowsIn(table)) {
                const [one, other] = [nameAt(from, r), nameAt(to, r)];
                if (as === 'sankey' && levels === undefined && one === other) {
                    throw refuse(to.path, `${to.path}: row ${String(r + 1)} of "${handle}" runs from "${one}" to itself, and a flow goes on to another name; "flows": "chord" draws one that comes back.`);
                }
                const own = { series: seriesAt(r), from: nodeAt(step, one), to: nodeAt(step + 1, other) };
                const at = JSON.stringify([own.series, step, own.from, own.to]);
                const held = all.get(at);
                if (held === undefined) {
                    all.set(at, { ...own, rows: [r] });
                } else {
                    held.rows.push(r);
                }
            }
        }
        const flows = [...all.values()];
        if (flows.some(f => f.rows.length > 1)) {
            const through = columns.length === 0 ? '' : `, each through ${columns.slice(0, -1).map(c => c.title).join(', ')} and ${elementAt(columns, columns.length - 1).title},`;
            this.#remarks.add(`${name}: ${grouped(table.rowCount)} rows${through} are added up into ${grouped(flows.length)} ${flows.length === 1 ? 'flow' : 'flows'}.`);
        }
        const values = columnValues(table, y, `${path}.y`, handle);
        const lacking = flows.filter(f => f.rows.length > 1 && f.rows.some(r => elementAt(values, r) === null)).length;
        if (lacking > 0) {
            this.#remarks.add(`${name}: ${grouped(lacking)} of ${grouped(flows.length)} flows ${lacking === 1 ? 'has' : 'have'} no value, a row under ${lacking === 1 ? 'it' : 'each'} having none in "${y}".`);
        }
        const split = asked ?? first?.column;
        const stood: ChartData = Object.freeze({
            columns: table.columns,
            rowCount: flows.length,
            value(column: string, row: number): unknown {
                if (column !== split) {
                    throw new Error(`Internal: a flow that adds rows up was asked for "${column}", which it does not hold.`);
                }
                return elementAt(flows, row).series;
            },
        });
        return {
            labels, groups: levels === undefined ? undefined : columns.flatMap(c => [...c.names].map(() => [c.title])),
            read: {
                series: {
                    id, name, kind: 'flow',
                    flows: flows.map(({ from, to, rows }): ChartFlow => ({
                        from, to, value: addedUp(values, rows),
                        // A flow of several rows is none of them.
                        ...(key === undefined || rows.length > 1 ? {} : { row: keyOf(cell(table, key, elementAt(rows, 0), handle), `${path}.key`, handle, elementAt(rows, 0)) }),
                    })),
                    ...(formatCode === undefined ? {} : { formatCode }),
                },
                split: split === undefined ? undefined : splitValues(stood, split, asked === undefined && first !== undefined ? first.path : `${path}.split`, handle, () => true),
                line: undefined, marker: undefined, colourAs: undefined, handle, positions: [...flows.keys()],
                sum: undefined, expected: undefined, counted: undefined, spread: undefined, cumulative: undefined, indicators: [], form: undefined, depth: undefined, noRow: undefined, against: undefined,
                origin: { table: stood, x: undefined, split, key: undefined, stack: undefined, endOf: undefined, summed: { table, rows: flows.map(f => f.rows) } },
            },
        };
    }

    // A chart of names that edges join (ADR-0954), which the chart places: one series, a row of which is a name, or an edge between two.
    #nodeChart(root: JsonObject, axisElement: JsonObject, values: AxisValues, list: readonly JsonValue[], title: string): ChartSpecReading {
        const [s] = list;
        const beside = list.findIndex(own => !saysNode(own));
        if (beside >= 0) {
            throw refuse(`series[${String(beside)}].kind`, `series[${String(beside)}].kind is not "node": the chart places the names that edges join, and nothing else is drawn beside them.`);
        }
        if (list.length > 1 || !isJsonObject(s)) {
            throw refuse('series[1]', 'series[1] is a second table of names, and a chart of names that edges join reads one: the column in split tells its series apart, each in a colour of its own.');
        }
        if (values !== 'labels') {
            throw refuse('axis.values', 'axis.values is "labels" where a series is of names that edges join: they are read from its rows, and the chart places them.');
        }
        for (const key of rootKeys.filter(k => !nodeRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said of a chart of names that edges join, which the chart places and which stand along no axis.`);
        }
        for (const key of axisKeys.filter(k => k !== 'values' && jsonMember(axisElement, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of names that edges join, which stand along no axis: whether a tree runs across the page is said in across.`);
        }
        if (this.#opened.length > 0) {
            throw notOpened(this.#opened, 0);
        }
        const { read, ties, title: measured } = this.#nodesAsked(s, 'series[0]');
        const as = jsonMember(root, 'nodes') !== undefined ? choice(root, 'nodes', '', nodeShapes, 'how names that edges join are drawn') : jsonMember(s, 'under') !== undefined ? 'tree' : 'network';
        const directed = optionalBool(root, 'directed', '') === true;
        const across = optionalBool(root, 'across', '');
        if (as === 'tree' && directed) {
            throw refuse('directed', 'directed is said of a network, whose edges may have a direction: those of a tree run from the one above to the one under it.');
        }
        if (as === 'network' && across !== undefined) {
            throw refuse('across', 'across is said of a tree, which runs down the page or across it, and a network runs neither way.');
        }
        const edges = this.#edgesOf(ties, as === 'tree' || directed, read.series.name);
        const placed = placedSeries([read]);
        const notes = notesOf(root);
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined('series[0]', () => new ChartDefinition({
                axis: { values, labels: [] }, series: placed.map(p => p.series), notes: [...notes, ...remarks], nodes: { as, title: measured, edges, directed, across: across === undefined ? null : across },
            })),
            remarks,
            rowsAt: this.#rowsUnder(placed, undefined, values),
        });
    }

    // Rows that join the same two names are one edge, which says what each of them does.
    #edgesOf(ties: readonly NodeTie[], isOneWay: boolean, name: string): readonly NodeEdge[] {
        const all = new Map<string, { readonly from: string; readonly to: string; readonly texts: Set<string> }>();
        for (const { from, to, text } of ties) {
            const at = JSON.stringify(isOneWay || from < to ? [from, to] : [to, from]);
            const held = all.get(at);
            const own = held === undefined ? { from, to, texts: new Set<string>() } : held;
            all.set(at, own);
            if (text !== '') {
                own.texts.add(text);
            }
        }
        if (all.size < ties.length) {
            this.#remarks.add(`${name}: ${grouped(ties.length)} rows are ${grouped(all.size)} ${all.size === 1 ? 'edge' : 'edges'}, one for every two names that rows join.`);
        }
        return [...all.values()].map(({ from, to, texts }) => ({ from, to, ...(texts.size === 0 ? {} : { text: [...texts].join(', ') }) }));
    }

    // The rows of a series of names that edges join, with what joins them: a row is a name, or an edge between two.
    #nodesAsked(s: JsonObject, path: string): NodesRead {
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !nodeSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, `${path}.${key} is not a node's, which is a name and what joins it to others: it says x, detail, y, split, key and format, with under or edges, or, where a row is an edge, from, to and text.`);
        }
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'what its names are, such as Staff, said in the legend and the tooltip');
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const table = this.#table(handle, `${path}.data`);
        const ways = ['under', 'edges', 'from', 'to'].filter(key => jsonMember(s, key) !== undefined);
        const [way, other] = ways.filter(key => key !== 'to' || !ways.includes('from'));
        if (way === undefined) {
            throw refuse(`${path}.under`, `${path}.under is missing: a node says what joins it to others, the column that names the one above it in under, a table of edges in edges, or, where a row is an edge, its two names in from and to.`);
        }
        if (other !== undefined) {
            throw refuse(`${path}.${other}`, `${path}.${other} is not said beside ${way}: the names are joined by the one above each, in under, by a table of edges, in edges, or by the rows themselves, in from and to.`);
        }
        const read = (series: Pick<ChartSeriesOptions, 'nodes' | 'formatCode'>, count: number, origin: Pick<SeriesRead['origin'], 'table' | 'split' | 'key' | 'summed'>): SeriesRead => ({
            series: { id, name, kind: 'node', ...series },
            split: origin.split === undefined ? undefined : splitValues(table, origin.split, `${path}.split`, handle, () => true),
            line: undefined, marker: undefined, colourAs: undefined, handle, positions: Array.from({ length: count }, (_, i) => i),
            sum: undefined, expected: undefined, counted: undefined, spread: undefined, cumulative: undefined, indicators: [], form: undefined, depth: undefined, noRow: undefined, against: undefined,
            origin: { x: undefined, stack: undefined, endOf: undefined, ...origin },
        });
        if (way === 'from' || way === 'to') {
            const { names, ties } = this.#rowsAsEdges(s, path, name, handle, table);
            const rows = [...names.values()];
            const stood: ChartData = Object.freeze({ columns: table.columns, rowCount: rows.length, value(column: string): unknown { throw new Error(`Internal: a name that edges join was asked for "${column}", which it does not hold.`); } });
            return { read: read({ nodes: [...names.keys()].map(own => ({ name: own })) }, rows.length, { table: stood, split: undefined, key: undefined, summed: { table, rows } }), ties, title: name };
        }
        const x = requiredColumn(s, 'x', path, handle, table);
        const [detail, y, split, key] = [optionalColumn(s, 'detail', path, handle, table), optionalColumn(s, 'y', path, handle, table), optionalColumn(s, 'split', path, handle, table), optionalColumn(s, 'key', path, handle, table)];
        const formatCode = optionalString(s, 'format', path);
        if (formatCode !== undefined && y === undefined) {
            throw refuse(`${path}.format`, `${path}.format says how the values in y are written, and the series names no y.`);
        }
        const values = y === undefined ? undefined : columnValues(table, y, `${path}.y`, handle);
        const places = new Map<string, number>();
        const nodes = rowsIn(table).map((r): ChartNode => {
            const own = rowName(cell(table, x, r, handle), `${path}.x`, handle, r, 'names that edges join');
            if (own.trim() === '') {
                throw refuse(`${path}.x`, `${path}.x: row ${String(r + 1)} of "${handle}" has no name, and nothing else says what it is.`);
            }
            const row = key === undefined ? undefined : keyOf(cell(table, key, r, handle), `${path}.key`, handle, r);
            const called = row === undefined ? own : row;
            const before = places.get(called);
            if (before !== undefined) {
                throw key === undefined
                    ? refuse(`${path}.x`, `${path}.x: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" are both called "${own}", so an edge could not say which it joins: name the column that tells them apart in key.`)
                    : refuse(`${path}.key`, `${path}.key: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" both have "${called}", so an edge could not say which it joins.`);
            }
            places.set(called, r);
            const second = detail === undefined ? '' : columnText(cell(table, detail, r, handle));
            return { name: own, ...(second.trim() === '' ? {} : { detail: second }), ...(values === undefined ? {} : { value: elementAt(values, r) }), ...(row === undefined ? {} : { row }) };
        });
        // What names a node in a cell: its key, or its name where the nodes have none; nothing in a blank one.
        const endAt = (of: ChartData, column: string, at: string, own: string, r: number): string => {
            const value = cell(of, column, r, own);
            const end = value === null || cellText(value).trim() === '' ? '' : key === undefined ? rowName(value, at, own, r, 'names that edges join') : keyOf(value, at, own, r);
            if (end !== '' && !places.has(end)) {
                throw refuse(at, `${at}: row ${String(r + 1)} of "${own}" says "${end}", and no row of "${handle}" has that in "${key === undefined ? x : key}".`);
            }
            return end;
        };
        const ties = way === 'under' ? this.#tiesAbove(s, path, handle, table, [...places.keys()], endAt) : this.#tiesOfTable(s, path, endAt);
        return { read: read({ nodes, ...(formatCode === undefined ? {} : { formatCode }) }, nodes.length, { table, split, key, summed: undefined }), ties, title: y === undefined ? name : y };
    }

    // Where a row is a name and says who is above it; none where that is blank.
    #tiesAbove(s: JsonObject, path: string, handle: string, table: ChartData, keys: readonly string[], endAt: EndAt): readonly NodeTie[] {
        const under = requiredColumn(s, 'under', path, handle, table);
        const text = optionalColumn(s, 'text', path, handle, table);
        return rowsIn(table).flatMap(r => {
            const from = endAt(table, under, `${path}.under`, handle, r);
            const to = elementAt(keys, r);
            if (from === to) {
                throw refuse(`${path}.under`, `${path}.under: row ${String(r + 1)} of "${handle}" is under itself; one at the top has none above it, and its cell is blank.`);
            }
            return from === '' ? [] : [{ from, to, text: text === undefined ? '' : columnText(cell(table, text, r, handle)) }];
        });
    }

    // The edges of a table of their own.
    #tiesOfTable(s: JsonObject, path: string, endAt: EndAt): readonly NodeTie[] {
        const at = `${path}.edges`;
        const own = jsonMember(s, 'edges');
        if (!isJsonObject(own)) {
            throw refuse(at, `${at} is a JSON object, such as {"data": "deals", "from": "seller", "to": "buyer"}.`);
        }
        if (jsonMember(s, 'text') !== undefined) {
            throw refuse(`${path}.text`, `${path}.text is what the edges of its own rows say; what those in edges say is a column of their table, named in edges.text.`);
        }
        known(own, at, nodeEdgeKeys);
        const handle = requiredString(own, 'data', at, 'the Data Handle of the edges\' table');
        const table = this.#table(handle, `${at}.data`);
        const [from, to, text] = [requiredColumn(own, 'from', at, handle, table), requiredColumn(own, 'to', at, handle, table), optionalColumn(own, 'text', at, handle, table)];
        return rowsIn(table).map(r => {
            const [a, b] = [endAt(table, from, `${at}.from`, handle, r), endAt(table, to, `${at}.to`, handle, r)];
            if (a === '' || b === '') {
                const key = a === '' ? 'from' : 'to';
                throw refuse(`${at}.${key}`, `${at}.${key}: row ${String(r + 1)} of "${handle}" is blank, and an edge joins two names.`);
            }
            if (a === b) {
                throw refuse(`${at}.to`, `${at}.to: row ${String(r + 1)} of "${handle}" joins "${a}" to itself.`);
            }
            return { from: a, to: b, text: text === undefined ? '' : columnText(cell(table, text, r, handle)) };
        });
    }

    // Where a row is an edge: the names in the rows, each with those it is in, and what joins them. A row with one name alone says that there is one, and joins nothing.
    #rowsAsEdges(s: JsonObject, path: string, name: string, handle: string, table: ChartData): { readonly names: ReadonlyMap<string, readonly number[]>; readonly ties: readonly NodeTie[] } {
        for (const key of ['x', 'detail', 'y', 'split', 'key', 'format']) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside from and to: a row is then an edge, and the names in it are the nodes${key === 'y' ? '; a quantity that runs from one name to another is a series of kind "flow"' : ''}.`);
            }
        }
        const [from, to, text] = [requiredColumn(s, 'from', path, handle, table), requiredColumn(s, 'to', path, handle, table), optionalColumn(s, 'text', path, handle, table)];
        const names = new Map<string, number[]>();
        let alone = 0;
        const ties = rowsIn(table).flatMap((r): readonly NodeTie[] => {
            const [a, b] = ([[from, 'from'], [to, 'to']] as const).map(([column, key]) => rowName(cell(table, column, r, handle), `${path}.${key}`, handle, r, 'names that edges join').trim());
            if (a === undefined || b === undefined || (a === '' && b === '')) {
                throw refuse(`${path}.from`, `${path}.from: row ${String(r + 1)} of "${handle}" names nobody, neither here nor in "${to}".`);
            }
            if (a === b) {
                throw refuse(`${path}.to`, `${path}.to: row ${String(r + 1)} of "${handle}" joins "${a}" to itself.`);
            }
            for (const own of [a, b].filter(end => end !== '')) {
                const rows = names.get(own);
                if (rows === undefined) {
                    names.set(own, [r]);
                } else {
                    rows.push(r);
                }
            }
            if (a === '' || b === '') {
                alone += 1;
                return [];
            }
            return [{ from: a, to: b, text: text === undefined ? '' : columnText(cell(table, text, r, handle)) }];
        });
        if (alone > 0) {
            this.#remarks.add(`${name}: ${grouped(alone)} ${alone === 1 ? 'row has one name alone and joins' : 'rows have one name alone and join'} nothing.`);
        }
        return { names, ties };
    }

    // A series of Profiles as the spec says it, before its columns are read.
    #profileAsked(s: JsonObject, path: string): ProfileAsked {
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !profileSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, key === 'x' || key === 'y'
                ? `${path}.${key} is not a profile's: its rows are read on the columns named in columns, and stand at no position.`
                : `${path}.${key} is not a profile's, whose rows say their value on each of its columns: it says ${profileSeriesKeys.slice(4, -1).join(', ')} and ${elementAt(profileSeriesKeys, profileSeriesKeys.length - 1)}.`);
        }
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'its name in the legend and the tooltip');
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const table = this.#table(handle, `${path}.data`);
        const list = jsonMember(s, 'columns');
        if (!isJsonArray(list) || list.length < 2) {
            throw refuse(`${path}.columns`, `${path}.columns lists the columns each row is read on, two or more, such as ["delta", {"column": "vega", "format": "#,##0"}].`);
        }
        const columns = list.map((c, i) => profileColumn(c, `${path}.columns[${String(i)}]`, handle, table));
        for (const [i, { at, title }] of columns.entries()) {
            const before = columns.findIndex(c => c.title === title);
            if (before < i) {
                throw refuse(at, `${at} is called "${title}", as ${path}.columns[${String(before)}] is, and nothing else tells their scales apart: give it a title of its own.`);
            }
        }
        const label = optionalColumn(s, 'label', path, handle, table);
        const key = optionalColumn(s, 'key', path, handle, table);
        const split = optionalColumn(s, 'split', path, handle, table);
        const colour = jsonMember(s, 'colour');
        if (split !== undefined && colour !== undefined) {
            throw refuse(`${path}.colour`, `${path}.colour is not said beside split: each value of the split has a colour of its own.`);
        }
        const line = jsonMember(s, 'line') === undefined ? undefined : choice(s, 'line', path, lineChoices, 'its line\'s pattern');
        const marker = jsonMember(s, 'marker') === undefined ? undefined : choice(s, 'marker', path, markerChoices, 'its markers\' shape');
        return {
            path, id, name, handle, table, columns, label, key, split, line, marker,
            colourBy: colour === undefined ? undefined : colourOf(colour, `${path}.colour`, handle, table),
            colourAs: optionalString(s, 'colourAs', path),
        };
    }

    // The scales every series of a chart of Profiles stands on: a column of text is one of names, those the spec lists and then the others in the order
    // the rows first hold them.
    #profileColumns(asked: readonly ProfileAsked[]): readonly ProfileColumn[] {
        const first = elementAt(asked, 0);
        for (const { path, columns } of asked.slice(1)) {
            const titles = columns.map(c => `"${c.title}"`).join(', ');
            const wanted = first.columns.map(c => `"${c.title}"`).join(', ');
            if (titles !== wanted) {
                throw refuse(`${path}.columns`, `${path}.columns are called ${titles}, and series[0].columns ${wanted}: the series of a chart stand on the same scales, in the same order.`);
            }
            for (const [i, column] of columns.entries()) {
                const own = elementAt(first.columns, i);
                for (const key of (['format', 'reversed', 'names'] as const)) {
                    if (column[key] !== undefined && JSON.stringify(column[key]) !== JSON.stringify(own[key])) {
                        throw refuse(`${column.at}.${key}`, `${column.at}.${key} is not what series[0].columns[${String(i)}] says: the series stand on one scale, so it is said once, of the first.`);
                    }
                }
            }
        }
        return first.columns.map(({ at, title, column, format, reversed, names }, i): ProfileColumn => {
            const held = asked.flatMap(({ handle, table, columns }) => {
                const own = elementAt(columns, i);
                return Array.from({ length: table.rowCount }, (_, row) => ({ value: cell(table, own.column, row, handle), at: own.path, handle, row })).filter(({ value }) => value !== null);
            });
            const [some] = held;
            const direction = reversed === undefined ? {} : { reversed };
            if (names === undefined && typeof some?.value !== 'string' && typeof some?.value !== 'boolean') {
                if (format !== undefined) {
                    const problem = columnCodeRefusal(title, format);
                    if (problem !== undefined) {
                        throw refuse(`${at}.format`, `${at}.format: ${problem}`);
                    }
                }
                return { ...(format === undefined ? {} : { formatCode: format }), ...direction };
            }
            if (format !== undefined) {
                throw refuse(`${at}.format`, `${at}.format writes numbers, and "${column}" holds names, which are written as they are.`);
            }
            const said = new Set(held.map(({ value, at: path, handle, row }) => profileName(value, path, handle, row)));
            if (names !== undefined) {
                this.#remarkUnheld(column, names, said);
                this.#remarkUnlisted(column, names, said);
            }
            return { names: [...new Set([...(names === undefined ? [] : names), ...said])], ...direction };
        });
    }

    // The names a column of Profiles holds and the spec's order leaves out: they stand after it, where nobody said they do.
    #remarkUnlisted(column: string, order: readonly string[], held: ReadonlySet<string>): void {
        const others = [...held].filter(h => !order.includes(h));
        if (others.length === 0) {
            return;
        }
        const shown = others.slice(0, mostHeld).map(h => `"${h}"`).join(', ');
        this.#remarks.add(`"${column}" holds ${shown}${others.length > mostHeld ? ` and ${String(others.length - mostHeld)} more` : ''} too, which its names leave out: ${others.length === 1 ? 'it stands' : 'they stand'} after them.`);
    }

    // The lines the chart's values are read against (ADR-0814). One whose value the data does not hold is a remark and no
    // refusal: a saved chart is drawn again over rows that may hold it no more.
    #referenceLines(list: JsonValue, values: AxisValues, read: readonly SeriesRead[], series: readonly ChartSeriesOptions[], chart: ChartDefinition): ReferenceLine[] {
        if (!isJsonArray(list)) {
            throw refuse('referenceLines', 'referenceLines is a list of lines, each with its name and where it stands.');
        }
        return list.flatMap((l, i): ReferenceLine[] => {
            const path = `referenceLines[${String(i)}]`;
            if (!isJsonObject(l)) {
                throw refuse(path, `${path} is a JSON object.`);
            }
            known(l, path, referenceLineKeys);
            const name = requiredString(l, 'name', path, 'what the line is, such as Limit or Target');
            const axis = jsonMember(l, 'axis') === undefined ? 'left' : choice(l, 'axis', path, referenceAxisChoices, 'the axis it stands on');
            const panel = optionalString(l, 'panel', path);
            const tone = jsonMember(l, 'tone') === undefined ? undefined : choice(l, 'tone', path, toneChoices, 'what the line means');
            const reach = optionalBool(l, 'reach', path);
            const said = { ...(tone === undefined ? {} : { tone }), ...(reach === undefined ? {} : { reach }) };
            const at = jsonMember(l, 'at');
            const statistic = isJsonObject(at) ? (['mean', 'median'] as const).find(s => jsonMember(at, s) !== undefined) : undefined;
            if (isJsonObject(at) && statistic !== undefined) {
                const line = this.#statistic(l, at, statistic, name, path, read, series);
                return line === undefined ? [] : [{ ...line, ...said }];
            }
            const written: string[] = [];
            const ends = (['at', 'from', 'to'] as const).flatMap((key): (readonly [key: string, value: ChartValue | undefined])[] => {
                const e = jsonMember(l, key);
                return e === undefined ? [] : [[key, this.#lineValue(e, `${path}.${key}`, name, axis === 'positions' ? values : undefined, written)]];
            });
            // A band whose one end is not there is no band open to that side, so the line is left out. What it says of itself and of
            // its axis is held to the chart all the same: a Board reads its charts over no rows, where no column holds a value.
            const held = ends.every(([, value]) => value !== undefined);
            const both = ends.length > 1 && ends.some(([key]) => key === 'at');
            const line: ReferenceLine = {
                name, axis, ...(panel === undefined ? {} : { panel }), ...said, ...(held ? Object.fromEntries(ends) : { at: 0, ...(both ? { from: 0 } : {}) }),
            };
            const checked = defined(path, () => checkedReferenceLine(line, chart.series));
            if (!held) {
                return [];
            }
            if (written.length > 0) {
                this.#remarks.add(`${name}: ${written.join(' and ')} ${written.length === 1 ? 'is' : 'are'} written in the Chart Spec, not read from the data.`);
            }
            return [checked];
        });
    }

    // What happened along the axis (ADR-0815): the rows of a table, or a mark the spec writes. A row with no name, or at a category no
    // point stands at, is a remark and no refusal, as the events are read again over tomorrow's rows.
    #eventMarks(list: JsonValue, values: AxisValues, read: readonly SeriesRead[], chart: ChartDefinition): EventMark[] {
        if (!isJsonArray(list)) {
            throw refuse('eventMarks', 'eventMarks is a list, each the events of a table or one the spec writes.');
        }
        const written: string[] = [];
        const marks = list.flatMap((m, i): EventMark[] => {
            const path = `eventMarks[${String(i)}]`;
            if (!isJsonObject(m)) {
                throw refuse(path, `${path} is a JSON object.`);
            }
            const ofRows = jsonMember(m, 'data') !== undefined;
            if (!ofRows && jsonMember(m, 'at') === undefined) {
                throw refuse(path, `${path} says neither data nor at: it is the events of a table, with data, x and label, or one the spec writes, with at and name.`);
            }
            known(m, path, ofRows ? eventRowKeys : eventKeys);
            const series = eventSeries(m, path, read);
            const tone = jsonMember(m, 'tone') === undefined ? undefined : choice(m, 'tone', path, toneChoices, 'what the event means');
            const said = { ...(series === undefined ? {} : { series }), ...(tone === undefined ? {} : { tone }) };
            if (ofRows) {
                return this.#eventRows(m, path, values).map(row => ({ ...row, ...said }));
            }
            const name = requiredString(m, 'name', path, 'what happened, such as Rate cut');
            const text = optionalString(m, 'text', path);
            const place = jsonMember(m, 'at');
            const at = this.#writtenPosition(place, `${path}.at`, name, values, isJsonObject(place) ? '; the events of a table are read with data, x and label' : '');
            const mark = { name, ...(text === undefined ? {} : { text }), ...said };
            // A name that says nothing is refused wherever the mark stands.
            if (name.trim() === '' || at !== undefined) {
                const checked = defined(path, () => checkedEventMark({ ...mark, at: at === undefined ? 0 : at }, chart.axis, chart.series));
                written.push(name);
                return [checked];
            }
            return [];
        });
        if (written.length > 0) {
            this.#remarks.add(`Written in the Chart Spec, not read from the data: ${written.join(', ')}.`);
        }
        return marks;
    }

    // The events of a table, a row each.
    #eventRows(m: JsonObject, path: string, values: AxisValues): Pick<EventMark, 'at' | 'name' | 'text'>[] {
        const handle = requiredString(m, 'data', path, 'the Data Handle of the table the events are read from');
        const table = this.#table(handle, `${path}.data`);
        const x = requiredColumn(m, 'x', path, handle, table);
        const label = requiredColumn(m, 'label', path, handle, table);
        const textColumn = optionalColumn(m, 'text', path, handle, table);
        const where = whereOf(m, path, handle, table);
        const marks: Pick<EventMark, 'at' | 'name' | 'text'>[] = [];
        const nowhere: (readonly [name: string, label: string])[] = [];
        const several: (readonly [name: string, label: string])[] = [];
        let meant = 0;
        let nameless = 0;
        for (let r = 0; r < table.rowCount; r++) {
            if (where !== undefined && whereText(cell(table, where.column, r, handle)) !== where.equals) {
                continue;
            }
            meant++;
            const said = (column: string): string | undefined => {
                const value = cell(table, column, r, handle);
                const text = value === null ? '' : whereText(value);
                return text.trim() === '' ? undefined : text;
            };
            const name = said(label);
            if (name === undefined) {
                nameless++;
                continue;
            }
            const value = cell(table, x, r, handle);
            const found = values === 'labels' && typeof value === 'string' ? this.#labels.named(value) : [this.#position(value, values, `${path}.x`, handle, r)];
            const [at] = found;
            if (at === undefined || found.length > 1) {
                (at === undefined ? nowhere : several).push([name, cellText(value)]);
                continue;
            }
            const text = textColumn === undefined ? undefined : said(textColumn);
            marks.push({ at, name, ...(text === undefined ? {} : { text }) });
        }
        if (where !== undefined && meant === 0) {
            this.#remarks.add(`No event of "${handle}" is shown: no row's "${where.column}" is "${where.equals}".`);
        }
        if (nameless > 0) {
            this.#remarks.add(`${grouped(nameless)} ${nameless === 1 ? 'row' : 'rows'} of "${handle}" with no "${label}" ${nameless === 1 ? 'is' : 'are'} not shown.`);
        }
        for (const [events, why] of [[nowhere, 'no point stands at their'], [several, 'more than one position is named by their']] as const) {
            if (events.length > 3) {
                this.#remarks.add(`${grouped(events.length)} events of "${handle}" are not shown: ${why} "${x}".`);
            } else {
                for (const [name, at] of events) {
                    this.#category(at, name);
                }
            }
        }
        return marks;
    }

    // What the spec draws on the chart (ADR-0966): each end at a place and at a value the spec writes, or at the value a series has there. One whose name no point stands at, or
    // whose series has no value there, is a remark and no refusal, as the spec is read again over tomorrow's rows.
    #sketches(list: JsonValue, values: AxisValues, read: readonly SeriesRead[], chart: ChartDefinition): Sketch[] {
        if (!isJsonArray(list)) {
            throw refuse('sketches', 'sketches is a list of what is drawn on the chart, each {"kind": …, "from": {"at": …, "value": …}}; empty, the user draws on it.');
        }
        return list.flatMap((m, i): Sketch[] => {
            const path = `sketches[${String(i)}]`;
            if (!isJsonObject(m)) {
                throw refuse(path, `${path} is a JSON object.`);
            }
            known(m, path, sketchKeys);
            const kind = choice(m, 'kind', path, sketchKindChoices, 'what is drawn');
            const text = optionalString(m, 'text', path);
            if (kind === 'note' && (text === undefined || text.trim() === '')) {
                throw refuse(`${path}.text`, `${path}.text is missing: it is what the note says.`);
            }
            const tone = jsonMember(m, 'tone') === undefined ? undefined : choice(m, 'tone', path, toneChoices, 'what it means');
            if (hasTwoEnds(kind) !== (jsonMember(m, 'to') !== undefined)) {
                throw refuse(`${path}.to`, hasTwoEnds(kind) ? `${path}.to is missing: a ${kind} runs from one point to another.`
                    : `${path}.to is not said of a ${kind}, which stands at one ${kind === 'note' ? 'point' : kind === 'level' ? 'value' : 'position'}, its from.`);
            }
            const name = `The ${kind}${text === undefined || text.trim() === '' ? ` in ${path}` : ` "${text}"`}`;
            const ends = (hasTwoEnds(kind) ? ['from', 'to'] as const : ['from'] as const).map(key => this.#sketchEnd(jsonMember(m, key), `${path}.${key}`, kind, name, values, read, chart));
            const place = sketchPanelOf(m, path, ends.flatMap(({ of }) => (of === undefined ? [] : [of])), chart);
            const [from, to] = ends.map(({ end }) => end);
            if (from === undefined || (hasTwoEnds(kind) && to === undefined)) {
                return [];
            }
            return [{ id: `s${String(i + 1)}`, kind, ...place, from, ...(to === undefined ? {} : { to }), ...(text === undefined ? {} : { text }), ...(tone === undefined ? {} : { tone }) }];
        });
    }

    // One end of a Sketch, and the series whose value it takes; no end where a remark says that nothing stands there.
    #sketchEnd(e: JsonValue | undefined, path: string, kind: SketchKind, name: string, values: AxisValues, read: readonly SeriesRead[], chart: ChartDefinition):
        { readonly end: SketchEnd | undefined; readonly of: ChartSeries | undefined } {
        if (!isJsonObject(e)) {
            const holds = kind === 'level' ? 'its value' : kind === 'upright' ? 'at, its position' : 'at, its position, and its value';
            throw refuse(path, e === undefined ? `${path} is missing: it is a JSON object of ${holds}.` : `${path} is a JSON object of ${holds}.`);
        }
        known(e, path, sketchEndKeys);
        const [place, value, id] = [jsonMember(e, 'at'), jsonMember(e, 'value'), optionalString(e, 'series', path)];
        if (kind === 'level' && place !== undefined) {
            throw refuse(`${path}.at`, `${path}.at is not said of a level, which runs across every position at one value.`);
        }
        if (kind !== 'level' && place === undefined) {
            throw refuse(`${path}.at`, `${path}.at is missing: the date, the name or the number it stands at.`);
        }
        if (kind === 'upright' && (value !== undefined || id !== undefined)) {
            const key = value === undefined ? 'series' : 'value';
            throw refuse(`${path}.${key}`, `${path}.${key} is not said of an upright, which runs through every value at one position.`);
        }
        if (kind === 'level' && id !== undefined) {
            throw refuse(`${path}.series`, `${path}.series is not said of a level, which stands at no position to read a series at: write its value, or say a referenceLine at a mean.`);
        }
        if (kind !== 'upright' && (value === undefined) === (id === undefined)) {
            throw value === undefined ? refuse(`${path}.value`, `${path}.value is missing: the number it stands at${kind === 'level' ? '' : ', or, in series, the id of the series whose value there it takes'}.`)
                : refuse(`${path}.value`, `${path}.value is not said beside series: the end stands at the value that series has there.`);
        }
        if (jsonMember(e, 'price') !== undefined && id === undefined) {
            throw refuse(`${path}.price`, `${path}.price says which price of a series the end takes, and no series is named.`);
        }
        if (value !== undefined && !(value instanceof JsonNumber && Number.isFinite(value.double))) {
            throw refuse(`${path}.value`, `${path}.value is a number on the vertical axis; to stand at a value of the data, name its series in series.`);
        }
        const of = id === undefined ? undefined : sketchSeries(id, `${path}.series`, read, chart);
        const price = jsonMember(e, 'price') === undefined ? undefined : choice(e, 'price', path, priceChoices, 'which price it takes');
        if (price !== undefined && of?.kind !== 'priceRange') {
            throw refuse(`${path}.price`, `${path}.price is a priceRange's, and "${String(id)}" has one value a position.`);
        }
        const at = place === undefined ? undefined : this.#writtenPosition(place, `${path}.at`, name, values);
        if (place !== undefined && at === undefined) {
            return { end: undefined, of };
        }
        const stands = at === undefined ? {} : { at, ...(values === 'labels' ? { name: this.#labels.nameOf(at) } : {}) };
        if (of === undefined || at === undefined) {
            return { end: { ...stands, ...(value instanceof JsonNumber ? { value: value.double } : {}) }, of };
        }
        const there = of.kind === 'priceRange' ? of.bars.find(b => b.x === at)?.[price === undefined ? 'close' : price] : of.points.find(p => p.x === at)?.y;
        if (there === undefined || there === null) {
            this.#remarks.add(`${name} is not shown: "${of.name}" has no value at ${writePosition(chart.axis, at)}.`);
            return { end: undefined, of };
        }
        return { end: { ...stands, value: toNumber(there) }, of };
    }

    // The line at a statistic of one of the chart's series, on that series' own axis; `undefined` where it has no value.
    #statistic(l: JsonObject, at: JsonObject, statistic: 'mean' | 'median', name: string, path: string, read: readonly SeriesRead[], series: readonly ChartSeriesOptions[]):
        ReferenceLine | undefined {
        known(at, `${path}.at`, [statistic]);
        const id = requiredString(at, statistic, `${path}.at`, 'the id of the series it is of');
        const where = `${path}.at.${statistic}`;
        if (seriesNamed(id, where, read).split !== undefined) {
            throw refuse(where, `${where} "${id}" is a split series, each of whose values has a ${statistic} of its own.`);
        }
        for (const key of ['from', 'to', 'axis', 'panel']) {
            if (jsonMember(l, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside a ${statistic}: the line stands at one value, on the axis of its series.`);
            }
        }
        const own = series.find(s => s.id === id);
        if (own === undefined) {
            throw new Error(`Internal: the series "${id}" was read and not placed.`);
        }
        if ((own.kind === 'level' || own.kind === 'observation') && own.points?.every(p => p.y === null) === true) {
            this.#remarks.add(`${name} is not shown: "${own.name}" has no value to take the ${statistic} of.`);
            return undefined;
        }
        return defined(where, () => (statistic === 'mean' ? meanLine : medianLine)(own, name));
    }

    // Where a Reference Line stands: a number the spec writes, which `written` keeps; a date or a category across; or a
    // column's one value. `across` is what the positions are, for a line on their axis; `undefined` where the data holds no such value.
    #lineValue(e: JsonValue, path: string, name: string, across: AxisValues | undefined, written: string[]): ChartValue | undefined {
        if (isJsonObject(e)) {
            const found = this.#cell(e, path, name, across);
            return typeof found === 'string' ? this.#category(found, name) : found;
        }
        const at = this.#writtenPosition(e, path, name, across === undefined ? 'numbers' : across, ', or the column it is read from: {"data": …, "column": …}');
        if (e instanceof JsonNumber && at !== undefined) {
            written.push(roundTrip(at));
        }
        return at;
    }

    // A place the spec writes: a category's name, a day or a moment of one, or a number; `undefined` where no point stands at the category. `or` is
    // what else may be said there.
    #writtenPosition(e: JsonValue | undefined, path: string, name: string, across: AxisValues, or = ''): number | undefined {
        return across === 'labels' && typeof e === 'string' ? this.#category(e, name) : writtenPlace(e, path, across, or);
    }

    // Where a category named alone or whole, `Europe / Other`, stands. One name of several positions says none of them.
    #category(label: string, name: string): number | undefined {
        const found = this.#labels.named(label);
        const [at] = found;
        if (at === undefined) {
            this.#remarks.add(`${name} is not shown: no point stands at "${label}".`);
            return undefined;
        }
        if (found.length > 1) {
            this.#remarks.add(`${name} is not shown: ${String(found.length)} positions are named "${label}"; name one whole, such as "${this.#labels.nameOf(at)}".`);
            return undefined;
        }
        return at;
    }

    // The one value a column holds in the rows meant: a category as its text; `undefined` where no row holds one.
    #cell(e: JsonObject, path: string, name: string, across: AxisValues | undefined): ChartValue | string | undefined {
        known(e, path, cellKeys);
        const handle = requiredString(e, 'data', path, 'the Data Handle of the table the value is read from');
        const table = this.#table(handle, `${path}.data`);
        const column = requiredColumn(e, 'column', path, handle, table);
        const where = whereOf(e, path, handle, table);
        const found = new Map<number | string, ChartValue | string>();
        for (let r = 0; r < table.rowCount; r++) {
            if (where !== undefined && whereText(cell(table, where.column, r, handle)) !== where.equals) {
                continue;
            }
            const value = cell(table, column, r, handle);
            if (value === null) {
                continue;
            }
            const read = across === 'labels' && typeof value === 'string' ? value
                : across === undefined ? valueOf(value, `${path}.column`, handle, r) : this.#position(value, across, `${path}.column`, handle, r);
            if (read !== null) {
                found.set(typeof read === 'string' ? read : toNumber(read), read);
            }
        }
        const rows = where === undefined ? '' : ` where "${where.column}" is "${where.equals}"`;
        if (found.size > 1) {
            throw refuse(`${path}.column`, `${path}.column: "${column}" of "${handle}" holds ${String(found.size)} values${rows}, and a line stands at one: ${
                where === undefined ? 'say in where which rows are meant' : 'name a column in where that tells the row apart'}.`);
        }
        const [only] = found.values();
        if (only === undefined) {
            this.#remarks.add(`${name} is not shown: "${column}" of "${handle}" holds no value${rows}.`);
        }
        return only;
    }

    // The title of a spec whose keys and version are known, and which names nothing of a chart of series beside a surface.
    #begin(root: JsonObject): string {
        known(root, '', rootKeys);
        const version = jsonMember(root, 'version');
        if (version === undefined) {
            throw refuse('version', `version is missing: a Chart Spec says which version it is written in; this reader reads version ${String(chartSpecVersion)}.`);
        }
        if (!(version instanceof JsonNumber) || version.int32 !== chartSpecVersion) {
            throw refuse('version', `version ${jsonRawText(version)} is not known: this reader reads version ${String(chartSpecVersion)}, and never reads a spec as the nearest version.`);
        }
        const title = optionalString(root, 'title', '');
        if (jsonMember(root, 'surface') !== undefined) {
            for (const other of ['axis', 'series', 'referenceLines', 'axisBreaks', 'eventMarks', 'stackLabels', 'round', 'heatMap', 'matrix', 'parts', 'flows', 'stages', 'nodes', 'directed', 'across', 'gauge', 'polar', 'map', 'yScale', 'panelScales', 'panelHeights', 'sketches']) {
                if (jsonMember(root, other) !== undefined) {
                    throw refuse(other, `${other} belongs to a chart of series; a spec draws a surface or series, and its surface names its own x, y and z.`);
                }
            }
        }
        return title === undefined ? '' : title;
    }

    /** Reads a spec as far as the columns of its tables say, and none of their rows (ADR-0965). */
    check(root: JsonValue): void {
        const surface = isJsonObject(root) ? jsonMember(root, 'surface') : undefined;
        if (!isJsonObject(root) || surface === undefined) {
            this.read(root);
            return;
        }
        this.#begin(root);
        notesOf(root);
        this.#surfaceAsked(surface, 'surface');
    }

    // A 3D surface (ADR-0274) as the spec asks for it, before a row is read: what no data would mend is refused here.
    #surfaceAsked(s: JsonValue, path: string): SurfaceAsked {
        if (!isJsonObject(s)) {
            throw refuse(path, `${path} is a JSON object.`);
        }
        known(s, path, surfaceKeys);
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table of its points');
        const table = this.#table(handle, `${path}.data`);
        const x = requiredColumn(s, 'x', path, handle, table);
        const y = requiredColumn(s, 'y', path, handle, table);
        const z = requiredColumn(s, 'z', path, handle, table);
        const xTitle = optionalString(s, 'xTitle', path) ?? x;
        const yTitle = optionalString(s, 'yTitle', path) ?? y;
        const zTitle = optionalString(s, 'zTitle', path) ?? z;
        const scaleOf = (key: string): AxisScale | undefined =>
            (jsonMember(s, key) === undefined ? undefined : choice(s, key, path, surfaceScaleChoices, 'how its values are placed'));
        const xScale = scaleOf('xScale');
        const yScale = scaleOf('yScale');
        const zScale = jsonMember(s, 'zScale') === undefined
            ? 'proportional'
            : choice(s, 'zScale', path, zScaleChoices, 'how the values are placed up');
        const centre = optionalFinite(s, 'centre', path);
        const flat = optionalBool(s, 'flat', path) === true;
        const contoursElement = jsonMember(s, 'contours');
        const contours = contoursElement === undefined ? undefined
            : Array.isArray(contoursElement) ? contoursElement.map(l => (l instanceof JsonNumber && Number.isFinite(l.double) ? l.double : NaN)) : [];
        if (contours !== undefined && (contours.length === 0 || !contours.every((l, i) => Number.isFinite(l) && (i === 0 || l > elementAt(contours, i - 1))))) {
            throw refuse(`${path}.contours`, `${path}.contours is a list of the numbers contour lines are drawn at, one at least, each above the one before it.`);
        }
        const method = optionalString(s, 'method', path);
        const xFormat = optionalString(s, 'xFormat', path);
        const yFormat = optionalString(s, 'yFormat', path);
        const zFormat = optionalString(s, 'zFormat', path);
        defined(`${path}.zFormat`, () => { checkZCode(zFormat, zTitle); });
        const wireframe = optionalBool(s, 'wireframe', path) === true;
        const floorContours = optionalBool(s, 'floorContours', path) === true;
        const colour = this.#surfaceColour(s, path, handle, table);
        const compared = this.#surfaceCompared(s, path, handle, table);
        const difference = optionalBool(s, 'difference', path) === true;
        if (difference && compared === undefined) {
            throw refuse(`${path}.difference`, `${path}.difference shows how far the surface lies from another: name that one in ${path}.compared.`);
        }
        const quotes = this.#surfaceQuotes(s, path);
        const levels = this.#surfaceLevels(s, path);
        const slices = surfaceSlices(s, path);
        const seenFrom = jsonMember(s, 'seenFrom') === undefined ? undefined : choice(s, 'seenFrom', path, seenFromChoices, 'where it is first looked at from');
        const asked = {
            path, handle, table, x, y, z, xTitle, yTitle, zTitle, xScale, yScale, xFormat, yFormat, colour, compared, difference, quotes, levels, slices,
            scaled: {
                zScale, ...(centre === undefined ? {} : { centre }), flat, ...(contours === undefined ? {} : { contours }), ...(zFormat === undefined ? {} : { zFormatCode: zFormat }),
                wireframe, floorContours, ...(seenFrom === undefined ? {} : { seenFrom }),
            },
        };
        const trianglesElement = jsonMember(s, 'triangles');
        if (trianglesElement === undefined) {
            if (jsonMember(s, 'key') !== undefined) {
                throw refuse(`${path}.key`, `${path}.key belongs to a mesh, whose triangles name its nodes; a grid's points stand at their x and y.`);
            }
            const interpolated = optionalColumn(s, 'interpolated', path, handle, table);
            if (interpolated !== undefined && method === undefined) {
                throw missing(path, 'method', 'a surface that marks values interpolated names the method they were made with, which the chart says (ADR-0257)');
            }
            return { ...asked, method, interpolated, mesh: undefined };
        }
        const at = `${path}.triangles`;
        for (const gridOnly of ['interpolated', 'method']) {
            if (jsonMember(s, gridOnly) !== undefined) {
                throw refuse(`${path}.${gridOnly}`, `${path}.${gridOnly} belongs to a grid; a mesh's nodes are its values, and between them it is read linearly on its triangles, which it says.`);
            }
        }
        const key = optionalColumn(s, 'key', path, handle, table);
        if (key === undefined) {
            throw missing(path, 'key', 'a triangle names its nodes by key, so the nodes say which column holds theirs');
        }
        if (!isJsonObject(trianglesElement)) {
            throw refuse(at, `${at} is a JSON object.`);
        }
        known(trianglesElement, at, triangleKeys);
        const triangleHandle = requiredString(trianglesElement, 'data', at, 'the Data Handle of the triangles\' table');
        const triangleTable = this.#table(triangleHandle, `${at}.data`);
        const corners = (['a', 'b', 'c'] as const).map(c => ({ key: c, column: requiredColumn(trianglesElement, c, at, triangleHandle, triangleTable) }));
        for (const [scaleKey, scale] of [['xScale', xScale], ['yScale', yScale]] as const) {
            if (scale === 'categories') {
                throw refuse(`${path}.${scaleKey}`, `${path}.${scaleKey} "categories": a mesh's nodes are placed by their position, proportionally or logarithmically.`);
            }
        }
        return { ...asked, method, interpolated: undefined, mesh: { at, key, handle: triangleHandle, table: triangleTable, corners } };
    }

    // What a surface's faces are coloured by where that is not their height (ADR-0967): a column of the rows it is read from.
    #surfaceColour(s: JsonObject, path: string, handle: string, table: ChartData): SurfaceAsked['colour'] {
        const given = jsonMember(s, 'colour');
        if (given === undefined) {
            return undefined;
        }
        const at = `${path}.colour`;
        if (!isJsonObject(given)) {
            throw refuse(at, `${at} is a JSON object naming the column a surface is coloured by.`);
        }
        known(given, at, surfaceColourKeys);
        const column = requiredColumn(given, 'column', at, handle, table);
        const title = optionalString(given, 'title', at) ?? column;
        const formatCode = optionalString(given, 'format', at);
        const centre = optionalFinite(given, 'centre', at);
        defined(`${at}.format`, () => { checkZCode(formatCode, title); });
        return { column, title, ...(formatCode === undefined ? {} : { formatCode }), ...(centre === undefined ? {} : { centre }) };
    }

    // The surface it is compared with (ADR-0968): another column of its rows, or one of another table, whose rows stand at the same places.
    #surfaceCompared(s: JsonObject, path: string, own: string, ownTable: ChartData): SurfaceAsked['compared'] {
        const given = jsonMember(s, 'compared');
        if (given === undefined) {
            return undefined;
        }
        const at = `${path}.compared`;
        if (!isJsonObject(given)) {
            throw refuse(at, `${at} is a JSON object naming the column of the surface it is compared with.`);
        }
        known(given, at, surfaceComparedKeys);
        const other = optionalString(given, 'data', at);
        const [handle, table] = other === undefined ? [own, ownTable] : [other, this.#table(other, `${at}.data`)];
        const column = requiredColumn(given, 'column', at, handle, table);
        const title = optionalString(given, 'title', at) ?? column;
        if (other !== undefined) {
            for (const key of jsonMember(s, 'triangles') === undefined ? ['x', 'y'] : ['key']) {
                const name = optionalString(s, key, path);
                if (name !== undefined && !table.columns.includes(name)) {
                    throw refuse(`${at}.data`, `${at}.data: "${handle}" has no column "${name}", by which its rows stand where the surface's do; its columns are ${table.columns.join(', ')}.`);
                }
            }
        }
        return { at, handle, table, isOwn: other === undefined, column, title };
    }

    // The points a surface was made from, or is held against (ADR-0968): a table of them, a row each.
    #surfaceQuotes(s: JsonObject, path: string): SurfaceAsked['quotes'] {
        const given = jsonMember(s, 'quotes');
        if (given === undefined) {
            return undefined;
        }
        const at = `${path}.quotes`;
        if (!isJsonObject(given)) {
            throw refuse(at, `${at} is a JSON object naming the table of the points the surface is held against.`);
        }
        known(given, at, surfaceQuoteKeys);
        const handle = requiredString(given, 'data', at, 'the Data Handle of the table of the quoted points');
        const table = this.#table(handle, `${at}.data`);
        const [x, y, z] = [requiredColumn(given, 'x', at, handle, table), requiredColumn(given, 'y', at, handle, table), requiredColumn(given, 'z', at, handle, table)];
        return { at, handle, table, x, y, z, name: optionalColumn(given, 'name', at, handle, table) };
    }

    // The values a surface is read against (ADR-0968), each written or read from a table as a Reference Line's is; one the data does not hold is a remark.
    #surfaceLevels(s: JsonObject, path: string): readonly SurfaceLevel[] {
        const given = jsonMember(s, 'levels');
        if (given === undefined) {
            return [];
        }
        const at = `${path}.levels`;
        if (!isJsonArray(given)) {
            throw refuse(at, `${at} is a list of the values the surface is read against, each with its name, such as {"value": 500, "name": "Limit"}.`);
        }
        return given.flatMap((l, i): SurfaceLevel[] => {
            const own = `${at}[${String(i)}]`;
            if (!isJsonObject(l)) {
                throw refuse(own, `${own} is a JSON object.`);
            }
            known(l, own, surfaceLevelKeys);
            const name = requiredString(l, 'name', own, 'what the value is, such as Limit or Target');
            const tone = jsonMember(l, 'tone') === undefined ? undefined : choice(l, 'tone', own, toneChoices, 'what the line means');
            const said = jsonMember(l, 'value');
            if (said === undefined) {
                throw missing(own, 'value', 'the number the surface is read against, or the column it is read from');
            }
            const written: string[] = [];
            const value = this.#lineValue(said, `${own}.value`, name, undefined, written);
            if (value === undefined) {
                return [];
            }
            for (const number of written) {
                this.#remarks.add(`${name}: ${number} is written in the Chart Spec, not read from the data.`);
            }
            return [{ value, name, ...(tone === undefined ? {} : { tone }) }];
        });
    }

    // The slices a spec asks for (ADR-0969), each at a value the surface holds; the others are left out, and said to be.
    #slicesAt({ axis, values }: NonNullable<SurfaceAsked['slices']>, held: (axis: SurfaceSliceAxis, value: number | string) => SurfaceValue | undefined, title: string): readonly SurfaceSlice[] {
        return values.flatMap(said => {
            const value = held(axis, said);
            if (value === undefined) {
                this.#remarks.add(`${title} ${typeof said === 'string' ? said : roundTrip(said)}: the surface holds no such value, so no slice is drawn there.`);
                return [];
            }
            return [{ axis, value }];
        });
    }

    // The values of the surface another is compared with where its own rows stand, by the count of each point in the surface's table. A row that stands at no
    // point of the surface's is left out, and said to be.
    #comparedAt({ at, handle, table, column, title }: NonNullable<SurfaceAsked['compared']>, placeOf: (row: number) => number | undefined, count: number): readonly (ChartValue | null)[] {
        const values = Array.from({ length: count }, (): ChartValue | null => null);
        const taken = new Map<number, number>();
        let elsewhere = 0;
        for (let r = 0; r < table.rowCount; r++) {
            const k = placeOf(r);
            if (k === undefined) {
                elsewhere++;
                continue;
            }
            const before = taken.get(k);
            if (before !== undefined) {
                throw refuse(`${at}.data`, `${at}: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" stand at one point of the surface; a point holds one value.`);
            }
            taken.set(k, r);
            values[k] = valueOf(cell(table, column, r, handle), `${at}.column`, handle, r);
        }
        if (elsewhere > 0) {
            this.#remarks.add(`${title}: ${grouped(elsewhere)} ${elsewhere === 1 ? 'row stands' : 'rows stand'} at no point of the surface, and ${elsewhere === 1 ? 'is' : 'are'} left out.`);
        }
        return values;
    }

    // The surface of the rows (ADR-0274): a grid they lie on, or the Consumer's triangles over keyed nodes (ADR-0311);
    // its colours' centre (ADR-0310) and its scales (ADR-0312). Nothing is interpolated: rows that form no grid
    // are refused, as SurfaceDefinition.fromPoints refuses them.
    #surface(asked: SurfaceAsked, notes: readonly string[]): SurfaceDefinition {
        const { path, handle, table, x, y, z, xTitle, yTitle, zTitle, xScale, yScale, xFormat, yFormat, scaled, colour, compared, difference, quotes, levels, slices, method, interpolated, mesh } = asked;
        const rows = table.rowCount;
        const valuesOf = (column: string, at: string): readonly (ChartValue | null)[] => Array.from({ length: rows }, (_, r) => valueOf(cell(table, column, r, handle), at, handle, r));
        const zs = valuesOf(z, `${path}.z`);
        const colours = colour === undefined ? undefined : valuesOf(colour.column, `${path}.colour.column`);
        const others = compared?.isOwn === true ? valuesOf(compared.column, `${compared.at}.column`) : undefined;
        // What is said beside the values, each column in the surface's own shape; `standing` are the values of the one it is compared with at the rows of another
        // table, and `placed` where the quoted points stand.
        const beside = (shaped: (values: readonly (ChartValue | null)[]) => readonly (readonly (ChartValue | null)[])[],
            standing: () => readonly (readonly (ChartValue | null)[])[], placed: () => readonly SurfaceQuote[], held: (axis: SurfaceSliceAxis, value: number | string) => SurfaceValue | undefined): SurfaceScaleOptions => ({
            ...(colour === undefined || colours === undefined ? {} : {
                colour: {
                    title: colour.title, values: shaped(colours), ...(colour.formatCode === undefined ? {} : { formatCode: colour.formatCode }),
                    ...(colour.centre === undefined ? {} : { centre: colour.centre }),
                },
            }),
            ...(compared === undefined ? {} : { compared: { title: compared.title, values: others === undefined ? standing() : shaped(others) }, difference }),
            ...(quotes === undefined ? {} : { quotes: placed() }),
            levels,
            ...(slices === undefined ? {} : { slices: this.#slicesAt(slices, held, slices.axis === 'x' ? xTitle : yTitle) }),
        });
        // The quoted points a row says, one without a value being none.
        const quotesAt = (placeOf: (row: number) => Pick<SurfaceQuote, 'x' | 'y'>): readonly SurfaceQuote[] => (quotes === undefined ? [] : Array.from({ length: quotes.table.rowCount }, (_, r) => r).flatMap(r => {
            const value = valueOf(cell(quotes.table, quotes.z, r, quotes.handle), `${quotes.at}.z`, quotes.handle, r);
            const name = quotes.name === undefined ? null : cell(quotes.table, quotes.name, r, quotes.handle);
            return value === null ? [] : [{ ...placeOf(r), z: value, ...(name === null ? {} : { name: cellText(name) }) }];
        }));

        let surface: SurfaceDefinition;
        if (mesh !== undefined) {
            const { at, key, handle: triangleHandle, table: triangleTable, corners } = mesh;
            const nodes: SurfaceNode[] = [];
            const index = new Map<string, number>();
            for (let r = 0; r < rows; r++) {
                const name = keyOf(cell(table, key, r, handle), `${path}.key`, handle, r);
                const seen = index.get(name);
                if (seen !== undefined) {
                    throw refuse(`${path}.key`, `${path}.key: rows ${String(seen + 1)} and ${String(r + 1)} of "${handle}" are both keyed ${name}; a triangle could not say which it names.`);
                }
                index.set(name, r);
                nodes.push({
                    x: meshPosition(cell(table, x, r, handle), `${path}.x`, handle, r),
                    y: meshPosition(cell(table, y, r, handle), `${path}.y`, handle, r),
                    z: elementAt(zs, r),
                });
            }
            const triangles: SurfaceTriangle[] = [];
            for (let r = 0; r < triangleTable.rowCount; r++) {
                const [a, b, c] = corners.map(corner => {
                    const name = keyOf(cell(triangleTable, corner.column, r, triangleHandle), `${at}.${corner.key}`, triangleHandle, r);
                    const i = index.get(name);
                    if (i === undefined) {
                        throw refuse(`${at}.${corner.key}`, `${at}.${corner.key}: row ${String(r + 1)} of "${triangleHandle}" names node ${name}, but no node is keyed ${name}.`);
                    }
                    return i;
                });
                if (a === undefined || b === undefined || c === undefined) {
                    throw new Error('Internal: a triangle has three corners.');
                }
                triangles.push({ a, b, c });
            }
            // Every distinct position in order, as the mesh's axes hold them: a code that writes two alike is refused (ADR-0420).
            for (const [formatKey, code, title, positions] of [['xFormat', xFormat, xTitle, nodes.map(n => n.x)], ['yFormat', yFormat, yTitle, nodes.map(n => n.y)]] as const) {
                if (code !== undefined) {
                    defined(`${path}.${formatKey}`, () => surfaceWriter(title, [...new Set(positions)].toSorted((a, b) => a - b), code, false));
                }
            }
            const stands = beside(values => [values], () => {
                const { at: from, handle: other, table: otherTable } = the(compared);
                return [this.#comparedAt(the(compared), r => index.get(keyOf(cell(otherTable, key, r, other), `${from}.data`, other, r)), rows)];
            }, () => {
                const { at: from, handle: other, table: otherTable, x: xOf, y: yOf } = the(quotes);
                return quotesAt(r => ({
                    x: meshPosition(cell(otherTable, xOf, r, other), `${from}.x`, other, r), y: meshPosition(cell(otherTable, yOf, r, other), `${from}.y`, other, r),
                }));
            }, (axis, value) => {
                const places = nodes.map(n => (axis === 'x' ? n.x : n.y));
                return typeof value === 'number' && places.some(v => v <= value) && places.some(v => v >= value) ? value : undefined;
            });
            surface = defined(path, () => SurfaceDefinition.fromTriangles({
                nodes, triangles, xTitle, yTitle, zTitle,
                xScale: xScale === undefined ? 'proportional' : xScale,
                yScale: yScale === undefined ? 'proportional' : yScale,
                ...(xFormat === undefined ? {} : { xFormatCode: xFormat }),
                ...(yFormat === undefined ? {} : { yFormatCode: yFormat }),
                ...scaled, ...stands,
                notes: [...notes, ...this.#remarks],
            }));
        } else {
            const xs = gridValues(table, x, `${path}.x`, `${path}.xScale`, handle, xScale);
            const ys = gridValues(table, y, `${path}.y`, `${path}.yScale`, handle, yScale);
            const xIndex = new Map(xs.values.map((v, i) => [v, i]));
            const yIndex = new Map(ys.values.map((v, i) => [v, i]));
            const grid = ys.values.map(() => xs.values.map((): ChartValue | null => null));
            const marked = ys.values.map(() => xs.values.map(() => false));
            const taken = ys.values.map(() => xs.values.map(() => false));
            for (let r = 0; r < rows; r++) {
                const xOf = elementAt(xs.of, r);
                const yOf = elementAt(ys.of, r);
                const i = indexIn(xIndex, xOf);
                const j = indexIn(yIndex, yOf);
                if (elementAt(elementAt(taken, j), i)) {
                    throw refuse(`${path}.x`, `${path}: two rows of "${handle}" lie at ${xTitle} ${writePlaced(xOf, xs.kind)} and ${yTitle} ${writePlaced(yOf, ys.kind)}, the second row ${String(r + 1)}; a grid point holds one value.`);
                }
                elementAt(taken, j)[i] = true;
                elementAt(grid, j)[i] = elementAt(zs, r);
                if (interpolated !== undefined) {
                    elementAt(marked, j)[i] = flagOf(cell(table, interpolated, r, handle), `${path}.interpolated`, handle, r);
                }
            }
            // A row that alone holds its x, or its y, joins a surface only by interpolation, which is not the chart's.
            for (const [axis, index, title, other, key] of [[xs, xIndex, xTitle, yTitle, 'x'], [ys, yIndex, yTitle, xTitle, 'y']] as const) {
                const held = axis.values.map(() => 0);
                for (const o of axis.of) {
                    const at = indexIn(index, o);
                    held[at] = elementAt(held, at) + 1;
                }
                for (const v of axis.values) {
                    if (elementAt(held, indexIn(index, v)) < 2) {
                        throw refuse(`${path}.${key}`, `${path}.${key}: ${title} ${writePlaced(v, axis.kind)} has a value at only one ${other}. Rows that form no grid join a surface only by interpolation, which the chart does not choose: have the capability interpolate them onto a grid and name its method, or hand its own triangles.`);
                    }
                }
            }
            // A column's values where their rows stand on the grid; a point no row stands at has none.
            const shaped = (values: readonly (ChartValue | null)[]): readonly (readonly (ChartValue | null)[])[] => {
                const own = ys.values.map(() => xs.values.map((): ChartValue | null => null));
                values.forEach((v, r) => { elementAt(own, indexIn(yIndex, elementAt(ys.of, r)))[indexIn(xIndex, elementAt(xs.of, r))] = v; });
                return own;
            };
            const xWriting = writingOf(xs, xTitle, xFormat, `${path}.xFormat`);
            const yWriting = writingOf(ys, yTitle, yFormat, `${path}.yFormat`);
            const placesOf = (own: GridValues, column: string, other: string, otherTable: ChartData, at: string, name: string): GridValues => {
                const found = gridValues(otherTable, column, at, at, other, undefined);
                if (found.kind !== undefined && own.kind !== undefined && found.kind !== own.kind) {
                    throw refuse(at, `${at}: "${column}" of "${other}" holds ${found.kind}, but the surface's ${name} holds ${own.kind}.`);
                }
                return found;
            };
            const stands = beside(shaped, () => {
                const { at, handle: other, table: otherTable } = the(compared);
                const [xOf, yOf] = [placesOf(xs, x, other, otherTable, `${at}.data`, xTitle), placesOf(ys, y, other, otherTable, `${at}.data`, yTitle)];
                const wide = xs.values.length;
                const values = this.#comparedAt(the(compared), r => {
                    const [i, j] = [xIndex.get(elementAt(xOf.of, r)), yIndex.get(elementAt(yOf.of, r))];
                    return i === undefined || j === undefined ? undefined : j * wide + i;
                }, wide * ys.values.length);
                return ys.values.map((_, j) => values.slice(j * wide, (j + 1) * wide));
            }, () => {
                const { at, handle: other, table: otherTable, x: xName, y: yName } = the(quotes);
                const [xOf, yOf] = [placesOf(xs, xName, other, otherTable, `${at}.x`, xTitle), placesOf(ys, yName, other, otherTable, `${at}.y`, yTitle)];
                return quotesAt(r => ({ x: placeIn(xIndex, xOf, r), y: placeIn(yIndex, yOf, r) }));
            }, (axis, value) => {
                // A day is said as the data says it; a number and a label as themselves.
                const { values: held, kind } = axis === 'x' ? xs : ys;
                return held.find(v => (kind === 'dates' ? writePlaced(v, kind) : v) === value);
            });
            surface = defined(path, () => SurfaceDefinition.grid({
                x: { title: xTitle, values: xs.values, scale: xScale === undefined ? 'categories' : xScale, ...xWriting },
                y: { title: yTitle, values: ys.values, scale: yScale === undefined ? 'categories' : yScale, ...yWriting },
                z: grid, zTitle,
                ...(method === undefined ? {} : { method }),
                ...(interpolated === undefined ? {} : { interpolated: marked }),
                ...scaled, ...stands,
                notes: [...notes, ...this.#remarks],
            }));
        }
        return surface;
    }

    // Each walk with the bar it asks for after its last row, which holds no value: the chart adds it up (ADR-0751).
    #summed(placed: readonly PlacedSeries[]): readonly PlacedSeries[] {
        const taken = new Set(placed.flatMap(({ sum }) => (sum !== undefined && this.#labels.has([sum]) ? [sum] : [])));
        return placed.map((own): PlacedSeries => {
            const { series, path, sum } = own;
            if (sum === undefined || series.points === undefined) {
                return own;
            }
            if (taken.has(sum)) {
                throw refuse(`${path}.sum`, `${path}.sum "${sum}" is a row's label already: the bar added after the last row needs a name of its own.`);
            }
            return { ...own, series: { ...series, points: [...series.points, { x: this.#labels.at([sum]), y: null, part: 'sum' }] } };
        });
    }

    // Meets the positions a group at a time, so that a group is one run of them wherever its rows stand (ADR-0755). A walk's rows keep
    // their order, which is what they add up in. What a series says wrongly is refused where the series is read.
    #gather(list: readonly JsonValue[]): void {
        const columns = this.#groupColumns;
        const series = list.filter(isJsonObject);
        if (columns.length === 0 || series.some(s => jsonMember(s, 'kind') === 'change')) {
            return;
        }
        const paths = series.flatMap(s => {
            const handle = jsonMember(s, 'data');
            const x = jsonMember(s, 'x');
            const table = typeof handle === 'string' ? this.#tables(handle) : undefined;
            if (typeof handle !== 'string' || typeof x !== 'string' || table === undefined || ![x, ...columns].every(c => table.columns.includes(c))) {
                return [];
            }
            return Array.from({ length: table.rowCount }, (_, r) => r).flatMap(r => {
                const label = cell(table, x, r, handle);
                return typeof label === 'string' ? [[...groupNames(table, columns, r, handle), label]] : [];
            });
        });
        for (const path of gathered(paths)) {
            this.#labels.at(path);
        }
        this.#gathered = true;
    }

    // A series and its split with their rows along the axis, where the groups gathered it: a line joins its neighbours there (ADR-0755).
    #along(series: ChartSeriesOptions, split: readonly SplitValue[] | undefined, positions: readonly number[]): Pick<SeriesRead, 'series' | 'split'> {
        return !this.#gathered || series.kind === 'observation' || series.kind === 'amount' ? { series, split } : along(series, split, positions);
    }

    // Every series, and one that says having no row means zero with a 0 at each position its stack or its split stands at and it does not (ADR-0905).
    #filled(read: readonly SeriesRead[]): readonly SeriesRead[] {
        return read.map((own): SeriesRead => {
            if (own.noRow === undefined) {
                return own;
            }
            const { series, split } = own;
            const beside = series.stack === undefined ? [own] : read.filter(r => r.series.stack === series.stack && r.series.panel === series.panel);
            const all = [...new Set(beside.flatMap(r => r.positions))];
            const positions = [...own.positions];
            const expected = own.expected === undefined ? undefined : [...own.expected];
            // A 0 among rows of a forecast is one of it: it is marked as the first row at its position is.
            const markAt = new Map(own.positions.map((x, r) => [x, expected?.[r]] as const).toReversed());
            const withZeros = (rows: readonly number[]): readonly number[] => {
                const stood = new Set(rows.map(r => elementAt(positions, r)));
                return [...rows, ...all.filter(x => !stood.has(x)).map(x => {
                    expected?.push(markAt.get(x));
                    return positions.push(x) - 1;
                })];
            };
            const parts = split === undefined ? undefined : split.map(({ value, rows }) => ({ value, rows: withZeros(rows) }));
            if (parts === undefined) {
                withZeros(own.positions.map((_, r) => r));
            }
            const added = positions.slice(own.positions.length);
            if (added.length === 0) {
                return own;
            }
            this.#remarks.add(`${series.name}: ${grouped(added.length)} of ${grouped(positions.length)} values ${added.length === 1 ? 'has no row' : 'have no row'} in "${own.handle}" and ${
                added.length === 1 ? 'is' : 'are'} read as 0, as the Chart Spec says.`);
            const filled: ChartSeriesOptions = {
                ...series,
                points: [...(series.points === undefined ? [] : series.points), ...added.map(x => ({ x, y: 0 }))],
                ...(series.target === undefined ? {} : { target: { ...series.target, values: [...series.target.values, ...added.map(x => ({ x, value: null }))] } }),
                ...(expected === undefined ? {} : { forecasts: forecastParts(positions, positions.keys(), expected) }),
            };
            return { ...own, ...along(filled, parts, positions), positions, expected };
        });
    }

    // Every series with what it is read against at each of its points, where another table or the spec says it (ADR-0909). A value for a position the series has
    // no point at is a remark and no refusal: a limit may stand where there is no exposure.
    #targeted(read: readonly SeriesRead[]): readonly SeriesRead[] {
        return read.map((own): SeriesRead => {
            const { against, series } = own;
            if (against === undefined) {
                return own;
            }
            const { name, values, rows } = against;
            const points = series.points === undefined ? [] : series.points;
            const xs = new Set(points.map(p => p.x));
            const byPosition = new Map<number, ChartValue>();
            const written: string[] = [];
            const [nowhere, several] = [[] as string[], [] as string[]];
            for (const { place, said, value } of values) {
                const found = typeof place === 'number' ? [place] : this.#labels.named(place);
                const [at] = found;
                if (found.length > 1) {
                    several.push(said);
                } else if (at === undefined || !xs.has(at)) {
                    nowhere.push(said);
                } else {
                    byPosition.set(at, value);
                    written.push(`${figure(value)} at ${said}`);
                }
            }
            for (const [those, why] of [[nowhere, `${series.name} has no value there`], [several, 'more than one position has that name']] as const) {
                if (those.length > 0) {
                    this.#remarks.add(`${name} is not shown at ${listed(those)}: ${why}.`);
                }
            }
            if (rows === undefined && written.length > 0) {
                this.#remarks.add(`${name}: ${written.join(', ')} ${written.length === 1 ? 'is' : 'are'} written in the Chart Spec, not read from the data.`);
            }
            // One a point, in the points' order, so that it goes with its row wherever that goes.
            const target = { name, values: points.map(({ x }) => { const value = byPosition.get(x); return { x, value: value === undefined ? null : value }; }) };
            return { ...own, series: { ...series, target } };
        });
    }

    // Every series with its names in the order of the value the axis asks for, and the labels in it (ADR-0904). A name `most` leaves out stands after those it keeps.
    #ordered(read: readonly SeriesRead[], order: AxisOrder | undefined): readonly SeriesRead[] {
        if (order === undefined) {
            return read;
        }
        const by = orderedBy(read, order.by);
        const values = valuesAlong(by, this.#labels.labels.length);
        const ranked = rankOrder(values, order.first);
        const most = order.most === undefined ? ranked.length : Math.min(order.most, ranked.length);
        if (most < ranked.length) {
            this.#remarks.add(rankingNote(values, ranked, order.first, most, by.series.name, by.series.kind === 'amount', by.split !== undefined));
        }
        const places = values.map(() => 0);
        ranked.forEach((at, place) => {
            places[at] = place;
        });
        const placeOf = (x: number): number => elementAt(places, x);
        this.#labels = this.#labels.arranged(ranked);
        return read.map((own): SeriesRead => {
            const positions = own.positions.map(placeOf);
            const { points, spans, target } = own.series;
            const series: ChartSeriesOptions = {
                ...own.series,
                ...(spans === undefined ? {} : { spans: spans.map(b => ({ ...b, x: placeOf(b.x) })) }),
                ...(points === undefined ? {} : { points: points.map(p => ({ ...p, x: placeOf(p.x) })) }),
                ...(target === undefined ? {} : { target: { ...target, values: target.values.map(t => ({ ...t, x: placeOf(t.x) })) } }),
                ...(own.expected === undefined ? {} : { forecasts: forecastParts(positions, positions.keys(), own.expected) }),
            };
            return { ...own, ...along(series, own.split, positions), positions };
        });
    }

    // Every series, and after an amount that asks for one the line that says how much of its whole is reached (ADR-0904).
    #reached(placed: readonly PlacedSeries[], read: readonly SeriesRead[]): readonly PlacedSeries[] {
        const lines = new Map(read.flatMap((r, i) => {
            const at = `series[${String(i)}]`;
            const own = placed.filter(p => p.path === at);
            const last = own.at(-1);
            return r.cumulative === undefined || last === undefined ? [] : [[last, this.#line(r, r.cumulative, own, placed, `${at}.cumulative`)] as const];
        }));
        return placed.flatMap(p => {
            const line = lines.get(p);
            return line === undefined ? [p] : [p, line];
        });
    }

    // The line that says how much of what `own`, one series of the spec, comes to is reached at each position, on the axis the bars leave free.
    #line(of: SeriesRead, name: string, own: readonly PlacedSeries[], placed: readonly PlacedSeries[], path: string): PlacedSeries {
        const { series, split } = of;
        const panel = series.panel === undefined ? '' : series.panel;
        const others = placed.filter(p => !own.includes(p) && (p.series.panel === undefined ? '' : p.series.panel) === panel);
        if (split !== undefined && series.stack === undefined) {
            throw refuse(path, `${path} is the share of one whole, and the values of split stand side by side: name a stack they add up in.`);
        }
        const beside = series.stack === undefined ? undefined : others.find(p => p.series.stack === series.stack);
        if (beside !== undefined) {
            throw refuse(path, `${path} is the share of what "${series.id}" comes to, and "${beside.series.id}" stands in its stack: read the whole stack from one series, with split.`);
        }
        const axis = series.axis === 'right' ? 'left' : 'right';
        const taken = others.find(p => (p.series.axis === undefined ? 'left' : p.series.axis) === axis);
        if (taken !== undefined) {
            throw refuse(path, `${path} is a line of shares on the ${axis} axis, which "${taken.series.id}" reads its values on: move that series to a panel of its own.`);
        }
        const reached = reachedAlong(partsOf(own.map(p => (p.series.points === undefined ? [] : p.series.points))));
        // Written as the amount is; a code that cannot be read is refused at its own path.
        const code = series.formatCode === undefined ? '' : readCode(series.formatCode);
        this.#remarks.add(reachedNote(`"${name}"`, reached, value => (typeof code === 'string' ? figure(value) : code.format(value, 'invariant'))));
        return { path, sum: undefined, counted: undefined, own: of, value: undefined, series: { id: `${series.id}/cumulative`, name, kind: 'level', points: reached.points, panel, axis, formatCode: '0.0%' } };
    }

    // Every series, and after each the indicators it asks for (ADR-0940), with the lines their panels are read against. How each was computed is said once.
    #indicated(placed: readonly PlacedSeries[]): { readonly placed: readonly PlacedSeries[]; readonly lines: readonly ReferenceLine[]; readonly panelHeights: Readonly<Record<string, number>>; readonly panelScales: Readonly<Record<string, AxisScale>> } {
        const made = placed.map(p => {
            const names = new Map<string, string>();
            return {
                of: p,
                form: formOf(p),
                indicators: p.path.endsWith('.cumulative') ? [] : p.own.indicators.map(({ path, rule }) => {
                    const refusal = indicatorRefusal(chartSeries(p.series), rule);
                    if (refusal !== undefined) {
                        throw refuse(path, `${path}: ${refusal}`);
                    }
                    const indicator = indicatorOf(p.series, rule);
                    const before = names.get(indicator.name);
                    if (before !== undefined) {
                        throw refuse(path, `${path} is ${before} again, ${indicator.name}: each is asked for once.`);
                    }
                    names.set(indicator.name, path);
                    return { path, ...indicator };
                }),
            };
        });
        // Where two series ask for one of the same name, each says whose it is.
        const all = made.flatMap(({ of, indicators }) => indicators.map(i => ({ of: of.series, ...i })));
        for (const { of, form, indicators } of made) {
            if (form !== undefined) {
                this.#remarks.add(form.note);
                if (indicators.length > 0) {
                    this.#remarks.add(`What is computed along ${of.series.name} is of its own prices, not of the averaged candles.`);
                }
            }
        }
        const shared = (name: string): boolean => all.filter(i => i.name === name).length > 1;
        for (const { of, name, note } of all) {
            this.#remarks.add(all.some(i => i.name === name && i.note !== note) ? `${of.name} · ${note}` : note);
        }
        const lines = new Map(all.flatMap(i => i.referenceLines).map(line => [`${line.panel === undefined ? '' : line.panel}/${line.name}`, line]));
        return {
            placed: made.flatMap(({ of, form, indicators }) => [form === undefined ? of : { ...of, series: { ...form.series, id: of.series.id } }, ...indicators.flatMap(({ path, name, series }) => series.map((s): PlacedSeries => ({
                ...of, path, sum: undefined, counted: undefined, series: shared(name) ? { ...s, name: `${of.series.name} · ${s.name}` } : s,
            })))]),
            lines: [...lines.values()],
            panelHeights: Object.fromEntries(all.flatMap(i => Object.entries(i.panelHeights))),
            panelScales: Object.fromEntries(all.flatMap(i => Object.entries(i.panelScales))),
        };
    }

    // The names `most` keeps, and what every series has there (ADR-0904).
    #kept(placed: readonly PlacedSeries[], order: AxisOrder | undefined): readonly PlacedSeries[] {
        const most = order?.most;
        if (most === undefined || most >= this.#labels.labels.length) {
            return placed;
        }
        this.#labels = this.#labels.arranged(Array.from({ length: most }, (_, i) => i));
        return placed.map((p): PlacedSeries => {
            const { points, spans, forecasts } = p.series;
            const stood = spans ?? points;
            const rows = stood === undefined ? [] : stood.flatMap((at, i) => (at.x < most ? [i] : []));
            return {
                ...p,
                series: {
                    ...rowsOf(p.series, rows),
                    ...(forecasts === undefined ? {} : { forecasts: forecasts.filter(f => f.from < most).map(f => ({ ...f, ...(f.to === undefined ? {} : { to: Math.min(f.to, most - 1) }) })) }),
                },
            };
        });
    }

    // The table a series reads says which groups its rows stand in (ADR-0755).
    #checkGroups(table: ChartData, x: string, path: string, handle: string): void {
        for (const [i, column] of this.#groupColumns.entries()) {
            const at = `axis.groups[${String(i)}]`;
            if (column === x) {
                throw refuse(at, `${at} "${column}" is ${path}.x itself: groups names the columns outside it, the outermost first.`);
            }
            if (!table.columns.includes(column)) {
                throw refuse(at, `${at}: "${handle}", which ${path} reads, has no column "${column}"; its columns are ${table.columns.join(', ')}. The rows of every series say which groups they stand in.`);
            }
        }
    }

    // The series that count their rows, each counted in one set of bins made of what they all hold, whose note says the width and the rule (ADR-0903).
    #counted(placed: readonly PlacedSeries[], rule: BinRule | undefined): { readonly bins?: Bins; readonly placed: readonly PlacedSeries[] } {
        if (rule === undefined) {
            return { placed };
        }
        const bins = defined('axis.bins', () => binsOf(placed.flatMap(p => (p.counted === undefined ? [] : p.counted)), rule));
        this.#remarks.add(bins.note);
        return { bins, placed: placed.map(p => (p.counted === undefined ? p : { ...p, series: { ...p.series, points: bins.count(p.counted) } })) };
    }

    // The rows each point was read from (ADR-0936), sought for a series the first time one of its points is asked about: a chart nobody selects in seeks none.
    #rowsUnder(placed: readonly PlacedSeries[], bins: Bins | undefined, values: AxisValues): (point: SelectedPoint) => ChartPointRows {
        const sought = new Map<string, RowsOfPoints>();
        return ({ seriesId, position, row: rowKey }) => {
            const of = placed.find(p => p.series.id === seriesId);
            if (of === undefined) {
                throw new RangeError(`This chart has no series '${seriesId}'.`);
            }
            const { handle, origin: { table, key, summed } } = of.own;
            let stood = sought.get(seriesId);
            if (stood === undefined) {
                stood = { all: [], at: new Map(), keyed: new Map() };
                sought.set(seriesId, stood);
                for (let row = 0; row < table.rowCount; row++) {
                    // A Profile stands at its place among its series' rows (ADR-0949), and a Part, a Flow, a Node or a task at its own among its series' (ADR-0950, ADR-0951, ADR-0954, ADR-0962).
                    const at = of.series.kind === 'profile' || of.series.kind === 'part' || of.series.kind === 'flow' || of.series.kind === 'node' || of.series.kind === 'task' ? isOfSplit(of, row) ? stood.all.length : undefined : this.#placeOf(of, row, bins, values);
                    if (at !== undefined) {
                        stood.all.push(row);
                        addTo(stood.at, at, row);
                        const own = of.series.parts?.[at] ?? of.series.flows?.[at];
                        if (key !== undefined) {
                            addTo(stood.keyed, keyOf(cell(table, key, row, handle), '', handle, row), row);
                        } else if (own?.row !== undefined) {
                            addTo(stood.keyed, own.row, row);
                        }
                    }
                }
            }
            // The bar a walk adds after its last row is all of them added up (ADR-0751), and a point that has a Row Key is known by it (ADR-0935).
            const rows = of.sum !== undefined && this.#labels.find([of.sum]) === position ? stood.all
                : rowKey === undefined || (key === undefined && of.series.parts === undefined && of.series.flows === undefined) ? stood.at.get(position) : stood.keyed.get(rowKey);
            const read = rows === undefined ? [] : rows;
            return Object.freeze(summed === undefined ? { data: handle, table, rows: Object.freeze([...read]) }
                : { data: handle, table: summed.table, rows: Object.freeze(read.flatMap(r => elementAt(summed.rows, r)).toSorted((a, b) => a - b)) });
        };
    }

    // Where along the axis a row of the series stands, or `undefined` for one none of its points was read from.
    #placeOf(of: PlacedSeries, row: number, bins: Bins | undefined, values: AxisValues): number | undefined {
        const { handle, counted, depth, origin: { table, x, stack, endOf } } = of.own;
        if ((endOf !== undefined && elementAt(endOf, row) === null) || (depth !== undefined && !elementAt(depth.meant, row))) {
            return undefined;
        }
        if (!isOfSplit(of, row)) {
            return undefined;
        }
        if (x === undefined) {
            return stack === undefined ? undefined : this.#labels.find([stack]);
        }
        if (counted !== undefined) {
            return bins?.middleOf(itemAt(counted, row));
        }
        const at = cell(table, x, row, handle);
        return values === 'labels' && typeof at === 'string' ? this.#labels.find([...groupNames(table, this.#groupColumns, row, handle), at])
            : this.#position(at, values, '', handle, row);
    }

    // The rows of a series under what was opened, added up at each name of the column the axis stands by, and of its split (ADR-0937): a table of one row a bar, and
    // which of the series' rows each is. A bar one of whose rows has no value has none, as a Stack a part of which is missing has no total.
    #addedUp(s: JsonObject, path: string, name: string, handle: string, table: ChartData, x: string, { columns, opened }: Drill):
        { readonly table: ChartData; readonly x: string; readonly summed: NonNullable<SeriesOrigin['summed']> } {
        const y = requiredColumn(s, 'y', path, handle, table);
        for (const [i, column] of columns.entries()) {
            const at = `axis.drill[${String(i)}]`;
            if (column === x || column === y) {
                throw refuse(at, `${at} "${column}" is ${path}.${column === x ? 'x' : 'y'} itself: drill names the columns under x, the first one a click on a bar opens into first.`);
            }
            if (!table.columns.includes(column)) {
                throw refuse(at, `${at}: "${handle}", which ${path} reads, has no column "${column}"; its columns are ${table.columns.join(', ')}. The rows of every series say what they are under.`);
            }
        }
        const split = optionalColumn(s, 'split', path, handle, table);
        const levels = [x, ...columns];
        const level = elementAt(levels, opened.length);
        const nameAt = (i: number, row: number): string => orBlank(rowName(cell(table, elementAt(levels, i), row, handle), i === 0 ? `${path}.x` : `axis.drill[${String(i - 1)}]`, handle, row,
            'the names of what opens'));
        const bars = new Map<string, { readonly name: string; readonly part: unknown; readonly rows: number[]; readonly total: ExactTotal; missing: boolean }>();
        for (let r = 0; r < table.rowCount; r++) {
            if (!opened.every((of, i) => nameAt(i, r) === of)) {
                continue;
            }
            const bar = nameAt(opened.length, r);
            const part = split === undefined ? null : cell(table, split, r, handle);
            const key = JSON.stringify([bar, split === undefined ? '' : splitText(part, `${path}.split`, handle, r)]);
            let own = bars.get(key);
            if (own === undefined) {
                own = { name: bar, part, rows: [], total: new ExactTotal(), missing: false };
                bars.set(key, own);
            }
            own.rows.push(r);
            const value = valueOf(cell(table, y, r, handle), `${path}.y`, handle, r);
            if (value === null) {
                own.missing = true;
            } else {
                own.total.add(value);
            }
        }
        const all = [...bars.values()];
        if (opened.length > 0) {
            this.#rowsOpened.set(JSON.stringify([handle, x]), Object.freeze({ data: handle, table, rows: Object.freeze(all.flatMap(b => b.rows).toSorted((a, b) => a - b)) }));
        }
        const rows = all.reduce((n, b) => n + b.rows.length, 0);
        const incomplete = all.filter(b => b.missing).length;
        if (rows > all.length) {
            this.#remarks.add(`${name}: ${grouped(rows)} rows are added up into ${grouped(all.length)} ${all.length === 1 ? 'bar' : 'bars'}.`);
        }
        if (incomplete > 0) {
            this.#remarks.add(`${name}: ${grouped(incomplete)} of ${grouped(all.length)} bars ${incomplete === 1 ? 'has' : 'have'} no value, a row under ${incomplete === 1 ? 'it' : 'each'} having none in "${y}".`);
        }
        const sums = all.map(b => (b.missing ? null : b.total.value));
        return {
            x: level,
            table: Object.freeze({
                columns: table.columns,
                rowCount: all.length,
                value(column: string, row: number): unknown {
                    const bar = elementAt(all, row);
                    if (column === level) {
                        return bar.name;
                    }
                    if (column === y) {
                        return elementAt(sums, row);
                    }
                    if (column !== split) {
                        throw new Error(`Internal: a bar that adds rows up was asked for "${column}", which it does not hold.`);
                    }
                    return bar.part;
                },
            }),
            summed: { table, rows: all.map(b => b.rows) },
        };
    }

    // `unnamed` is what names the one position of a series that may leave x out.
    #series(s: JsonValue, path: string, values: AxisValues, unnamed: 'stack' | 'name' | undefined, rule: BinRule | undefined): SeriesRead {
        if (!isJsonObject(s)) {
            throw refuse(path, `${path} is a JSON object.`);
        }
        known(s, path, seriesKeys);
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'its name in the legend and the tooltip');
        const kindNames = [...kinds.keys()].join(', ');
        const kindText = requiredString(s, 'kind', path, `every series says what its numbers are: ${kindNames}; there is no default`);
        const kind = kinds.get(kindText);
        if (kind === undefined) {
            throw refuse(`${path}.kind`, `${path}.kind "${kindText}" is not a Series Kind: it is one of ${kindNames}.`);
        }
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const answer = this.#answers?.[this.#answered++];
        const held = answer === undefined ? this.#table(handle, `${path}.data`) : answer.points;
        // A round chart may leave x out: its rows are the slices of one circle, named by their stack (ADR-0902); and a gauge, whose one row is one dial (ADR-0959).
        const across = unnamed === undefined ? requiredColumn(s, 'x', path, handle, held) : optionalColumn(s, 'x', path, handle, held);
        const drilled = this.#drill === undefined || across === undefined ? undefined : this.#addedUp(s, path, name, handle, held, across, this.#drill);
        const [table, x] = drilled === undefined ? [held, across] : [drilled.table, drilled.x];
        if (x !== undefined) {
            this.#checkGroups(table, x, path, handle);
        }
        const rows = table.rowCount;
        if (x === undefined && unnamed === 'name' && rows > 1) {
            throw refuse(`${path}.x`, `${path}.x is left out, which names one dial by its series, and "${handle}" has ${String(rows)} rows: name the column whose names have a dial each, or aggregate them first.`);
        }
        const positions: number[] = [];
        // An amount on an axis of bins is how many of its rows each bin holds, and has a place once every series' rows are read (ADR-0903).
        const counted = rule !== undefined && kind === 'amount' && x !== undefined ? columnValues(table, x, `${path}.x`, handle) : undefined;
        if (counted !== undefined) {
            for (const [other, why] of countRefuses) {
                if (jsonMember(s, other) !== undefined) {
                    throw refuse(`${path}.${other}`, `${path}.${other} ${why}.`);
                }
            }
        }
        if (kind === 'distribution') {
            for (const [other, why] of boxRefuses) {
                if (jsonMember(s, other) !== undefined) {
                    throw refuse(`${path}.${other}`, `${path}.${other} ${why}.`);
                }
            }
        } else {
            for (const [own, whose] of boxesOwn) {
                if (jsonMember(s, own) !== undefined) {
                    throw refuse(`${path}.${own}`, `${path}.${own} belongs to a distribution, ${whose}; a series of kind "${kindText}" has none.`);
                }
            }
        }
        if (kind === 'span') {
            for (const [other, why] of spanRefuses) {
                if (jsonMember(s, other) !== undefined) {
                    throw refuse(`${path}.${other}`, `${path}.${other} ${why}.`);
                }
            }
        } else {
            for (const key of ['from', 'to', 'ends']) {
                if (jsonMember(s, key) !== undefined) {
                    throw refuse(`${path}.${key}`, `${path}.${key} belongs to a span, which lies between two values${key === 'ends' ? '' : ', to a flow, which runs between two names, and to a task, which runs between two moments'}; a series of kind "${kindText}" does ${key === 'ends' ? 'not' : 'none of them'}.`);
                }
            }
        }
        for (const key of ['under', 'detail', 'text']) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} belongs to a node, a name that edges join to others; a series of kind "${kindText}" is of none.`);
            }
        }
        for (const key of ['task', 'done', 'milestone', 'group', 'after', 'links']) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} belongs to a task, which runs from one moment to another in a row of its own name; a series of kind "${kindText}" has none.`);
            }
        }
        if (jsonMember(s, 'levels') !== undefined) {
            throw refuse(`${path}.levels`, `${path}.levels belongs to a part, which stands in a tree of names, and to a flow, which runs through columns of them; a series of kind "${kindText}" does neither.`);
        }
        if (jsonMember(s, 'columns') !== undefined) {
            throw refuse(`${path}.columns`, `${path}.columns belongs to a profile, whose rows are read on several columns; a series of kind "${kindText}" is not.`);
        }
        const asked = this.#depth(s, path, kind, kindText, values, handle, table);
        const twoEnds = kind === 'span' ? this.#ends(s, path, name, handle, table) : undefined;
        const endOf = twoEnds?.endOf;
        const placed = counted === undefined ? rows : 0;
        for (let r = 0; r < placed; r++) {
            // A row that is neither end of a span is none of the series', and makes no place on the axis; nor does one of the other side of an order book.
            if ((endOf !== undefined && elementAt(endOf, r) === null) || (asked !== undefined && !elementAt(asked.meant, r))) {
                positions.push(Number.NaN);
                continue;
            }
            if (x === undefined) {
                positions.push(this.#labels.at([unnamed === 'name' ? name : requiredString(s, 'stack', path, 'the whole its shares are of')]));
                continue;
            }
            const value = cell(table, x, r, handle);
            positions.push(values === 'labels' && typeof value === 'string'
                ? this.#labels.at([...groupNames(table, this.#groupColumns, r, handle), value])
                : this.#position(value, values, `${path}.x`, handle, r));
        }
        const label = optionalColumn(s, 'label', path, handle, table);
        const key = optionalColumn(s, 'key', path, handle, table);
        const splitColumn = optionalColumn(s, 'split', path, handle, table);
        if (splitColumn !== undefined) {
            for (const [other, why] of splitRefuses) {
                if (jsonMember(s, other) !== undefined) {
                    throw refuse(`${path}.${other}`, `${path}.${other} is not said beside split: ${why}.`);
                }
            }
        }
        let split = splitColumn === undefined ? undefined : splitValues(table, splitColumn, `${path}.split`, handle, r => endOf === undefined || elementAt(endOf, r) !== null);
        let points: readonly ChartPoint[] | undefined;
        let sum: string | undefined;
        let bars: readonly PriceBar[] | undefined;
        let spread: SeriesRead['spread'];
        let spans: readonly ChartSpan[] | undefined;
        let depth: DepthRead | undefined;
        if (twoEnds !== undefined) {
            for (const c of priceColumns) {
                if (jsonMember(s, c) !== undefined) {
                    throw refuse(`${path}.${c}`, `${path}.${c} belongs to a priceRange; a span reads its two values from the columns named in from and to.`);
                }
            }
            walkOf(s, path, kindText, values, handle, table);
            spans = twoEnds.endOf === undefined ? wideSpans(s, path, handle, table, positions) : undefined;
        } else if (kind === 'priceRange') {
            if (jsonMember(s, 'y') !== undefined) {
                throw refuse(`${path}.y`, `${path}.y belongs to a series of one value a row; a priceRange reads open, high, low and close.`);
            }
            const columns = new Map(priceColumns.map(c => [c, c === 'open' || c === 'volume'
                ? optionalColumn(s, c, path, handle, table)
                : requiredColumn(s, c, path, handle, table)]));
            const read: PriceBar[] = [];
            for (let r = 0; r < rows; r++) {
                const at = (c: (typeof priceColumns)[number]): ChartValue | null => {
                    const column = columns.get(c);
                    return column === undefined ? null : valueOf(cell(table, column, r, handle), `${path}.${c}`, handle, r);
                };
                const open = at('open');
                const high = at('high');
                const low = at('low');
                const close = at('close');
                read.push({ x: elementAt(positions, r), open, high, low, close, volume: at('volume') });
            }
            bars = read;
        } else {
            for (const c of priceColumns) {
                if (jsonMember(s, c) !== undefined) {
                    throw refuse(`${path}.${c}`, `${path}.${c} belongs to a priceRange; a ${kindText} reads one value a row, from y.`);
                }
            }
            const y = counted === undefined ? requiredColumn(s, 'y', path, handle, table) : undefined;
            const { total, sum: added } = walkOf(s, path, kindText, values, handle, table);
            sum = added;
            if (kind === 'distribution' && y !== undefined) {
                spread = { values: columnValues(table, y, `${path}.y`, handle), rule: { ...whiskersOf(s, path), ...shapesOf(s, path) } };
            }
            if (asked !== undefined && x !== undefined && y !== undefined) {
                depth = {
                    ...asked,
                    rows: asked.meant.flatMap((meant, r) => {
                        const price = meant ? valueOf(cell(table, x, r, handle), `${path}.x`, handle, r) : null;
                        return price === null ? [] : [{ price, quantity: valueOf(cell(table, y, r, handle), `${path}.y`, handle, r) }];
                    }),
                };
            }
            const read: ChartPoint[] = y === undefined || spread !== undefined || depth !== undefined ? [] : positions.map((at, r) => {
                const value = valueOf(cell(table, y, r, handle), `${path}.y`, handle, r);
                return {
                    x: at, y: value,
                    ...(label === undefined ? {} : { name: cellText(cell(table, label, r, handle)) }),
                    ...(key === undefined ? {} : { row: keyOf(cell(table, key, r, handle), `${path}.key`, handle, r) }),
                    ...(total === undefined || !flagOf(cell(table, total, r, handle), `${path}.total`, handle, r) ? {} : { part: 'total' as const }),
                };
            });
            points = counted === undefined && spread === undefined ? read : undefined;
        }
        let edges: readonly ChartEdge[] | undefined;
        const edgesElement = jsonMember(s, 'edges');
        if (edgesElement !== undefined) {
            const at = `${path}.edges`;
            if (kind !== 'observation') {
                throw refuse(at, `${at} belongs to an observation, whose points are the nodes, or to a series of kind "node", which the chart places.`);
            }
            if (key === undefined) {
                throw refuse(`${path}.key`, `${path}.key is missing: an edge names its nodes by key, so the nodes say which column holds theirs.`);
            }
            if (!isJsonObject(edgesElement)) {
                throw refuse(at, `${at} is a JSON object.`);
            }
            known(edgesElement, at, edgeKeys);
            const edgeHandle = requiredString(edgesElement, 'data', at, 'the Data Handle of the edges\' table');
            const edgeTable = this.#table(edgeHandle, `${at}.data`);
            const from = requiredColumn(edgesElement, 'from', at, edgeHandle, edgeTable);
            const to = requiredColumn(edgesElement, 'to', at, edgeHandle, edgeTable);
            const read: ChartEdge[] = [];
            for (let r = 0; r < edgeTable.rowCount; r++) {
                const start = keyOf(cell(edgeTable, from, r, edgeHandle), `${at}.from`, edgeHandle, r);
                read.push({ from: start, to: keyOf(cell(edgeTable, to, r, edgeHandle), `${at}.to`, edgeHandle, r) });
            }
            edges = read;
        }
        let interval: SeriesInterval | undefined;
        const intervalElement = jsonMember(s, 'interval');
        if (intervalElement !== undefined) {
            if (kind !== 'level' && kind !== 'observation') {
                throw refuse(`${path}.interval`, `${path}.interval belongs to a level or an observation, whose points the bounds stand at.`);
            }
            interval = readInterval(intervalElement, `${path}.interval`, handle, table, positions, (v, at, r) => valueOf(v, at, handle, r));
        }
        let xInterval: SeriesInterval | undefined;
        const xIntervalElement = jsonMember(s, 'xInterval');
        if (xIntervalElement !== undefined) {
            const at = `${path}.xInterval`;
            if (kind !== 'observation') {
                throw refuse(at, `${at} belongs to an observation, whose points each stand at a position of their own.`);
            }
            if (values === 'labels') {
                throw refuse(at, `${at}: a labels axis has no units for a bound to stand in.`);
            }
            xInterval = readInterval(xIntervalElement, at, handle, table, positions,
                (v, p, r) => (v === null ? null : this.#position(v, values, p, handle, r)));
        }
        const tooltipElement = jsonMember(s, 'tooltip');
        const details = tooltipElement === undefined ? undefined : detailsOf(tooltipElement, `${path}.tooltip`, kind, handle, table);
        const colourElement = jsonMember(s, 'colour');
        const colourBy = colourElement === undefined ? undefined : colourOf(colourElement, `${path}.colour`, handle, table);
        let sizeBy: { readonly title: string; readonly values: readonly (ChartValue | null)[] } | undefined;
        const sizeElement = jsonMember(s, 'size');
        if (sizeElement !== undefined) {
            const at = `${path}.size`;
            if (!isJsonObject(sizeElement)) {
                throw refuse(at, `${at} is a JSON object.`);
            }
            known(sizeElement, at, sizeKeys);
            const column = requiredColumn(sizeElement, 'column', at, handle, table);
            const sizeTitle = optionalString(sizeElement, 'title', at) ?? column;
            sizeBy = { title: sizeTitle, values: columnValues(table, column, `${at}.column`, handle) };
        }
        const panel = optionalString(s, 'panel', path);
        const stack = optionalString(s, 'stack', path);
        if (stack !== undefined && kind !== 'amount' && kind !== 'level') {
            throw refuse(`${path}.stack`, kind === 'change' ? `${path}.stack belongs to an amount or a level: a change stands on the ones before it, not on another series.`
                : `${path}.stack belongs to an amount or a level: a ${kindText} added to another is no quantity.`);
        }
        const share = optionalBool(s, 'share', path);
        if (share === true && stack === undefined) {
            throw refuse(`${path}.share`, `${path}.share draws a series as its share of what its stack comes to, and it names no stack.`);
        }
        const mirrored = this.#mirrored(s, path, kind, kindText, splitColumn, split);
        const targetElement = jsonMember(s, 'target');
        const targeted = targetElement === undefined ? undefined : this.#target(targetElement, `${path}.target`, kind, kindText, stack, values, handle, table, x, positions);
        const cumulative = optionalString(s, 'cumulative', path);
        if (cumulative !== undefined) {
            checkCumulative(cumulative, `${path}.cumulative`, kind, kindText, share === true);
        }
        const indicators = indicatorsAsked(s, path);
        const form = formAsked(s, path, kind, kindText, values);
        const noRow = jsonMember(s, 'noRow') === undefined ? undefined : choice(s, 'noRow', path, noRowChoices, 'what having no row means');
        if (noRow !== undefined) {
            checkNoRow(`${path}.noRow`, kind, kindText, stack !== undefined || split !== undefined, interval !== undefined);
        }
        const axis = jsonMember(s, 'axis') === undefined ? 'left' : choice(s, 'axis', path, sideChoices, 'the vertical axis it reads on');
        const fromZero = optionalBool(s, 'fromZero', path);
        const formatCode = optionalString(s, 'format', path);
        const heldTo = jsonMember(s, 'held') === undefined ? undefined : choice(s, 'held', path, stepChoices, 'until or since when each value holds');
        if (heldTo !== undefined) {
            if (kind !== 'level') {
                throw refuse(`${path}.held`, `${path}.held is a level's, which keeps its value until the next one; a series of kind "${kindText}" does not${
                    kind === 'rateOverInterval' || kind === 'amountPerPeriod' ? ', and says which interval its value is of in step' : ''}.`);
            }
            if (values === 'labels') {
                throw refuse(`${path}.held`, `${path}.held is over what lies between two positions, and axis.values "labels" has nothing between two names.`);
            }
        }
        const step = jsonMember(s, 'step') === undefined ? 'preceding' : choice(s, 'step', path, stepChoices, 'which interval a step\'s point stands for');
        const mergeTo = jsonMember(s, 'mergeTo') === undefined ? undefined : choice(s, 'mergeTo', path, periodChoices, 'the period its candles stand for');
        if (mergeTo !== undefined && kind !== 'priceRange') {
            throw refuse(`${path}.mergeTo`, `${path}.mergeTo is the period a priceRange's candles stand for, and kind "${kindText}" draws none.`);
        }
        const line = jsonMember(s, 'line') === undefined ? undefined : choice(s, 'line', path, lineChoices, 'its line\'s pattern');
        const drawnAsBars = kind === 'amount' || kind === 'change';
        if (line !== undefined && drawnAsBars) {
            throw refuse(`${path}.line`, `${path}.line is a line's pattern, and kind "${kindText}" is drawn as bars.`);
        }
        if (line !== undefined && kind === 'span' && twoEnds?.ends === undefined) {
            throw refuse(`${path}.line`, `${path}.line is a line's pattern, and a span without ends draws none.`);
        }
        if (line !== undefined && (kind === 'priceRange' || kind === 'distribution' || (kind === 'observation' && edges === undefined))) {
            throw refuse(`${path}.line`, `${path}.line is a line's pattern, and ${kind === 'observation' ? 'an observation without edges' : `a ${kindText}`} draws none.`);
        }
        const marker = jsonMember(s, 'marker') === undefined ? undefined : choice(s, 'marker', path, markerChoices, 'its markers\' shape');
        for (const look of form === undefined ? [] : ['line', 'marker', 'step']) {
            if (jsonMember(s, look) !== undefined) {
                throw refuse(`${path}.${look}`, `${path}.${look} is how a line is drawn, and a price in another form draws none.`);
            }
        }
        if (marker !== undefined && drawnAsBars) {
            throw refuse(`${path}.marker`, `${path}.marker is a point's shape, and kind "${kindText}" is drawn as bars.`);
        }
        if (marker !== undefined && kind === 'priceRange') {
            throw refuse(`${path}.marker`, `${path}.marker is a point's shape, and a priceRange draws candles.`);
        }
        if (marker !== undefined && kind === 'distribution') {
            throw refuse(`${path}.marker`, `${path}.marker is a point's shape, and a distribution draws boxes.`);
        }
        if (marker !== undefined && kind === 'span') {
            throw refuse(`${path}.marker`, `${path}.marker is a point's shape, and the ends of a span are told apart by an open and a filled circle.`);
        }
        const colourAs = optionalString(s, 'colourAs', path);
        const forecastElement = jsonMember(s, 'forecast');
        const expected = forecastElement === undefined ? undefined : this.#expected(forecastElement, `${path}.forecast`, kind, kindText, handle, table);
        const labelsElement = jsonMember(s, 'pointLabels');
        const pointLabels = labelsElement === undefined ? undefined : pointLabelsOf(labelsElement, `${path}.pointLabels`, kind, kindText);
        if (twoEnds?.endOf !== undefined) {
            const paired = this.#pairs(s, path, handle, table, positions, { ...twoEnds, endOf: twoEnds.endOf }, split, splitColumn, values);
            spans = paired.spans;
            split = paired.split;
            positions.splice(0, positions.length, ...paired.spans.map(b => b.x));
        } else if (kind !== 'observation' && counted === undefined && spread === undefined && depth === undefined) {
            this.#onePosition(positions, split, splitColumn, values, kindText, path, handle, answer === undefined, x !== undefined);
        }
        const series: ChartSeriesOptions = {
            id, name, kind,
            ...(points === undefined ? {} : { points }),
            ...(bars === undefined ? {} : { bars }),
            ...(spans === undefined ? {} : { spans }),
            ...(twoEnds?.ends === undefined ? {} : { ends: twoEnds.ends }),
            ...(targeted?.target === undefined ? {} : { target: targeted.target }),
            ...(edges === undefined ? {} : { edges }),
            ...(interval === undefined ? {} : { interval }),
            ...(xInterval === undefined ? {} : { xInterval }),
            ...(details === undefined ? {} : { details }),
            ...(colourBy === undefined ? {} : { colourBy }),
            ...(sizeBy === undefined ? {} : { sizeBy }),
            panel: panel === undefined ? '' : panel,
            ...(stack === undefined ? {} : { stack }),
            ...(share === undefined ? {} : { share }),
            ...(mirrored === true ? { mirrored } : {}),
            axis,
            ...(fromZero === undefined ? {} : { fromZero }),
            step,
            ...(heldTo === undefined ? {} : { held: heldTo }),
            ...(mergeTo === undefined ? {} : { mergeTo }),
            ...(formatCode === undefined ? {} : { formatCode }),
            ...(answer === undefined ? {} : { thinned: answer.thinned }),
            ...(expected === undefined ? {} : { forecasts: forecastParts(positions, positions.keys(), expected) }),
            ...(pointLabels === undefined ? {} : { pointLabels }),
        };
        return { ...this.#along(series, split, positions), line, marker, colourAs, sum, positions, expected, counted, spread, cumulative, indicators, form, depth, noRow, ...(typeof mirrored === 'object' ? { mirrored } : {}), against: targeted?.against, handle,
            origin: { table, x, split: splitColumn, key, stack, endOf, summed: drilled?.summed } };
    }

    // Whether an amount's bars run the other way from zero (ADR-0955), or which values of its split have bars that do.
    #mirrored(s: JsonObject, path: string, kind: SeriesKind, kindText: string, column: string | undefined, split: readonly SplitValue[] | undefined): boolean | readonly string[] {
        const said = jsonMember(s, 'mirrored');
        const at = `${path}.mirrored`;
        if (said === undefined || said === null) {
            return false;
        }
        if (kind !== 'amount') {
            throw refuse(at, `${at} belongs to an amount, whose bars it runs the other way from zero: kind "${kindText}" has none that start there.`);
        }
        if (typeof said === 'boolean') {
            return said;
        }
        if (!isJsonArray(said) || said.length === 0) {
            throw refuse(at, `${at} is true or false, or beside split a list of its values whose bars run the other way, such as ["Put"].`);
        }
        if (column === undefined || split === undefined) {
            throw refuse(at, `${at} lists values of split, and ${path} names no column in split: say true for a series that runs the other way whole.`);
        }
        const wanted = said.map((v, i) => {
            if (typeof v !== 'string') {
                throw refuse(`${at}[${String(i)}]`, `${at}[${String(i)}] is text: a value of split, as the series is named by it.`);
            }
            return v;
        });
        this.#remarkUnheld(column, wanted, new Set(split.map(({ value }) => value)));
        return wanted;
    }

    // The side of an order book a series asks its rows to be added up as (ADR-0944), and which of them are of it.
    #depth(s: JsonObject, path: string, kind: SeriesKind, kindText: string, values: AxisValues, handle: string, table: ChartData): DepthAsked | undefined {
        const e = jsonMember(s, 'depth');
        if (e === undefined) {
            return undefined;
        }
        const at = `${path}.depth`;
        if (!isJsonObject(e)) {
            throw refuse(at, `${at} is a JSON object: the side of the order book its rows are, such as {"of": "bids"}.`);
        }
        known(e, at, depthKeys);
        const side = choice(e, 'of', at, depthSides, 'the side of the order book its rows are');
        if (kind !== 'level') {
            throw refuse(at, `${at} is what is bid or offered up to a price, which is a level, and kind "${kindText}" is another number.`);
        }
        if (values !== 'numbers') {
            throw refuse(at, `${at} stands at prices, and axis.values is "${values}": it is read along numbers.`);
        }
        for (const [other, why] of depthRefuses) {
            if (jsonMember(s, other) !== undefined) {
                throw refuse(`${path}.${other}`, `${path}.${other} ${why}.`);
            }
        }
        const share = jsonMember(e, 'within');
        const within = share instanceof JsonNumber ? share.double : undefined;
        if (share !== undefined && (within === undefined || !(within > 0 && within < 1))) {
            throw refuse(`${at}.within`, `${at}.within is a share of the best price between 0 and 1, such as 0.02 for the prices within two percent of it.`);
        }
        const where = whereOf(e, at, handle, table);
        const rows = Array.from({ length: table.rowCount }, (_, r) => r);
        if (where === undefined) {
            return { path: at, side, within, meant: rows.map(() => true) };
        }
        const texts = rows.map(r => whereText(cell(table, where.column, r, handle)));
        this.#remarkUnheld(where.column, [where.equals], new Set(texts));
        return { path: at, side, within, meant: texts.map(t => t === where.equals) };
    }

    // Every series, the sides of an order book among them added up from their best prices (ADR-0944), and the line in the middle of two that face each other in
    // one panel. What the heights are is said once for both.
    #addedUpInDepth(placed: readonly PlacedSeries[]): { readonly placed: readonly PlacedSeries[]; readonly lines: readonly ReferenceLine[] } {
        const made = placed.map(of => {
            const { series, own: { depth } } = of;
            if (depth === undefined) {
                return { of, depth, sides: [] };
            }
            const side = sideDepthOf(depth.side, depth.rows, depth.within);
            if (typeof side === 'string') {
                throw refuse(depth.path, `${depth.path}: "${series.name}" ${side}`);
            }
            return { of: { ...of, series: { ...series, ...(side === undefined ? {} : { points: side.points }), ...drawnAs(series.id, depth.side) } }, depth, sides: side === undefined ? [] : [side] };
        });
        const lines: ReferenceLine[] = [];
        const panels = new Set(made.flatMap(({ of, depth }) => (depth === undefined ? [] : [of.series.panel])));
        for (const panel of panels) {
            const inPanel = made.filter(({ of, depth }) => depth !== undefined && of.series.panel === panel);
            const [bids, asks] = (['bids', 'asks'] as const).map(side => inPanel.filter(({ depth }) => depth?.side === side));
            const [bid, ask] = [bids?.[0], asks?.[0]];
            // Of several books in one panel nothing says which sides face each other, so each is said alone.
            if (bid?.depth === undefined || ask?.depth === undefined || inPanel.length > 2) {
                for (const { of, depth, sides } of inPanel) {
                    this.#noteDepth(of.series.name, sides, depth?.within);
                }
                continue;
            }
            if (bid.depth.within !== ask.depth.within) {
                throw refuse(`${ask.depth.path}.within`, `${ask.depth.path}.within is not what ${bid.depth.path}.within is: both sides of a book are drawn to one distance from the best price, or one looks thinner than it is.`);
            }
            const sides = [...bid.sides, ...ask.sides];
            this.#noteDepth(`${bid.of.series.name} and ${ask.of.series.name}`, sides, bid.depth.within);
            lines.push(...middleOf(sides).map(line => ({ ...line, ...(panel === undefined ? {} : { panel }) })));
        }
        return { placed: made.map(({ of }) => of), lines };
    }

    #noteDepth(name: string, sides: readonly SideDepth[], within: number | undefined): void {
        if (sides.length > 0) {
            this.#remarks.add(depthNote(name, sides, within));
        }
    }

    // What each bar is read against (ADR-0909): a column of the series' own rows, one a row; or another table's or the spec's values, whose places are found later.
    #target(t: JsonValue, path: string, kind: SeriesKind, kindText: string, stack: string | undefined, values: AxisValues, handle: string, table: ChartData, x: string | undefined,
        positions: readonly number[]): { readonly target?: SeriesTarget; readonly against?: TargetElsewhere } {
        if (kind !== 'amount') {
            throw refuse(path, `${path} belongs to an amount, whose bars are read against it; a series of kind "${kindText}" is read against a line of referenceLines.`);
        }
        if (stack !== undefined) {
            throw refuse(path, `${path} is what one bar is read against, and a bar of a stack ends where the others put it: leave stack out.`);
        }
        if (!isJsonObject(t)) {
            throw refuse(path, `${path} is a JSON object: its name, such as "Limit", and where its values are.`);
        }
        for (const one of ['at', 'value']) {
            if (jsonMember(t, one) !== undefined) {
                throw refuse(`${path}.${one}`, `${path}.${one}: one value for every bar is a line of referenceLines; a target has a value at each position.`);
            }
        }
        known(t, path, targetKeys);
        const name = requiredString(t, 'name', path, 'what its values are, such as Limit or Budget');
        const written = jsonMember(t, 'values');
        if (written !== undefined) {
            for (const other of ['column', 'data', 'x']) {
                if (jsonMember(t, other) !== undefined) {
                    throw refuse(`${path}.${other}`, `${path}.${other} is not said beside values: a target is read from a column, or written.`);
                }
            }
            return { against: writtenTarget(written, `${path}.values`, name, values) };
        }
        if (jsonMember(t, 'data') === undefined) {
            if (jsonMember(t, 'x') !== undefined) {
                throw refuse(`${path}.x`, `${path}.x is a column of the table in data, and none is named: a column of the series' own rows stands where they do.`);
            }
            const column = targetColumn(t, path, handle, table);
            const held = columnValues(table, column, `${path}.column`, handle);
            return { target: { name, values: positions.map((at, r) => ({ x: at, value: elementAt(held, r) })) } };
        }
        const other = requiredString(t, 'data', path, 'the Data Handle of the table its values are read from');
        const limits = this.#table(other, `${path}.data`);
        const column = targetColumn(t, path, other, limits);
        const place = optionalColumn(t, 'x', path, other, limits) ?? x;
        if (place === undefined || !limits.columns.includes(place)) {
            throw refuse(`${path}.x`, `${path}.x is missing: "${other}" has no column ${place === undefined ? 'the series names' : `"${place}"`}, so it names the one that says where each value stands, one of ${limits.columns.join(', ')}.`);
        }
        // Where the table says the groups too, its rows name their positions whole (ADR-0755).
        const groups = this.#groupColumns.every(c => limits.columns.includes(c)) ? this.#groupColumns : [];
        const held = new Map<string | number, { readonly place: string | number; readonly said: string; readonly value: ChartValue }>();
        for (const [r, value] of columnValues(limits, column, `${path}.column`, other).entries()) {
            const at = cell(limits, place, r, other);
            const stands = values === 'labels' && typeof at === 'string' ? [...groupNames(limits, groups, r, other), at].join(' / ') : this.#position(at, values, `${path}.x`, other, r);
            if (value === null) {
                continue;
            }
            const said = typeof stands === 'string' ? stands : whereText(at);
            const before = held.get(stands);
            if (before !== undefined && toNumber(before.value) !== toNumber(value)) {
                throw refuse(`${path}.column`, `${path}.column: "${column}" of "${other}" holds ${figure(before.value)} and ${figure(value)} at ${said}, and a bar is read against one value.`);
            }
            held.set(stands, { place: stands, said, value });
        }
        return { against: { name, values: [...held.values()], rows: other } };
    }

    // What each row's value is where it is a forecast (ADR-0812), and `undefined` where it was measured. A value no row
    // holds is a remark and no refusal: a saved chart is drawn again over rows that may hold no forecast any more.
    #expected(f: JsonValue, path: string, kind: SeriesKind, kindText: string, handle: string, table: ChartData): readonly (string | undefined)[] {
        if (kind === 'observation' || kind === 'priceRange' || kind === 'distribution' || kind === 'span') {
            throw refuse(path, `${path} belongs to a series with one value at a position, a level, a rateOverInterval, an amountPerPeriod, an amount or a change; kind "${kindText}" is none of these.`);
        }
        if (!isJsonObject(f)) {
            throw refuse(path, `${path} is a JSON object: the column that says which rows are a forecast, and the values it holds there.`);
        }
        known(f, path, forecastKeys);
        const column = requiredColumn(f, 'column', path, handle, table);
        const valuesElement = jsonMember(f, 'values');
        if (!isJsonArray(valuesElement) || valuesElement.length === 0) {
            throw refuse(`${path}.values`, `${path}.values is missing: it lists the values of "${column}" that mark a row as a forecast, such as ["Forecast"].`);
        }
        const wanted = valuesElement.map((v, i) => {
            if (typeof v !== 'string' && typeof v !== 'boolean') {
                throw refuse(`${path}.values[${String(i)}]`, `${path}.values[${String(i)}] is text, or true or false: a number the column holds is written as text, such as "1".`);
            }
            return typeof v === 'string' ? v : cellText(v);
        });
        const meaning = optionalString(f, 'meaning', path);
        if (meaning !== undefined && meaning.trim() === '') {
            throw refuse(`${path}.meaning`, `${path}.meaning says what the values are, such as "Forecast", "Estimate" or "Budget"; leave it out to say the column's own value.`);
        }
        const held = new Set<string>();
        const expected: (string | undefined)[] = [];
        for (let r = 0; r < table.rowCount; r++) {
            const value = cell(table, column, r, handle);
            const text = columnText(value);
            held.add(text);
            // A column of true and false, or of numbers, marks a row without saying what it is.
            expected.push(!wanted.includes(text) ? undefined : meaning !== undefined ? meaning : typeof value === 'string' && text !== '' ? text : 'Forecast');
        }
        this.#remarkUnheld(column, wanted, held);
        return expected;
    }

    // The values of a column a spec names that no row holds, where there are rows.
    #remarkUnheld(column: string, wanted: readonly string[], held: ReadonlySet<string>): void {
        if (held.size > 0) {
            const shown = [...held].slice(0, mostHeld).map(h => `"${h}"`).join(', ');
            for (const value of wanted.filter(w => !held.has(w))) {
                this.#remarks.add(`No row's "${column}" is "${value}": it holds ${shown}${held.size > mostHeld ? ` and ${String(held.size - mostHeld)} more` : ''}.`);
            }
        }
    }

    // What the ends of a series' Spans are called, and which end each row is where one column holds both values (ADR-0908).
    #ends(s: JsonObject, path: string, name: string, handle: string, table: ChartData): EndsRead {
        const said = jsonMember(s, 'ends');
        const at = `${path}.ends`;
        if (said === undefined || isJsonArray(said)) {
            if (jsonMember(s, 'y') !== undefined) {
                throw refuse(`${path}.y`, `${path}.y is not read where a span's two values are columns, named in from and to; where one column holds both, a row each, ends says which row is which: {"column": …, "values": [the first, the second]}.`);
            }
            const [from, to] = said === undefined ? [] : said;
            if (said !== undefined && (said.length !== 2 || typeof from !== 'string' || typeof to !== 'string')) {
                throw refuse(at, `${at} is what the two ends are called, the first and then the second, such as ["2025", "2026"].`);
            }
            return { ends: typeof from === 'string' && typeof to === 'string' ? { from, to } : undefined, column: '', endOf: undefined };
        }
        if (!isJsonObject(said)) {
            throw refuse(at, `${at} is what the two ends are called, such as ["2025", "2026"], or the column that says which end a row is: {"column": …, "values": [the first, the second]}.`);
        }
        known(said, at, endKeys);
        for (const key of ['from', 'to']) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside a column of ends: y names the column that holds both values, a row each.`);
            }
        }
        const column = requiredColumn(said, 'column', at, handle, table);
        const list = jsonMember(said, 'values');
        const wanted = isJsonArray(list) ? list.flatMap(v => (typeof v === 'string' || typeof v === 'boolean' ? [writtenName(v)] : [])) : [];
        const [from, to] = wanted;
        if (!isJsonArray(list) || list.length !== 2 || from === undefined || to === undefined) {
            throw refuse(`${at}.values`, `${at}.values is the two values of "${column}" that say which end a row is, the first and then the second, such as ["2025", "2026"]; a number the column holds is written as text.`);
        }
        if (from === to) {
            throw refuse(`${at}.values`, `${at}.values names "${from}" twice, and nobody could tell the ends apart.`);
        }
        const texts = Array.from({ length: table.rowCount }, (_, r) => whereText(cell(table, column, r, handle)));
        this.#remarkUnheld(column, [from, to], new Set(texts));
        const others = texts.filter(t => t !== from && t !== to).length;
        if (others > 0) {
            this.#remarks.add(`${name}: ${grouped(others)} of ${grouped(texts.length)} rows of "${handle}" ${others === 1 ? 'has' : 'have'} another "${column}" than ${from} and ${to}, and ${others === 1 ? 'is' : 'are'} not drawn.`);
        }
        return { ends: { from, to }, column, endOf: texts.map(t => (t === from ? 'from' : t === to ? 'to' : null)) };
    }

    // The Spans of rows that each hold one end (ADR-0908), one for each position and value of the split, and the split's values with the Spans that are theirs.
    #pairs(s: JsonObject, path: string, handle: string, table: ChartData, positions: readonly number[], { ends, column, endOf }: EndsRead & { readonly endOf: readonly ('from' | 'to' | null)[] },
        split: readonly SplitValue[] | undefined, splitColumn: string | undefined, values: AxisValues): { readonly spans: readonly ChartSpan[]; readonly split: readonly SplitValue[] | undefined } {
        const y = requiredColumn(s, 'y', path, handle, table);
        const read = (r: number | undefined): ChartValue | null => (r === undefined ? null : valueOf(cell(table, y, r, handle), `${path}.y`, handle, r));
        const spans: ChartSpan[] = [];
        const parts = (split === undefined ? [{ value: undefined, rows: positions.map((_, r) => r) }] : split).map(({ value, rows }) => {
            const held = new Map<number, { from?: number; to?: number }>();
            for (const r of rows) {
                const end = elementAt(endOf, r);
                if (end === null) {
                    continue;
                }
                const x = elementAt(positions, r);
                const pair = held.get(x);
                const before = pair?.[end];
                if (before !== undefined) {
                    const at = values === 'labels' ? this.#labels.nameOf(x) : writePlaced(x, values);
                    throw refuse(`${path}.x`, `${path}.x: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" both stand at ${at}${value === undefined ? '' : ` with ${String(splitColumn)} "${value}"`
                    } and hold ${column} "${String(ends?.[end])}", and a span has one value at each end: ${value === undefined ? `name the column that tells such rows apart ${this.#apart(values)}` : 'split by a column that tells them apart'}, or aggregate them first.`);
                }
                if (pair === undefined) {
                    held.set(x, { [end]: r });
                } else {
                    pair[end] = r;
                }
            }
            const first = spans.length;
            spans.push(...[...held].map(([x, { from, to }]) => ({ x, from: read(from), to: read(to) })));
            return { value, rows: Array.from({ length: held.size }, (_, i) => first + i) };
        });
        return { spans, split: split === undefined ? undefined : parts.map(({ value, rows }) => ({ value: String(value), rows })) };
    }

    // Where the column that tells two rows of one position apart is named: two rows of one label may be two series' or two positions', the Other of two regions (ADR-0755).
    #apart(values: AxisValues): string {
        return values === 'labels' && this.#groupColumns.length === 0 ? 'in split, or in axis.groups where they are two positions' : 'in split';
    }

    // A line holds one value a position (ADR-0811): two rows at one are refused in the data's words, naming `split`,
    // since a long table read without it is the usual cause.
    #onePosition(positions: readonly number[], split: readonly SplitValue[] | undefined, column: string | undefined, values: AxisValues, kind: string,
        path: string, handle: string, splittable: boolean, placed: boolean): void {
        const holds = kind === 'span' ? 'a series has one span a position' : `${/^[aeiou]/u.test(kind) ? 'an' : 'a'} ${kind} holds one value a position`;
        // Stages stand in no groups (ADR-0952).
        const apart = kind === 'stage' ? 'in split' : this.#apart(values);
        for (const { value, rows } of split ?? [{ value: undefined, rows: positions.map((_, r) => r) }]) {
            const seen = new Map<number, number>();
            for (const r of rows) {
                const x = elementAt(positions, r);
                const before = seen.get(x);
                if (before !== undefined && !placed) {
                    throw refuse(`${path}.x`, `${path}.x is left out, so its rows are the slices of one circle, and rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" are both ${
                        value === undefined ? 'one slice\'s' : `the slice of ${String(column)} "${value}"`}: name the column whose values are circles of their own in x, or aggregate them first.`);
                }
                if (before !== undefined) {
                    const at = values === 'labels' ? this.#labels.nameOf(x) : writePlaced(x, values);
                    const both = `${path}.x: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" both stand at ${at}`;
                    throw refuse(`${path}.x`, value === undefined
                        ? `${both}, and ${holds}: ${splittable ? `name the column that tells such rows apart ${apart}, or ` : ''}aggregate them first.`
                        : `${both} with ${String(column)} "${value}", and ${holds}: split by a column that tells them apart, or aggregate them first.`);
                }
                seen.set(x, r);
            }
        }
    }

    // A chart of tasks (ADR-0962): a row of its table is one, in the row of its name, and runs from one moment to another.
    #taskChart(root: JsonObject, axisElement: JsonObject, values: AxisValues, list: readonly JsonValue[], title: string): ChartSpecReading {
        const beside = list.findIndex(own => !saysTask(own));
        if (beside >= 0) {
            throw refuse(`series[${String(beside)}].kind`, `series[${String(beside)}].kind is not "task": the rows of a chart of tasks are theirs, and what has values is a chart of its own beside it.`);
        }
        if (values === 'labels') {
            throw refuse('axis.values', 'axis.values is "dates" or "numbers" where a series is of tasks: they run along the axis, and their names, in task, stand beside their rows.');
        }
        for (const key of rootKeys.filter(k => !taskRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
            throw refuse(key, `${key} is not said of a chart of tasks, which has rows and no values${key === 'referenceLines' ? ': a moment, such as today or a deadline, is an event mark' : ''}.`);
        }
        for (const key of axisKeys.filter(k => !taskAxisKeys.includes(k) && jsonMember(axisElement, k) !== undefined)) {
            throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of tasks, which run across a proportional axis, each as long as it takes: axis takes ${taskAxisKeys.join(', ')}.`);
        }
        if (this.#opened.length > 0) {
            throw notOpened(this.#opened, 0);
        }
        const { periods, shows } = periodsOfAxis(axisElement, values);
        const asked = list.map((s, i) => this.#tasksAsked(s, `series[${String(i)}]`, values));
        const [waits, also] = asked.flatMap(({ read, waits: own }) => (own === undefined ? [] : [{ ...own, id: read.series.id }]));
        if (also !== undefined && waits !== undefined) {
            throw refuse(also.path, `${also.path} is said beside ${waits.path}: what waits for what is said of one series of a chart, such as what was planned or what became of it.`);
        }
        const read = asked.map(own => own.read);
        const placed = placedSeries(read);
        const notes = notesOf(root);
        const [axisTitle, formatCode] = [optionalString(axisElement, 'title', 'axis'), optionalString(axisElement, 'format', 'axis')];
        const uncoded: ChartAxisOptions = { values, title: axisTitle === undefined ? '' : axisTitle, periods };
        const axis: ChartAxisOptions = { ...uncoded, ...(formatCode === undefined ? {} : { formatCode }) };
        defined('axis.format', () => { checkAxisCode(axis, clockOfSeries(placed.map(p => ({ points: [], ...p.series })))); });
        const first = new Map<string, string>();
        for (const { series: own, path } of placed) {
            const duplicate = first.get(own.id);
            if (duplicate !== undefined) {
                throw refuse(`${path}.id`, `${path}.id "${own.id}" is ${duplicate}'s too: each series needs an identity of its own.`);
            }
            first.set(own.id, path);
            defined(path, () => new ChartDefinition({ axis: uncoded, series: [own] }));
        }
        const series = placed.map(p => p.series);
        const chart = defined('', () => new ChartDefinition({ axis, series }));
        // The keys of one series are links' own, whatever another series of the same rows calls its tasks.
        const tasks = waits === undefined ? {} : { tasks: { links: waits.links, ...(read.length === 1 ? {} : { among: placed.filter(p => p.own.series.id === waits.id).map(p => p.series.id) }) } };
        const eventsElement = jsonMember(root, 'eventMarks');
        const eventMarks = eventsElement === undefined ? [] : this.#eventMarks(eventsElement, values, read, chart);
        const remarks = [...this.#remarks];
        return new ChartSpecReading({
            title,
            definition: defined(waits === undefined ? '' : waits.path, () => new ChartDefinition({ axis, series, notes: [...notes, ...remarks], eventMarks, ...tasks })),
            remarks,
            rowsAt: this.#rowsUnder(placed, undefined, values),
            ...(shows === undefined ? {} : { shows }),
        });
    }

    // The tasks of a series, a row each, and what they wait for.
    #tasksAsked(s: JsonValue, path: string, values: AxisValues): TasksRead {
        if (!isJsonObject(s)) {
            throw refuse(path, `${path} is a JSON object.`);
        }
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !taskSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, `${path}.${key} is not a task's${key === 'x' || key === 'y' ? ', which begins at the position in from, ends at the one in to, and stands in the row of the name in task' : ''}: it says ${taskSeriesKeys.slice(4).join(', ')}.`);
        }
        const id = requiredString(s, 'id', path, 'a series\' identity, unique in the chart');
        const name = requiredString(s, 'name', path, 'what its tasks are, such as Plan, said in the legend and the tooltip');
        const handle = requiredString(s, 'data', path, 'the Data Handle of the table its values are read from');
        const table = this.#table(handle, `${path}.data`);
        const [task, from] = [requiredColumn(s, 'task', path, handle, table), requiredColumn(s, 'from', path, handle, table)];
        const isMoments = jsonMember(s, 'milestone') === true;
        if (isMoments && jsonMember(s, 'to') !== undefined) {
            throw refuse(`${path}.to`, `${path}.to is not said beside milestone true: each row is then a moment, the one in from.`);
        }
        if (!isMoments && jsonMember(s, 'to') === undefined) {
            throw refuse(`${path}.to`, `${path}.to is missing: the column of where each task ends, its last day where the axis counts days, and blank for one that has no end yet; where every row is a moment, write "milestone": true.`);
        }
        const [to, milestone, group, label] = [optionalColumn(s, 'to', path, handle, table), isMoments ? undefined : optionalColumn(s, 'milestone', path, handle, table), optionalColumn(s, 'group', path, handle, table), optionalColumn(s, 'label', path, handle, table)];
        const [key, split] = [optionalColumn(s, 'key', path, handle, table), optionalColumn(s, 'split', path, handle, table)];
        const colourAs = optionalString(s, 'colourAs', path);
        const done = doneOfRows(s, path, handle, table);
        const said = (column: string | undefined, r: number): string | undefined => {
            const value = column === undefined ? null : cell(table, column, r, handle);
            const text = value === null ? '' : whereText(value);
            return text.trim() === '' ? undefined : text;
        };
        const tasks = rowsIn(table).map((r): ChartTask => {
            const own = rowName(cell(table, task, r, handle), `${path}.task`, handle, r, 'names of tasks');
            if (own.trim() === '') {
                throw refuse(`${path}.task`, `${path}.task: row ${String(r + 1)} of "${handle}" has no name, and nothing else says which row it stands in.`);
            }
            const begins = cell(table, from, r, handle);
            if (begins === null) {
                throw refuse(`${path}.from`, `${path}.from: row ${String(r + 1)} of "${handle}", "${own}", has no beginning, and stands nowhere: leave out the rows of what is not planned yet.`);
            }
            const ends = to === undefined ? null : cell(table, to, r, handle);
            const [heading, text] = [said(group, r), said(label, r)];
            return {
                name: own, from: this.#position(begins, values, `${path}.from`, handle, r), to: ends === null ? null : this.#position(ends, values, `${path}.to`, handle, r),
                ...(isMoments || (milestone !== undefined && saysYes(cell(table, milestone, r, handle), `${path}.milestone`, handle, r)) ? { milestone: true } : {}),
                ...(done === undefined ? {} : { done: elementAt(done, r) }), ...(text === undefined ? {} : { label: text }), ...(heading === undefined ? {} : { group: heading }),
                ...(key === undefined ? {} : { row: keyOf(cell(table, key, r, handle), `${path}.key`, handle, r) }),
            };
        });
        return {
            read: {
                series: { id, name, kind: 'task', tasks }, split: split === undefined ? undefined : splitValues(table, split, `${path}.split`, handle, () => true),
                line: undefined, marker: undefined, colourAs, handle, positions: tasks.map((_, i) => i),
                sum: undefined, expected: undefined, counted: undefined, spread: undefined, cumulative: undefined, indicators: [], form: undefined, depth: undefined, noRow: undefined, against: undefined,
                origin: { x: undefined, stack: undefined, endOf: undefined, table, split, key, summed: undefined },
            },
            waits: this.#waitsAsked(s, path, name, handle, table, { task, key }, tasks),
        };
    }

    // What the tasks of a series wait for: a column of their own rows with the keys of the ones each waits for, or a table of links. A task is known by its key, or by its name where it has none.
    #waitsAsked(s: JsonObject, path: string, name: string, handle: string, table: ChartData, by: { readonly task: string; readonly key: string | undefined }, tasks: readonly ChartTask[]): TasksRead['waits'] {
        const [after, own] = [jsonMember(s, 'after'), jsonMember(s, 'links')];
        if (after === undefined && own === undefined) {
            return undefined;
        }
        if (after !== undefined && own !== undefined) {
            throw refuse(`${path}.links`, `${path}.links is not said beside after: what a task waits for is in a column of its own row, in after, or in a table of links.`);
        }
        const keyed = by.key === undefined ? by.task : by.key;
        const keys = tasks.map(t => (typeof t.row === 'string' ? t.row : t.name));
        const places = new Map<string, number>();
        for (const [r, called] of keys.entries()) {
            const before = places.get(called);
            if (before !== undefined) {
                throw by.key === undefined
                    ? refuse(`${path}.task`, `${path}.task: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" are both "${called}", so a link could not say which it means: name the column that tells them apart in key.`)
                    : refuse(`${path}.key`, `${path}.key: rows ${String(before + 1)} and ${String(r + 1)} of "${handle}" both have "${called}", so a link could not say which it means.`);
            }
            places.set(called, r);
        }
        const isKnown = (key: string, at: string, of: string, r: number): string => {
            if (!places.has(key)) {
                throw refuse(at, `${at}: row ${String(r + 1)} of "${of}" says "${key}", and no row of "${handle}" has that in "${keyed}".`);
            }
            return key;
        };
        const keyIn = (of: ChartData, column: string, at: string, called: string, r: number): string => {
            const value = cell(of, column, r, called);
            return value === null || cellText(value).trim() === '' ? '' : by.key === undefined ? rowName(value, at, called, r, 'names of tasks') : keyOf(value, at, called, r);
        };
        const at = own === undefined ? `${path}.after` : `${path}.links`;
        const read = own === undefined ? this.#linksInRows(s, path, handle, table, keys, { places, isKnown, keyIn }) : this.#linksOfTable(own, at, { isKnown, keyIn });
        const links = new Map(read.map(link => [JSON.stringify([link.from, link.to]), link] as const));
        if (links.size < read.length) {
            this.#remarks.add(`${name}: ${grouped(read.length)} links are ${grouped(links.size)}, one for every two tasks.`);
        }
        return { path: at, links: [...links.values()] };
    }

    // The links in the rows of the tasks themselves: a cell holds the key of the one waited for, or those of several, parted by commas or semicolons as project tools write them.
    #linksInRows(s: JsonObject, path: string, handle: string, table: ChartData, keys: readonly string[], { places, isKnown, keyIn }: LinkKeys & { readonly places: ReadonlyMap<string, number> }): readonly TaskLink[] {
        const column = requiredColumn(s, 'after', path, handle, table);
        const at = `${path}.after`;
        return rowsIn(table).flatMap(r => {
            const text = keyIn(table, column, at, handle, r);
            const to = elementAt(keys, r);
            const waited = text === '' ? [] : places.has(text) ? [text] : text.split(/[,;]/u).map(part => part.trim()).filter(part => part !== '');
            return waited.map((key): TaskLink => {
                if (key === to) {
                    throw refuse(at, `${at}: row ${String(r + 1)} of "${handle}" says that "${to}" waits for itself.`);
                }
                return { from: isKnown(key, at, handle, r), to };
            });
        });
    }

    // The links of a table of their own, a row each: the task waited for, and the one that waits.
    #linksOfTable(own: JsonValue, at: string, { isKnown, keyIn }: LinkKeys): readonly TaskLink[] {
        if (!isJsonObject(own)) {
            throw refuse(at, `${at} is a JSON object, such as {"data": "links", "from": "task", "to": "waiting"}.`);
        }
        known(own, at, edgeKeys);
        const handle = requiredString(own, 'data', at, 'the Data Handle of the links\' table');
        const table = this.#table(handle, `${at}.data`);
        const [from, to] = [requiredColumn(own, 'from', at, handle, table), requiredColumn(own, 'to', at, handle, table)];
        return rowsIn(table).map((r): TaskLink => {
            const [a, b] = [keyIn(table, from, `${at}.from`, handle, r), keyIn(table, to, `${at}.to`, handle, r)];
            if (a === '' || b === '') {
                const key = a === '' ? 'from' : 'to';
                throw refuse(`${at}.${key}`, `${at}.${key}: row ${String(r + 1)} of "${handle}" is blank, and a link is of two tasks: the one waited for, and the one that waits.`);
            }
            if (a === b) {
                throw refuse(`${at}.to`, `${at}.to: row ${String(r + 1)} of "${handle}" says that "${a}" waits for itself.`);
            }
            return { from: isKnown(a, `${at}.from`, handle, r), to: isKnown(b, `${at}.to`, handle, r) };
        });
    }

    #table(handle: string, path: string): ChartData {
        const table = this.#tables(handle);
        if (table === undefined) {
            throw refuse(path, `${path} "${handle}" is not known: name a Data Handle a capability returned.`);
        }
        return table;
    }

    #position(value: unknown, values: AxisValues, path: string, handle: string, row: number): number {
        const date = values === 'dates' ? temporalDate(value) : undefined;
        if (date !== undefined) {
            if (finerThanMillisecond(date.ticks)) {
                this.#remarks.add(`Times of "${handle}" finer than a millisecond stand at their millisecond.`);
            }
            return positionOfTicks(date.ticks);
        }
        const n = values === 'numbers' ? valueOf(value, path, handle, row) : null;
        if (n !== null) {
            return toNumber(n);
        }
        if (value === null) {
            throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" has no position; a point needs one across.`);
        }
        const expected = values === 'dates' ? 'a date' : values === 'numbers' ? 'a number' : 'a label';
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds "${cellText(value)}", but the axis is ${values} and needs ${expected}.`);
    }
}

// What an amount that is a count does not say beside its x (ADR-0903).
const countRefuses: readonly (readonly [key: string, why: string])[] = [
    ['y', 'is left out where axis.bins divides x: the amount is how many of its rows each bin holds'],
    ['label', 'names one row, and a bar over a bin stands for every row in it'],
    ['key', 'names one row, and a bar over a bin stands for every row in it'],
    ['noRow', 'is left out where axis.bins divides x: a bin that holds no row is 0 as it is'],
    ['target', 'is one value a position, and a bar over a bin is how many rows it holds'],
    ['forecast', 'marks single rows, and a bar over a bin stands for every row in it: name the column in split, and each of its values is counted apart'],
];

// What a side of an order book does not say beside its price and its quantity (ADR-0944).
const depthRefuses: readonly (readonly [key: string, why: string])[] = [
    ['stack', 'is left out beside depth: each side is an area of its own, added up from its best price'],
    ['share', 'is left out beside depth: each side is an area of its own, added up from its best price'],
    ['split', 'is left out beside depth: write a series for each side, and name its rows in depth.where'],
    ['held', 'is left out beside depth, which says it: what is bid or offered up to a price holds until the next one'],
    ['label', 'names one row, and a point of the depth stands for every row at its price or a better one'],
    ['key', 'names one row, and a point of the depth stands for every row at its price or a better one'],
    ['colour', 'is read a row at a time, and a point of the depth stands for every row at its price or a better one'],
    ['size', 'is read a row at a time, and a point of the depth stands for every row at its price or a better one'],
    ['tooltip', 'is read a row at a time, and a point of the depth stands for every row at its price or a better one'],
    ['interval', 'is read a row at a time, and a point of the depth stands for every row at its price or a better one'],
    ['forecast', 'marks single rows, and a point of the depth stands for every row at its price or a better one'],
    ['indicators', 'are computed along a price over time, and the depth is of one moment'],
    ['form', 'is of a price over time, and the depth is of one moment'],
    ['noRow', 'is left out beside depth: a price with no row has nothing bid or offered at it'],
];

// What a series whose rows are the values of its boxes does not say beside its x and y (ADR-0907).
const boxRefuses: readonly (readonly [key: string, why: string])[] = [
    ['label', 'names one row, and a box stands for every row at its position'],
    ['key', 'names one row, and a box stands for every row at its position'],
    ['colour', 'is read a row at a time, and a box stands for every row at its position: name the column in split, and each of its values has boxes of its own'],
    ['size', 'is read a row at a time, and a box stands for every row at its position'],
    ['tooltip', 'is read a row at a time, and a box stands for every row at its position: its tooltip gives its five figures'],
    ['pointLabels', 'writes one value beside a point, and a box has five'],
];

// What only a distribution says, and whose it is.
const boxesOwn = [
    ['whiskers', 'whose boxes have them'], ['outline', 'whose boxes may have one about them'], ['dots', 'whose boxes may show their values so'],
] as const;

const widthsChoices: ReadonlyMap<string, OutlineWidths> = new Map([['each', 'each'], ['shared', 'shared']]);

// What is drawn about a distribution's boxes, as the spec asks for it (ADR-0947): the outline of how densely the values lie, and the values.
function shapesOf(s: JsonObject, path: string): DistributionRule {
    const dots = optionalBool(s, 'dots', path) === true;
    const said = jsonMember(s, 'outline');
    const at = `${path}.outline`;
    if (said === undefined || said === null || said === false) {
        return { dots };
    }
    if (said === true) {
        return { dots, outline: true };
    }
    if (!isJsonObject(said)) {
        throw refuse(at, `${at} is true, or a JSON object that says how it is estimated, such as {"bandwidth": 500}.`);
    }
    known(said, at, ['bandwidth', 'widths']);
    const asked = jsonMember(said, 'bandwidth');
    const bandwidth = asked instanceof JsonNumber ? asked.double : undefined;
    if (asked !== undefined && (bandwidth === undefined || !(Number.isFinite(bandwidth) && bandwidth > 0))) {
        throw refuse(`${at}.bandwidth`, `${at}.bandwidth is a number above zero, in the values' units: how far a value counts to either side of itself. Left out, each box has its own, by Silverman's rule.`);
    }
    return {
        dots, outline: {
            ...(bandwidth === undefined ? {} : { bandwidth }),
            ...(jsonMember(said, 'widths') === undefined ? {} : { widths: choice(said, 'widths', at, widthsChoices, 'what the outlines\' widths compare') }),
        },
    };
}

// What the whiskers of a distribution's boxes reach, as the spec asks for them (ADR-0907).
function whiskersOf(s: JsonObject, path: string): DistributionRule {
    const said = jsonMember(s, 'whiskers');
    if (said === undefined) {
        return {};
    }
    if (said === 'extremes') {
        return { whiskers: 'extremes' };
    }
    const at = `${path}.whiskers`;
    const [lower, upper] = isJsonArray(said) && said.length === 2 ? said.map(v => (v instanceof JsonNumber ? v.double : Number.NaN)) : [];
    if (lower === undefined || upper === undefined || !(lower >= 0 && lower <= 25 && upper >= 75 && upper <= 100)) {
        throw refuse(at, `${at} is "extremes", or two percentiles, the one from 0 to 25 and the other from 75 to 100, such as [5, 95]; left out, they reach the last value within 1.5 times the box's length.`);
    }
    return { percentiles: [lower, upper] };
}

// What a series of Spans does not say beside its x and its two values (ADR-0908).
const spanRefuses: readonly (readonly [key: string, why: string])[] = [
    ['label', 'names a point, and a span is named by where it stands'],
    ['key', 'says which row a point is, and a span may be of two'],
    ['colour', 'is read a value at a time, and a span has two: name the column in split, and each of its values has spans of its own'],
    ['size', 'sizes a point, and a span has two ends'],
    ['tooltip', 'is read a point at a time, and a span may be of two rows: its tooltip gives both values'],
    ['pointLabels', 'writes one value beside a point, and a span has two'],
];

// What the ends of a series' Spans are called, the column that says which end a row is, and which each is, where one column holds both values (ADR-0908).
interface EndsRead {
    readonly ends: SpanEnds | undefined;
    readonly column: string;
    // `null` for a row that is neither; `undefined` where the two values are two columns of a row.
    readonly endOf: readonly ('from' | 'to' | null)[] | undefined;
}

// The Spans of rows that hold both their values.
function wideSpans(s: JsonObject, path: string, handle: string, table: ChartData, positions: readonly number[]): readonly ChartSpan[] {
    const [from, to] = (['from', 'to'] as const).map(key => {
        const column = optionalColumn(s, key, path, handle, table);
        if (column === undefined) {
            throw missing(path, key, 'a span lies between the values of two columns, from and to, or of one, y, whose rows ends tells apart: {"column": …, "values": [the first, the second]}');
        }
        return (r: number): ChartValue | null => valueOf(cell(table, column, r, handle), `${path}.${key}`, handle, r);
    });
    if (from === undefined || to === undefined) {
        throw new Error('Internal: a span has two ends.');
    }
    return positions.map((x, r) => ({ x, from: from(r), to: to(r) }));
}

// The series as boxes of some of its rows, each of all their values at one position (ADR-0907).
function boxed(series: ChartSeriesOptions, { positions, spread }: SeriesRead, rows: readonly number[]): ChartSeriesOptions {
    if (spread === undefined) {
        return series;
    }
    const held = new Map<number, (ChartValue | null)[]>();
    for (const r of rows) {
        const x = elementAt(positions, r);
        const value = itemAt(spread.values, r);
        const values = held.get(x);
        if (values === undefined) {
            held.set(x, [value]);
        } else {
            values.push(value);
        }
    }
    return { ...series, distribution: distributionOf([...held].toSorted(([a], [b]) => a - b).map(([x, values]) => ({ x, values })), spread.rule) };
}

// The bins an axis of numbers is divided into, as the spec asks for them (ADR-0903).
function binsOfAxis(axis: JsonObject, values: AxisValues, scale: AxisScale | undefined, series: readonly JsonValue[]): BinRule | undefined {
    if (jsonMember(axis, 'bins') === undefined) {
        return undefined;
    }
    const at = 'axis.bins';
    const e = objectMember(axis, 'bins', 'axis');
    known(e, at, binKeys);
    if (values !== 'numbers') {
        throw refuse(at, `${at} divides an axis of numbers, and axis.values is "${values}".`);
    }
    if (scale !== undefined && scale !== 'proportional') {
        throw refuse('axis.scale', `axis.scale "${scale}" is not said beside bins: each is one width of the axis' own units.`);
    }
    const [width, count] = [jsonMember(e, 'width'), jsonMember(e, 'count')];
    if (width !== undefined && count !== undefined) {
        throw refuse(`${at}.count`, `${at}.count is not said beside width, which says how many bins there are.`);
    }
    if (width !== undefined && !(width instanceof JsonNumber && Number.isFinite(width.double) && width.double > 0)) {
        throw refuse(`${at}.width`, `${at}.width is a number above zero: how wide each bin is, in the units of x.`);
    }
    const bins = count instanceof JsonNumber ? count.int32 : undefined;
    if (count !== undefined && (bins === undefined || bins < 1 || bins > mostBins)) {
        throw refuse(`${at}.count`, `${at}.count is a whole number from 1 to ${grouped(mostBins)}: about how many bins there are to be.`);
    }
    if (!series.some(s => isJsonObject(s) && jsonMember(s, 'kind') === 'amount')) {
        throw refuse(at, `${at} counts the rows of an amount in each bin, and the chart has none: a histogram is a series of kind amount that names data and x, and no y.`);
    }
    return width instanceof JsonNumber ? { width: width.double } : bins === undefined ? {} : { count: bins };
}

// The order an axis of labels asks its names to stand in, checked against what the series are before their rows are read (ADR-0904).
function orderOfAxis(axis: JsonObject, values: AxisValues, series: readonly JsonValue[]): AxisOrder | undefined {
    if (jsonMember(axis, 'order') === undefined) {
        return undefined;
    }
    const at = 'axis.order';
    const e = objectMember(axis, 'order', 'axis');
    known(e, at, orderKeys);
    if (values !== 'labels') {
        throw refuse(at, `${at} arranges the names of an axis of labels, and axis.values is "${values}", which have an order of their own.`);
    }
    if (jsonMember(axis, 'groups') !== undefined) {
        throw refuse(at, `${at} is not said beside groups: a name stands in its group, wherever its value would put it.`);
    }
    const by = optionalString(e, 'by', at);
    const first = jsonMember(e, 'first') === undefined ? 'largest' : choice(e, 'first', at, firstChoices, 'which value stands first');
    const most = jsonMember(e, 'most');
    const kept = most instanceof JsonNumber ? most.int32 : undefined;
    if (most !== undefined && (kept === undefined || kept < 1)) {
        throw refuse(`${at}.most`, `${at}.most is a whole number from 1 up: how many names are kept, from the first.`);
    }
    for (const [i, s] of series.entries()) {
        if (isJsonObject(s) && jsonMember(s, 'indicators') !== undefined) {
            throw refuse(at, `${at} is not said beside indicators: series[${String(i)}] has them computed along the axis, whose order would then be its values'.`);
        }
        const kind = isJsonObject(s) ? jsonMember(s, 'kind') : undefined;
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level' && kind !== 'span') {
            throw refuse(at, kind === 'change' ? `${at} is not said beside a change: series[${String(i)}] is a walk, whose steps stand in the order they add up in.`
                : `${at} arranges the names of amounts, levels and spans, which have one value at each to go by, and series[${String(i)}] is of kind "${kind}".`);
        }
    }
    return { by, first, most: kept };
}

// The series whose values an axis' order is by, which has one at each name (ADR-0904).
function orderedBy(read: readonly SeriesRead[], id: string | undefined): SeriesRead {
    const at = 'axis.order.by';
    const ids = read.map(r => r.series.id).join(', ');
    if (id === undefined && read.length > 1) {
        throw refuse(at, `${at} is missing: it names the id of the series whose value the names stand in the order of, one of ${ids}.`);
    }
    const by = id === undefined ? elementAt(read, 0) : read.find(r => r.series.id === id);
    if (by === undefined) {
        throw refuse(at, `${at} "${String(id)}" is no series of this chart: it names the id of one of ${ids}.`);
    }
    if (by.split !== undefined && by.series.stack === undefined) {
        throw refuse(at, `${at}: "${by.series.id}" is split side by side and has no one value at a name: name a stack its values add up in, or order by another series.`);
    }
    return by;
}

// What `by` comes to at each of `count` names, `null` where it has no value there, or lacks a part of its stack, which then has no total (ADR-0750). A Span
// goes by its second value (ADR-0908).
function valuesAlong({ series, split, positions }: SeriesRead, count: number): readonly (ChartValue | null)[] {
    const parts = Array.from({ length: count }, (): (ChartValue | null)[] => []);
    const { points, spans } = series;
    const own = spans === undefined ? points?.map(p => p.y) : spans.map(b => b.to);
    if (own === undefined) {
        throw new Error(`Internal: "${series.id}" is ordered by and has no points.`);
    }
    for (const [r, y] of own.entries()) {
        elementAt(parts, elementAt(positions, r)).push(y);
    }
    const all = split === undefined ? 1 : split.length;
    return parts.map(ys => {
        const held = ys.filter(y => y !== null);
        return ys.length < all || held.length < ys.length ? null : exactSum(held);
    });
}

// A series and its split with their rows along the axis, for a line joins its neighbours there.
function along(series: ChartSeriesOptions, split: readonly SplitValue[] | undefined, positions: readonly number[]): Pick<SeriesRead, 'series' | 'split'> {
    const sorted = (rows: readonly number[]): readonly number[] => rows.toSorted((a, b) => elementAt(positions, a) - elementAt(positions, b));
    return split === undefined ? { series: rowsOf(series, sorted(positions.map((_, r) => r))), split }
        : { series, split: split.map(({ value, rows }) => ({ value, rows: sorted(rows) })) };
}

// The points of a stack's parts, and at a position that lacks one a point with no value: the stack has no total there (ADR-0750).
function partsOf(parts: readonly (readonly ChartPoint[])[]): readonly ChartPoint[] {
    const stood = parts.map(points => new Set(points.map(p => p.x)));
    const all = new Set(stood.flatMap(xs => [...xs]));
    return [...parts.flat(), ...stood.flatMap(xs => [...all].filter(x => !xs.has(x)).map(x => ({ x, y: null })))];
}

// What having no row may be said to mean something of (ADR-0905).
function checkNoRow(path: string, kind: SeriesKind, kindText: string, apart: boolean, interval: boolean): void {
    if (kind !== 'amount' && kind !== 'level') {
        throw refuse(path, `${path} belongs to an amount or a level, of which there may be none: a value of kind "${kindText}" with no row is not known, and not 0.`);
    }
    if (!apart) {
        throw refuse(path, `${path} is said of a part, which has no row where another has one: name the column that tells the parts apart in split, or the stack the series is part of.`);
    }
    if (interval) {
        throw refuse(path, `${path} is not said beside interval: no bounds stand around a value that has no row.`);
    }
}

// The column a target is read from (ADR-0909), of the series' own rows or of the table its `data` names.
function targetColumn(t: JsonObject, path: string, handle: string, table: ChartData): string {
    const column = optionalColumn(t, 'column', path, handle, table);
    if (column === undefined) {
        throw missing(path, 'column', 'the column its values are read from, of the series\' own rows or of the table in data; where the user said them, values holds them');
    }
    return column;
}

// The values of a target the spec writes, each at a position it names (ADR-0909).
function writtenTarget(list: JsonValue, path: string, name: string, values: AxisValues): TargetElsewhere {
    if (!isJsonArray(list) || list.length === 0) {
        throw refuse(path, `${path} is a list of values, each with the position it stands at: [{"at": "Rates", "value": 5}].`);
    }
    const said = new Set<string | number>();
    return {
        name, rows: undefined,
        values: list.map((v, i) => {
            const at = `${path}[${String(i)}]`;
            if (!isJsonObject(v)) {
                throw refuse(at, `${at} is a JSON object: {"at": "Rates", "value": 5}.`);
            }
            known(v, at, targetValueKeys);
            const e = jsonMember(v, 'at');
            const place = values === 'labels' && typeof e === 'string' ? e : writtenPlace(e, `${at}.at`, values);
            if (said.has(place)) {
                throw refuse(`${at}.at`, `${at}.at is a position said before, and a bar is read against one value.`);
            }
            said.add(place);
            const value = jsonMember(v, 'value');
            if (!(value instanceof JsonNumber) || !Number.isFinite(value.double)) {
                throw refuse(`${at}.value`, `${at}.value is the number the bar is read against.`);
            }
            return { place, said: typeof e === 'string' ? e : roundTrip(Number(place)), value: value.double };
        }),
    };
}

// A place the spec writes: a day or a moment of one, or a number. `or` is what else may be said there.
function writtenPlace(e: JsonValue | undefined, path: string, values: AxisValues, or = ''): number {
    if (values === 'labels') {
        throw refuse(path, `${path} is a category's name${or}.`);
    }
    if (values === 'dates') {
        const moment = typeof e === 'string' ? readMoment(e) : undefined;
        if (moment === undefined) {
            throw refuse(path, typeof e === 'string' && /T.*(?:Z|[+-]\d{2}:?\d{2})$/u.test(e)
                ? `${path} "${e}" names a zone, and a chart's positions have none: write the time as the data's own clock says it, such as "2026-07-01 09:30".`
                : `${path} is a date, such as "2026-07-01" or "2026-07-01 09:30"${or}.`);
        }
        return moment.position;
    }
    if (!(e instanceof JsonNumber) || !Number.isFinite(e.double)) {
        throw refuse(path, `${path} is a number${or}.`);
    }
    return e.double;
}

// What the line of the shares reached is said of (ADR-0904).
function checkCumulative(name: string, path: string, kind: SeriesKind, kindText: string, share: boolean): void {
    if (kind !== 'amount') {
        throw refuse(path, `${path} is the share of the whole an amount reaches, position after position, and kind "${kindText}" adds up to none.`);
    }
    if (name.trim() === '') {
        throw refuse(path, `${path} is empty: it names the line that says how much of the whole is reached, such as "Cumulative share".`);
    }
    if (share) {
        throw refuse(path, `${path} is not said beside share, which draws every position as a whole of its own.`);
    }
}

// The indicators a series asks for, each kind with the numbers it reads (ADR-0940).
function indicatorsAsked(s: JsonObject, path: string): readonly IndicatorAsked[] {
    const list = jsonMember(s, 'indicators');
    if (list === undefined) {
        return [];
    }
    const at = `${path}.indicators`;
    if (!isJsonArray(list) || list.length === 0) {
        throw refuse(at, `${at} is a list of what is computed along the series, each with its kind, such as {"kind": "simpleAverage", "periods": 20}.`);
    }
    return list.map((e, i): IndicatorAsked => {
        const own = `${at}[${String(i)}]`;
        if (!isJsonObject(e)) {
            throw refuse(own, `${own} is a JSON object: what is computed, its kind, and over how many rows.`);
        }
        known(e, own, indicatorKeys);
        const kind = choice(e, 'kind', own, indicatorKinds, 'what is computed along the series');
        const numbersRead = numbersOf(kind);
        const reads = [...Object.keys(numbersRead), ...(kind === 'volumeWeightedPrice' ? ['restarts'] : [])];
        const numbers = jsonMemberNames(e).filter(key => key !== 'kind').map((key): readonly [string, number | string] => {
            if (!reads.includes(key)) {
                throw refuse(`${own}.${key}`, `${own}.${key} is not read by kind "${kind}", which takes ${reads.length === 0 ? 'its kind alone' : reads.join(', ')}.`);
            }
            if (key === 'restarts') {
                return [key, choice(e, key, own, restartChoices, 'when what is added up begins again')];
            }
            const value = jsonMember(e, key);
            if (!(value instanceof JsonNumber)) {
                throw refuse(`${own}.${key}`, `${own}.${key} is a number, such as ${String(numbersRead[key] === undefined ? 20 : numbersRead[key])}.`);
            }
            return [key, value.double];
        });
        const rule: object = { kind, ...Object.fromEntries(numbers) };
        return { path: own, rule: rule as IndicatorRule }; // oxlint-disable-line typescript/no-unsafe-type-assertion -- its keys are the kind's own, and indicatorRefusal checks what they hold
    });
}

// The form a series asks for its price in, with the numbers its kind reads (ADR-0943).
function formAsked(s: JsonObject, path: string, kind: SeriesKind, kindText: string, values: AxisValues): FormAsked | undefined {
    const e = jsonMember(s, 'form');
    if (e === undefined) {
        return undefined;
    }
    const at = `${path}.form`;
    if (!isJsonObject(e)) {
        throw refuse(at, `${at} is a JSON object: the form the price is drawn in, such as {"kind": "renko", "box": 500}.`);
    }
    known(e, at, formKeys);
    const form = choice(e, 'kind', at, formKinds, 'the form the price is drawn in');
    if (kind !== 'priceRange' && kind !== 'level') {
        throw refuse(at, `${at} is another form of a price, which a priceRange or a level holds, and kind "${kindText}" is none.`);
    }
    if (values !== 'dates') {
        throw refuse(at, `${at} is of a price over time, and axis.values is "${values}": it stands on dates.`);
    }
    const reads = form === 'heikinAshi' ? [] : form === 'renko' ? ['box'] : ['box', 'reversal', 'read'];
    const said = jsonMemberNames(e).filter(key => key !== 'kind').map((key): readonly [string, number | string] => {
        if (!reads.includes(key)) {
            throw refuse(`${at}.${key}`, `${at}.${key} is not read by kind "${form}", which takes ${reads.length === 0 ? 'its kind alone' : reads.join(', ')}.`);
        }
        if (key === 'read') {
            return [key, choice(e, key, at, figureReadings, 'what the columns are read from')];
        }
        const value = jsonMember(e, key);
        if (!(value instanceof JsonNumber) || !Number.isFinite(value.double)) {
            throw refuse(`${at}.${key}`, `${at}.${key} is a number, such as ${key === 'box' ? '500' : '3'}.`);
        }
        return [key, value.double];
    });
    if (form !== 'heikinAshi' && jsonMember(s, 'indicators') !== undefined) {
        throw refuse(`${path}.indicators`, `${path}.indicators have a value for each row, and ${form === 'renko' ? 'bricks' : 'columns of X and O'} have no place for each: draw them beside the price's own rows, in a chart without form.`);
    }
    const rule: object = { kind: form, ...Object.fromEntries(said) };
    return { path: at, rule: rule as PriceFormRule }; // oxlint-disable-line typescript/no-unsafe-type-assertion -- its keys are the kind's own, and priceFormOrRefusal checks what they hold
}

// The form a series asks for, made of its rows; a line of the shares it reaches has none.
function formOf({ path, own: { form }, series }: PlacedSeries): PriceForm | undefined {
    if (form === undefined || path.endsWith('.cumulative')) {
        return undefined;
    }
    const made = priceFormOrRefusal(chartSeries(series), form.rule);
    if (typeof made === 'string') {
        throw refuse(form.path, `${form.path}: ${made}`);
    }
    return made;
}

// How a spec has its vertical axes place their values, the chart's own way and a panel's (ADR-0964). What is always drawn from zero has no place on a logarithmic axis, whatever its
// values are, so a panel named for one is refused, and so is a chart none of whose panels could take it; a value at or below zero is the data's, and keeps its panel proportional with
// a Note that says whose. An indicator's own panel is proportional unless the spec names it.
function verticalScalesOf(root: JsonObject, placed: readonly PlacedSeries[], own: Readonly<Record<string, AxisScale>>): { readonly yScale?: AxisScale; readonly panelScales: Readonly<Record<string, AxisScale>> } {
    const standing = (panel: string): PlacedSeries | undefined => placed.find(({ series: s }) => (s.panel === undefined ? '' : s.panel) === panel && (s.kind === 'amount' || s.kind === 'amountPerPeriod' || s.kind === 'change' || s.stack !== undefined));
    const yScale = jsonMember(root, 'yScale') === undefined ? undefined : choice(root, 'yScale', '', valueScaleChoices, 'how the vertical axes place their values');
    const scales = jsonMember(root, 'panelScales');
    if (scales !== undefined && !isJsonObject(scales)) {
        throw refuse('panelScales', 'panelScales is a JSON object of a scale a panel, such as {"Spread": "logarithmic"}.');
    }
    const said = scales === undefined ? {} : Object.fromEntries(jsonMemberNames(scales).map(name => {
        const scale = choice(scales, name, 'panelScales', valueScaleChoices, 'how the vertical axes of the panel place their values');
        const drawn = scale === 'logarithmic' ? standing(name) : undefined;
        if (drawn !== undefined) {
            throw refuse(`panelScales.${name}`, `panelScales.${name} "logarithmic" has no zero, and '${drawn.series.name}' in ${drawn.path} is drawn from it: leave it out, or name a kind that is read by its height alone, such as "level".`);
        }
        return [name, scale] as const;
    }));
    const panelScales = { ...own, ...said };
    if (yScale === 'logarithmic') {
        const drawn = [...new Set(placed.map(({ series: { panel } }) => (panel === undefined ? '' : panel)))].filter(panel => panelScales[panel] === undefined).map(standing);
        const first = drawn[0];
        if (first !== undefined && !drawn.includes(undefined)) {
            throw refuse('yScale', `yScale "logarithmic" has no zero, and '${first.series.name}' in ${first.path} is drawn from it: leave yScale out, or name a kind that is read by its height alone, such as "level".`);
        }
    }
    return { panelScales, ...(yScale === undefined ? {} : { yScale }) };
}

// How high a spec has its panels stand against one another (ADR-0964, ADR-0941).
function panelHeightsOf(root: JsonObject): Readonly<Record<string, number>> {
    const heights = jsonMember(root, 'panelHeights');
    if (heights === undefined) {
        return {};
    }
    if (!isJsonObject(heights)) {
        throw refuse('panelHeights', 'panelHeights is a JSON object of a height a panel, such as {"Volume": 0.5}: 1 is a panel\'s own.');
    }
    return Object.fromEntries(jsonMemberNames(heights).map(name => {
        const height = jsonMember(heights, name);
        if (!(height instanceof JsonNumber) || !Number.isFinite(height.double) || !(height.double > 0)) {
            throw refuse(`panelHeights.${name}`, `panelHeights.${name} is a number above 0, such as 0.5 for a panel half as high as the others.`);
        }
        return [name, height.double] as const;
    }));
}

// What a chart drawn round cannot be read with, refused by the path that says it (ADR-0902), before its rows are read.
function checkRound(round: RoundShape, root: JsonObject, axis: JsonObject, values: AxisValues, series: readonly JsonValue[]): void {
    const a = `a ${round}`;
    if (values !== 'labels') {
        throw refuse('axis.values', `axis.values is "${values}", and ${a} is a circle for each name of an axis of labels.`);
    }
    if (optionalBool(axis, 'down', 'axis') === true) {
        throw refuse('axis.down', `axis.down runs the names down an axis, and ${a} has none.`);
    }
    for (const key of ['referenceLines', 'axisBreaks', 'eventMarks', 'sketches']) {
        if (jsonMember(root, key) !== undefined) {
            throw refuse(key, `${key} stand on an axis, and ${a} has none.`);
        }
    }
    for (const key of ['yScale', 'panelScales', 'panelHeights']) {
        if (jsonMember(root, key) !== undefined) {
            throw refuse(key, `${key} is said of heights, and ${a} has none.`);
        }
    }
    const own = series.map((s, i) => ({ s, path: `series[${String(i)}]` })).filter((o): o is { readonly s: JsonObject; readonly path: string } => isJsonObject(o.s));
    for (const { s, path } of own) {
        const kind = jsonMember(s, 'kind');
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level') {
            throw refuse(`${path}.kind`, `${path}.kind "${kind}" is no part of a whole: the slices of ${a} are of kind amount or level.`);
        }
        if (optionalString(s, 'stack', path) === undefined) {
            throw refuse(`${path}.stack`, `${path}.stack is missing: ${a} is drawn of the shares of one stack, so every series names it, such as "stack": "Exposure".`);
        }
        if (optionalBool(s, 'share', path) !== true) {
            throw refuse(`${path}.share`, `${path}.share is missing: ${a} is drawn of shares, so every series says "share": true.`);
        }
        for (const key of ['cumulative', 'indicators']) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} ${key === 'cumulative' ? 'is a line' : 'are lines'} along an axis, and ${a} has none.`);
            }
        }
    }
    const [first] = own;
    if (series.length === 1 && first !== undefined && optionalString(first.s, 'split', first.path) === undefined) {
        throw refuse(`${first.path}.split`, `${first.path}.split is missing: the slices of ${a} are its series, so split names the column whose values are the slices, and x the column of the circles; without x there is one circle.`);
    }
    const unplaced = own.find(o => optionalString(o.s, 'x', o.path) === undefined);
    if (unplaced !== undefined && own.some(o => optionalString(o.s, 'x', o.path) !== undefined)) {
        throw refuse(`${unplaced.path}.x`, `${unplaced.path}.x is missing: other series of the chart name theirs, and every series stands in the same circles.`);
    }
    if (unplaced !== undefined && jsonMember(axis, 'groups') !== undefined) {
        throw refuse('axis.groups', 'axis.groups says which groups the names in x stand in, and no series names x.');
    }
}

// What a series of a heat map does not say, and why (ADR-0906).
const heatRefuses: readonly (readonly [key: string, why: string])[] = [
    ['stack', 'colours do not add up to one'],
    ['cumulative', 'its line would need a height'],
    ['indicators', 'their lines would need a height'],
    ['form', 'a cell draws no candle and no brick'],
    ['held', 'a cell is of one position and holds nothing beyond it'],
    ['depth', 'a cell is of one position and holds nothing beyond it'],
    ['interval', 'a colour shows one value and no bounds around it'],
    ['target', 'a colour has no height to read one against'],
    ['forecast', 'a colour does not tell an expected value from an actual one'],
    ['fromZero', 'its colours run over the values, and part at "centre" where that is given'],
    ['line', 'a cell has no line'],
    ['marker', 'a cell has no marker'],
    ['colourAs', 'the colour is the value\'s'],
];

// How a spec's series are read by colour (ADR-0906), and what they cannot be read with, refused by the path that says it before its rows are read.
function heatMapOf(heat: JsonValue, root: JsonObject, axis: JsonObject, scale: AxisScale | undefined, series: readonly JsonValue[]): HeatMap {
    if (!isJsonObject(heat)) {
        throw refuse('heatMap', 'heatMap is a JSON object: {} reads every series as a row of colours, and "centre" is the value they part at, such as 0.');
    }
    known(heat, 'heatMap', heatMapKeys);
    const centre = jsonMember(heat, 'centre');
    if (centre !== undefined && (!(centre instanceof JsonNumber) || !Number.isFinite(centre.double))) {
        throw refuse('heatMap.centre', 'heatMap.centre is the number the colours diverge from, such as 0.');
    }
    if (jsonMember(root, 'round') !== undefined) {
        throw refuse('round', 'round is not said beside heatMap: they are two ways to draw one chart.');
    }
    if (optionalBool(axis, 'down', 'axis') === true) {
        throw refuse('axis.down', 'axis.down runs the positions down, where a heat map has its series: leave it out, or let split name the other column.');
    }
    if (scale === 'logarithmic') {
        throw refuse('axis.scale', 'axis.scale "logarithmic" makes every column narrower than the last, and the columns of a heat map are each a step of the axis\' own units.');
    }
    for (const key of ['referenceLines', 'axisBreaks', 'eventMarks', 'stackLabels', 'yScale', 'panelScales', 'panelHeights', 'sketches']) {
        if (jsonMember(root, key) !== undefined) {
            throw refuse(key, `${key} is not said beside heatMap, which has no heights: its values are colours.`);
        }
    }
    const own = series.map((s, i) => ({ s, path: `series[${String(i)}]` })).filter((o): o is { readonly s: JsonObject; readonly path: string } => isJsonObject(o.s));
    for (const { s, path } of own) {
        const kind = jsonMember(s, 'kind');
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level') {
            throw refuse(`${path}.kind`, `${path}.kind "${kind}" is no value a cell: the rows of a heat map are of kind amount or level.`);
        }
        for (const [key, why] of heatRefuses) {
            if (jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside heatMap: ${why}.`);
            }
        }
    }
    const [only] = own;
    // The rows of one split series are named by the column's values, so its own name says what they are.
    const title = optionalString(heat, 'title', 'heatMap')
        ?? (series.length === 1 && only !== undefined && jsonMember(only.s, 'split') !== undefined ? optionalString(only.s, 'name', only.path) : undefined);
    return { ...(centre === undefined ? {} : { centre: centre.double }), ...(title === undefined ? {} : { title }) };
}

// The columns that say which groups a labels axis' positions stand in, outermost first (ADR-0755).
function groupColumnsOf(axis: JsonObject, values: AxisValues): readonly string[] {
    const list = jsonMember(axis, 'groups');
    if (list === undefined) {
        return [];
    }
    if (values !== 'labels') {
        throw refuse('axis.groups', `axis.groups: the axis places ${values}, which stand in no groups; only labels do.`);
    }
    if (!isJsonArray(list) || list.length === 0) {
        throw refuse('axis.groups', 'axis.groups is a list of columns, the outermost first, such as ["Region"].');
    }
    const columns: string[] = [];
    for (const [i, column] of list.entries()) {
        const at = `axis.groups[${String(i)}]`;
        if (typeof column !== 'string') {
            throw refuse(at, `${at} is a column's name.`);
        }
        if (columns.includes(column)) {
            throw refuse(at, `${at} "${column}" is named twice: each level of groups has a column of its own.`);
        }
        columns.push(column);
    }
    return columns;
}

// The buttons over a chart of dates, and the period it opens at (ADR-0939): undefined where it opens at the whole, which `all` says too.
function periodsOfAxis(axis: JsonObject, values: AxisValues): { readonly periods: readonly ChartPeriodChoice[]; readonly shows: ChartPeriod | undefined } {
    const [list, opening] = [jsonMember(axis, 'periods'), jsonMember(axis, 'shows')];
    for (const [key, said] of [['periods', list], ['shows', opening]] as const) {
        if (said !== undefined && values !== 'dates') {
            throw refuse(`axis.${key}`, `axis.${key}: the axis places ${values}, and a period is counted back over dates: only a dates axis takes one.`);
        }
    }
    const periods: ChartPeriodChoice[] = [];
    if (list !== undefined) {
        if (!isJsonArray(list) || list.length === 0) {
            throw refuse('axis.periods', 'axis.periods is a list of the periods the chart has buttons for, such as ["1 month", "3 months", "year to date", "all"].');
        }
        for (const [i, period] of list.entries()) {
            const at = `axis.periods[${String(i)}]`;
            if (typeof period !== 'string' || !isPeriodChoice(period)) {
                throw noPeriod(at, period);
            }
            if (periods.includes(period)) {
                throw refuse(at, `${at} "${period}" is listed twice: each button shows a period of its own.`);
            }
            periods.push(period);
        }
    }
    if (opening === undefined || opening === 'all') {
        return { periods, shows: undefined };
    }
    if (typeof opening !== 'string' || !isPeriod(opening)) {
        throw noPeriod('axis.shows', opening);
    }
    return { periods, shows: opening };
}

const noPeriod = (at: string, said: JsonValue): ChartSpecRefusedError =>
    refuse(at, `${at} ${typeof said === 'string' ? `"${said}"` : jsonRawText(said)} is no period. One is written ${periodsAreWritten}; "all" is everything.`);

// What is said of single rows, or of the first level's positions, and not beside bars that add rows up and open (ADR-0937).
const drillRefuses: readonly (readonly [key: string, why: string])[] = [
    ['label', 'names one row, and a bar stands for every row under it'],
    ['key', 'names one row, and a bar stands for every row under it'],
    ['colour', 'is one value a row, and a bar stands for every row under it'],
    ['size', 'is one value a row, and a bar stands for every row under it'],
    ['forecast', 'marks single rows, and a bar stands for every row under it: name the column in split, and each of its values is a series'],
    ['target', 'is what one position is read against, and a click opens others'],
    ['indicators', 'is computed along the bars, and a click opens others'],
];
const drillRefusesOfChart: readonly (readonly [key: string, why: string])[] = [
    ['referenceLines', 'a line is read against the bars it was said for, and a click opens others'],
    ['eventMarks', 'a mark stands at a position of its own, and a click opens others'],
    ['sketches', 'a drawing stands at positions of its own, and a click opens others'],
    ['round', 'a slice is a series, and only a position opens'],
    ['heatMap', 'a cell stands in a row and a column, and nothing says which of them a click goes into'],
];

const notOpened = (opened: readonly string[], columns: number): RangeError =>
    new RangeError(`"${opened.join('" and "')}" ${opened.length === 1 ? 'was' : 'were'} opened, and this Chart Spec's axis.drill has ${columns === 0 ? 'no columns' : columns === 1 ? 'one column' : `${String(columns)} columns`}.`);

// The columns the axis' positions open into, and what has been opened (ADR-0937).
function drillOf(root: JsonObject, axis: JsonObject, values: AxisValues, series: readonly JsonValue[], opened: readonly string[]): Drill | undefined {
    const list = jsonMember(axis, 'drill');
    const at = 'axis.drill';
    if (list === undefined) {
        if (opened.length > 0) {
            throw notOpened(opened, 0);
        }
        return undefined;
    }
    if (values !== 'labels') {
        throw refuse(at, `${at}: the axis places ${values}, and only a labels axis' names open into others: a period is gone into by narrowing the range.`);
    }
    if (!isJsonArray(list) || list.length === 0) {
        throw refuse(at, `${at} is a list of columns, in the order they are gone into, such as ["desk", "trader"] under an x of regions.`);
    }
    const columns: string[] = [];
    for (const [i, column] of list.entries()) {
        const own = `${at}[${String(i)}]`;
        if (typeof column !== 'string') {
            throw refuse(own, `${own} is a column's name.`);
        }
        if (columns.includes(column)) {
            throw refuse(own, `${own} "${column}" is named twice: a name is gone into once.`);
        }
        columns.push(column);
    }
    if (jsonMember(axis, 'groups') !== undefined) {
        throw refuse('axis.groups', 'axis.groups is not said beside drill: a group is what its names would be opened from.');
    }
    for (const [key, why] of drillRefusesOfChart) {
        if (jsonMember(root, key) !== undefined) {
            throw refuse(key, `${key} is not said beside axis.drill: ${why}.`);
        }
    }
    const breaks = jsonMember(root, 'axisBreaks');
    for (const [i, b] of (isJsonArray(breaks) ? breaks : []).entries()) {
        for (const key of ['from', 'to']) {
            if (isJsonObject(b) && jsonMember(b, key) !== undefined) {
                const path = `axisBreaks[${String(i)}].${key}`;
                throw refuse(path, `${path} is where the bars it was said for leave a stretch out, and a click opens others: with neither from nor to the chart finds the stretch among each.`);
            }
        }
    }
    for (const [i, s] of series.entries()) {
        const path = `series[${String(i)}]`;
        const kind = isJsonObject(s) ? jsonMember(s, 'kind') : undefined;
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount') {
            throw refuse(`${path}.kind`, `${path}.kind "${kind}" does not add up, and beside axis.drill a bar is the sum of what is under it: only an amount is.`);
        }
        for (const [key, why] of drillRefuses) {
            if (isJsonObject(s) && jsonMember(s, key) !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said beside axis.drill: it ${why}.`);
            }
        }
    }
    if (opened.length > columns.length) {
        throw notOpened(opened, columns.length);
    }
    return { columns, opened };
}

// The names of the groups a row stands in, outermost first. A row that names none of the innermost ones stands in fewer; one that
// leaves out a group round another says so, as a split does.
function groupNames(table: ChartData, columns: readonly string[], row: number, handle: string): readonly string[] {
    const names = columns.map((c, i) => rowName(cell(table, c, row, handle), `axis.groups[${String(i)}]`, handle, row, 'the names of groups'));
    const count = names.findLastIndex(name => name !== '') + 1;
    return names.slice(0, count).map(orBlank);
}

// What makes a series a walk (ADR-0751): the column that says which rows are totals, and the name of the bar the
// chart adds up after them.
function walkOf(s: JsonObject, path: string, kindText: string, values: AxisValues, handle: string, table: ChartData):
    { readonly total: string | undefined; readonly sum: string | undefined } {
    for (const key of ['total', 'sum']) {
        if (kindText !== 'change' && jsonMember(s, key) !== undefined) {
            throw refuse(`${path}.${key}`, `${path}.${key} belongs to a change, whose rows walk to one; a series of kind "${kindText}" has none.`);
        }
    }
    const sum = optionalString(s, 'sum', path);
    if (sum !== undefined) {
        if (values !== 'labels') {
            throw refuse(`${path}.sum`, `${path}.sum adds a bar after the last row, which only a labels axis has a place for: on ${values}, hand the total in as a row, and name its column in "total".`);
        }
        if (sum.trim() === '') {
            throw refuse(`${path}.sum`, `${path}.sum is empty: it names the bar the chart adds after the last row, such as "Total".`);
        }
    }
    return { total: optionalColumn(s, 'total', path, handle, table), sum };
}

// What a split is not said beside, and why (ADR-0811).
const splitRefuses: readonly (readonly [key: string, why: string])[] = [
    ['edges', 'an edge joins nodes of one series'],
    ['colour', 'each value of the split has a colour of its own'],
    ['size', 'each value would be drawn on a size scale of its own'],
];

function addTo<K>(rows: Map<K, number[]>, key: K, row: number): void {
    const own = rows.get(key);
    if (own === undefined) {
        rows.set(key, [row]);
    } else {
        own.push(row);
    }
}

// A split column's values in the order the data first shows them, each with its rows (ADR-0811).
function splitValues(table: ChartData, column: string, path: string, handle: string, meant: (row: number) => boolean): readonly SplitValue[] {
    const values = new Map<string, number[]>();
    for (let r = 0; r < table.rowCount; r++) {
        if (!meant(r)) {
            continue;
        }
        addTo(values, splitText(cell(table, column, r, handle), path, handle, r), r);
    }
    if (values.size > mostSplit) {
        throw refuse(path, `${path}: "${column}" of "${handle}" holds ${String(values.size)} values, and a split draws at most ${String(mostSplit)} series: name a column of fewer values, or narrow the rows first.`);
    }
    return [...values].map(([value, rows]) => ({ value, rows }));
}

// Whether a series of a spec says it is one of Profiles (ADR-0949).
const saysProfile = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'profile';

// Whether a series of a spec says it is one of the parts of a whole (ADR-0950).
const saysPart = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'part';

// Whether a series of a spec says it is one of flows between names (ADR-0951).
const saysFlow = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'flow';

// Whether a series of a spec says it is one of names that edges join (ADR-0954).
const saysNode = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'node';

// Whether a series of a spec says it is one of tasks (ADR-0962).
const saysTask = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'task';

const saysStage = (s: JsonValue): boolean => isJsonObject(s) && jsonMember(s, 'kind') === 'stage';

// How a spec's Stages are drawn (ADR-0952), once what they have no place for is refused. Their rows are read as an amount's are.
function stagesAsked(root: JsonObject, axis: JsonObject, values: AxisValues, list: readonly JsonValue[]): StageDrawing {
    const beside = list.findIndex(own => !saysStage(own));
    if (beside >= 0) {
        throw refuse(`series[${String(beside)}].kind`, `series[${String(beside)}].kind is not "stage": a bar of a stage is as wide as its value and stands on no axis of values, and nothing else is drawn beside it.`);
    }
    if (values !== 'labels') {
        throw refuse('axis.values', 'axis.values is "labels" where a series is of stages: their names, in the order they are gone through.');
    }
    for (const key of rootKeys.filter(k => !stageRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
        throw refuse(key, `${key} is not said of a chart of stages, which are read by how wide they are and on no axis of values.`);
    }
    for (const key of axisKeys.filter(k => !stageAxisKeys.includes(k) && jsonMember(axis, k) !== undefined)) {
        throw refuse(`axis.${key}`, `axis.${key} is not said of a chart of stages, which stand one after another in the order the rows first name them, and are read all together.`);
    }
    for (const [i, s] of list.filter(isJsonObject).entries()) {
        const path = `series[${String(i)}]`;
        known(s, path, seriesKeys);
        for (const key of seriesKeys.filter(k => !stageSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, `${path}.${key} is not a stage's, which is a value at each name in x: how much of something got as far as it.`);
        }
    }
    const [only] = list;
    const title = list.length === 1 && only !== undefined && isJsonObject(only) ? optionalString(only, 'name', 'series[0]') : undefined;
    return {
        as: jsonMember(root, 'stages') === undefined ? 'funnel' : choice(root, 'stages', '', stageShapes, 'how the stages something goes through are drawn'),
        ...(title === undefined ? {} : { title }),
    };
}

// How a spec's series is read on dials (ADR-0959), once what they have no place for is refused. Its rows are read as a bar's are.
function gaugeAsked(root: JsonObject, axis: JsonObject, values: AxisValues, list: readonly JsonValue[]): GaugeDrawing {
    if (values !== 'labels') {
        throw refuse('axis.values', `axis.values is "${values}", and a gauge has a dial for each name of an axis of labels.`);
    }
    for (const key of rootKeys.filter(k => !gaugeRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
        throw refuse(key, `${key} is not said beside gauge, which reads one series on dials.`);
    }
    for (const key of axisKeys.filter(k => !gaugeAxisKeys.includes(k) && jsonMember(axis, k) !== undefined)) {
        throw refuse(`axis.${key}`, `axis.${key} is not said beside gauge: its names have a dial each and stand along no axis.`);
    }
    if (list.length > 1) {
        throw refuse('series[1]', 'series[1] is one too many: a gauge reads one series. Draw another chart for it, or both as bars, without gauge.');
    }
    const [s] = list;
    if (s !== undefined && isJsonObject(s)) {
        known(s, 'series[0]', seriesKeys);
        const kind = jsonMember(s, 'kind');
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level') {
            throw refuse('series[0].kind', `series[0].kind "${kind}" is no value a dial: a gauge reads an amount, whose arc is as long as its value, or a level, which a needle points at.`);
        }
        for (const key of seriesKeys.filter(k => !gaugeSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`series[0].${key}`, `series[0].${key} is not said beside gauge, which reads one value at each name in x.`);
        }
    }
    const asked = jsonMember(root, 'gauge');
    if (typeof asked !== 'string' && !isJsonObject(asked)) {
        throw refuse('gauge', 'gauge is "dials", "rings", or an object of "as" and of "from" and "to", where its scale begins and ends.');
    }
    if (!isJsonObject(asked)) {
        return { as: choice(root, 'gauge', '', gaugeShapes, 'how the dials of a series stand') };
    }
    known(asked, 'gauge', gaugeKeys);
    const [from, to] = [endAsked(asked, 'gauge', 'from', 'where it begins'), endAsked(asked, 'gauge', 'to', 'where it ends, as a share where the series has a target, such as 1.2 for 120%')];
    return {
        ...(jsonMember(asked, 'as') === undefined ? {} : { as: choice(asked, 'as', 'gauge', gaugeShapes, 'how the dials of a series stand') }),
        ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }),
    };
}

// An end of a scale a spec may write, a number like no other of its data (ADR-0959, ADR-0960).
function endAsked(asked: JsonObject, path: string, key: 'from' | 'to' | 'centre', what: string): number | undefined {
    const value = jsonMember(asked, key);
    if (value === undefined) {
        return undefined;
    }
    if (!(value instanceof JsonNumber) || !Number.isFinite(value.double)) {
        throw refuse(`${path}.${key}`, `${path}.${key} is a number of the scale: ${what}.`);
    }
    return value.double;
}

// How a spec's names stand around a middle (ADR-0960), once what they have no place for is refused. Its rows are read as a line's or a bar's are.
function polarAsked(root: JsonObject, axis: JsonObject, values: AxisValues, list: readonly JsonValue[]): PolarDrawing {
    if (values !== 'labels') {
        throw refuse('axis.values', `axis.values is "${values}", and polar stands a spoke for each name of an axis of labels.`);
    }
    for (const key of rootKeys.filter(k => !polarRootKeys.includes(k) && jsonMember(root, k) !== undefined)) {
        throw refuse(key, `${key} is not said beside polar, which stands the names around a middle and reads their values outward.`);
    }
    for (const key of axisKeys.filter(k => !polarAxisKeys.includes(k) && jsonMember(axis, k) !== undefined)) {
        throw refuse(`axis.${key}`, `axis.${key} is not said beside polar: its names go around a middle and stand along no axis.`);
    }
    for (const [i, s] of list.entries()) {
        if (!isJsonObject(s)) {
            continue;
        }
        const path = `series[${String(i)}]`;
        known(s, path, seriesKeys);
        const kind = jsonMember(s, 'kind');
        if (typeof kind === 'string' && kinds.has(kind) && kind !== 'amount' && kind !== 'level') {
            throw refuse(`${path}.kind`, `${path}.kind "${kind}" does not stand around a middle: polar draws levels as the shapes of a radar chart, or amounts as bars.`);
        }
        for (const key of seriesKeys.filter(k => !polarSeriesKeys.includes(k) && jsonMember(s, k) !== undefined)) {
            throw refuse(`${path}.${key}`, `${path}.${key} is not said beside polar, which draws one value of each series at each name in x.`);
        }
    }
    const asked = jsonMember(root, 'polar');
    if (!isJsonObject(asked)) {
        throw refuse('polar', 'polar is an object, empty or of "fill", which fills the shapes of levels, and of "from" and "to", what the scale begins at in the middle and ends at.');
    }
    known(asked, 'polar', polarKeys);
    const [fill, from, to] = [optionalBool(asked, 'fill', 'polar'), endAsked(asked, 'polar', 'from', 'what the middle is'), endAsked(asked, 'polar', 'to', 'what the outermost ring is, such as 5 for ratings out of five')];
    return { ...(fill === undefined ? {} : { fill }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}

// What a table of outlines or of places calls a row, as an axis of names writes it; nothing where the cell is blank.
function regionName(table: ChartData, column: string, row: number, handle: string, path: string): string {
    const value = cell(table, column, row, handle);
    const name = value === null ? '' : rowName(value, path, handle, row, 'the names on a map');
    return name.trim() === '' ? '' : name;
}

// What a map shows, where its spec says so: four numbers, as RFC 7946 has a bounding box.
function extentAsked(asked: JsonObject): MapExtent | undefined {
    const list = jsonMember(asked, 'extent');
    if (list === undefined) {
        return undefined;
    }
    const ends = isJsonArray(list) ? list.flatMap(v => (v instanceof JsonNumber && Number.isFinite(v.double) ? [v.double] : [])) : [];
    const [west, south, east, north] = ends;
    if (!isJsonArray(list) || list.length !== 4 || west === undefined || south === undefined || east === undefined || north === undefined) {
        throw refuse('map.extent', 'map.extent is what the map shows, in degrees: its west, south, east and north, such as [-12, 35, 30, 60].');
    }
    return { west, south, east, north };
}

// What the rows of one part come to in a column: nothing where one of them has no value, as a bar's do (ADR-0937).
function addedUp(of: readonly (ChartValue | null)[], rows: readonly number[]): ChartValue | null {
    const held = rows.flatMap(r => { const v = elementAt(of, r); return v === null ? [] : [v]; });
    return held.length < rows.length ? null : held.length === 1 ? elementAt(held, 0) : exactSum(held);
}

interface Level {
    readonly path: string;
    readonly column: string;
    readonly title: string;
}

// The levels of a series of parts or of flows, in their order: the columns that hold their names, each named alone or with a title. `asked` says what they are where
// there are fewer than `least`.
function levelsOf(s: JsonObject, path: string, handle: string, table: ChartData, least: number, asked: string): readonly Level[] {
    const list = jsonMember(s, 'levels');
    if (!isJsonArray(list) || list.length < least) {
        throw refuse(`${path}.levels`, asked);
    }
    const levels = list.map((l, i) => {
        const at = `${path}.levels[${String(i)}]`;
        if (typeof l === 'string') {
            if (!table.columns.includes(l)) {
                throw refuse(at, `${at}: "${handle}" has no column "${l}"; its columns are ${table.columns.join(', ')}.`);
            }
            return { path: at, column: l, title: l };
        }
        if (!isJsonObject(l)) {
            throw refuse(at, `${at} is a column's name, or an object with its column and title.`);
        }
        known(l, at, levelKeys);
        const column = requiredColumn(l, 'column', at, handle, table);
        const title = optionalString(l, 'title', at);
        if (title !== undefined && title.trim() === '') {
            throw refuse(`${at}.title`, `${at}.title is empty: it is what the level is called.`);
        }
        return { path: `${at}.column`, column, title: title === undefined ? column : title };
    });
    for (const [i, { title }] of levels.entries()) {
        const before = levels.findIndex(l => l.title === title);
        if (before < i) {
            throw refuse(`${path}.levels[${String(i)}]`, `${path}.levels[${String(i)}] is called "${title}", as ${path}.levels[${String(before)}] is, and nothing else tells the levels apart: give it a title of its own.`);
        }
    }
    return levels;
}

// What joins two names, each by its key or its name, and what the row says of it, or an empty text.
interface NodeTie {
    readonly from: string;
    readonly to: string;
    readonly text: string;
}

// The name or the key in a cell of a table, empty where it is blank.
type EndAt = (of: ChartData, column: string, at: string, handle: string, row: number) => string;

// A series of names that edges join: what joins them, and what their values are.
interface NodesRead {
    readonly read: SeriesRead;
    readonly ties: readonly NodeTie[];
    readonly title: string;
}

// A series of tasks, and what they wait for where it says so (ADR-0962).
interface TasksRead {
    readonly read: SeriesRead;
    readonly waits: { readonly path: string; readonly links: readonly TaskLink[] } | undefined;
}

// What the cells of a column mean that says of each row yes or no: true or false as a table holds it, or written as text or as 1 or 0; a blank one says no.
const yesAndNo: ReadonlyMap<string, boolean> = new Map([['', false], ['true', true], ['false', false], ['yes', true], ['no', false], ['1', true], ['0', false]]);

type FlowStep = readonly [from: Pick<Level, 'column' | 'path'>, to: Pick<Level, 'column' | 'path'>];

// From which column to which the rows of a series of flows run: from its from to its to, or on through each of its levels.
function flowSteps(s: JsonObject, path: string, handle: string, table: ChartData): { readonly levels: readonly Level[] | undefined; readonly steps: readonly FlowStep[] } {
    const between = ['from', 'to'].filter(key => jsonMember(s, key) !== undefined);
    if (jsonMember(s, 'levels') !== undefined) {
        if (between.length > 0) {
            throw refuse(`${path}.levels`, `${path}.levels is not said beside ${between.join(' and ')}: either a row is one flow, with a column for each of its ends, or it runs through a column for each step.`);
        }
        const levels = levelsOf(s, path, handle, table, 2, `${path}.levels lists the columns each row runs through, first to last and two or more, such as ["region", "product", "desk"].`);
        return { levels, steps: levels.slice(1).map((to, i) => [elementAt(levels, i), to]) };
    }
    if (between.length === 0) {
        throw refuse(`${path}.from`, `${path}.from is missing: a flow names the column it comes from in from and the one it goes to in to, or, where each row runs through several, all of them in levels.`);
    }
    const end = (key: 'from' | 'to'): FlowStep[number] => ({ column: requiredColumn(s, key, path, handle, table), path: `${path}.${key}` });
    return { levels: undefined, steps: [[end('from'), end('to')]] };
}

// The rows of a table, by their numbers.
const rowsIn = ({ rowCount }: ChartData): readonly number[] => Array.from({ length: rowCount }, (_, r) => r);

// Whether a row of a series' table is of the split's value it is drawn as.
const isOfSplit = ({ own: { handle, origin: { table, split } }, value }: PlacedSeries, row: number): boolean =>
    value === undefined || split === undefined || splitText(cell(table, split, row, handle), '', handle, row) === value;

// A column of a series of Profiles, named alone or with what is said of its scale.
function profileColumn(c: JsonValue, at: string, handle: string, table: ChartData): ProfileColumnAsked {
    if (typeof c === 'string') {
        if (!table.columns.includes(c)) {
            throw refuse(at, `${at}: "${handle}" has no column "${c}"; its columns are ${table.columns.join(', ')}.`);
        }
        return { at, path: at, column: c, title: c, format: undefined, reversed: undefined, names: undefined };
    }
    if (!isJsonObject(c)) {
        throw refuse(at, `${at} is a column's name, or an object with its column, title, format, reversed and names.`);
    }
    known(c, at, profileColumnKeys);
    const column = requiredColumn(c, 'column', at, handle, table);
    const title = optionalString(c, 'title', at);
    if (title !== undefined && title.trim() === '') {
        throw refuse(`${at}.title`, `${at}.title is empty: it is what stands over the column's scale.`);
    }
    return {
        at, path: `${at}.column`, column, title: title === undefined ? column : title,
        format: optionalString(c, 'format', at), reversed: optionalBool(c, 'reversed', at), names: columnNames(jsonMember(c, 'names'), `${at}.names`),
    };
}

// The names a column of a series of Profiles holds, in the order its scale runs.
function columnNames(list: JsonValue | undefined, at: string): readonly string[] | undefined {
    if (list === undefined) {
        return undefined;
    }
    const names = isJsonArray(list) ? list.filter(n => typeof n === 'string') : [];
    if (!isJsonArray(list) || names.length === 0 || names.length < list.length) {
        throw refuse(at, `${at} lists the names the column holds in the order its scale runs, such as ["AAA", "AA", "A"].`);
    }
    const twice = names.find((n, i) => names.indexOf(n) < i);
    if (twice !== undefined) {
        throw refuse(at, `${at} lists "${twice}" twice, and a name has one place on a scale.`);
    }
    return names;
}

// The rows of a series of Profiles, read on the chart's scales.
function profileRead(asked: ProfileAsked, scales: readonly ProfileColumn[]): SeriesRead {
    const { path, id, name, handle, table, columns, label, key, split, line, marker, colourBy, colourAs } = asked;
    const read = columns.map((c, i) => ({ ...c, places: placesOf(elementAt(scales, i)) }));
    const profiles = Array.from({ length: table.rowCount }, (_, r): ChartProfile => ({
        values: read.map(({ path: at, column, places }) => {
            const value = cell(table, column, r, handle);
            return places === undefined ? valueOf(value, at, handle, r) : value === null ? null : placeAmong(places, profileName(value, at, handle, r));
        }),
        ...(label === undefined ? {} : { name: cellText(cell(table, label, r, handle)) }),
        ...(key === undefined ? {} : { row: keyOf(cell(table, key, r, handle), `${path}.key`, handle, r) }),
    }));
    return {
        series: { id, name, kind: 'profile', profiles, ...(colourBy === undefined ? {} : { colourBy }) },
        split: split === undefined ? undefined : splitValues(table, split, `${path}.split`, handle, () => true),
        line, marker, colourAs, handle, positions: [...profiles.keys()],
        sum: undefined, expected: undefined, counted: undefined, spread: undefined, cumulative: undefined, indicators: [], form: undefined, depth: undefined, noRow: undefined, against: undefined,
        origin: { table, x: undefined, split, key, stack: undefined, endOf: undefined, summed: undefined },
    };
}

// Where each name of a column of names stands on its scale; `undefined` for a column of numbers.
const placesOf = ({ names }: ProfileColumn): ReadonlyMap<string, number> | undefined => (names === undefined ? undefined : new Map(names.map((n, i) => [n, i])));

function placeAmong(places: ReadonlyMap<string, number>, name: string): number {
    const place = places.get(name);
    if (place === undefined) {
        throw new Error(`Internal: '${name}' has no place on the scale of its column.`);
    }
    return place;
}

const profileName = (value: unknown, path: string, handle: string, row: number): string => orBlank(rowName(value, path, handle, row, 'the names of a column'));

// A split's value as its series is named by it: a date as its day, a decimal without the zeros that write the same
// number another way, and a missing or empty one `(blank)`, as ExPivot names it.
const splitText = (value: unknown, path: string, handle: string, row: number): string => orBlank(rowName(value, path, handle, row, 'a split\'s values'));

const orBlank = (name: string): string => (name === '' ? '(blank)' : name);

// How the tasks in a cell are read, and that each is one there is.
interface LinkKeys {
    readonly isKnown: (key: string, at: string, handle: string, row: number) => string;
    readonly keyIn: (of: ChartData, column: string, at: string, handle: string, row: number) => string;
}

// Whether a cell says yes, for a column of true and false however a table holds them.
function saysYes(value: unknown, path: string, handle: string, row: number): boolean {
    const text = value === null ? '' : columnText(value).trim();
    const yes = yesAndNo.get(text.toLowerCase());
    if (yes === undefined) {
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds "${text}", which says neither yes nor no: a milestone's row holds true, yes or 1, and another's false, no, 0 or nothing.`);
    }
    return yes;
}

// How much of each row's task is done, as a share, from a column that counts to 1 or to what `of` says; `undefined` where the spec names none, and `null` in a row that does not say.
function doneOfRows(s: JsonObject, path: string, handle: string, table: ChartData): readonly (number | null)[] | undefined {
    const said = jsonMember(s, 'done');
    if (said === undefined) {
        return undefined;
    }
    const at = `${path}.done`;
    const isWhole = isJsonObject(said);
    if (isWhole) {
        known(said, at, doneKeys);
    }
    const column = isWhole ? requiredColumn(said, 'column', at, handle, table) : requiredColumn(s, 'done', path, handle, table);
    const counted = isWhole ? jsonMember(said, 'of') : undefined;
    if (counted !== undefined && !(counted instanceof JsonNumber && Number.isFinite(counted.double) && counted.double > 0)) {
        throw refuse(`${at}.of`, `${at}.of is a number above zero: what the column counts to where a task is all done, such as 100.`);
    }
    const of = counted === undefined ? 1 : counted.double;
    return columnValues(table, column, at, handle).map((value, r) => {
        const share = value === null ? null : toNumber(value) / of;
        if (value !== null && share !== null && !(share >= 0 && share <= 1)) {
            throw refuse(at, `${at}: row ${String(r + 1)} of "${handle}" holds ${figure(value)}, and what is done runs from 0 to ${roundTrip(of)}${counted === undefined ? `; of a column that counts to 100, write {"column": "${column}", "of": 100}` : ''}.`);
        }
        return share;
    });
}

// A value as the name of what its row belongs to; `what` is said where it is a time of day.
function rowName(value: unknown, path: string, handle: string, row: number, what: string): string {
    const date = temporalDate(value);
    if (date === undefined) {
        return columnText(value);
    }
    if (date.ticks % ticksPerDay !== 0n) {
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds ${cellText(value)}, a time of day; ${what} are text, numbers, days, or true and false.`);
    }
    return isoDate(dateOf(Number(date.ticks / ticksPerDay)));
}

// A value as a spec names it: a decimal without the zeros that write the same number another way.
function columnText(value: unknown): string {
    const text = cellText(value);
    return asDecimal(value) !== undefined && text.includes('.') ? text.replace(/\.?0+$/u, '') : text;
}

// The rows meant, by what one of their columns holds; `undefined` where every row is.
function whereOf(e: JsonObject, path: string, handle: string, table: ChartData): { readonly column: string; readonly equals: string } | undefined {
    const where = jsonMember(e, 'where');
    if (where === undefined) {
        return undefined;
    }
    const at = `${path}.where`;
    if (!isJsonObject(where)) {
        throw refuse(at, `${at} is a JSON object: a column, and what it equals in the rows meant.`);
    }
    known(where, at, whereKeys);
    const column = requiredColumn(where, 'column', at, handle, table);
    const equals = jsonMember(where, 'equals');
    if (typeof equals !== 'string' && typeof equals !== 'boolean') {
        throw refuse(`${at}.equals`, `${at}.equals is text, or true or false: a number the column holds is written as text, such as "1", and a date as "2026-07-01".`);
    }
    return { column, equals: writtenName(equals) };
}

// A value as `whereText` names it, from what a spec writes: a moment is one however it is spelled, `2026-07-01T09:30:00` or `2026-07-01 09:30` (ADR-0816).
function writtenName(value: string | boolean): string {
    const moment = typeof value === 'string' ? readMoment(value) : undefined;
    return moment !== undefined ? momentText(moment.position, clockOf(moment.position)) : typeof value === 'string' ? value : cellText(value);
}

// The series of the chart a line or an event names by its id.
function seriesNamed(id: string, path: string, read: readonly SeriesRead[]): SeriesRead {
    const of = read.find(r => r.series.id === id);
    if (of === undefined) {
        throw refuse(path, `${path} "${id}" is no series of this chart: it names the id of a series, one of ${read.map(r => r.series.id).join(', ')}.`);
    }
    return of;
}

// The series an end of a Sketch takes its value from (ADR-0966), refused where a position is not one height of its own.
function sketchSeries(id: string, path: string, read: readonly SeriesRead[], chart: ChartDefinition): ChartSeries {
    if (seriesNamed(id, path, read).split !== undefined) {
        throw refuse(path, `${path} "${id}" is a split series, which has a point for each of its values at one position: write the value.`);
    }
    const of = chart.series.find(s => s.id === id);
    if (of === undefined) {
        throw new Error(`Internal: the series "${id}" was read and not placed.`);
    }
    if (of.stack !== undefined || !['level', 'rateOverInterval', 'amount', 'priceRange'].includes(of.kind)) {
        throw refuse(path, `${path} "${id}" ${of.stack !== undefined ? 'stands in a stack' : `is of kind ${of.kind}`}, and is not drawn at one value of its own at a position: write the value.`);
    }
    return of;
}

// The panel and the axis a Sketch is read on: those of the series its ends take their values from, or the ones it says, where a series is drawn.
function sketchPanelOf(m: JsonObject, path: string, of: readonly ChartSeries[], chart: ChartDefinition): Pick<Sketch, 'panel' | 'axis'> {
    const [panel, side] = [optionalString(m, 'panel', path), jsonMember(m, 'axis') === undefined ? undefined : choice(m, 'axis', path, sideChoices, 'which vertical axis its values are read on')];
    const [first, second] = of;
    if (first !== undefined) {
        for (const [key, said] of [['panel', panel], ['axis', side]] as const) {
            if (said !== undefined) {
                throw refuse(`${path}.${key}`, `${path}.${key} is not said where an end takes the value of a series: it stands where that series is drawn.`);
            }
        }
        if (second !== undefined && (first.panel !== second.panel || first.axis !== second.axis)) {
            throw refuse(`${path}.to.series`, `${path}.to.series "${second.id}" is read on another axis than "${first.id}", and a drawing stands on one.`);
        }
        return { ...(first.panel === '' ? {} : { panel: first.panel }), ...(first.axis === 'left' ? {} : { axis: first.axis }) };
    }
    const own = panel === undefined ? '' : panel;
    const there = chart.series.filter(s => s.panel === own);
    if (there.length === 0) {
        throw refuse(`${path}.panel`, `${path}.panel ${panel === undefined ? 'is missing, and no series is drawn in the panel with no name' : `"${own}" is no panel of this chart`}: the panels are ${[...new Set(chart.series.map(s => `"${s.panel}"`))].join(', ')}.`);
    }
    if (side !== undefined && there.every(s => s.axis !== side)) {
        throw refuse(`${path}.axis`, `${path}.axis "${side}" has no series on it in that panel.`);
    }
    return { ...(own === '' ? {} : { panel: own }), ...(side === undefined || side === 'left' ? {} : { axis: side }) };
}

// The series whose points an event is about, refused where one position is not one point.
function eventSeries(m: JsonObject, path: string, read: readonly SeriesRead[]): string | undefined {
    const id = optionalString(m, 'series', path);
    if (id === undefined) {
        return undefined;
    }
    const at = `${path}.series`;
    const of = seriesNamed(id, at, read);
    if (of.split !== undefined) {
        throw refuse(at, `${at} "${id}" is a split series, which has a point for each of its values at one position: leave series out.`);
    }
    if (of.series.kind === 'observation') {
        throw refuse(at, `${at} "${id}" is an observation, whose points share positions: leave series out, or name the point by its own label.`);
    }
    return id;
}

// A value as a `where` names it: a date as its day, with its time where it has one, and any other as a `forecast` names it.
function whereText(value: unknown): string {
    const date = temporalDate(value);
    if (date === undefined) {
        return columnText(value);
    }
    const position = positionOfTicks(date.ticks);
    return momentText(position, clockOf(position));
}

// The Forecast Parts of a series drawn from these rows (ADR-0812): those after one another along the axis whose values are one thing.
// Bars take their rows in any order.
function forecastParts(positions: readonly number[], rows: Iterable<number>, expected: readonly (string | undefined)[]): readonly ForecastPart[] {
    const parts: ForecastPart[] = [];
    let before: string | undefined;
    for (const r of [...rows].toSorted((a, b) => elementAt(positions, a) - elementAt(positions, b))) {
        const meaning = expected[r];
        const x = elementAt(positions, r);
        if (meaning !== undefined) {
            const last = parts.at(-1);
            if (last !== undefined && before === meaning) {
                parts[parts.length - 1] = { ...last, to: x };
            } else {
                parts.push({ from: x, to: x, meaning });
            }
        }
        before = meaning;
    }
    return parts;
}

// The chart's series: each the spec names, a split one as a series a value, with its look (ADR-0811).
function placedSeries(read: readonly SeriesRead[]): readonly PlacedSeries[] {
    const splitIn = new Map<string, number>();
    return read.flatMap((own, i): readonly PlacedSeries[] => {
        const { split, line, marker, colourAs, sum, positions, expected, counted } = own;
        const path = `series[${String(i)}]`;
        const series = split === undefined || split.length === 0 ? boxed(own.series, own, [...positions.keys()]) : own.series;
        if (split === undefined) {
            const colour = colourAs === undefined ? series.id : colourOfSeries(read, colourAs, path);
            const keys = { colour, ...(line === undefined ? {} : { lineStyle: line }), ...(marker === undefined ? {} : { marker }) };
            return [{ path, sum, counted, own, value: undefined, series: colourAs === undefined && line === undefined && marker === undefined ? series : { ...series, keys } }];
        }
        if (colourAs !== undefined) {
            throw refuse(`${path}.colourAs`, `${path}.colourAs is not said beside split: each value of the split has a colour of its own.`);
        }
        const drawnAsBars = series.kind === 'amount' || series.kind === 'change' || series.kind === 'distribution' || series.kind === 'span' || series.kind === 'stage' || series.kind === 'task';
        // The panel's splits of bars are counted apart from its others: a bar and a line of one colour are told apart.
        const among = `${drawnAsBars ? 'bars' : 'lines'}/${series.panel === undefined ? '' : series.panel}`;
        const before = splitIn.get(among);
        const nth = before === undefined ? 0 : before;
        splitIn.set(among, nth + 1);
        const lineStyle = !drawnAsBars && line === undefined && nth > 0 ? elementAt(linePatterns, nth % linePatterns.length) : line;
        // No rows, as where a Board checks a spec against what its inputs declare: the series stands, with no points.
        if (split.length === 0) {
            return [{ path, sum, counted, own, value: undefined, series }];
        }
        return split.map(({ value, rows }) => {
            const shape = marker === undefined && (series.kind === 'observation' || series.kind === 'profile') ? value : marker;
            const fullName = `${series.name} · ${value}`;
            // A bar has no pattern to tell a second split's from the first's by, so its values have colours of their own.
            const colour = drawnAsBars && nth > 0 ? fullName : value;
            return {
                path,
                sum,
                own,
                value,
                counted: counted === undefined ? undefined : rows.map(r => itemAt(counted, r)),
                series: {
                    ...boxed(rowsOf(series, rows), own, rows),
                    ...(expected === undefined ? {} : { forecasts: forecastParts(positions, rows, expected) }),
                    ...(own.mirrored?.includes(value) === true ? { mirrored: true } : {}),
                    id: `${series.id}/${value}`,
                    name: read.length === 1 ? value : fullName,
                    keys: { colour, ...(lineStyle === undefined ? {} : { lineStyle }), ...(shape === undefined ? {} : { marker: shape }) },
                },
            };
        });
    });
}

// The colour key of the series `id` names, for one that takes its colour (ADR-0811).
function colourOfSeries(read: readonly SeriesRead[], id: string, path: string): string {
    const at = `${path}.colourAs`;
    const other = read.find(r => r.series.id === id);
    if (other === undefined) {
        throw refuse(at, `${at} "${id}" is no series of this chart: it names the id of the series whose colour it takes, one of ${read.map(r => r.series.id).join(', ')}.`);
    }
    if (other.split !== undefined) {
        throw refuse(at, `${at} "${id}" is a split series, whose values each have a colour of their own.`);
    }
    if (other.colourAs !== undefined) {
        throw refuse(at, `${at} "${id}" takes its own colour from "${other.colourAs}": name the series whose colour it is.`);
    }
    return other.series.id;
}

// A series over some of its rows: everything it holds one of a row goes with the row.
function rowsOf(s: ChartSeriesOptions, rows: readonly number[]): ChartSeriesOptions {
    const pick = <T>(of: readonly T[]): T[] => rows.map(r => itemAt(of, r));
    const bounds = (iv: SeriesInterval): SeriesInterval => ({ ...iv, bounds: pick(iv.bounds) });
    return {
        ...s,
        ...(s.points === undefined ? {} : { points: pick(s.points) }),
        ...(s.bars === undefined ? {} : { bars: pick(s.bars) }),
        ...(s.spans === undefined ? {} : { spans: pick(s.spans) }),
        ...(s.profiles === undefined ? {} : { profiles: pick(s.profiles) }),
        ...(s.parts === undefined ? {} : { parts: pick(s.parts) }),
        ...(s.flows === undefined ? {} : { flows: pick(s.flows) }),
        ...(s.nodes === undefined ? {} : { nodes: pick(s.nodes) }),
        ...(s.tasks === undefined ? {} : { tasks: pick(s.tasks) }),
        ...(s.parts === undefined || s.colourBy === undefined ? {} : { colourBy: { ...s.colourBy, values: pick(s.colourBy.values) } }),
        ...(s.target === undefined ? {} : { target: { ...s.target, values: pick(s.target.values) } }),
        ...(s.interval === undefined ? {} : { interval: bounds(s.interval) }),
        ...(s.xInterval === undefined ? {} : { xInterval: bounds(s.xInterval) }),
        ...(s.details === undefined ? {} : { details: s.details.map(d => ({ ...d, values: pick(d.values) })) }),
    };
}

function notesOf(root: JsonObject): string[] {
    const notes: string[] = [];
    const notesElement = jsonMember(root, 'notes');
    if (notesElement !== undefined) {
        if (!isJsonArray(notesElement)) {
            throw refuse('notes', 'notes is a list of lines.');
        }
        notesElement.forEach((line, n) => {
            if (typeof line !== 'string') {
                throw refuse(`notes[${String(n)}]`, `notes[${String(n)}] is a line of text.`);
            }
            notes.push(line);
        });
    }
    return notes;
}

// Whether a row is marked in a column of true and false, an empty cell being false.
function flagOf(mark: unknown, path: string, handle: string, row: number): boolean {
    if (mark !== null && typeof mark !== 'boolean') {
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds "${cellText(mark)}", which is not true or false.`);
    }
    return mark === true;
}

// A grid axis' values, each row's value among them: numbers and dates in order, labels as the data first
// shows them; one kind a column.
function gridValues(table: ChartData, column: string, path: string, scalePath: string, handle: string, scale: AxisScale | undefined): GridValues {
    const of: (number | string)[] = [];
    let kind: PlacedKind | undefined;
    for (let r = 0; r < table.rowCount; r++) {
        const value = cell(table, column, r, handle);
        let placed: number | string;
        let placedKind: PlacedKind;
        const date = temporalDate(value);
        if (value === null) {
            throw refuse(path, `${path}: row ${String(r + 1)} of "${handle}" has no position; a point needs one.`);
        } else if (date !== undefined) {
            if (date.ticks % ticksPerDay !== 0n) {
                throw refuse(path, `${path}: row ${String(r + 1)} of "${handle}" holds ${cellText(value)}, a time of day; a surface places days.`);
            }
            placed = Number(date.ticks / ticksPerDay);
            placedKind = 'dates';
        } else if (typeof value === 'string') {
            placed = value;
            placedKind = 'labels';
        } else {
            const n = valueOf(value, path, handle, r);
            if (n === null) {
                throw new Error('Internal: a value that is not null read as missing.');
            }
            placed = toNumber(n);
            placedKind = 'numbers';
        }
        kind ??= placedKind;
        if (placedKind !== kind) {
            throw refuse(path, `${path}: row ${String(r + 1)} of "${handle}" holds "${cellText(value)}", but the rows before it hold ${kind}; an axis places one kind of value.`);
        }
        of.push(placed);
    }
    if ((scale === 'proportional' || scale === 'logarithmic') && kind !== undefined && kind !== 'numbers') {
        throw refuse(scalePath, `${scalePath}: only numbers are placed by value; ${path}'s ${kind} are placed evenly, as categories.`);
    }
    const distinct = [...new Set(of)];
    return {
        values: kind === 'labels' ? distinct : distinct.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
        of,
        kind,
    };
}

// How a grid axis writes its values: through the spec's format code, or a date axis its days as dates and the other
// kinds as they are. A date axis here holds day numbers, so a date code writes them through a function of its own.
function writingOf(axis: GridValues, title: string, code: string | undefined, path: string): Pick<SurfaceAxisOptions, 'format' | 'formatCode'> {
    const dates = axis.kind === 'dates';
    if (code !== undefined) {
        const write = defined(path, () => surfaceWriter(title, axis.values, code, dates));
        return dates ? { format: write } : { formatCode: code };
    }
    return dates ? { format: value => (typeof value === 'number' ? isoDate(dateOf(value)) : value) } : {};
}

// The slices a surface is first drawn with (ADR-0969): the axis they hold fixed, and its values, as they are written.
function surfaceSlices(s: JsonObject, path: string): SurfaceAsked['slices'] {
    const given = jsonMember(s, 'slices');
    if (given === undefined) {
        return undefined;
    }
    const at = `${path}.slices`;
    if (!isJsonObject(given)) {
        throw refuse(at, `${at} is a JSON object of the axis its slices hold fixed and the values they are at, such as {"axis": "y", "values": ["1M", "1Y"]}.`);
    }
    known(given, at, surfaceSliceKeys);
    const axis = choice(given, 'axis', at, sliceAxisChoices, 'which axis the slices hold fixed');
    const said = jsonMember(given, 'values');
    const values = isJsonArray(said) ? said.flatMap((v): (number | string)[] => (typeof v === 'string' ? [v] : v instanceof JsonNumber && Number.isFinite(v.double) ? [v.double] : [])) : [];
    if (values.length === 0 || (isJsonArray(said) && values.length < said.length)) {
        throw refuse(`${at}.values`, `${at}.values is a list of the ${axis} values the surface is cut at, one at least, each a number, a text or a date as the data writes it.`);
    }
    return { axis, values };
}

// What a spec asks for, where a reader is called only as it does.
function the<T>(asked: T | undefined): T {
    if (asked === undefined) {
        throw new Error('Internal: read for a spec that does not ask for it.');
    }
    return asked;
}

function writePlaced(value: number | string, kind: PlacedKind | undefined): string {
    if (typeof value === 'string') {
        return value;
    }
    return kind === 'dates' ? momentText(value, clockOf(value)) : roundTrip(value);
}

function indexIn(index: ReadonlyMap<number | string, number>, value: number | string): number {
    const at = index.get(value);
    if (at === undefined) {
        throw new Error(`Internal: ${String(value)} is not among the axis' values.`);
    }
    return at;
}

function meshPosition(value: unknown, path: string, handle: string, row: number): number {
    const v = valueOf(value, path, handle, row);
    if (v === null) {
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" has no position; a node needs one in the plane.`);
    }
    return toNumber(v);
}

function colourOf(c: JsonValue, path: string, handle: string, table: ChartData, keys: readonly string[] = colourKeys): PointColour {
    if (!isJsonObject(c)) {
        throw refuse(path, `${path} is a JSON object.`);
    }
    known(c, path, keys);
    const column = requiredColumn(c, 'column', path, handle, table);
    const diverging = choice(c, 'scale', path, colourScaleChoices, 'how the colours run');
    let centre: number | undefined;
    const centreElement = jsonMember(c, 'centre');
    if (centreElement !== undefined) {
        if (!diverging) {
            throw refuse(`${path}.centre`, `${path}.centre belongs to a diverging scale; a sequential one runs from the lowest value to the highest.`);
        }
        if (!(centreElement instanceof JsonNumber) || !Number.isFinite(centreElement.double)) {
            throw refuse(`${path}.centre`, `${path}.centre is a finite number.`);
        }
        centre = centreElement.double;
    } else if (diverging) {
        throw refuse(`${path}.centre`, `${path}.centre is missing: a diverging scale says the value that means nothing, such as 0 for a P&L or 1 for a ratio.`);
    }
    const title = optionalString(c, 'title', path) ?? column;
    return { title, values: columnValues(table, column, `${path}.column`, handle), ...(centre === undefined ? {} : { centre }) };
}

// A series' interval: a lower and an upper bound a row, at the row's position (ADR-0303, ADR-0304).
function readInterval(iv: JsonValue, path: string, handle: string, table: ChartData, positions: readonly number[],
    bound: (value: unknown, path: string, row: number) => ChartValue | null): SeriesInterval {
    if (!isJsonObject(iv)) {
        throw refuse(path, `${path} is a JSON object.`);
    }
    known(iv, path, intervalKeys);
    const lower = requiredColumn(iv, 'lower', path, handle, table);
    const upper = requiredColumn(iv, 'upper', path, handle, table);
    const meaning = optionalString(iv, 'meaning', path);
    if (meaning === undefined || meaning.trim() === '') {
        throw missing(path, 'meaning', 'what the bounds are, such as 95% CI, ±1σ or Bid–Ask; an interval that does not say is not drawn');
    }
    const style = jsonMember(iv, 'style') === undefined ? 'whiskers' : choice(iv, 'style', path, intervalStyleChoices, 'how the bounds are drawn');
    const bounds: IntervalBound[] = [];
    for (let r = 0; r < table.rowCount; r++) {
        const low = bound(cell(table, lower, r, handle), `${path}.lower`, r);
        bounds.push({ x: elementAt(positions, r), lower: low, upper: bound(cell(table, upper, r, handle), `${path}.upper`, r) });
    }
    return { meaning, bounds, style };
}

// The columns an observation's tooltip says, each one value a row written as the table holds it (ADR-0321).
// The labels a series writes beside its points (ADR-0813), refused where its kind has no such point.
function pointLabelsOf(l: JsonValue, path: string, kind: SeriesKind, kindText: string): PointLabels {
    if (!isJsonObject(l)) {
        throw refuse(path, `${path} is a JSON object: the points that carry a label, and what each says.`);
    }
    known(l, path, pointLabelKeys);
    const at = named(l, 'at', path, labelAts, 'the points that carry a label, such as ["last", "highest"]');
    at.forEach((a, n) => {
        if (kind === 'observation' && (a === 'first' || a === 'last')) {
            throw refuse(`${path}.at[${String(n)}]`, `${path}.at[${String(n)}] "${a}" is no point of an ${kindText}, whose points have no order: it takes highest, lowest or all.`);
        }
        if (kind === 'priceRange' && a === 'all') {
            throw refuse(`${path}.at[${String(n)}]`, `${path}.at[${String(n)}] "all" would write one of the four prices each candle holds: a ${kindText} takes first, last, highest or lowest.`);
        }
    });
    return { at, ...(jsonMember(l, 'text') === undefined ? {} : { text: named(l, 'text', path, labelTexts, 'what each label says, such as ["series", "value"]') }) };
}

// A list of one or more of a few words.
function named<T extends string>(o: JsonObject, key: string, path: string, words: readonly T[], what: string): readonly T[] {
    const list = jsonMember(o, key);
    if (!isJsonArray(list) || list.length === 0) {
        throw refuse(`${path}.${key}`, `${path}.${key} is missing: it lists ${what}.`);
    }
    return list.map((v, n) => {
        const word = words.find(w => w === v);
        if (word === undefined) {
            throw refuse(`${path}.${key}[${String(n)}]`, `${path}.${key}[${String(n)}] is not known: it is one of ${words.join(', ')}.`);
        }
        return word;
    });
}

function detailsOf(t: JsonValue, path: string, kind: SeriesKind, handle: string, table: ChartData): PointDetail[] {
    if (kind !== 'observation') {
        throw refuse(path, `${path} belongs to an observation, whose tooltip names one point; a line's tooltip reads every series at a position.`);
    }
    if (!isJsonArray(t)) {
        throw refuse(path, `${path} is a list of the columns its tooltip says.`);
    }
    const details: PointDetail[] = [];
    t.forEach((c, n) => {
        const at = `${path}[${String(n)}]`;
        if (typeof c !== 'string') {
            throw refuse(at, `${at} names a column, as text.`);
        }
        if (!table.columns.includes(c)) {
            throw refuse(at, `${at}: "${handle}" has no column "${c}"; its columns are ${table.columns.join(', ')}.`);
        }
        if (details.some(d => d.title === c)) {
            throw refuse(at, `${at} names "${c}" twice.`);
        }
        const values: (string | null)[] = [];
        for (let r = 0; r < table.rowCount; r++) {
            const v = cell(table, c, r, handle);
            values.push(v === null ? null : cellText(v));
        }
        details.push({ title: c, values });
    });
    return details;
}

// A key is compared as its text, so a key read as a number in one table meets the same key in another.
function keyOf(value: unknown, path: string, handle: string, row: number): string {
    if (value === null) {
        throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" has no key.`);
    }
    return cellText(value);
}

function columnValues(table: ChartData, column: string, path: string, handle: string): (ChartValue | null)[] {
    const values: (ChartValue | null)[] = [];
    for (let r = 0; r < table.rowCount; r++) {
        values.push(valueOf(cell(table, column, r, handle), path, handle, r));
    }
    return values;
}

// A table's value, checked at the boundary: a table that answers `undefined` has broken its contract, where a
// missing value is `null`.
function cell(table: ChartData, column: string, row: number, handle: string): unknown {
    const value = table.value(column, row);
    if (value === undefined) {
        throw new TypeError(`"${handle}" answered undefined for row ${String(row + 1)} of its column "${column}"; a missing value is null.`);
    }
    return value;
}

// A value as a chart holds it (ADR-0251): a double as a number, a whole number exactly as a bigint, a decimal
// as the number that writes the same digits, or a bigint where it has none after the point.
function valueOf(value: unknown, path: string, handle: string, row: number): ChartValue | null {
    if (value === null) {
        return null;
    }
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) {
            throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" is ${cellText(value)}, which is no number; a missing value is null, drawn as a gap.`);
        }
        return value;
    }
    if (typeof value === 'bigint') {
        return value;
    }
    const decimal = asDecimal(value);
    if (decimal !== undefined) {
        const held = decimalValue(decimal);
        if (held === undefined) {
            // A chart value has no decimal of its own; one a number cannot write digit for digit is refused,
            // never rounded into a figure the cell does not show (spine rule 1).
            throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds ${decimalText(decimal)}, which a chart value cannot hold digit for digit; a decimal is drawn with every digit it holds, or not at all.`);
        }
        return held;
    }
    throw refuse(path, `${path}: row ${String(row + 1)} of "${handle}" holds "${cellText(value)}", which is not a number.`);
}

// A Snapshot's decimal, `{ mantissa, scale }`, recognised by its shape as @ex-grid/data recognises one.
export function asDecimal(value: unknown): SnapshotDecimal | undefined {
    if (typeof value !== 'object' || value === null) {
        return undefined;
    }
    const mantissa: unknown = Reflect.get(value, 'mantissa');
    const scale: unknown = Reflect.get(value, 'scale');
    return typeof mantissa === 'bigint' && typeof scale === 'number' && Number.isInteger(scale) && scale >= 0 && scale <= 28
        ? { mantissa, scale }
        : undefined;
}

// The decimal as a chart value: a whole one as a bigint; one with places as the number whose shortest digits
// are the decimal's own, or `undefined` where no number writes them.
function decimalValue(decimal: SnapshotDecimal): ChartValue | undefined {
    let mantissa = decimal.mantissa;
    let scale = decimal.scale;
    while (scale > 0 && mantissa % 10n === 0n) {
        mantissa /= 10n;
        scale -= 1;
    }
    if (scale === 0) {
        return mantissa;
    }
    const n = Number(decimalText({ mantissa, scale }));
    const written = Math.abs(n).toExponential();
    const match = /^(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(written);
    if (match === null) {
        throw new Error(`Internal: ${written} is not a number in exponent form.`);
    }
    const [, first = '', rest = '', exponent = ''] = match;
    const digits = BigInt(first + rest);
    const places = rest.length - Number(exponent);
    const signed = mantissa < 0n ? -digits : digits;
    return places === scale && signed === mantissa ? n : undefined;
}

// A value written into a sentence as C#'s `Convert.ToString(value, CultureInfo.InvariantCulture)` writes it.
export function cellText(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    if (typeof value === 'number') {
        return roundTrip(value);
    }
    if (typeof value === 'bigint') {
        return value.toString();
    }
    // C# writes a bool as `True` or `False`.
    if (typeof value === 'boolean') {
        return value ? 'True' : 'False';
    }
    const decimal = asDecimal(value);
    if (decimal !== undefined) {
        return decimalText(decimal);
    }
    const date = temporalDate(value);
    if (date !== undefined) {
        const day = dateOf(Number(date.ticks / ticksPerDay));
        const written = `${two(day.month)}/${two(day.day)}/${String(day.year).padStart(4, '0')}`;
        if (!date.withTime) {
            return written;
        }
        const seconds = Number((date.ticks % ticksPerDay) / 10_000_000n);
        return `${written} ${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
    }
    // Any other value is named by its kind, as C# names an object it cannot write by its type.
    return Object.prototype.toString.call(value);
}

function two(n: number): string {
    return String(n).padStart(2, '0');
}

const ticksPerDay = 864_000_000_000n;

// A Temporal `PlainDate` (C#'s DateOnly) or `PlainDateTime` (DateTime), as its ticks since 0001-01-01.
export function temporalDate(value: unknown): { readonly ticks: bigint; readonly withTime: boolean } | undefined {
    if (typeof value !== 'object' || value === null) {
        return undefined;
    }
    const ticks = ticksOfTemporal(value);
    return ticks === undefined ? undefined : { ticks, withTime: Object.prototype.toString.call(value) === '[object Temporal.PlainDateTime]' };
}

function requiredColumn(s: JsonObject, key: string, path: string, handle: string, table: ChartData): string {
    const name = optionalColumn(s, key, path, handle, table);
    if (name === undefined) {
        throw missing(path, key, 'the column it is read from');
    }
    return name;
}

function optionalColumn(s: JsonObject, key: string, path: string, handle: string, table: ChartData): string | undefined {
    const name = optionalString(s, key, path);
    if (name === undefined) {
        return undefined;
    }
    if (!table.columns.includes(name)) {
        throw refuse(`${path}.${key}`, `${path}.${key}: "${handle}" has no column "${name}"; its columns are ${table.columns.join(', ')}.`);
    }
    return name;
}

function defined<T>(path: string, define: () => T): T {
    try {
        return define();
    } catch (error) {
        if (error instanceof ChartRefusedError) {
            throw refuse(path, path === '' ? error.message : `${path}: ${error.message}`);
        }
        throw error;
    }
}

// The stretches the vertical axes leave out (ADR-0945).
function axisBreaksOf(list: JsonValue): AxisBreak[] {
    if (!isJsonArray(list)) {
        throw refuse('axisBreaks', 'axisBreaks is a list of breaks, each with its axis, such as [{"axis": "left"}].');
    }
    return list.map((b, i) => {
        const path = `axisBreaks[${String(i)}]`;
        if (!isJsonObject(b)) {
            throw refuse(path, `${path} is a JSON object.`);
        }
        known(b, path, axisBreakKeys);
        const axis = jsonMember(b, 'axis') === undefined ? 'left' : choice(b, 'axis', path, sideChoices, 'the vertical axis it is on');
        const panel = optionalString(b, 'panel', path);
        const ends = (['from', 'to'] as const).flatMap((key): (readonly [key: string, value: number])[] =>
            (jsonMember(b, key) === undefined ? [] : [[key, writtenPlace(jsonMember(b, key), `${path}.${key}`, 'numbers', '')]]));
        return { axis, ...(panel === undefined ? {} : { panel }), ...Object.fromEntries(ends) };
    });
}

function known(o: JsonObject, path: string, keys: readonly string[]): void {
    for (const name of jsonMemberNames(o)) {
        if (!keys.includes(name)) {
            const at = path === '' ? name : `${path}.${name}`;
            const value = jsonMember(o, name);
            // A Reference Line's, an axis break's (ADR-0945) and an Event Mark's own places take what the spec writes (ADR-0814, ADR-0815), the bins their width (ADR-0903), a target its values (ADR-0909), an indicator
            // what it is computed over (ADR-0940), a form its box (ADR-0943), an outline its bandwidth (ADR-0947) and an order how many names it keeps (ADR-0904), so there the sentence would send an AI the wrong way.
            const numbers = !path.startsWith('referenceLines[') && !path.startsWith('axisBreaks[') && !path.startsWith('eventMarks[') && !path.startsWith('sketches[') && path !== 'axis.bins' && path !== 'axis.order' && !path.includes('.target') && !path.includes('.indicators[') && !path.endsWith('.form') && !path.endsWith('.outline') && path !== 'gauge' && path !== 'polar' && path !== 'map' && (value instanceof JsonNumber || isJsonArray(value)) ? ' a spec holds no values of the data, only the columns they are read from;' : '';
            throw refuse(at, `${at} is not part of a Chart Spec:${numbers} ${path === '' ? 'a spec' : path} takes ${keys.join(', ')}.`);
        }
    }
}

function objectMember(o: JsonObject, key: string, path: string): JsonObject {
    const at = path === '' ? key : `${path}.${key}`;
    const e = jsonMember(o, key);
    if (e === undefined) {
        throw refuse(at, `${at} is missing.`);
    }
    if (!isJsonObject(e)) {
        throw refuse(at, `${at} is a JSON object.`);
    }
    return e;
}

// A text member, `undefined` where it is absent or null.
function optionalString(o: JsonObject, key: string, path: string): string | undefined {
    const e = jsonMember(o, key);
    if (e === undefined || e === null) {
        return undefined;
    }
    if (typeof e === 'string') {
        return e;
    }
    const at = path === '' ? key : `${path}.${key}`;
    throw refuse(at, `${at} is text, not ${kindOf(e)}.`);
}

function requiredString(o: JsonObject, key: string, path: string, what: string): string {
    const text = optionalString(o, key, path);
    if (text === undefined) {
        throw missing(path, key, what);
    }
    return text;
}

// A JSON value's kind as System.Text.Json's `JsonValueKind` names it, in lower case.
function kindOf(e: JsonValue): string {
    if (e === null) {
        return 'null';
    }
    if (typeof e === 'boolean') {
        return e ? 'true' : 'false';
    }
    if (typeof e === 'string') {
        return 'string';
    }
    if (e instanceof JsonNumber) {
        return 'number';
    }
    return isJsonArray(e) ? 'array' : 'object';
}

function optionalFinite(o: JsonObject, key: string, path: string): number | undefined {
    const given = jsonMember(o, key);
    if (given === undefined) {
        return undefined;
    }
    if (!(given instanceof JsonNumber) || !Number.isFinite(given.double)) {
        throw refuse(`${path}.${key}`, `${path}.${key} is a finite number.`);
    }
    return given.double;
}

function optionalBool(o: JsonObject, key: string, path: string): boolean | undefined {
    const e = jsonMember(o, key);
    if (e === undefined || e === null) {
        return undefined;
    }
    if (typeof e !== 'boolean') {
        const at = path === '' ? key : `${path}.${key}`;
        throw refuse(at, `${at} is true or false.`);
    }
    return e;
}

function choice<T>(o: JsonObject, key: string, path: string, choices: ReadonlyMap<string, T>, what: string): T {
    const at = path === '' ? key : `${path}.${key}`;
    const names = [...choices.keys()].join(', ');
    const text = optionalString(o, key, path);
    if (text === undefined) {
        throw refuse(at, `${at} is missing: it says ${what}, one of ${names}.`);
    }
    const chosen = choices.get(text);
    if (chosen === undefined) {
        throw refuse(at, `${at} "${text}" is not known: it is one of ${names}.`);
    }
    return chosen;
}

function missing(path: string, key: string, what: string): ChartSpecRefusedError {
    return refuse(`${path}.${key}`, `${path}.${key} is missing: ${what}.`);
}

function refuse(path: string, message: string): ChartSpecRefusedError {
    return new ChartSpecRefusedError(path, message);
}
