// A 3D surface in the data's terms (ADR-0274): a grid of values over two axes, a Consumer's sampled
// function, or a Consumer's own triangle mesh (ADR-0311), checked when it is made, and its slices as 2D
// charts. The port of the C# engine's `SurfaceDefinition`, held to it by the shared cases under
// tests/cases/chart/ (ADR-0370).
import { dateOf, isoDate } from './day-numbers';
import { ChartDefinition } from './definition';
import { roundTrip, tickText } from './invariant-text';
import type { AxisScale, ChartAxisOptions, ChartPoint, ChartSeriesOptions, ChartValue, ReferenceTone } from './model';
import { elementAt } from './must';
import { greatest, least, roundToDigits } from './numbers';
import type { FormatCode } from '@ex-grid/core';
import { ChartRefusedError, invariantText, readCode, toNumber, writeCodePosition } from './values';

/** A value of a surface's axis: a strike, a delta or a tenor, as the column holds it. */
export type SurfaceValue = string | number;

/** One axis of a surface as a Consumer declares it (ADR-0274, ADR-0312). */
export interface SurfaceAxisOptions {
    /** The axis' title. */
    readonly title: string;
    /** The values, one per grid line, in order. */
    readonly values: readonly SurfaceValue[];
    /** Writes a value as the column it came from writes it; absent writes it invariantly. */
    readonly format?: (value: SurfaceValue) => string;
    /** How the axis places its values; `categories`, evenly spaced, by default (ADR-0312). */
    readonly scale?: AxisScale;
    /**
     * An Excel number format code in the invariant spelling, such as `0.0%`, read by the family's `FormatCode`
     * (ADR-0420): it writes the axis' values and its ticks between them, in place of a format. It writes numbers,
     * so the axis' values are numbers.
     */
    readonly formatCode?: string;
}

/**
 * One axis of a 3D surface (ADR-0274): its title and its values in order, each written through its
 * format. A grid's lines are evenly spaced, one per value, unless its scale places them by value (ADR-0312).
 */
export class SurfaceAxis {
    readonly #title: string;
    readonly #values: readonly SurfaceValue[];
    readonly #format: ((value: SurfaceValue) => string) | undefined;
    readonly #scale: AxisScale;
    readonly #formatCode: string | undefined;
    readonly #code: FormatCode | undefined;

    /** An axis of the given values, in the order the grid holds them; a code it cannot write them with is refused. */
    constructor(options: SurfaceAxisOptions) {
        const { scale = 'categories' } = options;
        this.#title = options.title;
        this.#values = Object.freeze([...options.values]);
        this.#format = options.format;
        this.#scale = scale;
        this.#formatCode = options.formatCode;
        this.#code = options.formatCode === undefined ? undefined : axisCode(options, options.formatCode);
    }

    /** The axis' title. */
    get title(): string {
        return this.#title;
    }

    /** The values, one per grid line, in order. */
    get values(): readonly SurfaceValue[] {
        return this.#values;
    }

    /** The Consumer's writer of a value, if any. */
    get format(): ((value: SurfaceValue) => string) | undefined {
        return this.#format;
    }

    /** How the axis places its values (ADR-0312). */
    get scale(): AxisScale {
        return this.#scale;
    }

    /** The Excel format code its values and ticks are written by (ADR-0420), if any. */
    get formatCode(): string | undefined {
        return this.#formatCode;
    }

    /** Writes the value at `index` through the format or the code. */
    write(index: number): string {
        return this.writeValue(elementAt(this.#values, index));
    }

    /** Writes `value` through the format or the code, or invariantly. */
    writeValue(value: SurfaceValue): string {
        if (this.#format !== undefined) {
            return this.#format(value);
        }
        if (typeof value === 'string') {
            return value;
        }
        return this.#code === undefined ? roundTrip(value) : this.#code.format(value, 'invariant');
    }

    /**
     * Writes a position that need not be one of the values, such as a tick: through the code, through the
     * format when the values are numbers, invariantly otherwise.
     */
    writeTick(position: number): string {
        if (this.#code !== undefined) {
            return this.#code.format(position, 'invariant');
        }
        const [first] = this.#values;
        if (this.#format !== undefined && typeof first === 'number') {
            return this.#format(position);
        }
        return tickText(position);
    }

    /** The index of `value` among the values, or -1. */
    indexOf(value: SurfaceValue): number {
        return this.#values.indexOf(value);
    }

    /**
     * The value at `index` as a number; a value that is not one is a defect of the caller, which checked it.
     *
     * @internal
     */
    number(index: number): number {
        const value = elementAt(this.#values, index);
        if (typeof value !== 'number') {
            throw new Error(`Internal: ${value} is not a number.`);
        }
        return value;
    }
}

/** Which of a surface's two axes a slice holds fixed: `x` runs along y, `y` along x. */
export type SurfaceSliceAxis = 'x' | 'y';

/** A slice of a surface, named in the data's terms (ADR-0272, ADR-0274): the axis held fixed and its value there. */
export interface SurfaceSlice {
    /** The axis held fixed. */
    readonly axis: SurfaceSliceAxis;
    /** Its value, as the axis holds it. */
    readonly value: SurfaceValue;
}

/** How a surface is seen, in its own terms (ADR-0272): angles in degrees, the zoom, and the centre's offset as fractions. Never pixels. */
export interface SurfaceView {
    /** The turn about the vertical, in degrees. */
    readonly yaw: number;
    /** The tilt from level, in degrees, -90 to 90. */
    readonly pitch: number;
    /** The zoom, 1 fitting the surface to its box. */
    readonly zoom: number;
    /** The centre's horizontal offset, as a fraction of the width. */
    readonly panX: number;
    /** The centre's vertical offset, as a fraction of the height. */
    readonly panY: number;
    /** Whether it is seen flat, as contour lines (ADR-0948), or turned as a surface; as its definition says where the view does not. */
    readonly flat?: boolean;
    /** Whether it is seen as its difference from the surface it is compared with (ADR-0968); as its definition says where the view does not. */
    readonly difference?: boolean;
}

/** The view a surface is first drawn at. */
export const defaultSurfaceView: SurfaceView = Object.freeze({ yaw: -35, pitch: 28, zoom: 1, panX: 0, panY: 0 });

/**
 * Where a surface is looked at from, squarely (ADR-0969): from the `front`, its x values running to the right; from the `side`, its y values running to the
 * right; or from `above`, x to the right and y up, as on a contour map.
 */
export type SurfaceSide = 'front' | 'side' | 'above';

/** The angles a surface is seen at from each side (ADR-0969). */
export const surfaceSides: Readonly<Record<SurfaceSide, Pick<SurfaceView, 'yaw' | 'pitch'>>> = Object.freeze({
    front: Object.freeze({ yaw: 0, pitch: 0 }), side: Object.freeze({ yaw: -90, pitch: 0 }), above: Object.freeze({ yaw: 0, pitch: 90 }),
});

/**
 * How many colour bands a face is coloured from, low to high; each is a Visual Token, `--ex-chart-heat-0`
 * on, or `--ex-chart-diverge-0` on when the colours diverge (ADR-0310).
 */
export const surfaceBandCount = 9;

/** A node of a Consumer's triangle mesh (ADR-0311): its place in the plane and its value, or `null`, a hole. */
export interface SurfaceNode {
    /** Its x position. */
    readonly x: number;
    /** Its y position. */
    readonly y: number;
    /** Its value, or `null`: no triangle at it is drawn. */
    readonly z: ChartValue | null;
}

/** A triangle of a Consumer's mesh (ADR-0311): the indices of its three nodes. */
export interface SurfaceTriangle {
    /** The first corner's index. */
    readonly a: number;
    /** The second corner's index. */
    readonly b: number;
    /** The third corner's index. */
    readonly c: number;
}

/**
 * Another value a surface's faces are coloured by, their height staying what it is (ADR-0967): the volume traded at each strike and tenor on a surface of
 * volatility. It stands at the surface's own points, in `values` or as `at` says it, one of the two.
 */
export interface SurfaceColourOptions {
    /** What the colours say, which the colour bar and the tooltip name. */
    readonly title: string;
    /** The values in the table's shape, one row per y value; a mesh's are one row, a value per node. `null` where a point has none. */
    readonly values?: readonly (readonly (ChartValue | null)[])[];
    /** The value at a point, by its x and its y as the axes hold them, or `null` where it has none. */
    readonly at?: (x: SurfaceValue, y: SurfaceValue) => ChartValue | null;
    /** Writes a value. */
    readonly format?: (value: ChartValue) => string;
    /** An Excel number format code its values and the colour bar's ticks are written by, in place of `format` (ADR-0420). */
    readonly formatCode?: string;
    /** The value the colours diverge from (ADR-0310); absent colours low to high. */
    readonly centre?: number;
}

/** What a surface's faces are coloured by where that is not their height (ADR-0967). */
export interface SurfaceColour {
    /** What the colours say. */
    readonly title: string;
    /** The values in the table's shape; a mesh's are one row, a value per node. */
    readonly values: readonly (readonly (ChartValue | null)[])[];
    /** The Consumer's writer of a value, if any. */
    readonly format: ((value: ChartValue) => string) | undefined;
    /** The Excel format code the values are written by, if any. */
    readonly formatCode: string | undefined;
    /** The value the colours diverge from, if any. */
    readonly centre: number | undefined;
}

/**
 * Another surface at the same points, laid over the first to be compared with it (ADR-0968): yesterday's beside today's. Its values stand in `values` or as `at`
 * says them, one of the two, and are written as the first's are.
 */
export interface SurfaceComparedOptions {
    /** What it is, such as "Yesterday": the tooltip, the Notes and the slice name it. */
    readonly title: string;
    /** Its values in the table's shape, one row per y value; a mesh's are one row, a value per node. `null` where it has none. */
    readonly values?: readonly (readonly (ChartValue | null)[])[];
    /** Its value at a point, by its x and its y as the axes hold them, or `null` where it has none. */
    readonly at?: (x: SurfaceValue, y: SurfaceValue) => ChartValue | null;
}

/** The surface another is compared with (ADR-0968). */
export interface SurfaceCompared {
    /** What it is. */
    readonly title: string;
    /** Its values in the table's shape; a mesh's are one row, a value per node. */
    readonly values: readonly (readonly (ChartValue | null)[])[];
}

/** A point the surface was made from, or is held against, drawn where it was quoted with a line to the surface (ADR-0968). */
export interface SurfaceQuote extends SurfacePoint {
    /** What it is, such as its instrument, which the tooltip says; its x and its y say where it stands. */
    readonly name?: string;
}

/** A value the surface is read against, such as a limit, drawn as a line where the surface reaches it (ADR-0968). */
export interface SurfaceLevel {
    /** The value. */
    readonly value: ChartValue;
    /** What it is, such as "Limit". */
    readonly name: string;
    /** Its tone, if any. */
    readonly tone?: ReferenceTone;
}

/** How the values are scaled, coloured and written, which every form of surface may say (ADR-0310, ADR-0312, ADR-0420). */
export interface SurfaceScaleOptions {
    /**
     * An Excel number format code in the invariant spelling, such as `0.00%`, read by the family's `FormatCode`
     * (ADR-0420): it writes the values the surface holds and the ones a slice reads between them, in place of a
     * `zFormat`.
     */
    readonly zFormatCode?: string;
    /** The vertical scale: `proportional`, the default, or `logarithmic`; never `categories`. */
    readonly zScale?: AxisScale;
    /** The value the colours diverge from, such as 0 for a P&L (ADR-0310); absent colours low to high. */
    readonly centre?: number;
    /** Whether the surface is first seen flat, as contour lines over bands of colour (ADR-0948); the viewer may turn to the other. */
    readonly flat?: boolean;
    /** The values the contour lines are drawn at, rising; round ones, nine bands at most, where the Consumer gives none (ADR-0948). */
    readonly contours?: readonly number[];
    /** Another value the faces are coloured by, in place of their height (ADR-0967). */
    readonly colour?: SurfaceColourOptions;
    /** Whether the surface is drawn as its lines alone, each in the colour of what it passes, so that what lies behind it is seen through it (ADR-0967). */
    readonly wireframe?: boolean;
    /** Whether its contour lines are drawn on the floor under it as well (ADR-0967). */
    readonly floorContours?: boolean;
    /** Another surface at the same points, laid over this one as bare lines (ADR-0968); the viewer may turn to the difference between them. */
    readonly compared?: SurfaceComparedOptions;
    /** Whether it is first seen as its difference from the one it is compared with. */
    readonly difference?: boolean;
    /** The points it was made from, each drawn where it was quoted, with a line to the surface (ADR-0968). */
    readonly quotes?: readonly SurfaceQuote[];
    /** The values it is read against, such as a limit, each a line on the surface where it reaches them (ADR-0968). */
    readonly levels?: readonly SurfaceLevel[];
    /** The slices first drawn beside it, all on one axis, in one chart (ADR-0969); the viewer may click others. */
    readonly slices?: readonly SurfaceSlice[];
    /** Where it is first looked at from (ADR-0969); from a corner, a little above, where the Consumer does not say. */
    readonly seenFrom?: SurfaceSide;
}

/** A surface of a grid (ADR-0274): `z` holds one row per y value, each with one value per x value. */
export interface SurfaceGridOptions extends SurfaceScaleOptions {
    /** The x axis: the table's columns. */
    readonly x: SurfaceAxisOptions;
    /** The y axis: the table's rows. */
    readonly y: SurfaceAxisOptions;
    /** The values, one row per y value, `null` at a hole. */
    readonly z: readonly (readonly (ChartValue | null)[])[];
    /** What the values are; empty by default. */
    readonly zTitle?: string;
    /** Writes a value as its cell writes it. */
    readonly zFormat?: (value: ChartValue) => string;
    /** The method the interpolated values were made with, as the tooltip and the Notes say it (ADR-0257). */
    readonly method?: string;
    /** Which values are interpolated, in the table's shape; absent with a method marks every value. */
    readonly interpolated?: readonly (readonly boolean[])[];
    /** The Consumer's Notes, shown under the surface (ADR-0257). */
    readonly notes?: readonly string[];
    /**
     * Whether the axes' values are where a function was sampled, and none that the reader looks for (ADR-0967): they are numbers, placed by value, the axes
     * are marked at round numbers, and a slice is read along numbers. `SurfaceDefinition.sampled` says so of itself.
     */
    readonly sampled?: boolean;
}

/** A point of a surface handed in as points, at an x value and a y value. */
export interface SurfacePoint {
    /** Its x value. */
    readonly x: SurfaceValue;
    /** Its y value. */
    readonly y: SurfaceValue;
    /** Its value. */
    readonly z: ChartValue;
}

/** A surface from points on a grid (ADR-0274). */
export interface SurfacePointsOptions extends SurfaceScaleOptions {
    /** The points. */
    readonly points: readonly SurfacePoint[];
    /** The x axis' title. */
    readonly xTitle: string;
    /** The y axis' title. */
    readonly yTitle: string;
    /** What the values are. */
    readonly zTitle?: string;
    /** Writes an x value. */
    readonly xFormat?: (value: SurfaceValue) => string;
    /** Writes a y value. */
    readonly yFormat?: (value: SurfaceValue) => string;
    /** The x axis' Excel format code, in place of `xFormat` (ADR-0420). */
    readonly xFormatCode?: string;
    /** The y axis' Excel format code, in place of `yFormat`. */
    readonly yFormatCode?: string;
    /** Writes a value. */
    readonly zFormat?: (value: ChartValue) => string;
}

/** A surface on the Consumer's own triangle mesh (ADR-0311). */
export interface SurfaceTrianglesOptions extends SurfaceScaleOptions {
    /** The nodes. */
    readonly nodes: readonly SurfaceNode[];
    /** The triangles. */
    readonly triangles: readonly SurfaceTriangle[];
    /** The x axis' title. */
    readonly xTitle: string;
    /** The y axis' title. */
    readonly yTitle: string;
    /** What the values are. */
    readonly zTitle?: string;
    /** Writes an x position. */
    readonly xFormat?: (value: SurfaceValue) => string;
    /** Writes a y position. */
    readonly yFormat?: (value: SurfaceValue) => string;
    /** The x axis' Excel format code, in place of `xFormat` (ADR-0420). */
    readonly xFormatCode?: string;
    /** The y axis' Excel format code, in place of `yFormat`. */
    readonly yFormatCode?: string;
    /** Writes a value. */
    readonly zFormat?: (value: ChartValue) => string;
    /** How x positions are placed: `proportional`, the default, or `logarithmic`. */
    readonly xScale?: AxisScale;
    /** How y positions are placed. */
    readonly yScale?: AxisScale;
    /** The Consumer's Notes. */
    readonly notes?: readonly string[];
}

/** A surface handed in as the Consumer's function z(x, y), which names its method (ADR-0257). */
export interface SurfaceSampledOptions extends SurfaceScaleOptions {
    /** The method the function interpolates with, as the tooltip and the Notes say it. */
    readonly method: string;
    /** The first x sampled. */
    readonly xFrom: number;
    /** The last. */
    readonly xTo: number;
    /** The first y sampled. */
    readonly yFrom: number;
    /** The last. */
    readonly yTo: number;
    /** The Consumer's surface: the value at (x, y), or `null` where it has none, outside its points. */
    readonly z: (x: number, y: number) => ChartValue | null;
    /** The x axis' title. */
    readonly xTitle: string;
    /** The y axis' title. */
    readonly yTitle: string;
    /** What the values are. */
    readonly zTitle?: string;
    /** How many values an axis is sampled at; 25 by default. */
    readonly samples?: number;
    /** Writes an x value. */
    readonly xFormat?: (value: SurfaceValue) => string;
    /** Writes a y value. */
    readonly yFormat?: (value: SurfaceValue) => string;
    /** The x axis' Excel format code, in place of `xFormat` (ADR-0420). */
    readonly xFormatCode?: string;
    /** The y axis' Excel format code, in place of `yFormat`. */
    readonly yFormatCode?: string;
    /** Writes a value. */
    readonly zFormat?: (value: ChartValue) => string;
    /** How x values are sampled and placed; `categories` by default. */
    readonly xScale?: AxisScale;
    /** How y values are sampled and placed. */
    readonly yScale?: AxisScale;
}

/** One point of a cut through a mesh: its position along the other axis and its value there. */
interface CutPoint {
    readonly along: number;
    readonly z: ChartValue;
}

/** The method a slice through a Consumer's triangles reads between its nodes with (ADR-0311). */
export const trianglesMethod = 'linear on the Consumer\'s triangles (P1)';

const scatteredReason = 'scattered points form no grid, and a surface through them is an interpolation, which ExChart does not choose. Interpolate them, with a method of ExChart.Engine.Interpolation or your own, and hand the surface in as a function that names its method, or hand in your own triangles (ADR-0257, ADR-0274, ADR-0311).';

const nameOr = (title: string, fallback: string): string => (title.trim() === '' ? fallback : title);

interface SurfaceParts {
    readonly x: SurfaceAxis;
    readonly y: SurfaceAxis;
    readonly z: readonly (readonly (ChartValue | null)[])[];
    readonly zTitle: string;
    readonly zFormat: ((value: ChartValue) => string) | undefined;
    readonly zFormatCode: string | undefined;
    readonly zCode: FormatCode | undefined;
    readonly method: string | undefined;
    readonly interpolated: readonly (readonly boolean[])[] | undefined;
    readonly notes: readonly string[];
    readonly nodes: readonly SurfaceNode[] | undefined;
    readonly triangles: readonly SurfaceTriangle[] | undefined;
    readonly zScale: AxisScale;
    readonly centre: number | undefined;
    readonly flat: boolean;
    readonly contours: readonly number[] | undefined;
    readonly colour: SurfaceColour | undefined;
    readonly colourCode: FormatCode | undefined;
    readonly wireframe: boolean;
    readonly floorContours: boolean;
    readonly sampled: boolean;
    readonly compared: SurfaceCompared | undefined;
    readonly difference: boolean;
    readonly quotes: readonly SurfaceQuote[];
    readonly levels: readonly SurfaceLevel[];
    readonly slices: readonly SurfaceSlice[];
    readonly seenFrom: SurfaceSide | undefined;
    /** Whether its values are differences, written with their sign. */
    readonly signed: boolean;
}

/**
 * A 3D surface in the data's terms (ADR-0274): x values × y values × a table of z, one row per y value
 * and one column per x value. A missing value is a hole, drawn as one: never 0 and never filled from its
 * neighbours. Scattered points are refused by name (`fromPoints`). Interpolation is the Consumer's
 * (ADR-0257): a surface may be handed in as a function, which ExChart samples (`sampled`), or as a grid
 * whose interpolated values are marked. A Consumer's own triangle mesh is drawn as its triangles
 * (`fromTriangles`, ADR-0311).
 */
export class SurfaceDefinition {
    readonly #parts: SurfaceParts;

    private constructor(parts: SurfaceParts) {
        this.#parts = parts;
    }

    /** A surface of the given grid; refused with a `ChartRefusedError` when it cannot be drawn as asked. */
    static grid(options: SurfaceGridOptions): SurfaceDefinition {
        const { zTitle = '', notes = [], sampled = false } = options;
        const method = options.method === undefined || options.method.trim() === '' ? undefined : options.method;
        const x = new SurfaceAxis(options.x);
        const y = new SurfaceAxis(options.y);
        const z = Object.freeze(options.z.map(row => Object.freeze([...row])));
        const interpolated = options.interpolated === undefined ? undefined : Object.freeze(options.interpolated.map(row => Object.freeze([...row])));
        validateGrid(x, y, z, method, interpolated, sampled);
        return new SurfaceDefinition(Object.freeze({
            x, y, z, zTitle, zFormat: options.zFormat, ...zCoded(options, zTitle), method, interpolated, notes: Object.freeze([...notes]),
            nodes: undefined, triangles: undefined, ...scaled(options), ...besideOf(options, y.values.map((v, j) => x.values.map((u, i) => [u, v, elementAt(elementAt(z, j), i)] as const))), sampled,
        }));
    }

    /**
     * A surface from points, each at an x value and a y value. The points must lie on a grid: every x value
     * they name must hold a value at two y values at least, and every y value at two x values, or the point
     * stands alone and could join a surface only by interpolation (ADR-0257, ADR-0274). Where the grid has no
     * point, it has a hole.
     */
    static fromPoints(options: SurfacePointsOptions): SurfaceDefinition {
        const { points, xTitle, yTitle, zTitle = '' } = options;
        const xs = ordered(points.map(p => p.x));
        const ys = ordered(points.map(p => p.y));
        const xAxis = new SurfaceAxis({ title: xTitle, values: xs, ...writers(options.xFormat, options.xFormatCode) });
        const yAxis = new SurfaceAxis({ title: yTitle, values: ys, ...writers(options.yFormat, options.yFormatCode) });
        const count = (key: (p: SurfacePoint) => SurfaceValue): Map<SurfaceValue, number> => {
            const counts = new Map<SurfaceValue, number>();
            for (const p of points) {
                const k = key(p);
                const seen = counts.get(k);
                counts.set(k, seen === undefined ? 1 : seen + 1);
            }
            return counts;
        };
        const xCounts = count(p => p.x);
        const yCounts = count(p => p.y);
        for (const x of xs) {
            if (elementOf(xCounts, x) < 2) {
                throw new ChartRefusedError(`${nameOr(xTitle, 'x')} ${xAxis.writeValue(x)} has a value at only one ${nameOr(yTitle, 'y')}: ${scatteredReason}`);
            }
        }
        for (const y of ys) {
            if (elementOf(yCounts, y) < 2) {
                throw new ChartRefusedError(`${nameOr(yTitle, 'y')} ${yAxis.writeValue(y)} has a value at only one ${nameOr(xTitle, 'x')}: ${scatteredReason}`);
            }
        }
        const xIndex = new Map(xs.map((v, i) => [v, i]));
        const yIndex = new Map(ys.map((v, j) => [v, j]));
        const z: (ChartValue | null)[][] = ys.map(() => xs.map(() => null));
        for (const p of points) {
            const row = elementAt(z, elementOf(yIndex, p.y));
            const i = elementOf(xIndex, p.x);
            if (elementAt(row, i) !== null) {
                throw new ChartRefusedError(`Two points lie at ${nameOr(xTitle, 'x')} ${xAxis.writeValue(p.x)} and ${nameOr(yTitle, 'y')} ${yAxis.writeValue(p.y)}; a grid point holds one value.`);
            }
            row[i] = p.z;
        }
        return SurfaceDefinition.grid({
            x: axisOptions(xAxis), y: axisOptions(yAxis), z, zTitle,
            ...(options.zFormat === undefined ? {} : { zFormat: options.zFormat }),
            ...scaleOptions(options),
        });
    }

    /**
     * A surface drawn on the Consumer's own triangle mesh (ADR-0311), each triangle flat through its three
     * corners, never resampled onto a grid. A slice cuts the triangles exactly, reading between nodes
     * linearly on them (`trianglesMethod`), which it says.
     */
    static fromTriangles(options: SurfaceTrianglesOptions): SurfaceDefinition {
        const { nodes, triangles, xTitle, yTitle, zTitle = '', xScale = 'proportional', yScale = 'proportional', notes = [] } = options;
        if (xScale === 'categories' || yScale === 'categories') {
            throw new ChartRefusedError('A mesh\'s nodes are placed by their position: its axes are proportional or logarithmic, never categories (ADR-0311).');
        }
        for (const n of nodes) {
            if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
                throw new ChartRefusedError(`A node lies at (${roundTrip(n.x)}, ${roundTrip(n.y)}), which is no place in the plane.`);
            }
        }
        const x = new SurfaceAxis({
            title: xTitle, values: ordered(nodes.map(n => n.x)), scale: xScale, ...writers(options.xFormat, options.xFormatCode),
        });
        const y = new SurfaceAxis({
            title: yTitle, values: ordered(nodes.map(n => n.y)), scale: yScale, ...writers(options.yFormat, options.yFormatCode),
        });
        const frozenNodes = Object.freeze(nodes.map(n => Object.freeze({ x: n.x, y: n.y, z: n.z })));
        const frozenTriangles = Object.freeze(triangles.map(t => Object.freeze({ a: t.a, b: t.b, c: t.c })));
        validateMesh(x, y, frozenNodes, frozenTriangles);
        return new SurfaceDefinition(Object.freeze({
            x, y, z: Object.freeze([]), zTitle, zFormat: options.zFormat, ...zCoded(options, zTitle), method: undefined, interpolated: undefined,
            notes: Object.freeze([...notes]),
            nodes: frozenNodes, triangles: frozenTriangles, ...scaled(options), ...besideOf(options, [frozenNodes.map(n => [n.x, n.y, n.z] as const)]), sampled: false,
        }));
    }

    /**
     * A surface handed in as a function z(x, y), the Consumer's interpolation, which names its method
     * (ADR-0257). ExChart samples it on a grid of `samples` values an axis across the rectangle — evenly in
     * the axis' own scale, so geometrically on a logarithmic one (ADR-0312) — and draws a hole where it
     * returns `null`. Every value is marked interpolated.
     */
    static sampled(options: SurfaceSampledOptions): SurfaceDefinition {
        const { method, xFrom, xTo, yFrom, yTo, xTitle, yTitle, zTitle = '', samples = 25, xScale = 'categories', yScale = 'categories' } = options;
        if (method.trim() === '') {
            throw new ChartRefusedError('A surface handed in as a function names its method, so the chart can say how its values were made (ADR-0257).');
        }
        if (!(xFrom < xTo) || !(yFrom < yTo)) {
            throw new ChartRefusedError('A surface handed in as a function is sampled over a rectangle that is not empty.');
        }
        if (!Number.isInteger(samples) || samples < 2) {
            throw new RangeError(`${String(samples)} samples: a surface is sampled at two values an axis at least.`);
        }
        if ((xScale === 'logarithmic' && !(xFrom > 0)) || (yScale === 'logarithmic' && !(yFrom > 0))) {
            throw new ChartRefusedError('A surface sampled on a logarithmic axis is sampled from above zero, which is where a logarithmic axis begins.');
        }
        const at = (from: number, to: number, scale: AxisScale, k: number): number => (k === samples - 1 ? to
            : scale === 'logarithmic' ? from * Math.pow(to / from, k / (samples - 1))
                : from + (to - from) * k / (samples - 1));
        const xs = Array.from({ length: samples }, (_, k) => at(xFrom, xTo, xScale, k));
        const ys = Array.from({ length: samples }, (_, k) => at(yFrom, yTo, yScale, k));
        const z = ys.map(v => xs.map(u => options.z(u, v)));
        return SurfaceDefinition.grid({
            x: { title: xTitle, values: xs, ...writers(options.xFormat, options.xFormatCode, writeNumber), scale: xScale },
            y: { title: yTitle, values: ys, ...writers(options.yFormat, options.yFormatCode, writeNumber), scale: yScale },
            z, zTitle, method,
            ...(options.zFormat === undefined ? {} : { zFormat: options.zFormat }),
            ...scaleOptions(options), sampled: true,
        });
    }

    /** The x axis: the table's columns, or a mesh's x positions in order. */
    get x(): SurfaceAxis {
        return this.#parts.x;
    }

    /** The y axis: the table's rows, or a mesh's y positions in order. */
    get y(): SurfaceAxis {
        return this.#parts.y;
    }

    /** A grid's values, one row per y value, `null` at a hole; empty for a mesh. */
    get z(): readonly (readonly (ChartValue | null)[])[] {
        return this.#parts.z;
    }

    /** What the values are, such as "Volatility". */
    get zTitle(): string {
        return this.#parts.zTitle;
    }

    /** The Consumer's writer of a value, if any. */
    get zFormat(): ((value: ChartValue) => string) | undefined {
        return this.#parts.zFormat;
    }

    /** The Excel format code the values are written by (ADR-0420), if any. */
    get zFormatCode(): string | undefined {
        return this.#parts.zFormatCode;
    }

    /** The method the interpolated values were made with, if the surface claims one. */
    get method(): string | undefined {
        return this.#parts.method;
    }

    /** Which values are interpolated, in the table's shape; absent with a method marks every value. */
    get interpolated(): readonly (readonly boolean[])[] | undefined {
        return this.#parts.interpolated;
    }

    /** The Consumer's Notes (ADR-0257). */
    get notes(): readonly string[] {
        return this.#parts.notes;
    }

    /** A mesh's nodes; absent for a grid (ADR-0311). */
    get nodes(): readonly SurfaceNode[] | undefined {
        return this.#parts.nodes;
    }

    /** A mesh's triangles; absent for a grid (ADR-0311). */
    get triangles(): readonly SurfaceTriangle[] | undefined {
        return this.#parts.triangles;
    }

    /** Whether the surface is a Consumer's triangle mesh rather than a grid (ADR-0311). */
    get isMesh(): boolean {
        return this.#parts.triangles !== undefined;
    }

    /** The vertical scale asked for (ADR-0312). */
    get zScale(): AxisScale {
        return this.#parts.zScale;
    }

    /** The value the colours diverge from, if any (ADR-0310). */
    get centre(): number | undefined {
        return this.#parts.centre;
    }

    /** Whether the surface is first seen flat, as contour lines (ADR-0948). */
    get flat(): boolean {
        return this.#parts.flat;
    }

    /** The values the Consumer has the contour lines drawn at, if any (ADR-0948). */
    get contours(): readonly number[] | undefined {
        return this.#parts.contours;
    }

    /** What the faces are coloured by where that is not their height (ADR-0967). */
    get colour(): SurfaceColour | undefined {
        return this.#parts.colour;
    }

    /** Whether the surface is drawn as its lines alone (ADR-0967). */
    get wireframe(): boolean {
        return this.#parts.wireframe;
    }

    /** Whether its contour lines are drawn on the floor under it as well (ADR-0967). */
    get floorContours(): boolean {
        return this.#parts.floorContours;
    }

    /** Whether its axes' values are where a function was sampled, placed by value and marked at round numbers (ADR-0967). */
    get isSampled(): boolean {
        return this.#parts.sampled;
    }

    /** The surface this one is compared with, if any (ADR-0968). */
    get compared(): SurfaceCompared | undefined {
        return this.#parts.compared;
    }

    /** Whether it is first seen as its difference from the one it is compared with (ADR-0968). */
    get difference(): boolean {
        return this.#parts.difference;
    }

    /** The points it was made from or is held against (ADR-0968). */
    get quotes(): readonly SurfaceQuote[] {
        return this.#parts.quotes;
    }

    /** The values it is read against (ADR-0968). */
    get levels(): readonly SurfaceLevel[] {
        return this.#parts.levels;
    }

    /** The slices first drawn beside it (ADR-0969). */
    get slices(): readonly SurfaceSlice[] {
        return this.#parts.slices;
    }

    /** Where it is first looked at from (ADR-0969), if the Consumer says. */
    get seenFrom(): SurfaceSide | undefined {
        return this.#parts.seenFrom;
    }

    /** The view it is first seen at: the default one, or from the side it says. */
    get firstView(): SurfaceView {
        const { seenFrom } = this.#parts;
        return seenFrom === undefined ? defaultSurfaceView : Object.freeze({ ...defaultSurfaceView, ...surfaceSides[seenFrom] });
    }

    /** The surface this one is compared with as a surface of its own, on the same axes and scales, or `undefined` where there is none (ADR-0968). */
    comparedSurface(): SurfaceDefinition | undefined {
        const { compared } = this.#parts;
        return compared === undefined ? undefined : this.#standing(compared.title, k => tableAt(compared.values, k), { method: undefined, interpolated: undefined, notes: Object.freeze([]) });
    }

    /**
     * This surface less the one it is compared with, as a surface of its own (ADR-0968), its colours diverging from 0, each value written with its sign; a hole
     * where either has one. `undefined` where it is compared with none.
     */
    differenceSurface(): SurfaceDefinition | undefined {
        const { compared, notes, zTitle } = this.#parts;
        if (compared === undefined) {
            return undefined;
        }
        const name = nameOr(zTitle, 'Value');
        const alone = Array.from({ length: this.nodeCount }, (_, k) => k).filter(k => (this.node(k)[2] === null) !== (tableAt(compared.values, k) === null)).length;
        return this.#standing(`${name} less ${compared.title}`, k => {
            const [own, other] = [this.node(k)[2], tableAt(compared.values, k)];
            return own === null || other === null ? null : lessThan(own, other);
        }, {
            centre: 0, signed: true, zScale: 'proportional',
            notes: Object.freeze([...notes, `The height is ${name} less ${compared.title}.`,
                ...(alone === 0 ? [] : [`${String(alone)} ${alone === 1 ? 'point has' : 'points have'} a value on one of the two alone, and no difference.`])]),
        });
    }

    // A surface of other values at this one's points, seen and written as this one is, with nothing beside it but what `over` says.
    #standing(zTitle: string, at: (index: number) => ChartValue | null, over: Partial<SurfaceParts>): SurfaceDefinition {
        const { x, nodes, z } = this.#parts;
        const count = x.values.length;
        return new SurfaceDefinition(Object.freeze({
            ...this.#parts, zTitle, z: Object.freeze(z.map((row, j) => Object.freeze(row.map((_, i) => at(j * count + i))))),
            nodes: nodes === undefined ? undefined : Object.freeze(nodes.map((n, k) => Object.freeze({ x: n.x, y: n.y, z: at(k) }))),
            centre: undefined, contours: undefined, colour: undefined, colourCode: undefined, compared: undefined, difference: false, quotes: Object.freeze([]), levels: Object.freeze([]), ...over,
        }));
    }

    /** The vertical scale as drawn: the one asked for, unless a value or the centre cannot lie on it. */
    get effectiveZScale(): AxisScale {
        return this.#zScaleNote() === undefined ? this.#parts.zScale : 'proportional';
    }

    /** The lines shown under the surface: the Consumer's Notes, the method (ADR-0257), and why a logarithmic scale stays proportional (ADR-0312). */
    get allNotes(): readonly string[] {
        return this.notesSeen(this.flat);
    }

    /** The same lines for the surface as it is seen, flat or in 3D, whichever it opens as: the other surface's lines are broken on the one and bare on the other (ADR-0968). */
    notesSeen(flat: boolean): readonly string[] {
        const lines = [...this.#parts.notes];
        if (this.#parts.method !== undefined) {
            lines.push(`Interpolated by the Consumer: ${this.#parts.method}.`);
        }
        const note = this.#zScaleNote();
        if (note !== undefined) {
            lines.push(note);
        }
        const { colour, compared, quotes, levels } = this.#parts;
        if (compared !== undefined) {
            lines.push(`The ${flat ? 'broken' : 'bare'} lines are ${compared.title}.`);
        }
        const values = levels.length === 0 ? [] : this.present();
        for (const { value, name } of levels) {
            const reached = values.some(v => v >= value) && values.some(v => v <= value);
            lines.push(reached ? `The heavy line is ${name}, ${this.writeZ(value)}.` : `No part of the surface reaches ${name}, ${this.writeZ(value)}.`);
        }
        const outside = quotes.filter(q => !holdsPlace(this, q)).length;
        if (outside > 0) {
            lines.push(`${String(outside)} quoted ${outside === 1 ? 'point lies' : 'points lie'} outside the surface, and ${outside === 1 ? 'is' : 'are'} left out.`);
        }
        if (colour !== undefined) {
            const bare = Array.from({ length: this.nodeCount }, (_, k) => k).filter(k => this.node(k)[2] !== null && this.colourOf(k) === null).length;
            lines.push(`The colours are ${colour.title}, not the height.`);
            if (bare > 0) {
                lines.push(`${String(bare)} ${bare === 1 ? 'point has' : 'points have'} no ${colour.title}: the faces there have no colour.`);
            }
        }
        return Object.freeze(lines);
    }

    /** How many points the surface holds: a grid's points, row by row, or a mesh's nodes. */
    get nodeCount(): number {
        const nodes = this.#parts.nodes;
        return nodes === undefined ? this.#parts.x.values.length * this.#parts.y.values.length : nodes.length;
    }

    /** Whether a grid's value at x index `x` and y index `y` is interpolated; a mesh has no grid indices, and is refused. */
    isInterpolated(x: number, y: number): boolean {
        this.#gridOnly();
        const marks = this.#parts.interpolated;
        return this.#parts.method !== undefined && (marks === undefined || elementAt(elementAt(marks, y), x));
    }

    /** A grid's value at x index `x` and y index `y`, or `null` at a hole; a mesh has no grid indices, and is refused. */
    at(x: number, y: number): ChartValue | null {
        this.#gridOnly();
        return elementAt(elementAt(this.#parts.z, y), x);
    }

    /** The point at `index`, counted as `nodeCount` counts: its x and y as the axes hold them, and its value, or `null`. */
    node(index: number): readonly [x: SurfaceValue, y: SurfaceValue, z: ChartValue | null] {
        const nodes = this.#parts.nodes;
        if (nodes !== undefined) {
            const n = elementAt(nodes, index);
            return [n.x, n.y, n.z];
        }
        const count = this.#parts.x.values.length;
        const i = index % count;
        const j = Math.trunc(index / count);
        return [elementAt(this.#parts.x.values, i), elementAt(this.#parts.y.values, j), elementAt(elementAt(this.#parts.z, j), i)];
    }

    /** Whether the point at `index` is interpolated; a mesh's nodes are its values. */
    isInterpolatedNode(index: number): boolean {
        const count = this.#parts.x.values.length;
        return this.#parts.nodes === undefined && this.isInterpolated(index % count, Math.trunc(index / count));
    }

    /**
     * A tick on the vertical axis or the colour bar, and the centre the colours diverge from: through the code, as
     * the values are, or plainly; a format, written for the values a column holds, leaves them plain (ADR-0420).
     *
     * @internal
     */
    writeZTick(value: number): string {
        const code = this.#parts.zCode;
        return code === undefined ? tickText(value) : code.format(value, 'invariant');
    }

    /**
     * What the point at `index` is coloured by, counted as `nodeCount` counts, or `null` where it has none: its own value where no other is given.
     *
     * @internal
     */
    colourOf(index: number): ChartValue | null {
        const { colour, nodes, x } = this.#parts;
        if (colour === undefined) {
            return this.node(index)[2];
        }
        const count = nodes === undefined ? x.values.length : nodes.length;
        return elementAt(elementAt(colour.values, Math.trunc(index / count)), index % count);
    }

    /** Writes a value the faces are coloured by (ADR-0967), as its own format or code does, or invariantly; the height's own way where they are coloured by it. */
    writeColour(value: ChartValue): string {
        const { colour, colourCode: code } = this.#parts;
        return colour === undefined ? this.writeZ(value) : colour.format !== undefined ? colour.format(value)
            : code === undefined ? invariantText(value) : code.format(value, 'invariant');
    }

    /**
     * A tick of the colour bar, written as `writeZTick` writes one of the height's.
     *
     * @internal
     */
    writeColourTick(value: number): string {
        const { colour, colourCode: code } = this.#parts;
        return colour === undefined ? this.writeZTick(value) : code === undefined ? tickText(value) : code.format(value, 'invariant');
    }

    /** Writes a value through the format or the code, or invariantly. */
    writeZ(value: ChartValue): string {
        const { zFormat: format, zCode: code, signed } = this.#parts;
        const text = format !== undefined ? format(value) : code === undefined ? invariantText(value) : code.format(value, 'invariant');
        return signed && value > 0 && !text.startsWith('+') ? `+${text}` : text;
    }

    /** Writes how far one value lies above another, as the values are written and with its sign (ADR-0968). */
    writeDifference(value: ChartValue, from: ChartValue): string {
        const less = lessThan(value, from);
        const text = this.writeZ(less);
        return less > 0 && !text.startsWith('+') ? `+${text}` : text;
    }

    /**
     * The values the surface holds, holes left out.
     *
     * @internal
     */
    present(): ChartValue[] {
        const nodes = this.#parts.nodes;
        const all = nodes === undefined ? this.#parts.z.flat() : nodes.map(n => n.z);
        return all.filter(v => v !== null);
    }

    /**
     * The slice as a 2D chart (ADR-0274): the values along the other axis, read exactly — as categories on
     * an evenly spaced axis, as numbers on the axis' own scale otherwise (ADR-0312). A hole is a gap. A
     * mesh's slice cuts its triangles and reads between nodes linearly on them, which it says (ADR-0311).
     * Several slices, all on one axis, are lines of one chart, each in a colour of its own (ADR-0969); one that is not on
     * this surface is left out. `undefined` when none is.
     */
    sliceChart(slices: SurfaceSlice | readonly SurfaceSlice[]): ChartDefinition | undefined {
        const asked = 'axis' in slices ? [slices] : sliced(slices);
        const compared = this.comparedSurface();
        const drawn = asked.flatMap(slice => {
            const own = this.#sliceSeries(slice);
            return own === undefined ? [] : [{ slice, own, other: compared === undefined ? undefined : compared.#sliceSeries(slice) }];
        });
        const [first] = drawn;
        if (first === undefined) {
            return undefined;
        }
        return new ChartDefinition({
            axis: first.own.axis, series: drawn.flatMap(({ slice, own, other }) => {
                // One alone is told from the surface compared with by its colour; of several, each has its own, and the other surface's is the same, broken.
                const { colour } = this.sliceKeys(slice);
                const isAlone = asked.length === 1;
                return [isAlone ? own.series : { ...own.series, id: colour, keys: { colour } },
                    ...(other === undefined ? [] : [{ ...other.series, id: isAlone ? 'compared' : `compared ${colour}`, keys: { colour: isAlone ? 'compared' : colour, lineStyle: 'dashed' } }])];
            }),
            referenceLines: this.levels.map(({ value, name, tone }) => ({ name, at: value, ...(tone === undefined ? {} : { tone }) })),
        });
    }

    /** @internal What a slice drawn beside others is coloured by, and its series named: the value it is held at, whatever stands beside it. */
    sliceKeys(slice: SurfaceSlice): { readonly colour: string } {
        return { colour: `slice ${(slice.axis === 'x' ? this.x : this.y).writeValue(slice.value)}` };
    }

    /** @internal What the slices are together, which titles their chart: "Volatility at 3M", "Volatility at 1M, 3M and 1Y", "Volatility at 6 values of Expiry". */
    sliceTitle(slices: readonly SurfaceSlice[]): string {
        const [first] = slices;
        const name = nameOr(this.zTitle, 'Value');
        if (first === undefined) {
            return name;
        }
        const axis = first.axis === 'x' ? this.x : this.y;
        const said = slices.map(s => axis.writeValue(s.value));
        return `${name} at ${said.length > mostSlicesNamed ? `${String(said.length)} values of ${nameOr(axis.title, first.axis)}` : saidAnd(said)}`;
    }

    // The slice's axis and the surface's own values along it.
    #sliceSeries(slice: SurfaceSlice): { readonly axis: ChartAxisOptions; readonly series: ChartSeriesOptions } | undefined {
        const onX = slice.axis === 'x';
        const fixedAxis = onX ? this.x : this.y;
        const along = onX ? this.y : this.x;
        const zName = nameOr(this.zTitle, 'Value');
        const format = this.zFormat;
        const formatCode = this.zFormatCode;
        if (this.isMesh) {
            const runs = this.cut(slice);
            if (runs === undefined || runs.length === 0) {
                return undefined;
            }
            const cut: ChartPoint[] = [];
            for (const run of runs) {
                // A gap between runs is a point without a value, where no triangle is.
                const last = cut.at(-1);
                if (last !== undefined) {
                    cut.push({ x: (last.x + elementAt(run, 0).along) / 2, y: null });
                }
                cut.push(...run.map(p => ({ x: p.along, y: p.z })));
            }
            const series: ChartSeriesOptions = {
                id: 'slice', name: `${zName} at ${fixedAxis.writeValue(slice.value)}`, kind: 'level', points: cut, fromZero: false, interpolated: true,
                segments: [{ from: elementAt(cut, 0).x, to: elementAt(cut, cut.length - 1).x, method: trianglesMethod, extrapolated: false }],
                ...(format === undefined ? {} : { format }),
                ...(formatCode === undefined ? {} : { formatCode }),
            };
            return { axis: numberAxis(along), series };
        }

        const at = fixedAxis.indexOf(slice.value);
        if (at < 0) {
            return undefined;
        }
        // A sampled axis holds where it was sampled, no value of the data's: its slice is read along numbers.
        const byValue = along.scale !== 'categories' || this.isSampled;
        const count = along.values.length;
        const points = Array.from({ length: count }, (_, k) => ({ x: byValue ? along.number(k) : k, y: onX ? this.at(at, k) : this.at(k, at) }));
        const interpolated = Array.from({ length: count }, (_, k) => (onX ? this.isInterpolated(at, k) : this.isInterpolated(k, at))).some(v => v);
        const method = this.method;
        const series: ChartSeriesOptions = {
            id: 'slice', name: `${zName} at ${fixedAxis.write(at)}`, kind: 'level', points, fromZero: false,
            ...(format === undefined ? {} : { format }),
            ...(formatCode === undefined ? {} : { formatCode }),
            ...(interpolated && method !== undefined ? {
                interpolated: true,
                segments: [{ from: byValue ? along.number(0) : 0, to: byValue ? along.number(count - 1) : count - 1, method, extrapolated: false }],
            } : {}),
        };
        const axis: ChartAxisOptions = byValue ? numberAxis(along)
            : { values: 'labels', title: along.title, labels: Array.from({ length: count }, (_, k) => along.write(k)) };
        return { axis, series };
    }

    /**
     * A mesh cut at the slice's value (ADR-0311): the runs of positions along the other axis and the values
     * there, linear on each triangle, broken where no triangle is. `undefined` when the value is not a number
     * within the mesh's positions.
     *
     * @internal
     */
    cut(slice: SurfaceSlice): readonly (readonly { readonly along: number; readonly z: ChartValue }[])[] | undefined {
        const nodes = this.#parts.nodes;
        const triangles = this.#parts.triangles;
        if (nodes === undefined || triangles === undefined || typeof slice.value !== 'number') {
            return undefined;
        }
        const c = slice.value;
        const onX = slice.axis === 'x';
        const fixedOf = (n: SurfaceNode): number => (onX ? n.x : n.y);
        const alongOf = (n: SurfaceNode): number => (onX ? n.y : n.x);
        const fixedAxis = onX ? this.x : this.y;
        if (c < fixedAxis.number(0) || c > fixedAxis.number(fixedAxis.values.length - 1)) {
            return undefined;
        }
        const alongAxis = onX ? this.y : this.x;
        const span = Math.max(alongAxis.number(alongAxis.values.length - 1) - alongAxis.number(0), Number.MIN_VALUE);
        const segments: (readonly [from: CutPoint, to: CutPoint])[] = [];
        for (const t of triangles) {
            const corners = [elementAt(nodes, t.a), elementAt(nodes, t.b), elementAt(nodes, t.c)];
            if (corners.some(n => n.z === null)) {
                continue;
            }
            const hits: CutPoint[] = [];
            for (let e = 0; e < 3; e++) {
                const p = elementAt(corners, e);
                const q = elementAt(corners, (e + 1) % 3);
                const pz = p.z;
                const qz = q.z;
                if (pz === null || qz === null) {
                    throw new Error('Internal: a corner without a value was passed over above.');
                }
                const dp = fixedOf(p) - c;
                const dq = fixedOf(q) - c;
                if (dp === 0) {
                    hits.push({ along: alongOf(p), z: pz });
                }
                if (dp * dq < 0) {
                    const w = dp / (dp - dq);
                    hits.push({ along: alongOf(p) + w * (alongOf(q) - alongOf(p)), z: toNumber(pz) + w * (toNumber(qz) - toNumber(pz)) });
                }
            }
            if (hits.length < 2) {
                continue;
            }
            const lo = hits.reduce((m, h) => (h.along < m.along ? h : m));
            const hi = hits.reduce((m, h) => (h.along > m.along ? h : m));
            if (hi.along > lo.along) {
                segments.push([lo, hi]);
            }
        }

        // Neighbouring triangles meet on an edge, so their segments meet end to start; one that starts past the
        // run's end begins another run, the gap between them a hole.
        const runs: CutPoint[][] = [];
        const tolerance = 1e-9 * span;
        for (const [from, to] of segments.toSorted(bySegment)) {
            const run = runs.at(-1);
            const end = run?.at(-1);
            if (run !== undefined && end !== undefined && from.along <= end.along + tolerance) {
                if (to.along > end.along + tolerance) {
                    run.push(to);
                }
                continue;
            }
            runs.push([from, to]);
        }
        return runs;
    }

    #gridOnly(): void {
        if (this.isMesh) {
            throw new Error('A mesh has no grid to index: read its points through node, counted as nodeCount counts them (ADR-0311).');
        }
    }

    // Why a logarithmic vertical scale stays proportional, or `undefined` when it does not.
    #zScaleNote(): string | undefined {
        if (this.#parts.zScale !== 'logarithmic') {
            return undefined;
        }
        const low = this.present().reduce((m, v) => (toNumber(v) < toNumber(m) ? v : m));
        if (!(toNumber(low) > 0)) {
            return `The vertical scale stays proportional: ${nameOr(this.zTitle, 'the values')} reach ${this.writeZ(low)}, which a logarithmic scale cannot place.`;
        }
        const centre = this.#parts.centre;
        if (centre !== undefined && !(centre > 0)) {
            return `The vertical scale stays proportional: the colours diverge from ${this.writeZTick(centre)}, which a logarithmic scale cannot place.`;
        }
        const { compared, quotes, levels } = this.#parts;
        const others = [
            ...(compared === undefined ? [] : [[compared.title, compared.values.flat().filter(v => v !== null)] as const]),
            ['a quoted point', quotes.map(q => q.z)] as const, ...levels.map(l => [l.name, [l.value]] as const),
        ];
        for (const [name, values] of others) {
            const lowest = values.find(v => !(v > 0) && values.every(o => v <= o));
            if (lowest !== undefined) {
                return `The vertical scale stays proportional: ${name} stands at ${this.writeZ(lowest)}, which a logarithmic scale cannot place.`;
            }
        }
        return undefined;
    }
}

// A sampled axis' value written as a tick is, where the Consumer gives no format.
function writeNumber(value: SurfaceValue): string {
    return typeof value === 'number' ? tickText(value) : value;
}

// Segments in order of their start, then of their end.
function bySegment(s: readonly [CutPoint, CutPoint], u: readonly [CutPoint, CutPoint]): number {
    const start = s[0].along - u[0].along;
    return start !== 0 ? start : s[1].along - u[1].along;
}

// The scale, the centre and the contours a surface is asked for, checked (ADR-0310, ADR-0312, ADR-0948).
function scaled(options: SurfaceScaleOptions): Pick<SurfaceParts, 'zScale' | 'centre' | 'flat' | 'contours' | 'wireframe' | 'floorContours' | 'slices' | 'seenFrom'> {
    const { zScale = 'proportional', centre, flat = false, contours, wireframe = false, floorContours = false, slices = [], seenFrom } = options;
    if (zScale === 'categories') {
        throw new ChartRefusedError('A surface\'s values are placed proportionally or logarithmically, never as categories.');
    }
    if (centre !== undefined && !Number.isFinite(centre)) {
        throw new ChartRefusedError('The value the colours diverge from is a finite number.');
    }
    if (contours !== undefined && (contours.length === 0 || !contours.every((v, i) => Number.isFinite(v) && (i === 0 || v > elementAt(contours, i - 1))))) {
        throw new ChartRefusedError('The values contour lines are drawn at are finite numbers, one at least, each above the one before it.');
    }
    if (seenFrom !== undefined && !Object.hasOwn(surfaceSides, seenFrom)) {
        throw new ChartRefusedError(`A surface is looked at from ${saidAnd(Object.keys(surfaceSides).map(s => `'${s}'`), 'or')}, never '${seenFrom}' (ADR-0969).`);
    }
    return { zScale, centre, flat, contours: contours === undefined ? undefined : Object.freeze([...contours]), wireframe, floorContours, slices: sliced(slices), seenFrom };
}

// The most slices a title names one by one.
const mostSlicesNamed = 4;

function saidAnd(texts: readonly string[], last = 'and'): string {
    return texts.length < 2 ? texts.join('') : `${texts.slice(0, -1).join(', ')} ${last} ${elementAt(texts, texts.length - 1)}`;
}

/** @internal Slices laid over one another in one chart, each once: they hold one axis fixed, since their chart runs along the other (ADR-0969). */
export function sliced(slices: readonly SurfaceSlice[]): readonly SurfaceSlice[] {
    const [first] = slices;
    if (first !== undefined && slices.some(s => s.axis !== first.axis)) {
        throw new ChartRefusedError('Slices drawn together hold one axis fixed, since their chart runs along the other: these are at x values and at y values (ADR-0969).');
    }
    return Object.freeze(slices.filter((s, i) => slices.findIndex(o => o.value === s.value) === i).map(({ axis, value }) => Object.freeze({ axis, value })));
}

// A surface's points in its table's shape: where each stands, and its value.
type Placed = readonly (readonly (readonly [x: SurfaceValue, y: SurfaceValue, z: ChartValue | null])[])[];

// The value the faces are coloured by, in the surface's own shape, checked (ADR-0967).
function colouredBy(options: SurfaceScaleOptions, places: Placed): Pick<SurfaceParts, 'colour' | 'colourCode'> {
    const asked = options.colour;
    if (asked === undefined) {
        return { colour: undefined, colourCode: undefined };
    }
    const { title, centre, format, formatCode } = asked;
    if (title.trim() === '') {
        throw new ChartRefusedError('What a surface is coloured by has a title: the colour bar and the tooltip name it.');
    }
    if (options.centre !== undefined) {
        throw new ChartRefusedError(`The surface is coloured by ${title}: the value its colours diverge from stands in the colour, not beside it.`);
    }
    if (centre !== undefined && !Number.isFinite(centre)) {
        throw new ChartRefusedError('The value the colours diverge from is a finite number.');
    }
    const values = tableOf(title, asked, places);
    if (values.every((row, j) => row.every((v, i) => v === null || elementAt(elementAt(places, j), i)[2] === null))) {
        throw new ChartRefusedError(`${title}, which the surface is coloured by, holds no value where the surface has one.`);
    }
    return {
        colour: Object.freeze({ title, values, format, formatCode, centre }),
        colourCode: checkZCode(formatCode, title, format !== undefined, 'Format'),
    };
}

// What stands beside a surface, checked: what its faces are coloured by, the surface it is compared with, the points it is held against, and the values it is read
// against (ADR-0967, ADR-0968).
function besideOf(options: SurfaceScaleOptions, places: Placed): Pick<SurfaceParts, 'colour' | 'colourCode' | 'compared' | 'difference' | 'quotes' | 'levels' | 'signed'> {
    const { compared, difference = false, quotes = [], levels = [] } = options;
    if (difference && compared === undefined) {
        throw new ChartRefusedError('A surface is seen as its difference only from another it is compared with (ADR-0968).');
    }
    for (const { x, y, z } of quotes) {
        if (typeof z === 'number' && !Number.isFinite(z)) {
            throw new ChartRefusedError(`The point quoted at ${String(x)}, ${String(y)} has no value: a quoted point holds a finite number.`);
        }
    }
    levels.forEach(({ value, name }, k) => {
        if (name.trim() === '') {
            throw new ChartRefusedError(`The level at ${invariantText(value)} has a name, which says what the surface is read against.`);
        }
        if (typeof value === 'number' && !Number.isFinite(value)) {
            throw new ChartRefusedError(`The level ${name} stands at a finite number.`);
        }
        if (levels.findIndex(l => l.name === name) < k) {
            throw new ChartRefusedError(`Two levels are named ${name}; each has a name of its own.`);
        }
    });
    return {
        ...colouredBy(options, places), compared: compared === undefined ? undefined : comparedWith(compared, places), difference,
        quotes: Object.freeze(quotes.map(q => Object.freeze({ ...q }))), levels: Object.freeze(levels.map(l => Object.freeze({ ...l }))), signed: false,
    };
}

function comparedWith(asked: SurfaceComparedOptions, places: Placed): SurfaceCompared {
    const { title } = asked;
    if (title.trim() === '') {
        throw new ChartRefusedError('The surface another is compared with has a title: the tooltip and the Notes name it.');
    }
    const values = tableOf(title, asked, places);
    if (values.every((row, j) => row.every((v, i) => v === null || elementAt(elementAt(places, j), i)[2] === null))) {
        throw new ChartRefusedError(`${title}, which the surface is compared with, holds no value where the surface has one.`);
    }
    return Object.freeze({ title, values });
}

// The value a table in a surface's shape holds at a point, counted row by row.
function tableAt(values: readonly (readonly (ChartValue | null)[])[], index: number): ChartValue | null {
    const wide = elementAt(values, 0).length;
    return elementAt(elementAt(values, Math.trunc(index / wide)), index % wide);
}

/**
 * One value less another (ADR-0968): exactly between whole numbers held exactly; between two numbers, to the digits both hold, so that 12.9 less 12.7 is 0.2.
 *
 * @internal
 */
export function lessThan(value: ChartValue, from: ChartValue): ChartValue {
    if (typeof value === 'bigint' && typeof from === 'bigint') {
        return value - from;
    }
    const [a, b] = [toNumber(value), toNumber(from)];
    const large = Math.max(Math.abs(a), Math.abs(b));
    return large === 0 ? 0 : roundToDigits(a - b, Math.min(15, Math.max(0, 14 - Math.ceil(Math.log10(large)))));
}

/**
 * Where a value stands along one of a surface's axes, 0 to 1, between two of its numbers in proportion on an axis that spaces them evenly (ADR-0968), or
 * `undefined` where the axis has no place for it: past its ends, or a text it does not hold.
 *
 * @internal
 */
export function placeOnAxis(axis: SurfaceAxis, value: SurfaceValue, isEven: boolean): number | undefined {
    const count = axis.values.length;
    const at = axis.indexOf(value);
    if (isEven && at >= 0) {
        return at / (count - 1);
    }
    if (typeof value !== 'number' || axis.values.some(v => typeof v !== 'number')) {
        return undefined;
    }
    if (isEven) {
        const before = Array.from({ length: count - 1 }, (_, k) => k).find(k => (value - axis.number(k)) * (value - axis.number(k + 1)) < 0);
        return before === undefined ? undefined : (before + (value - axis.number(before)) / (axis.number(before + 1) - axis.number(before))) / (count - 1);
    }
    const [min, max] = [axis.number(0), axis.number(count - 1)];
    return value < min || value > max ? undefined : max === min ? 0.5
        : axis.scale === 'logarithmic' ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min);
}

/**
 * Whether a surface's axis spaces its values evenly, one per value, rather than by value.
 *
 * @internal
 */
export const isSpacedEvenly = (definition: SurfaceDefinition, axis: SurfaceAxis): boolean => axis.scale === 'categories' && !definition.isMesh && !definition.isSampled;

const holdsPlace = (definition: SurfaceDefinition, { x, y }: SurfaceQuote): boolean =>
    placeOnAxis(definition.x, x, isSpacedEvenly(definition, definition.x)) !== undefined && placeOnAxis(definition.y, y, isSpacedEvenly(definition, definition.y)) !== undefined;

// Values given beside a surface at its own points, as a table in its shape or by a function of where each point stands.
function tableOf(title: string, { values, at }: Pick<SurfaceColourOptions, 'values' | 'at'>,
    places: Placed): readonly (readonly (ChartValue | null)[])[] {
    if (values !== undefined && at !== undefined) {
        throw new ChartRefusedError(`${title} is given twice, as a table and as a function; it stands in one of them.`);
    }
    if (at !== undefined) {
        return Object.freeze(places.map(row => Object.freeze(row.map(([x, y]) => at(x, y)))));
    }
    if (values === undefined) {
        throw new ChartRefusedError(`${title} has no values: hand them in as a table in the surface's shape, or as a function of x and y.`);
    }
    if (values.length !== places.length || values.some((row, j) => row.length !== elementAt(places, j).length)) {
        const [first] = places;
        throw new ChartRefusedError(`The table of ${title} needs the surface's shape, ${String(places.length)} ${places.length === 1 ? 'row' : 'rows'} of ${String(first === undefined ? 0 : first.length)} values; a value that is missing is handed in as null, never left out.`);
    }
    return Object.freeze(values.map(row => Object.freeze([...row])));
}

function scaleOptions(options: SurfaceScaleOptions): SurfaceScaleOptions {
    return {
        ...(options.zFormatCode === undefined ? {} : { zFormatCode: options.zFormatCode }),
        ...(options.zScale === undefined ? {} : { zScale: options.zScale }),
        ...(options.centre === undefined ? {} : { centre: options.centre }),
        ...(options.flat === undefined ? {} : { flat: options.flat }),
        ...(options.contours === undefined ? {} : { contours: options.contours }),
        ...(options.colour === undefined ? {} : { colour: options.colour }),
        ...(options.wireframe === undefined ? {} : { wireframe: options.wireframe }),
        ...(options.floorContours === undefined ? {} : { floorContours: options.floorContours }),
        ...(options.compared === undefined ? {} : { compared: options.compared }),
        ...(options.difference === undefined ? {} : { difference: options.difference }),
        ...(options.quotes === undefined ? {} : { quotes: options.quotes }),
        ...(options.levels === undefined ? {} : { levels: options.levels }),
        ...(options.slices === undefined ? {} : { slices: options.slices }),
        ...(options.seenFrom === undefined ? {} : { seenFrom: options.seenFrom }),
    };
}

function axisOptions(axis: SurfaceAxis): SurfaceAxisOptions {
    const { format, formatCode } = axis;
    return {
        title: axis.title, values: axis.values, scale: axis.scale, ...(format === undefined ? {} : { format }),
        ...(formatCode === undefined ? {} : { formatCode }),
    };
}

// An axis' writers a factory was handed: its format, or its code, or the factory's own writing where it has one.
function writers(format: ((value: SurfaceValue) => string) | undefined, formatCode: string | undefined,
    own?: (value: SurfaceValue) => string): Pick<SurfaceAxisOptions, 'format' | 'formatCode'> {
    if (format !== undefined) {
        return { format, ...(formatCode === undefined ? {} : { formatCode }) };
    }
    if (formatCode !== undefined) {
        return { formatCode };
    }
    return own === undefined ? {} : { format: own };
}

// An axis' value named in a refusal, as C#'s `ChartCodes` names it.
function describe(value: SurfaceValue, dates: boolean): string {
    return typeof value === 'string' ? `the text "${value}"` : dates ? `the date ${isoDate(dateOf(value))}` : `the number ${roundTrip(value)}`;
}

// A surface axis' code read, or refused by name where it stands beside a format or cannot write the axis' values
// (ADR-0420), as C#'s `ChartCodes.CheckSurfaceAxis`.
function axisCode(axis: SurfaceAxisOptions, code: string): FormatCode {
    const reading = codeFor(axis.title, code);
    if (axis.format !== undefined) {
        throw new ChartRefusedError(`The format code "${code}" of ${axisName(axis.title)} stands beside its Format: it would write one value two ways.`);
    }
    checkWriting(axis.title, axis.values, code, reading, false);
    return reading;
}

/**
 * A writer of a surface axis' values through `code`, refused by name where it cannot write them (ADR-0420). A Chart
 * Spec's axis of dates holds their day numbers, `dates`, which C#'s holds as dates: a date code writes those.
 */
export function surfaceWriter(title: string, values: readonly SurfaceValue[], code: string, dates: boolean): (value: SurfaceValue) => string {
    const reading = codeFor(title, code);
    checkWriting(title, values, code, reading, dates);
    return value => (typeof value === 'string' ? value : writeCodePosition(reading, dates ? 'dates' : 'numbers', value));
}

function axisName(title: string): string {
    return title.length > 0 ? `the surface axis '${title}'` : 'a surface axis';
}

function codeFor(title: string, code: string): FormatCode {
    const reading = readCode(code);
    if (typeof reading === 'string') {
        throw new ChartRefusedError(`The format code "${code}" of ${axisName(title)} ${reading}.`);
    }
    return reading;
}

function checkWriting(title: string, values: readonly SurfaceValue[], code: string, reading: FormatCode, dates: boolean): void {
    const name = axisName(title);
    const other = values.find(v => reading.isDate !== dates || typeof v !== 'number');
    if (other !== undefined) {
        throw new ChartRefusedError(`The format code "${code}" of ${name} writes ${reading.isDate ? 'dates' : 'numbers'}, and the axis holds ${describe(other, dates)}.`);
    }
    // A grid line, a slice and a tooltip are named by the text: two values written alike could not be told apart.
    const written = new Map<string, number>();
    for (const value of values.filter(v => typeof v === 'number')) {
        const text = writeCodePosition(reading, dates ? 'dates' : 'numbers', value);
        const before = written.get(text);
        if (before !== undefined) {
            throw new ChartRefusedError(`The format code "${code}" of ${name} writes ${describe(before, dates)} and ${describe(value, dates)} alike, as "${text}".`);
        }
        written.set(text, value);
    }
}

// A surface's code for its values read, or refused by name (ADR-0420).
function zCoded(options: SurfaceScaleOptions & { readonly zFormat?: (value: ChartValue) => string }, zTitle: string): Pick<SurfaceParts, 'zFormatCode' | 'zCode'> {
    return { zFormatCode: options.zFormatCode, zCode: checkZCode(options.zFormatCode, zTitle, options.zFormat !== undefined) };
}

/** The code a surface's values are written by, read, or refused by name (ADR-0420), as C#'s `ChartCodes.CheckZ`. */
export function checkZCode(code: string | undefined, zTitle: string, beside = false, format = 'ZFormat'): FormatCode | undefined {
    if (code === undefined) {
        return undefined;
    }
    const name = zTitle.length > 0 ? `the surface's '${zTitle}'` : 'the surface\'s values';
    const reading = readCode(code);
    if (typeof reading === 'string') {
        throw new ChartRefusedError(`The format code "${code}" of ${name} ${reading}.`);
    }
    if (beside) {
        throw new ChartRefusedError(`The format code "${code}" of ${name} stands beside its ${format}: it would write one value two ways.`);
    }
    if (reading.isDate) {
        throw new ChartRefusedError(`The format code "${code}" of ${name} writes dates, and its values are numbers.`);
    }
    return reading;
}

function numberAxis(along: SurfaceAxis): ChartAxisOptions {
    return { values: 'numbers', title: along.title, scale: along.scale === 'logarithmic' ? 'logarithmic' : 'proportional', format: position => along.writeTick(position) };
}

// The distinct values in order: numbers by value, texts by their code units. A list of both cannot be ordered.
function ordered(values: readonly SurfaceValue[]): SurfaceValue[] {
    const unique = [...new Set(values)];
    if (unique.every(v => typeof v === 'number')) {
        return unique.toSorted((a, b) => a - b);
    }
    if (unique.every(v => typeof v === 'string')) {
        return unique.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    }
    throw new TypeError('An axis\' values are all numbers or all texts; one of each cannot be put in order.');
}

function validateGrid(x: SurfaceAxis, y: SurfaceAxis, z: readonly (readonly (ChartValue | null)[])[], method: string | undefined,
    interpolated: readonly (readonly boolean[])[] | undefined, sampled: boolean): void {
    const nx = x.values.length;
    const ny = y.values.length;
    if (nx < 2 || ny < 2) {
        throw new ChartRefusedError(`A surface needs two ${nameOr(x.title, 'x')} values and two ${nameOr(y.title, 'y')} values at least; this one has ${String(nx)} and ${String(ny)}.`);
    }
    if (z.length !== ny) {
        throw new ChartRefusedError(`The surface's table has ${String(z.length)} rows for ${String(ny)} ${nameOr(y.title, 'y')} values; it needs one row per value.`);
    }
    z.forEach((row, j) => {
        if (row.length !== nx) {
            throw new ChartRefusedError(`The surface's row at ${nameOr(y.title, 'y')} ${y.write(j)} has ${String(row.length)} values for ${String(nx)} ${nameOr(x.title, 'x')} values; a hole is handed in as null, never left out.`);
        }
    });
    distinct(x, 'x');
    distinct(y, 'y');
    placed(x, 'x', sampled);
    placed(y, 'y', sampled);
    if (z.every(row => row.every(v => v === null))) {
        throw new ChartRefusedError('The surface holds no value.');
    }
    if (interpolated !== undefined) {
        if (method === undefined) {
            throw new ChartRefusedError('The surface marks values interpolated but names no method; the chart says how its values were made (ADR-0257).');
        }
        if (interpolated.length !== ny || interpolated.some(r => r.length !== nx)) {
            throw new ChartRefusedError('The surface\'s marks of interpolated values need the table\'s shape: one row per y value, one mark per x value.');
        }
    }
}

function validateMesh(x: SurfaceAxis, y: SurfaceAxis, nodes: readonly SurfaceNode[], triangles: readonly SurfaceTriangle[]): void {
    if (triangles.length === 0) {
        throw new ChartRefusedError('A mesh needs a triangle (ADR-0311).');
    }
    // A place is keyed as C# compares a pair of doubles: 0 and -0 alike.
    const places = new Map<string, number>();
    nodes.forEach((n, k) => {
        const key = `${String(n.x)},${String(n.y)}`;
        const first = places.get(key);
        if (first !== undefined) {
            throw new ChartRefusedError(`Nodes ${String(first)} and ${String(k)} both lie at ${nameOr(x.title, 'x')} ${x.writeTick(n.x)}, ${nameOr(y.title, 'y')} ${y.writeTick(n.y)}; a place in the plane holds one value.`);
        }
        places.set(key, k);
    });
    const xs = nodes.map(n => n.x);
    const ys = nodes.map(n => n.y);
    // Folded, not spread: a Consumer's mesh may hold more nodes than a call takes arguments.
    const span = Math.max(greatest(xs) - least(xs), greatest(ys) - least(ys));
    triangles.forEach((t, i) => {
        const { a, b, c } = t;
        const holds = (k: number): boolean => Number.isInteger(k) && k >= 0 && k < nodes.length;
        if (!holds(a) || !holds(b) || !holds(c)) {
            throw new ChartRefusedError(`Triangle ${String(i)} names a node the mesh does not hold; it has ${String(nodes.length)} nodes.`);
        }
        const p = elementAt(nodes, a);
        const q = elementAt(nodes, b);
        const r = elementAt(nodes, c);
        const area = (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y);
        if (!(Math.abs(area) > 1e-12 * span * span)) {
            throw new ChartRefusedError(`Triangle ${String(i)} has no area: its corners ${String(a)}, ${String(b)} and ${String(c)} lie on one line, so it holds no plane to draw.`);
        }
    });
    placed(x, 'x');
    placed(y, 'y');
    if (nodes.every(n => n.z === null)) {
        throw new ChartRefusedError('The surface holds no value.');
    }
}

// An axis that places its values by value holds numbers, rising, above zero when logarithmic (ADR-0312).
function placed(axis: SurfaceAxis, fallback: string, sampled = false): void {
    if (axis.scale === 'categories' && !sampled) {
        return;
    }
    const kind = axis.scale === 'logarithmic' ? 'logarithmic' : 'proportional';
    let previous: number | undefined;
    axis.values.forEach((v, i) => {
        if (typeof v !== 'number') {
            throw new ChartRefusedError(`${nameOr(axis.title, fallback)} ${axis.write(i)} is not a number, which a ${kind} axis cannot place; ${sampled ? 'a sampled surface\'s axes are numbers (ADR-0967)' : 'leave the axis evenly spaced (ADR-0312)'}.`);
        }
        if (axis.scale === 'logarithmic' && !(v > 0)) {
            throw new ChartRefusedError(`${nameOr(axis.title, fallback)} ${axis.write(i)} is at or below zero, which a logarithmic axis cannot place: every position must be above zero.`);
        }
        if (previous !== undefined && !(v > previous)) {
            throw new ChartRefusedError(`${nameOr(axis.title, fallback)} ${axis.write(i)} comes after ${axis.write(i - 1)}; a ${kind} axis' values rise along it.`);
        }
        previous = v;
    });
}

// A Set compares as C#'s Equals does: NaN alike with NaN, 0 with -0.
function distinct(axis: SurfaceAxis, fallback: string): void {
    const seen = new Set<SurfaceValue>();
    axis.values.forEach((v, i) => {
        if (seen.has(v)) {
            throw new ChartRefusedError(`${nameOr(axis.title, fallback)} ${axis.write(i)} appears twice; each grid line needs a value of its own.`);
        }
        seen.add(v);
    });
}

// The entry a map holds for a key it was built from.
function elementOf<K, V>(map: ReadonlyMap<K, V>, key: K): V {
    const value = map.get(key);
    if (value === undefined) {
        throw new Error(`Internal: ${String(key)} is not among the keys the map was built from.`);
    }
    return value;
}
