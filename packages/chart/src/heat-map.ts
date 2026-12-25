// A chart read by colour (ADR-0906): what it refuses, the one scale of colours all its cells are read on, and where its rows, its columns and its
// cells stand. The port of the C# engine's `HeatMaps`, held to it by the shared cases under tests/cases/chart/.
import { isBars, narrowestGap } from './bars';
import { edgesOf } from './bin-edges';
import type { Box } from './metrics';
import type { ChartAxis, ChartSeries, ChartValue, EventMark, HeatMap, PointColour, ReferenceLine, RoundShape } from './model';
import { elementAt } from './must';
import { barTicks, colourBand, colourRun, type KeyTick } from './point-scales';
import { toNumber } from './values';

/** The least a cell is wide and high, in pixels, for a pixel of the background between it and the next, and for a line through one that has no value. */
const leastParted = 6;

/** The least a row is high, in pixels: two in one would be a row nobody has. */
const leastRow = 2;

/** A row of a heat map: one series (ADR-0906). */
export interface HeatRow {
    /** The series. */
    readonly seriesId: string;
    /** Its name as written beside the plot, cut where it is long, or `null` where it would touch the one above it. */
    readonly name: string | null;
    /** Its top in CSS pixels. */
    readonly y: number;
    /** Its height. */
    readonly height: number;
}

/** A column of a heat map: one position, or as many as share a device pixel (ADR-0906). */
export interface HeatColumn {
    /** The first position in it. */
    readonly from: number;
    /** The last. */
    readonly to: number;
    /** Its left in CSS pixels. */
    readonly x: number;
    /** Its width. */
    readonly width: number;
}

/** A cell of a heat map: the value a series has in a column (ADR-0906). */
export interface HeatCell {
    /** The index of the series' point it shows, or -1 where the series has no value there. */
    readonly point: number;
    /** The band of the scale it is filled with, low to high, or `null` where there is no value. */
    readonly band: number | null;
    /** How many values it holds: more than one where the column is of several positions. */
    readonly count: number;
    /** The value written in it, or `null`. */
    readonly label: string | null;
}

/** The colour bar a heat map is read on (ADR-0906). */
export interface HeatKey {
    /** What the colours are, or `null` where nothing says. */
    readonly title: string | null;
    /** Where the title stands, over the bar: from there on, or up to there where it is wider than the column the bar stands in. */
    readonly titleX: number;
    /** Which end of the title stands there. */
    readonly titleAnchor: 'start' | 'end';
    /** The value at the foot of the lowest band. */
    readonly from: number;
    /** The value at the head of the highest band. */
    readonly to: number;
    /** Its ticks, the centre always among them when it diverges. */
    readonly ticks: readonly KeyTick[];
    /** The bar's box in CSS pixels. */
    readonly box: Box;
    /** How many bands it is drawn in, low to high. */
    readonly bands: number;
}

/** A chart read by colour, laid out (ADR-0906). */
export interface PlacedHeatMap {
    /** Its rows, top to bottom; none where they do not fit. */
    readonly rows: readonly HeatRow[];
    /** Its columns, left to right. */
    readonly columns: readonly HeatColumn[];
    /** Its cells, row by row: that of the row `r` and the column `c` stands at `r * columns.length + c`. */
    readonly cells: readonly HeatCell[];
    /** Whether the colours diverge from a centre, which the middle band holds. */
    readonly diverging: boolean;
    /** Whether a pixel of the background stands between two cells, and a line is drawn through one that has no value. */
    readonly parted: boolean;
    /** The colour bar, or `null` where no series has a value. */
    readonly key: HeatKey | null;
}

/** Why a chart cannot be read by colour as asked, or `undefined`. */
export function heatRefusal(heat: HeatMap, axis: ChartAxis, series: readonly ChartSeries[], lines: readonly ReferenceLine[], marks: readonly EventMark[],
    round: RoundShape | undefined): string | undefined {
    if (round !== undefined) {
        return `A heat map and a ${round} are two ways to draw one chart: ask for one.`;
    }
    if (heat.centre !== undefined && !Number.isFinite(heat.centre)) {
        return 'The value a heat map\'s colours diverge from is a finite number.';
    }
    if (axis.down) {
        return 'A heat map\'s rows are its series, so its positions run across.';
    }
    if (axis.opens.length > 0) {
        return 'A heat map\'s positions do not open: a cell stands in a row and a column, and nothing says which of them a click goes into.';
    }
    if (axis.effectiveScale === 'logarithmic') {
        return 'A heat map\'s columns are each a step of the axis\' own units, which a logarithmic axis draws ever narrower.';
    }
    const [first] = series;
    for (const s of series) {
        const problem = notACell(s);
        if (problem !== undefined) {
            return `'${s.name}' ${problem}`;
        }
        if (first !== undefined && s.panel !== first.panel) {
            return `A heat map is one panel's, and '${s.name}' is in another than '${first.name}'.`;
        }
    }
    const [line] = lines;
    if (line !== undefined) {
        return `A heat map has no height for '${line.name}' to stand at.`;
    }
    const [mark] = marks;
    return mark === undefined ? undefined : `A heat map draws no Event Marks, and this chart has '${mark.name}'.`;
}

// Why a series is no row of colours.
function notACell(s: ChartSeries): string | undefined {
    if (s.kind !== 'level' && s.kind !== 'amount') {
        return 'is neither a Level nor an Amount: a cell of a heat map holds one value at one position.';
    }
    if (s.held !== undefined) {
        return 'holds its value between its points: a cell of a heat map holds the value at one position.';
    }
    if (s.stack !== undefined) {
        return `is in the stack '${s.stack}', and colours do not add up: a heat map takes its series without one.`;
    }
    if (s.mirrored) {
        return 'is mirrored, and a colour has no other side.';
    }
    if (s.axis === 'right') {
        return 'reads on the right axis, and a heat map has one scale, its colours\'.';
    }
    if (s.sampler !== undefined) {
        return 'is a function: the cells of a heat map are values handed in as points.';
    }
    if (s.interpolated || s.segments.length > 0) {
        return 'is interpolated or has segments: a cell of a heat map holds a value and not a curve between two.';
    }
    if (s.interval !== undefined) {
        return 'has an interval, which a colour cannot show.';
    }
    if (s.target !== undefined) {
        return `is read against a target, ${s.target.name}, and a colour has no height to read one against.`;
    }
    if (s.forecasts.length > 0) {
        return 'has a Forecast Part, which a heat map does not tell apart from a value.';
    }
    return s.thinned.length === 0 ? undefined : 'was thinned by its Chart Source, which left out rows a heat map draws a cell for.';
}

/** The colours of a chart: every value of every series, whether it is shown or not, so that no cell changes its colour as others go (ADR-0906). */
export interface HeatScale {
    /** The values and their centre, as a marker's colours are read (ADR-0320). */
    readonly colour: PointColour;
    /** The run its bands cover, or `undefined` where no series has a value. */
    readonly run: readonly [from: number, to: number] | undefined;
}

/** The scale `heat` reads `series` on. */
export function heatScale({ centre, title = '' }: HeatMap, series: readonly ChartSeries[]): HeatScale {
    const values: ChartValue[] = series.flatMap(s => s.points.flatMap(p => (p.y === null ? [] : [p.y])));
    const colour: PointColour = { title, values, ...(centre === undefined ? {} : { centre }) };
    return { colour, run: values.length === 0 ? undefined : colourRun(colour) };
}

/** The colour bar of `scale` in `box`, its ticks written through `code`. */
export function heatKey({ colour }: HeatScale, run: readonly [from: number, to: number], box: Box, title: Pick<HeatKey, 'title' | 'titleX' | 'titleAnchor'>, bands: number, lineHeight: number,
    code: string | undefined): HeatKey {
    // No more ticks than their labels have room for.
    const count = Math.min(5, Math.max(1, Math.floor(box.height / (lineHeight * 1.5))));
    return Object.freeze({ ...title, from: run[0], to: run[1], ticks: barTicks(run, colour.centre, box, count, code), box, bands });
}

/** The step two positions of a chart are apart, or `undefined` where it has fewer than two: of every series, so that hiding one widens no column. */
export const heatStep = (series: readonly ChartSeries[]): number | undefined => narrowestGap(series.flatMap(s => s.points.map(p => p.x)));

/** Where a heat map's columns stand. */
export interface HeatSpan {
    /** The positions in range that a shown series has, in order; every one of an axis of names. */
    readonly positions: readonly number[];
    /** Whether they are spaced evenly, each in a slot of its own. */
    readonly categories: boolean;
    /** The width of a bin, where the axis is divided into them. */
    readonly binWidth: number | undefined;
    /** The step two positions are apart. */
    readonly step: number | undefined;
    /** Where a position stands. */
    readonly map: (position: number) => number;
    /** The plot. */
    readonly plot: Box;
    /** The device pixels in one of the page's. */
    readonly dpr: number;
}

const onPixel = (x: number, dpr: number): number => Math.floor(x * dpr + 0.5) / dpr;

/** The columns of a heat map, their edges on the device's pixels: one a position, or one a pixel where the positions are more. */
export function heatColumns({ positions, categories, binWidth, step, map, plot, dpr }: HeatSpan): readonly HeatColumn[] {
    const slot = plot.width / Math.max(1, positions.length);
    const edges = (i: number): readonly [left: number, right: number] => {
        const x = elementAt(positions, i);
        if (categories) {
            return [plot.x + i * slot, plot.x + (i + 1) * slot];
        }
        if (binWidth !== undefined) {
            const [from, to] = edgesOf(x, binWidth);
            return [map(from), map(to)];
        }
        if (step === undefined || positions.length === 1) {
            return [plot.x, plot.x + plot.width];
        }
        // Two less than two steps apart meet in the middle, so months of 28 and 31 days leave nothing between them.
        const before = positions[i - 1];
        const after = positions[i + 1];
        const reach = (gap: number): number => (gap < 2 * step ? gap / 2 : step / 2);
        return [map(x - (before === undefined ? step / 2 : reach(x - before))), map(x + (after === undefined ? step / 2 : reach(after - x)))];
    };
    const all = positions.map((x, i) => ({ x, edges: edges(i) }));
    if (all.every(c => (c.edges[1] - c.edges[0]) * dpr >= 1)) {
        return Object.freeze(all.map(({ x, edges: [left, right] }) => {
            const start = onPixel(left, dpr);
            return Object.freeze({ from: x, to: x, x: start, width: onPixel(right, dpr) - start });
        }));
    }
    const columns: { from: number; to: number; readonly pixel: number }[] = [];
    for (const { x, edges: [left, right] } of all) {
        const pixel = Math.floor(((left + right) / 2 - plot.x) * dpr);
        const last = columns.at(-1);
        if (last !== undefined && last.pixel === pixel) {
            last.to = x;
        } else {
            columns.push({ from: x, to: x, pixel });
        }
    }
    return Object.freeze(columns.map(({ from, to, pixel }) => Object.freeze({ from, to, x: plot.x + pixel / dpr, width: 1 / dpr })));
}

/** The tops and the bottoms of `count` rows on `plot`, on the device's pixels, or `undefined` where they do not fit. */
export function heatRows(count: number, plot: Box, dpr: number): readonly (readonly [top: number, bottom: number])[] | undefined {
    const height = plot.height / Math.max(1, count);
    return height < leastRow ? undefined : Array.from({ length: count }, (_, i) => [onPixel(plot.y + i * height, dpr), onPixel(plot.y + (i + 1) * height, dpr)] as const);
}

/** Whether cells are large enough for a pixel of the background between them. */
export const isParted = (rows: readonly (readonly [top: number, bottom: number])[], columns: readonly HeatColumn[]): boolean =>
    rows.every(([top, bottom]) => bottom - top >= leastParted) && columns.every(c => c.width >= leastParted);

/** The cells of one series in `columns`: of the values one holds, the highest, or the one farthest from the centre. */
export function heatCells(s: ChartSeries, columns: readonly HeatColumn[], { colour, run }: HeatScale): readonly HeatCell[] {
    const { centre } = colour;
    const rank = (value: number): number => (centre === undefined ? value : Math.abs(value - centre));
    // An Amount's points stand in any order.
    const points = s.points.map((p, point) => ({ x: p.x, y: p.y, point }));
    const ordered = isBars(s) ? points.toSorted((a, b) => a.x - b.x) : points;
    let i = 0;
    return columns.map(({ from, to }) => {
        let shown: { readonly point: number; readonly value: number } | undefined;
        let count = 0;
        for (let p = ordered[i]; p !== undefined && p.x <= to; p = ordered[i]) {
            i++;
            if (p.x < from || p.y === null) {
                continue;
            }
            const value = toNumber(p.y);
            count++;
            if (shown === undefined || rank(value) > rank(shown.value)) {
                shown = { point: p.point, value };
            }
        }
        return Object.freeze(shown === undefined || run === undefined ? { point: -1, band: null, count: 0, label: null }
            : { point: shown.point, band: colourBand(colour, run, shown.value), count, label: null });
    });
}

/** Whether the ink of a value written on a band is the light one of a light page: on the darkest bands, whose own text would be lost. */
export const isInkTurned = (band: number, diverging: boolean): boolean => (diverging ? band === 0 || band === 8 : band >= 6);

/** The index in {@link PlacedHeatMap.cells} of the cell the pixel `x`, `y` is in, or -1; where `nearest`, of the nearest column's however far it is, as a drag that crosses a gap reaches. */
export function cellAt({ rows, columns }: PlacedHeatMap, x: number, y: number, nearest: boolean): number {
    const row = rows.findIndex(r => y < r.y + r.height);
    const r = row >= 0 || !nearest ? row : rows.length - 1;
    if (r < 0 || columns.length === 0 || (!nearest && y < elementAt(rows, r).y)) {
        return -1;
    }
    const away = (c: HeatColumn): number => Math.max(0, c.x - x, x - c.x - c.width);
    let best = 0;
    for (let c = 1; c < columns.length; c++) {
        if (away(elementAt(columns, c)) < away(elementAt(columns, best))) {
            best = c;
        }
    }
    return nearest || away(elementAt(columns, best)) === 0 ? r * columns.length + best : -1;
}
