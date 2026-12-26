// The Chart Definition and the Surface Definition as Blazor's ExChart writes them (ADR-0370 section 1): the C#
// records, member for member, in the Script Core's spelling, read back into the Script Core's own definitions, which
// check them again. Nothing here decides how a chart is drawn; it only reads what .NET wrote.
//
// Three things in a C# definition are not data. A value keeps the type it was handed in, so a decimal 3.30 is written
// "3.30" where a number would be "3.3"; a series, an axis or a surface may carry a Consumer's Format, a .NET function;
// and a point may carry a Row Key, any .NET object. A function cannot cross, so .NET writes every value the chart
// holds through it once and sends the texts that differ from the Script Core's own writing (`texts`), and the chart
// writes each value by them. .NET refuses, by name, a function the chart would ask of a value it does not hold, such
// as a tick between the data's positions, rather than send a writer that would answer some values its own way
// (spine rule 1); an Excel format code crosses as itself in its place, read by the Script Core's own reader (ADR-0420). A series
// sampled from one of the family's interpolations or fits crosses as what it was made from, and is made again here by the
// Script Core's twin of its method (ADR-0420 section 4). A Row Key crosses as the JSON value .NET chose for it, which the click hands back.

import { ChartDefinition, FittedCurve, interpolateLinear, interpolateNaturalCubicSpline, SurfaceAxis, SurfaceDefinition } from '@ex-grid/chart';
import type {
    AppearanceKeys, AxisBreak, AxisScale, AxisValues, CandlePeriod, ChartEdge, ChartPeriodChoice, ChartPoint, ChartSeriesOptions, ChartUpdate, ChartValue, Distribution, EventMark, FlowShape, GaugeShape, NodeShape, ForecastPart, IntervalBound,
    HeatMap, IntervalStyle, MapDrawing, MapExtent, MapOutline, MapPlace, NamedPosition, OutlineWidths, PartShape, PixelSummary, PointColour, PointDetail, PointLabels, PointSize, PriceBar, PriceBoxes, ProfileDrawing, ProfileShape, ReferenceAxis, ReferenceLine, ReferenceTone, RoundShape, Segment, SeriesInterval, SeriesKind, StageShape, StepSide, AxisSide, WalkPart,
    SelectedPoint, SeriesSampler, SurfaceColourOptions, SurfaceNode, SurfaceSide, SurfaceSlice, SurfaceTriangle, SurfaceValue, FitSpace,
} from '@ex-grid/chart';
import { keyOf, noScripts, samplerBy, writerBy as scriptWriterBy, type ScriptCalls, type WireScript } from './scripts';

/** A number as .NET writes one JSON cannot hold: its name. */
export type WireNumber = number | 'NaN' | 'Infinity' | '-Infinity';

/** A value that may be missing. */
export type WireValue = WireNumber | null;

/** A Row Key as .NET sends it: text, a number or a Boolean, which a click hands back as it came. */
export type WireRow = string | number | boolean;

/** Texts .NET wrote a value with, where they differ from the Script Core's own: each value and its text. */
export type WireTexts = readonly (readonly [value: WireNumber, text: string])[];

/** The horizontal axis. */
export interface WireAxis {
    readonly values: AxisValues;
    readonly title: string;
    readonly scale: AxisScale | null;
    readonly labels: readonly string[];
    /** For each label, the names of the groups its position stands in, outermost first; empty where none is in any (ADR-0755). */
    readonly groups: readonly (readonly string[])[];
    readonly named: readonly (readonly [position: WireNumber, label: string])[];
    readonly daysPerYear: number;
    readonly packed: boolean;
    /** Whether the positions run down the chart's left side (ADR-0753). */
    readonly down: boolean;
    /** The positions that open into what is under them (ADR-0937); empty for none. */
    readonly opens: readonly number[];
    /** The buttons that show a stretch at the end of the data (ADR-0939); empty for none. */
    readonly periods: readonly ChartPeriodChoice[];
    /** Whether a Navigator stands under the plots (ADR-0934). */
    readonly navigator: boolean;
    /** Whether the pointer's place is written on the axes (ADR-0818). */
    readonly crosshair: boolean;
    readonly grouped: boolean;
    /** How wide the bins are that it is divided into; null for none (ADR-0903). */
    readonly binWidth: number | null;
    /** The Excel format code its positions are written by, which the Script Core reads as C# does (ADR-0420). */
    readonly formatCode: string | null;
    /** The Consumer's function its positions are written by (ADR-0420 section 3). */
    readonly formatScript: WireScript | null;
}

/** An Interval's bounds, each `[x, lower, upper]`. */
export interface WireInterval {
    readonly meaning: string;
    readonly style: IntervalStyle;
    readonly bounds: readonly (readonly [x: WireNumber, lower: WireValue, upper: WireValue])[];
}

/**
 * What a series sampled from one of the family's own curves was made from (ADR-0420 section 4): an interpolation's
 * points, or a fit's members, from which the Script Core makes the same curve again.
 */
export type WireMadeFrom =
    | { readonly kind: 'linear' | 'naturalCubicSpline'; readonly xs: readonly WireNumber[]; readonly ys: readonly WireNumber[] }
    | { readonly kind: 'script'; readonly module: string; readonly export: string }
    | {
        readonly kind: 'fit'; readonly method: string; readonly coefficients: readonly WireNumber[]; readonly rSquared: WireNumber;
        readonly count: number; readonly from: WireNumber; readonly to: WireNumber; readonly space: FitSpace;
    };

/** A series' sampler: the range it is asked over, and the curve it asks. */
export interface WireSampler {
    readonly from: WireNumber;
    readonly to: WireNumber;
    readonly madeFrom: WireMadeFrom;
}

/** Points as columns: `x` and `y` one entry a point, `names`, `rows` and `parts` too where any point has one. */
export interface WirePoints {
    readonly x: readonly WireNumber[];
    readonly y: readonly WireValue[];
    readonly names: readonly (string | null)[] | null;
    readonly rows: readonly (WireRow | null)[] | null;
    /** What each point of a Change is in its walk, `null` where every one is a change (ADR-0751). */
    readonly parts: readonly WalkPart[] | null;
}

/** A Price Range's row. */
export type WireBar = readonly [x: WireNumber, open: WireValue, high: WireValue, low: WireValue, close: WireValue, volume: WireValue];

/** One series, with its points. */
export interface WireSeries extends WirePoints {
    readonly id: string;
    readonly name: string;
    readonly kind: SeriesKind;
    readonly step: StepSide;
    /** Until when, or since when, a Level holds each of its values, `null` for one that does not (ADR-0944). */
    readonly held: StepSide | null;
    readonly axis: AxisSide;
    readonly panel: string;
    /** The Stack an Amount stands in, `null` for none (ADR-0750). */
    readonly stack: string | null;
    readonly share: boolean;
    /** Whether an Amount's bars run the other way from zero (ADR-0955). */
    readonly mirrored: boolean;
    /** The Excel format code its values are written by (ADR-0420); it then carries no `texts`. */
    readonly formatCode: string | null;
    /** The Consumer's function its values are written by (ADR-0420 section 3); it then carries no `texts`. */
    readonly formatScript: WireScript | null;
    readonly keys: { readonly colour: string; readonly lineStyle: string | null; readonly marker: string | null } | null;
    readonly fromZero: boolean | null;
    readonly interpolated: boolean;
    readonly segments: readonly { readonly from: WireNumber; readonly to: WireNumber; readonly method: string; readonly extrapolated: boolean }[];
    /** Its Forecast Parts, an end every point is before as `'Infinity'` (ADR-0812). */
    readonly forecasts: readonly { readonly from: WireNumber; readonly to: WireNumber; readonly meaning: string }[];
    /** The labels beside its points, `null` where it asks for none (ADR-0813). */
    readonly pointLabels: Required<PointLabels> | null;
    /** The curve it is sampled from, `null` for a series of points. */
    readonly sampler: WireSampler | null;
    readonly colourBy: { readonly title: string; readonly values: readonly WireValue[]; readonly centre: number | null } | null;
    readonly sizeBy: { readonly title: string; readonly values: readonly WireValue[] } | null;
    readonly details: readonly { readonly title: string; readonly values: readonly (string | null)[] }[];
    readonly edges: readonly (readonly [from: WireRow, to: WireRow])[];
    /** A Price Range's rows; `null` for any other series. */
    readonly bars: readonly WireBar[] | null;
    /** A Distribution's boxes and what they say, `null` for any other series (ADR-0907). */
    readonly distribution: {
        readonly whiskers: string;
        readonly quartiles: string;
        readonly missing: number;
        /** How its outlines were estimated, empty where it has none (ADR-0947). */
        readonly density: string;
        readonly widths: OutlineWidths;
        readonly boxes: readonly (readonly [x: WireNumber, low: WireValue, lowerQuartile: WireValue, median: WireValue, upperQuartile: WireValue, high: WireValue, mean: WireValue,
            count: number | null, beyond: readonly WireValue[], outline: readonly (readonly [value: WireValue, density: number])[], values: readonly WireValue[]])[];
    } | null;
    /** A Span series' two values at each position, `null` for any other series (ADR-0908). */
    readonly spans: readonly (readonly [x: WireNumber, from: WireValue, to: WireValue])[] | null;
    /** What the two ends of its Spans are called, `null` where they have no names. */
    readonly ends: readonly [from: string, to: string] | null;
    /** A Profile series' rows, each its values, its name and its Row Key; `null` for any other series (ADR-0949). */
    readonly profiles: readonly (readonly [values: readonly WireValue[], name: string | null, row: WireRow | null])[] | null;
    /** A Part series' parts, each its names under the series, its value and its Row Key; `null` for any other series (ADR-0950). `parts` is a Change's. */
    readonly tree: readonly (readonly [path: readonly string[], value: WireValue, row: WireRow | null])[] | null;
    /** A Flow series' flows, each the names it runs between, its value and its Row Key; `null` for any other series (ADR-0951). */
    readonly flows: readonly (readonly [from: string, to: string, value: WireValue, row: WireRow | null])[] | null;
    /** The Nodes of a series of them, each its name, what it says beside that, its value and its Row Key; `null` for any other series (ADR-0954). */
    readonly nodes: readonly (readonly [name: string, detail: string | null, value: WireValue, row: WireRow | null])[] | null;
    /** The tasks of a series of them, each its row's name, from when to when, whether it is a milestone, how much of it is done, what is written in it, its heading and its Row Key; `null` for any other series (ADR-0962). */
    readonly tasks: readonly (readonly [
        name: string, from: WireNumber, to: WireNumber | null, milestone: boolean, done: WireNumber | null, label: string | null, group: string | null, row: WireRow | null,
    ])[] | null;
    /** What an Amount's bars are read against, `null` where nothing (ADR-0909). */
    readonly target: { readonly name: string; readonly values: readonly (readonly [x: WireNumber, value: WireValue])[] } | null;
    readonly mergeTo: CandlePeriod | null;
    /** The boxes a Price Range is drawn in, `null` where it draws candles (ADR-0943). */
    readonly inBoxes: { readonly size: WireNumber; readonly as: PriceBoxes['as'] } | null;
    readonly interval: WireInterval | null;
    readonly xInterval: WireInterval | null;
    /** Each thinned pixel, `[from, to, min, max, count]`. */
    readonly thinned: readonly (readonly [from: WireNumber, to: WireNumber, min: WireNumber, max: WireNumber, count: number])[];
    /** How its values are written where that is not the Script Core's own writing; empty where none is yet and one that comes may be, and `null` where none can be. */
    readonly texts: WireTexts | null;
}

/** What came for a chart since the browser had it (ADR-0938), as `ChartUpdate` says it: `null` for what it leaves as it was. */
export interface WireUpdate {
    /** The points by series, and the texts of the values they brought where the series is written by texts. */
    readonly points: readonly (WirePoints & { readonly id: string; readonly texts: WireTexts | null })[];
    readonly bars: readonly { readonly id: string; readonly bars: readonly WireBar[] }[];
    readonly from: WireNumber | null;
    readonly referenceLines: readonly WireReferenceLine[] | null;
    readonly eventMarks: readonly WireEventMark[] | null;
    readonly notes: readonly string[] | null;
}

/** The updates that came since, in turn, and, where most of the texts sent so far are of values let go of, those of the values still held by series: a stream has no end. */
export interface WireUpdates {
    readonly each: readonly WireUpdate[];
    readonly texts: readonly { readonly id: string; readonly texts: WireTexts }[] | null;
}

/** A line the chart's values are read against (ADR-0814). */
export interface WireReferenceLine {
    readonly name: string;
    /** The value it stands at, or `null` for a band. */
    readonly at: WireValue;
    readonly from: WireValue;
    readonly to: WireValue;
    readonly axis: ReferenceAxis;
    readonly panel: string | null;
    readonly tone: ReferenceTone | null;
    readonly reach: boolean;
    readonly method: string | null;
}

/** A stretch a vertical axis leaves out (ADR-0945), its ends `null` where the chart finds it. */
export interface WireAxisBreak {
    readonly axis: AxisSide;
    readonly panel: string;
    readonly from: WireValue;
    readonly to: WireValue;
}

/** Something that happened at a position of the chart (ADR-0815). */
export interface WireEventMark {
    readonly at: WireNumber;
    readonly name: string;
    readonly text: string | null;
    readonly series: string | null;
    readonly tone: ReferenceTone | null;
}

/** A Chart Definition. */
export interface WireDefinition {
    readonly axis: WireAxis;
    readonly series: readonly WireSeries[];
    readonly referenceLines: readonly WireReferenceLine[];
    readonly axisBreaks: readonly WireAxisBreak[];
    readonly eventMarks: readonly WireEventMark[];
    readonly stackLabels: Required<PointLabels> | null;
    readonly panelHeights: Readonly<Record<string, number>>;
    readonly panelScales: Readonly<Record<string, AxisScale>>;
    readonly yScale: AxisScale | null;
    readonly round: RoundShape | null;
    readonly firstKeys: readonly NonNullable<WireSeries['keys']>[];
    readonly heatMap: { readonly centre: number | null; readonly title: string | null } | null;
    /** How its Profiles are drawn, `null` where it has none (ADR-0949). */
    readonly profiles: { readonly as: ProfileShape; readonly columns: readonly { readonly formatCode: string | null; readonly names: readonly string[] | null; readonly reversed: boolean }[] } | null;
    /** How its Parts are drawn, `null` where it has none (ADR-0950). */
    readonly parts: { readonly as: PartShape; readonly title: string } | null;
    /** How its Flows are drawn and what their values are, `null` where it has none (ADR-0951, ADR-0953). */
    readonly flows: { readonly as: FlowShape; readonly title: string } | null;
    /** How its Stages are drawn, `null` where it has none (ADR-0952). */
    readonly stages: { readonly as: StageShape; readonly title: string } | null;
    /** How its names stand around a middle, `null` where they do not (ADR-0960). */
    readonly polar: { readonly fill: boolean; readonly from: number | null; readonly to: number | null } | null;
    /** The map its names stand on, `null` where they stand on none (ADR-0961). */
    readonly map: WireMap | null;
    /** How its series is read on dials, `null` where it is not (ADR-0959). */
    readonly gauge: { readonly as: GaugeShape; readonly from: number | null; readonly to: number | null } | null;
    /** How its Nodes are drawn and the Edges that join them, `null` where it has none (ADR-0954). */
    readonly nodes: {
        readonly as: NodeShape;
        readonly title: string;
        readonly edges: readonly (readonly [from: WireRow, to: WireRow, text: string | null])[];
        readonly directed: boolean;
        readonly across: boolean | null;
    } | null;
    /** What waits for what among its tasks, and the series that is said of, `null` where it has none (ADR-0962). */
    readonly tasks: { readonly links: readonly (readonly [from: WireRow, to: WireRow])[]; readonly among: readonly string[] | null } | null;
    readonly notes: readonly string[];
    /** The chart of everything there is, where this one holds a part of it (ADR-0934). */
    readonly whole: WireDefinition | null;
}

/** The outline of a region of a map: its name, and its rings of longitudes and latitudes in turn. */
export type WireOutline = readonly [name: string, ...rings: (readonly number[])[]];

/** The map a chart's names stand on (ADR-0961). */
export interface WireMap {
    /** `null` where they are those the last {@link WireChart} to carry any brought: a map of the world is not sent again for each day's figures. */
    readonly outlines: readonly WireOutline[] | null;
    readonly places: readonly MapPlace[];
    readonly centre: number | null;
    readonly title: string | null;
    readonly extent: MapExtent | null;
}

/** One axis of a surface's grid. */
export interface WireSurfaceAxis {
    readonly title: string;
    readonly values: readonly SurfaceValue[];
    readonly scale: AxisScale;
    /** How its values are written. */
    readonly writing: WireSurfaceWriting;
    /** The number code its values and ticks are written by (ADR-0420); it then carries no texts. */
    readonly formatCode: string | null;
    /** The Consumer's function its values and ticks are written by (ADR-0420 section 3). */
    readonly formatScript: WireScript | null;
}

/** How a surface axis writes its values: `null` as the Script Core does, `plain` as a sampled surface's axis does, or
 * by the text .NET wrote each of its values with, where any differs from the Script Core's own, a tick between them
 * written plainly, as C# writes a tick on an axis with no Format of the Consumer's. */
export type WireSurfaceWriting = null | 'plain' | readonly (readonly [value: SurfaceValue, text: string])[];

/** What every form of surface says of its values. */
interface WireSurfaceScale {
    readonly zTitle: string;
    readonly zScale: AxisScale;
    readonly centre: number | null;
    /** Whether it is first seen flat, and the values its contour lines are drawn at, `null` for round ones (ADR-0948). */
    readonly flat: boolean;
    readonly contours: readonly number[] | null;
    /** What its faces are coloured by where that is not their height, and how it is drawn (ADR-0967). */
    readonly colour: {
        readonly title: string;
        readonly values: readonly (readonly WireValue[])[];
        readonly texts: WireTexts | null;
        readonly formatCode: string | null;
        readonly formatScript: WireScript | null;
        readonly centre: number | null;
    } | null;
    readonly wireframe: boolean;
    readonly floorContours: boolean;
    /** What stands beside it (ADR-0968). */
    readonly compared: { readonly title: string; readonly values: readonly (readonly WireValue[])[] } | null;
    readonly difference: boolean;
    readonly quotes: readonly { readonly x: SurfaceValue; readonly y: SurfaceValue; readonly z: WireNumber; readonly name: string | null }[];
    readonly levels: readonly { readonly value: WireNumber; readonly name: string; readonly tone: ReferenceTone | null }[];
    /** The slices first drawn beside it, and where it is first looked at from, `null` for a corner (ADR-0969). */
    readonly slices: readonly SurfaceSlice[];
    readonly seenFrom: SurfaceSide | null;
    /** How its values are written where that is not the Script Core's own writing, or `null` for none. */
    readonly zTexts: WireTexts | null;
    /** The code its values are written by (ADR-0420); it then carries no texts. */
    readonly zFormatCode: string | null;
    /** The Consumer's function its values are written by (ADR-0420 section 3); it then carries no texts. */
    readonly zFormatScript: WireScript | null;
    readonly notes: readonly string[];
}

/** A surface of a grid, a Consumer's function sampled into one included. */
export interface WireSurfaceGrid extends WireSurfaceScale {
    readonly form: 'grid';
    readonly x: WireSurfaceAxis;
    readonly y: WireSurfaceAxis;
    readonly z: readonly (readonly WireValue[])[];
    readonly method: string | null;
    readonly interpolated: readonly (readonly boolean[])[] | null;
    /** Whether its axes' values are where a function was sampled (ADR-0967). */
    readonly sampled: boolean;
}

/** A surface on the Consumer's own triangles. */
export interface WireSurfaceTriangles extends WireSurfaceScale {
    readonly form: 'triangles';
    readonly xTitle: string;
    readonly yTitle: string;
    readonly xScale: AxisScale;
    readonly yScale: AxisScale;
    /** How each axis writes its values: as the Script Core does, or plainly; its ticks lie between the nodes, so .NET
     * sends no texts for them. */
    readonly xWriting: null | 'plain';
    readonly yWriting: null | 'plain';
    /** Each axis' number code (ADR-0420). */
    readonly xFormatCode: string | null;
    readonly yFormatCode: string | null;
    /** Each axis' function of the Consumer's (ADR-0420 section 3). */
    readonly xFormatScript: WireScript | null;
    readonly yFormatScript: WireScript | null;
    /** Each node, `[x, y, z]`. */
    readonly nodes: readonly (readonly [x: WireNumber, y: WireNumber, z: WireValue])[];
    /** Each triangle, `[a, b, c]`. */
    readonly triangles: readonly (readonly [a: number, b: number, c: number])[];
}

/** A Surface Definition. */
export type WireSurface = WireSurfaceGrid | WireSurfaceTriangles;

/** A number .NET wrote, its name read back for one JSON cannot hold. */
export function wireNumber(value: WireNumber): number {
    switch (value) {
        case 'NaN':
            return NaN;
        case 'Infinity':
            return Infinity;
        case '-Infinity':
            return -Infinity;
        default:
            if (typeof value !== 'number') throw new TypeError(`Internal: .NET sent ${JSON.stringify(value)} for a number.`);
            return value;
    }
}

function wireValue(value: WireValue): ChartValue | null {
    return value === null ? null : wireNumber(value);
}

// The Script Core's own writing of a number, as an axis with no format of its own writes a value and a tick: what
// .NET writes too where the Consumer gave no Format, and the values it computes. Read through the public surface.
const own = new SurfaceAxis({ title: '', values: [] });

/** A writer of values by the texts .NET sent, or none where it sent none. A value it sent no text for is written as
 * the Script Core writes it, as .NET wrote it: .NET sends texts that differ, and refuses a Format the chart would ask
 * of a value it does not hold. */
function writerOf(texts: WireTexts | null): ((value: ChartValue) => string) | undefined {
    return texts === null ? undefined : writerBy(textsBy(texts));
}

const textsBy = (texts: WireTexts): Map<number, string> => new Map(texts.map(([value, text]) => [wireNumber(value), text]));

const writerBy = (held: ReadonlyMap<number, string>) => (value: ChartValue): string => held.get(Number(value)) ?? own.writeValue(Number(value));

/** The texts .NET wrote the values of a chart's series with, by series, which go on being added to as the chart is updated (ADR-0938). */
export class HeldTexts {
    readonly #bySeries = new Map<string, Map<number, string>>();

    /** The writer of a series by the texts it was sent with, which writes what is added later by its own; none where it was sent none. */
    writer(id: string, texts: WireTexts | null): ((value: ChartValue) => string) | undefined {
        if (texts === null) return undefined;
        const held = textsBy(texts);
        this.#bySeries.set(id, held);
        return writerBy(held);
    }

    /** Adds the texts of what came for a series. One the Script Core writes itself takes the place of another the number had before it was let go of. */
    add(id: string, texts: WireTexts | null): void {
        if (texts === null) return;
        const held = this.#bySeries.get(id);
        if (held === undefined) throw new Error(`Internal: .NET sent texts for '${id}', which it had not said it writes.`);
        for (const [value, text] of texts) {
            const number = wireNumber(value);
            if (text === own.writeValue(number)) held.delete(number);
            else held.set(number, text);
        }
    }

    /** Holds `texts` alone for a series: those of the values it still has. */
    keep(id: string, texts: WireTexts): void {
        const held = this.#bySeries.get(id);
        if (held === undefined) throw new Error(`Internal: .NET sent texts for '${id}', which it had not said it writes.`);
        held.clear();
        for (const [value, text] of texts) held.set(wireNumber(value), text);
    }
}

/** A surface axis' writer: none, the plain writing a sampled surface's axis takes (C#'s `SurfaceMesh.Plain`, which
 * writes a tick as it writes a value), or the texts of its values, with a tick between them written plainly. */
function surfaceValueWriter(writing: WireSurfaceWriting): ((value: SurfaceValue) => string) | undefined {
    if (writing === null) return undefined;
    if (writing === 'plain') return plain;
    const held = new Map<SurfaceValue, string>(writing.map(([value, text]) => [value, text]));
    return value => held.get(value) ?? plain(value);
}

function plain(value: SurfaceValue): string {
    return typeof value === 'number' ? own.writeTick(value) : value;
}

/** The entry of a column at a point, its length checked against the points'. */
function cell<T>(column: readonly T[], i: number): T {
    const entry = column[i];
    if (entry === undefined) throw new Error(`Internal: .NET sent a column without an entry at ${String(i)}.`);
    return entry;
}

function points(s: WirePoints, of: string): ChartPoint[] {
    if ([s.y, s.names, s.rows, s.parts].some(column => column !== null && column.length !== s.x.length)) {
        throw new Error(`Internal: .NET sent '${of}' with columns of different lengths.`);
    }
    return s.x.map((x, i) => {
        const name = s.names === null ? null : cell(s.names, i);
        const row = s.rows === null ? null : cell(s.rows, i);
        return {
            x: wireNumber(x),
            y: wireValue(cell(s.y, i)),
            ...(name === null ? {} : { name }),
            ...(row === null ? {} : { row }),
            ...(s.parts === null ? {} : { part: cell(s.parts, i) }),
        };
    });
}

function interval(wire: WireInterval | null): SeriesInterval | undefined {
    if (wire === null) return undefined;
    return {
        meaning: wire.meaning,
        style: wire.style,
        bounds: wire.bounds.map(([x, lower, upper]): IntervalBound => ({ x: wireNumber(x), lower: wireValue(lower), upper: wireValue(upper) })),
    };
}

function keys(wire: NonNullable<WireSeries['keys']>): AppearanceKeys {
    return {
        colour: wire.colour,
        ...(wire.lineStyle === null ? {} : { lineStyle: wire.lineStyle }),
        ...(wire.marker === null ? {} : { marker: wire.marker }),
    };
}

const twins: ReadonlyMap<string, (xs: readonly number[], ys: readonly number[]) => { valueAt(x: number): number | null }> = new Map([
    ['linear', interpolateLinear],
    ['naturalCubicSpline', interpolateNaturalCubicSpline],
]);

// The curve made again from what .NET's was made from, by the Script Core's twin of its method.
function curve(made: WireMadeFrom, calls: ScriptCalls, name: string): (x: number) => ChartValue | null {
    if (made.kind === 'script') return samplerBy(calls, made, name);
    if (made.kind === 'fit') {
        const fitted = new FittedCurve({
            method: made.method, coefficients: made.coefficients.map(wireNumber), rSquared: wireNumber(made.rSquared), count: made.count,
            from: wireNumber(made.from), to: wireNumber(made.to), space: made.space,
        });
        return x => fitted.valueAt(x);
    }
    // A kind this side does not know is a writer's defect, said by name, never drawn by another method.
    const make = twins.get(made.kind);
    if (make === undefined) throw new Error(`Internal: .NET sent a curve made by "${made.kind}", which has no twin here.`);
    const interpolant = make(made.xs.map(wireNumber), made.ys.map(wireNumber));
    return x => interpolant.valueAt(x);
}

function sampler(wire: WireSampler | null, calls: ScriptCalls, name: string): SeriesSampler | undefined {
    if (wire === null) return undefined;
    return { from: wireNumber(wire.from), to: wireNumber(wire.to), valueAt: curve(wire.madeFrom, calls, name) };
}

const bar = ([x, open, high, low, close, volume]: WireBar): PriceBar => ({
    x: wireNumber(x), open: wireValue(open), high: wireValue(high), low: wireValue(low), close: wireValue(close), volume: wireValue(volume),
});

function series(s: WireSeries, calls: ScriptCalls, texts: HeldTexts): ChartSeriesOptions {
    const format = s.formatScript === null ? texts.writer(s.id, s.texts) : scriptWriterBy(calls, s.formatScript, `a value of '${s.name}'`);
    const colourBy: PointColour | undefined = s.colourBy === null ? undefined : {
        title: s.colourBy.title,
        values: s.colourBy.values.map(wireValue),
        ...(s.colourBy.centre === null ? {} : { centre: s.colourBy.centre }),
    };
    const sizeBy: PointSize | undefined = s.sizeBy === null ? undefined : { title: s.sizeBy.title, values: s.sizeBy.values.map(wireValue) };
    const appearance = s.keys === null ? undefined : keys(s.keys);
    const xInterval = interval(s.xInterval);
    const yInterval = interval(s.interval);
    const sampled = sampler(s.sampler, calls, s.name);
    return {
        id: s.id,
        name: s.name,
        kind: s.kind,
        step: s.step,
        ...(s.held === null ? {} : { held: s.held }),
        axis: s.axis,
        panel: s.panel,
        ...(s.stack === null ? {} : { stack: s.stack }),
        share: s.share,
        mirrored: s.mirrored,
        ...(s.formatCode === null ? {} : { formatCode: s.formatCode }),
        ...(appearance === undefined ? {} : { keys: appearance }),
        ...(s.fromZero === null ? {} : { fromZero: s.fromZero }),
        interpolated: s.interpolated,
        segments: s.segments.map((g): Segment => ({ from: wireNumber(g.from), to: wireNumber(g.to), method: g.method, extrapolated: g.extrapolated })),
        forecasts: s.forecasts.map((f): ForecastPart => ({ from: wireNumber(f.from), to: wireNumber(f.to), meaning: f.meaning })),
        ...(s.pointLabels === null ? {} : { pointLabels: s.pointLabels }),
        ...(sampled === undefined ? {} : { sampler: sampled }),
        // A Price Range's points are its closes, a Distribution's its medians and a Span series' where each ends, which the definition makes from its rows, its boxes or
        // its Spans, as C#'s does.
        ...(s.ends === null ? {} : { ends: { from: s.ends[0], to: s.ends[1] } }),
        ...(s.distribution !== null ? { distribution: distribution(s.distribution) }
            : s.spans !== null ? { spans: s.spans.map(([x, from, to]) => ({ x: wireNumber(x), from: wireValue(from), to: wireValue(to) })) }
            : s.profiles !== null ? { profiles: s.profiles.map(([values, name, row]) => ({ values: values.map(wireValue), ...(name === null ? {} : { name }), ...(row === null ? {} : { row }) })) }
            : s.tree !== null ? { parts: s.tree.map(([path, value, row]) => ({ path, value: wireValue(value), ...(row === null ? {} : { row }) })) }
            : s.flows !== null ? { flows: s.flows.map(([from, to, value, row]) => ({ from, to, value: wireValue(value), ...(row === null ? {} : { row }) })) }
            : s.nodes !== null ? { nodes: s.nodes.map(([name, detail, value, row]) => ({ name, value: wireValue(value), ...(detail === null ? {} : { detail }), ...(row === null ? {} : { row }) })) }
            : s.tasks !== null ? {
                tasks: s.tasks.map(([name, from, to, milestone, done, label, group, row]) => ({
                    name, from: wireNumber(from), to: to === null ? null : wireNumber(to), milestone, done: done === null ? null : wireNumber(done),
                    ...(label === null ? {} : { label }), ...(group === null ? {} : { group }), ...(row === null ? {} : { row }),
                })),
            }
            : s.bars === null
            ? { points: points(s, s.name) }
            : {
                bars: s.bars.map(bar),
            }),
        ...(colourBy === undefined ? {} : { colourBy }),
        ...(sizeBy === undefined ? {} : { sizeBy }),
        details: s.details.map((d): PointDetail => ({ title: d.title, values: d.values })),
        edges: s.edges.map(([from, to]): ChartEdge => ({ from, to })),
        ...(s.mergeTo === null ? {} : { mergeTo: s.mergeTo }),
        ...(s.inBoxes === null ? {} : { inBoxes: { size: wireNumber(s.inBoxes.size), as: s.inBoxes.as } }),
        ...(s.target === null ? {} : { target: { name: s.target.name, values: s.target.values.map(([x, value]) => ({ x: wireNumber(x), value: wireValue(value) })) } }),
        ...(yInterval === undefined ? {} : { interval: yInterval }),
        ...(xInterval === undefined ? {} : { xInterval }),
        thinned: s.thinned.map(([from, to, min, max, count]): PixelSummary => ({
            from: wireNumber(from), to: wireNumber(to), min: wireNumber(min), max: wireNumber(max), count,
        })),
        ...(format === undefined ? {} : { format }),
    };
}

/** The Consumer's functions a definition names, each once, in the order the reader asks for them. */
export function scriptsOf(wire: WireDefinition): WireScript[] {
    return distinct([
        wire.axis.formatScript,
        ...wire.series.flatMap(s => [s.formatScript, s.sampler?.madeFrom.kind === 'script' ? s.sampler.madeFrom : null]),
        ...(wire.whole === null ? [] : scriptsOf(wire.whole)),
    ]);
}

/** The Consumer's functions a surface names, each once. */
export function surfaceScriptsOf(wire: WireSurface): WireScript[] {
    return distinct(wire.form === 'grid'
        ? [wire.x.formatScript, wire.y.formatScript, wire.zFormatScript, wire.colour?.formatScript]
        : [wire.xFormatScript, wire.yFormatScript, wire.zFormatScript, wire.colour?.formatScript]);
}

function distinct(scripts: readonly (WireScript | null | undefined)[]): WireScript[] {
    const seen = new Map<string, WireScript>();
    for (const script of scripts) {
        if (script !== null && script !== undefined) seen.set(keyOf(script), { module: script.module, export: script.export });
    }
    return [...seen.values()];
}

function eventMark(m: WireEventMark): EventMark {
    return {
        at: wireNumber(m.at), name: m.name,
        ...(m.text === null ? {} : { text: m.text }), ...(m.series === null ? {} : { series: m.series }), ...(m.tone === null ? {} : { tone: m.tone }),
    };
}

function axisBreak({ axis, panel, ...ends }: WireAxisBreak): AxisBreak {
    const [from, to] = [wireValue(ends.from), wireValue(ends.to)];
    return { axis, panel, ...(from === null ? {} : { from }), ...(to === null ? {} : { to }) };
}

function referenceLine(l: WireReferenceLine): ReferenceLine {
    const [at, from, to] = [wireValue(l.at), wireValue(l.from), wireValue(l.to)];
    return {
        name: l.name, axis: l.axis, reach: l.reach,
        ...(at === null ? {} : { at }), ...(from === null ? {} : { from }), ...(to === null ? {} : { to }),
        ...(l.panel === null ? {} : { panel: l.panel }), ...(l.tone === null ? {} : { tone: l.tone }), ...(l.method === null ? {} : { method: l.method }),
    };
}

// The ends asked for of a scale that no axis has, of which either may be left out.
const endsOf = ({ from, to }: { readonly from: number | null; readonly to: number | null }): { readonly from?: number; readonly to?: number } => ({ ...(from === null ? {} : { from }), ...(to === null ? {} : { to }) });

/** The outlines .NET wrote, as the Script Core takes them, which checks them as C# did. */
export const readOutlines = (wire: readonly WireOutline[]): readonly MapOutline[] => wire.map(([name, ...rings]) => ({ name, rings }));

function mapDrawing({ outlines, places, centre, title, extent }: WireMap, held: readonly MapOutline[] | undefined): MapDrawing {
    const drawn = outlines === null ? held : readOutlines(outlines);
    if (drawn === undefined) throw new Error('Internal: .NET left out the outlines of a map the browser was never sent.');
    return { outlines: drawn, places, ...(centre === null ? {} : { centre }), ...(title === null ? {} : { title }), ...(extent === null ? {} : { extent }) };
}

/** The Chart Definition .NET wrote, made again in the Script Core, which checks it as C# did, the Consumer's functions it
 * names taken from `calls`, and the texts it writes values with kept in `texts`, to which an update's are added. Its map is
 * of `outlines` where .NET sent it none of its own. */
export function readDefinition(wire: WireDefinition, calls: ScriptCalls = noScripts, texts: HeldTexts = new HeldTexts(), outlines?: readonly MapOutline[]): ChartDefinition {
    const named = wire.axis.named.map(([position, label]): NamedPosition => [wireNumber(position), label]);
    return new ChartDefinition({
        axis: {
            values: wire.axis.values,
            title: wire.axis.title,
            ...(wire.axis.scale === null ? {} : { scale: wire.axis.scale }),
            labels: wire.axis.labels,
            groups: wire.axis.groups,
            named,
            daysPerYear: wire.axis.daysPerYear,
            packed: wire.axis.packed,
            down: wire.axis.down,
            opens: wire.axis.opens,
            periods: wire.axis.periods,
            navigator: wire.axis.navigator,
            crosshair: wire.axis.crosshair,
            grouped: wire.axis.grouped,
            ...(wire.axis.binWidth === null ? {} : { binWidth: wire.axis.binWidth }),
            ...(wire.axis.formatCode === null ? {} : { formatCode: wire.axis.formatCode }),
            ...(wire.axis.formatScript === null ? {} : { format: scriptWriterBy(calls, wire.axis.formatScript, 'the position') }),
        },
        series: wire.series.map(s => series(s, calls, texts)),
        referenceLines: wire.referenceLines.map(referenceLine),
        axisBreaks: wire.axisBreaks.map(axisBreak),
        eventMarks: wire.eventMarks.map(eventMark),
        ...(wire.stackLabels === null ? {} : { stackLabels: wire.stackLabels }),
        panelHeights: wire.panelHeights,
        panelScales: wire.panelScales, ...(wire.yScale === null ? {} : { yScale: wire.yScale }),
        ...(wire.round === null ? {} : { round: wire.round }),
        ...(wire.heatMap === null ? {} : { heatMap: heatMap(wire.heatMap) }),
        ...(wire.profiles === null ? {} : { profiles: profileDrawing(wire.profiles) }),
        ...(wire.parts === null ? {} : { parts: wire.parts }),
        ...(wire.flows === null ? {} : { flows: wire.flows }),
        ...(wire.stages === null ? {} : { stages: wire.stages }),
        ...(wire.gauge === null ? {} : { gauge: { as: wire.gauge.as, ...endsOf(wire.gauge) } }),
        ...(wire.polar === null ? {} : { polar: { fill: wire.polar.fill, ...endsOf(wire.polar) } }),
        ...(wire.map === null ? {} : { map: mapDrawing(wire.map, outlines) }),
        ...(wire.nodes === null ? {} : { nodes: { ...wire.nodes, edges: wire.nodes.edges.map(([from, to, text]) => ({ from, to, ...(text === null ? {} : { text }) })) } }),
        ...(wire.tasks === null ? {} : { tasks: { links: wire.tasks.links.map(([from, to]) => ({ from, to })), ...(wire.tasks.among === null ? {} : { among: wire.tasks.among }) } }),
        firstKeys: wire.firstKeys.map(keys),
        notes: wire.notes,
        ...(wire.whole === null ? {} : { whole: readDefinition(wire.whole, calls, new HeldTexts(), outlines) }),
    });
}

/** `definition` with everything that came since, each update as .NET took it (ADR-0938). */
export function readUpdates(definition: ChartDefinition, { each, texts: kept }: WireUpdates, texts: HeldTexts): ChartDefinition {
    const updated = each.reduce((drawn, wire) => {
        for (const s of wire.points) texts.add(s.id, s.texts);
        return drawn.updated(readUpdate(wire));
    }, definition);
    for (const s of kept === null ? [] : kept) texts.keep(s.id, s.texts);
    return updated;
}

const readUpdate = (wire: WireUpdate): ChartUpdate => ({
    points: Object.fromEntries(wire.points.map(s => [s.id, points(s, s.id)])),
    bars: Object.fromEntries(wire.bars.map(s => [s.id, s.bars.map(bar)])),
    ...(wire.from === null ? {} : { from: wireNumber(wire.from) }),
    ...(wire.referenceLines === null ? {} : { referenceLines: wire.referenceLines.map(referenceLine) }),
    ...(wire.eventMarks === null ? {} : { eventMarks: wire.eventMarks.map(eventMark) }),
    ...(wire.notes === null ? {} : { notes: wire.notes }),
});

const heldValues = (values: readonly WireValue[]): ChartValue[] => values.flatMap(v => { const value = wireValue(v); return value === null ? [] : [value]; });

const distribution = ({ boxes, density, ...says }: NonNullable<WireSeries['distribution']>): Distribution => ({
    ...says,
    ...(density === '' ? {} : { density }),
    boxes: boxes.map(([x, low, lowerQuartile, median, upperQuartile, high, mean, count, beyond, outline, values]) => ({
        x: wireNumber(x), low: wireValue(low), lowerQuartile: wireValue(lowerQuartile), median: wireValue(median), upperQuartile: wireValue(upperQuartile), high: wireValue(high),
        mean: wireValue(mean), count, beyond: heldValues(beyond),
        ...(outline.length === 0 ? {} : { outline: outline.flatMap(([v, dense]) => heldValues([v]).map(value => ({ value, density: dense }))) }),
        ...(values.length === 0 ? {} : { values: heldValues(values) }),
    })),
});

const profileDrawing = ({ as, columns }: NonNullable<WireDefinition['profiles']>): ProfileDrawing => ({
    as,
    columns: columns.map(({ formatCode, names, reversed }) => ({ ...(formatCode === null ? {} : { formatCode }), ...(names === null ? {} : { names }), ...(reversed ? { reversed } : {}) })),
});

const heatMap = ({ centre, title }: NonNullable<WireDefinition['heatMap']>): HeatMap => ({
    ...(centre === null ? {} : { centre }),
    ...(title === null ? {} : { title }),
});

function surfaceColour({ title, values, texts, formatCode, formatScript, centre }: NonNullable<WireSurface['colour']>, calls: ScriptCalls): SurfaceColourOptions {
    const format = formatScript === null ? writerOf(texts) : scriptWriterBy(calls, formatScript, `the value of ${title}`);
    return {
        title, values: values.map(row => row.map(wireValue)),
        ...(format === undefined ? {} : { format }), ...(formatCode === null ? {} : { formatCode }), ...(centre === null ? {} : { centre }),
    };
}

/** The Surface Definition .NET wrote, made again in the Script Core, which checks it as C# did, the Consumer's
 * functions it names taken from `calls`. */
export function readSurface(wire: WireSurface, calls: ScriptCalls = noScripts): SurfaceDefinition {
    const zFormat = wire.zFormatScript === null ? writerOf(wire.zTexts) : scriptWriterBy(calls, wire.zFormatScript, `the value of ${wire.zTitle === '' ? 'the surface' : wire.zTitle}`);
    const axisFormat = (writing: WireSurfaceWriting, script: WireScript | null, title: string) =>
        script === null ? surfaceValueWriter(writing) : scriptWriterBy(calls, script, `the value of ${title === '' ? 'an axis' : title}`);
    const zFormatCode = wire.zFormatCode === null ? {} : { zFormatCode: wire.zFormatCode };
    const scale = {
        ...(wire.zScale === 'proportional' ? {} : { zScale: wire.zScale }),
        ...(wire.centre === null ? {} : { centre: wire.centre }),
        ...(wire.flat ? { flat: true } : {}),
        ...(wire.contours === null ? {} : { contours: wire.contours }),
        ...(wire.colour === null ? {} : { colour: surfaceColour(wire.colour, calls) }),
        ...(wire.wireframe ? { wireframe: true } : {}),
        ...(wire.floorContours ? { floorContours: true } : {}),
        ...(wire.compared === null ? {} : { compared: { title: wire.compared.title, values: wire.compared.values.map(row => row.map(wireValue)) } }),
        ...(wire.difference ? { difference: true } : {}),
        ...(wire.quotes.length === 0 ? {} : { quotes: wire.quotes.map(({ x, y, z, name }) => ({ x, y, z: wireNumber(z), ...(name === null ? {} : { name }) })) }),
        ...(wire.levels.length === 0 ? {} : { levels: wire.levels.map(({ value, name, tone }) => ({ value: wireNumber(value), name, ...(tone === null ? {} : { tone }) })) }),
        ...(wire.slices.length === 0 ? {} : { slices: wire.slices }),
        ...(wire.seenFrom === null ? {} : { seenFrom: wire.seenFrom }),
    };
    switch (wire.form) {
        case 'grid': {
            const axis = (a: WireSurfaceAxis) => {
                const format = axisFormat(a.writing, a.formatScript, a.title);
                return {
                    title: a.title, values: a.values, scale: a.scale, ...(format === undefined ? {} : { format }),
                    ...(a.formatCode === null ? {} : { formatCode: a.formatCode }),
                };
            };
            return SurfaceDefinition.grid({
                x: axis(wire.x),
                y: axis(wire.y),
                z: wire.z.map(row => row.map(wireValue)),
                zTitle: wire.zTitle,
                ...(zFormat === undefined ? {} : { zFormat }),
                ...zFormatCode,
                ...(wire.method === null ? {} : { method: wire.method }),
                ...(wire.interpolated === null ? {} : { interpolated: wire.interpolated }),
                notes: wire.notes,
                ...(wire.sampled ? { sampled: true } : {}),
                ...scale,
            });
        }
        case 'triangles': {
            const xFormat = axisFormat(wire.xWriting, wire.xFormatScript, wire.xTitle);
            const yFormat = axisFormat(wire.yWriting, wire.yFormatScript, wire.yTitle);
            return SurfaceDefinition.fromTriangles({
                nodes: wire.nodes.map(([x, y, z]): SurfaceNode => ({ x: wireNumber(x), y: wireNumber(y), z: wireValue(z) })),
                triangles: wire.triangles.map(([a, b, c]): SurfaceTriangle => ({ a, b, c })),
                xTitle: wire.xTitle,
                yTitle: wire.yTitle,
                zTitle: wire.zTitle,
                ...(zFormat === undefined ? {} : { zFormat }),
                xScale: wire.xScale,
                yScale: wire.yScale,
                ...(xFormat === undefined ? {} : { xFormat }),
                ...(yFormat === undefined ? {} : { yFormat }),
                ...(wire.xFormatCode === null ? {} : { xFormatCode: wire.xFormatCode }),
                ...(wire.yFormatCode === null ? {} : { yFormatCode: wire.yFormatCode }),
                ...zFormatCode,
                notes: wire.notes,
                ...scale,
            });
        }
        default:
            throw new TypeError(`Internal: .NET sent a surface of the form ${JSON.stringify((wire as { readonly form: unknown }).form)}.`);
    }
}

/** Points chosen (ADR-0935), as they cross either way: by series, the positions of its points and, where one has a Row Key, their keys. */
export type WireSelection = readonly { readonly id: string; readonly positions: readonly number[]; readonly rows: readonly (WireRow | null)[] | null }[];

/** The points `wire` names. */
export function readSelection(wire: WireSelection): readonly SelectedPoint[] {
    return wire.flatMap(({ id, positions, rows }) => positions.map((position, i) => {
        const row = rows === null ? null : cell(rows, i);
        return { seriesId: id, position, ...(row === null ? {} : { row }) };
    }));
}

/** The points as they cross: a Row Key is the JSON value .NET sent for it, and goes back as it came. */
export function writeSelection(selected: readonly SelectedPoint[]): readonly object[] {
    const bySeries = new Map<string, SelectedPoint[]>();
    for (const point of selected) {
        const before = bySeries.get(point.seriesId);
        if (before === undefined) bySeries.set(point.seriesId, [point]);
        else before.push(point);
    }
    return [...bySeries].map(([id, held]) => ({
        id, positions: held.map(p => p.position), rows: held.every(p => p.row === undefined) ? null : held.map(p => (p.row === undefined ? null : p.row)),
    }));
}
