// Names on a map (ADR-0961): what such a chart refuses, which outline and which place each name is, and what is said of them. The port of the C# engine's `Maps`, held to it by
// the shared cases under tests/cases/chart/.
import { listed } from './distributions';
import type { BesideGauge } from './gauges';
import { heldOutlines, heldPlaces } from './map-outlines';
import type { PlacedMap } from './map-layout';
import type { ChartAxis, ChartSeries, ChartValue, MapDrawing, MapExtent, MapOutline, MapPlace, PointColour } from './model';
import { elementAt } from './must';
import { valuesSaid } from './names-said';
import { colourRun } from './point-scales';
import { writeWithin } from './tick-writing';
import { invariantText, labelName, toNumber } from './values';

/** How a chart is drawn on a map, its outlines and its places checked. */
export type HeldMap = Omit<MapDrawing, 'outlines' | 'places'> & Required<Pick<MapDrawing, 'outlines' | 'places'>>;

/** How `drawing` is drawn, what it hands in checked and held. */
export function heldMap({ outlines = [], places = [], extent, ...rest }: MapDrawing): HeldMap {
    return Object.freeze({ ...rest, outlines: heldOutlines(outlines), places: heldPlaces(places), ...(extent === undefined ? {} : { extent: Object.freeze({ ...extent }) }) });
}

/** Why a chart cannot stand on a map as asked, or `undefined`. */
export function mapRefusal(drawing: MapDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideGauge): string | undefined {
    if (drawing === undefined || series.length === 0) {
        return undefined;
    }
    for (const s of series) {
        const own = seriesRefusal(s);
        if (own !== undefined) {
            return own;
        }
    }
    return twiceRefusal(series, 'level', 'colour') ?? twiceRefusal(series, 'amount', 'disc') ?? axisRefusal(axis) ?? besideRefusal(beside) ?? drawingRefusal(drawing);
}

function twiceRefusal(series: readonly ChartSeries[], kind: 'level' | 'amount', has: string): string | undefined {
    const [first, second] = series.filter(s => s.kind === kind);
    return first === undefined || second === undefined ? undefined
        : `A name on a map has one ${has}, and '${first.name}' and '${second.name}' are both ${kind === 'level' ? 'Levels' : 'Amounts'}: draw each on a map of its own.`;
}

function seriesRefusal(s: ChartSeries): string | undefined {
    if (s.kind !== 'level' && s.kind !== 'amount') {
        return `'${s.name}' is neither a Level nor an Amount, and a map draws one value of either at each name.`;
    }
    if (s.panel !== '' || s.axis === 'right') {
        return `'${s.name}' is on a map, which has no ${s.panel === '' ? 'right axis' : 'panels'}.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack' : s.sampler !== undefined ? 'is of values handed in as points, and of no function' : s.target !== undefined ? 'has no bar for a target'
        : s.interval !== undefined ? 'has no Interval drawn' : s.forecasts.length > 0 ? 'has no Forecast Part' : s.pointLabels !== undefined ? 'has its values read with the pointer, and no Point Labels'
        : s.colourBy !== undefined || s.sizeBy !== undefined ? 'takes the colour of a region from a Level and the size of a disc from an Amount, each a series'
        : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its names to hold or to interpolate' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is on a map, which ${taken}.`;
    }
    const below = s.kind === 'level' ? undefined : s.points.find(p => p.y !== null && toNumber(p.y) < 0);
    return below === undefined || below.y === null ? undefined
        : `'${s.name}'${below.name === undefined ? '' : ` at ${below.name}`} is ${invariantText(below.y)}, and an Amount on a map is a disc, which has no size below zero: make it a Level, whose colours diverge from a centre.`;
}

const axisRefusal = (axis: ChartAxis): string | undefined => (axis.values !== 'labels' ? `A map has a place for each name of a labels axis, and this chart's positions are ${axis.values}.`
    : axis.groups.length > 0 || axis.grouped ? 'The names on a map stand in no groups.'
    : axis.down ? 'The names on a map stand where they are, and run neither across nor down.'
    : axis.opens.length > 0 ? 'The names on a map do not open.'
    : axis.navigator ? 'A Navigator narrows an axis, and a map has none.'
    : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and a map has neither.' : undefined);

function besideRefusal({ referenceLines, eventMarks, axisBreaks, round, heatMap }: BesideGauge): string | undefined {
    if (round !== undefined || heatMap !== undefined) {
        return `A map is one way to draw a chart and ${round === undefined ? 'a heat map' : `a ${round}`} is another: ask for one of them.`;
    }
    const [line] = referenceLines;
    const [mark] = eventMarks;
    return line !== undefined ? `'${line.name}' is a value along an axis, and a map has none for it to stand on.`
        : mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and a map has no place to mark it.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and a map has none.' : undefined;
}

function drawingRefusal({ centre, extent }: MapDrawing): string | undefined {
    return centre !== undefined && !Number.isFinite(centre) ? 'The value a map\'s colours diverge from is a finite number.'
        : extent === undefined ? undefined : extentRefusal(extent);
}

function extentRefusal({ west, south, east, north }: MapExtent): string | undefined {
    return !(Math.abs(west) <= 180 && Math.abs(east) <= 180 && Math.abs(south) <= 90 && Math.abs(north) <= 90) ? 'A map\'s extent is in degrees: west and east from -180 to 180, south and north from -90 to 90.'
        : south >= north ? 'A map\'s extent ends where it begins, or before it: south is below north.'
        : west === east ? 'A map\'s extent has no width: west and east are the same.'
        : west > east && east + 360 - west > 120 ? 'A map over the 180th meridian is at most 120 degrees wide, the whole globe being drawn from there on.' : undefined;
}

/** A name of the axis and where it stands. */
export interface MapName {
    /** Its place on the axis. */
    readonly position: number;
    /** The outline that has its name, or `null`. */
    readonly outline: MapOutline | null;
    /** The place that has its name, or `null`. */
    readonly place: MapPlace | null;
}

/** The names of the axis with their outlines and places, in its order. */
export function mapNames({ labels }: ChartAxis, { outlines, places }: HeldMap): readonly MapName[] {
    const [byOutline, byPlace] = [new Map(outlines.map(o => [o.name, o] as const)), new Map(places.map(p => [p.name, p] as const))];
    byOutline.delete('');
    return labels.map((name, position) => {
        const [outline, place] = [byOutline.get(name), byPlace.get(name)];
        return Object.freeze({ position, outline: outline === undefined ? null : outline, place: place === undefined ? null : place });
    });
}

/** What a series is at a name. */
export interface MapReading {
    /** The place of its point among the series', or `null` where it has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
}

/** What a series is at each name of the axis. */
export function mapReadings({ labels }: ChartAxis, { points }: ChartSeries): readonly MapReading[] {
    const own = new Map(points.map((p, i) => [p.x, i] as const));
    return labels.map((_, position) => {
        const point = own.get(position);
        return Object.freeze(point === undefined ? { point: null, value: null } : { point, value: elementAt(points, point).y });
    });
}

/** The scale the regions' colours are read on: of every value of the Level. */
export const mapColour = ({ centre, title }: HeldMap, level: ChartSeries): PointColour =>
    ({ title: title === undefined ? level.name : title, values: level.points.map(p => p.y), ...(centre === undefined ? {} : { centre }) });

/** What the Notes say of names a map has no outline and no place for, or that lie outside it. */
export function mapNotes(axis: ChartAxis, names: readonly MapName[], outside: readonly number[]): readonly string[] {
    const missing = unplaced(axis, names);
    const which = missing.length === names.length ? 'None of the names is' : missing.length === 1 ? '1 name is not' : `${String(missing.length)} names are not`;
    return [
        ...(missing.length === 0 ? [] : [`${which} on the map, no outline and no place being called ${listed(missing)}.`]),
        ...(outside.length === 0 ? [] : [`${outside.length === 1 ? '1 name lies' : `${String(outside.length)} names lie`} outside what the map shows: ${listed(outside.map(position => labelName(axis, position)))}.`]),
    ];
}

/** The names that are no outline's and no place's. */
export const unplaced = (axis: ChartAxis, names: readonly MapName[]): readonly string[] =>
    names.filter(n => n.outline === null && n.place === null).map(n => labelName(axis, n.position));

/** The most names of a map's own that are said where a name of the chart is none of them. */
const mostOffered = 8;

/** Where a name of the axis is no outline's and no place's, what the map calls others, said to whoever wrote the chart: the name meant is often among them. */
export function otherNamesSaid(axis: ChartAxis, drawing: HeldMap): readonly string[] {
    if (unplaced(axis, mapNames(axis, drawing)).length === 0) {
        return [];
    }
    const own = new Set(axis.labels);
    const others = [...new Set([...drawing.outlines, ...drawing.places].map(o => o.name).filter(name => name !== '' && !own.has(name)))];
    return others.length === 0 ? [] : [`Names the map has and the chart does not: ${others.slice(0, mostOffered).join(', ')}${others.length > mostOffered ? ` and ${String(others.length - mostOffered)} more` : ''}.`];
}

/** What the Notes say of the names each of `visible`, the series shown, has no value at. */
export const missingNotes = (axis: ChartAxis, visible: readonly ChartSeries[], drawn: ReadonlySet<number>): readonly string[] => visible.flatMap(s => {
    const missing = mapReadings(axis, s).flatMap(({ value }, position) => (value === null && drawn.has(position) ? [labelName(axis, position)] : []));
    return missing.length === 0 ? [] : [`${s.name} has no value at ${listed(missing)}: ${s.kind === 'amount' ? 'no disc stands there' : 'hatched, or a hollow dot'}.`];
});

/** A chart on a map as the summary says it: how many of its names stand there, and what each of `visible`, the series shown, is at them. */
export function mapSaid(axis: ChartAxis, visible: readonly ChartSeries[], drawing: HeldMap, { names }: PlacedMap): readonly string[] {
    const count = axis.labels.length;
    const all = count === 1 ? '1 name' : `${String(count)} names`;
    const drawn = new Set(names.map(n => n.position));
    const others = axis.labels.flatMap((_, position) => (drawn.has(position) ? [] : [labelName(axis, position)]));
    return [
        `A map of ${others.length === 0 ? all : names.length === 0 ? `none of its ${all}` : `${String(names.length)} of ${all}, all but ${listed(others)}`}.`,
        ...(count === 0 ? [] : visible.map(s => `${s.name}${s.kind === 'amount' ? ', by the area of a disc' : `, by colour${colourSaid(s, drawing)}`}: ${valuesSaid(axis, s, mapReadings(axis, s))}.`)),
    ];
}

function colourSaid(s: ChartSeries, drawing: HeldMap): string {
    if (s.points.every(p => p.y === null)) {
        return '';
    }
    const [from, to] = colourRun(mapColour(drawing, s));
    const written = (value: number): string => writeWithin(value, to - from, s.formatCode);
    return ` from ${written(from)} to ${written(to)}${drawing.centre === undefined ? '' : ` about ${written(drawing.centre)}`}`;
}
