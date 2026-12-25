// The `trend` of a grid's column (ADR-0958): a small line, or small columns, beside its number. Read, refused and said as ExBoard's
// GridTrends does, in the same words; drawn here alone, since the browser draws a Board.

import { cellSparkline, type CellSparkline, type FormatCode, type GridColumn } from '@ex-grid/core';
import {
    BoardRefusedError, decimalToNumber, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, jsonStringText, readJsonText, shapeColumn,
    type DataShape, type JsonObject, type JsonValue, type Snapshot, type SnapshotDecimal, type SnapshotKind,
} from '@ex-grid/data';
import { everyOf, trendAxis, type TrendPeriod } from './figure-spec';
import { periods, placeOf, trendPositions, type TrendPlace } from './figure';
import { barColours, type GridHighlight } from './grid-highlight';
import { aggregationOf, isNumberKind, specColumn, type GridViewSpecReading, type ShapedColumn } from './grid-view-spec';
import { members } from './json-members';
import { defined, elementAt } from './must';
import { aggregated, figureCode, type ShapedDetailRow, type ShapedRow } from './shaped-grid';
import { and, count as counted, grouped } from './words';

/** What a trend draws in its cells (ADR-0958): a line, a column a number from zero, or columns of one height by each number's sign. */
export type GridTrendDrawing = 'line' | 'columns' | 'winLoss';

/** The trend of a grid's column (ADR-0958): along a column of the input, beside each group's figure and the grand total, or of several
 * columns of each row. */
export type GridTrend =
    | {
        /** The grid's column it stands in, whose figure it is of. */
        readonly column: string;
        /** What it draws. */
        readonly as: GridTrendDrawing;
        /** The input's column it runs along. */
        readonly by: string;
        /** That column's kind. */
        readonly kind: SnapshotKind;
        /** The period a date's places stand for; undefined for another kind. */
        readonly every: TrendPeriod | undefined;
    }
    | {
        /** The grid's column it stands in. */
        readonly column: string;
        /** What it draws. */
        readonly as: GridTrendDrawing;
        /** The input's columns whose numbers it is of, from left to right. */
        readonly of: readonly string[];
    };

const keys = ['by', 'every', 'of', 'as'];
const drawings: readonly GridTrendDrawing[] = ['line', 'columns', 'winLoss'];

/** The most columns a cell draws; a line is drawn at no more places than a key figure's. */
const mostColumns = 60;

/** `spec`, a grid's, without the `trend` of its columns, as a grid's reader takes it. */
export function withoutTrends(spec: JsonValue): JsonValue {
    const columns = isJsonObject(spec) ? jsonMember(spec, 'columns') : undefined;
    if (!isJsonObject(spec) || !isJsonArray(columns) || !columns.some(column => isJsonObject(column) && jsonMember(column, 'trend') !== undefined)) return spec;
    const list = `[${columns.map(column => (isJsonObject(column) ? rewritten(column, 'trend') : jsonRawText(column))).join(',')}]`;
    return readJsonText(`{${jsonMemberNames(spec).map(name => `${jsonStringText(name)}:${name === 'columns' ? list : jsonRawText(memberOf(spec, name))}`).join(',')}}`);
}

function rewritten(object: JsonObject, without: string): string {
    return `{${jsonMemberNames(object).filter(name => name !== without).map(name => `${jsonStringText(name)}:${jsonRawText(memberOf(object, name))}`).join(',')}}`;
}

function memberOf(object: JsonObject, name: string): JsonValue {
    return defined(jsonMember(object, name), `the member '${name}'`);
}

/** The trends of `spec`, a grid's standing at `path`, over `shape`, the input it shows; `grid` and `highlight` are read from it. */
export function readTrends(spec: JsonValue, grid: GridViewSpecReading, highlight: readonly GridHighlight[], shape: DataShape, path: string): readonly GridTrend[] {
    const columns = isJsonObject(spec) ? jsonMember(spec, 'columns') : undefined;
    if (!isJsonArray(columns)) return Object.freeze([]);
    return Object.freeze(columns.flatMap((column, i) => {
        const trend = isJsonObject(column) ? jsonMember(column, 'trend') : undefined;
        return trend === undefined ? [] : [readTrend(trend, elementAt(grid.columns, i), highlight, grid.data, shape, `${path}.columns[${i}].trend`)];
    }));
}

function readTrend(trend: JsonValue, shown: ShapedColumn, highlight: readonly GridHighlight[], data: string, shape: DataShape, path: string): GridTrend {
    const { column, aggregation } = shown;
    if (!isJsonObject(trend)) throw new BoardRefusedError(path, "A column's trend is an object.");
    members(trend, keys, path, "A column's trend");
    const [by, of] = [jsonMember(trend, 'by'), jsonMember(trend, 'of')];
    if ((by === undefined) === (of === undefined)) {
        throw new BoardRefusedError(path, "A column's trend runs along a column of the input, 'by', or is of several columns of each row, 'of'.");
    }
    const as = drawingOf(trend, path);
    if (of !== undefined) {
        if (jsonMember(trend, 'every') !== undefined) throw new BoardRefusedError(`${path}.every`, "'every' groups the dates a trend runs along, and this one is of columns.");
        if (!isNumberKind(shown.kind)) throw new BoardRefusedError(path, `Column '${column}' is ${shown.kind}, and a trend of a row's columns stands beside a number.`);
        if (highlight.some(entry => 'paint' in entry && entry.paint === 'bar' && entry.columns.includes(column))) {
            throw new BoardRefusedError(path, `Column '${column}' is painted with a bar, and a cell with a trend as well could be read as neither.`);
        }
        return Object.freeze({ column, as, of: columnsOf(of, as, shown, data, shape, `${path}.of`) });
    }
    if (typeof by !== 'string' || by === '') throw new BoardRefusedError(`${path}.by`, "A trend names the column it is drawn along in 'by'.");
    const declared = shapeColumn(shape, by);
    if (declared === undefined) throw new BoardRefusedError(`${path}.by`, `The trend is drawn along column '${by}', which input '${data}' does not declare.`);
    if (declared.entered !== undefined || declared.computed !== undefined) {
        throw new BoardRefusedError(`${path}.by`, `Column '${by}' is ${declared.entered === undefined ? 'computed by the Board' : 'filled in by the user'}, and a trend is drawn along a column of the data, whose places stay.`);
    }
    const every = everyOf(trend, path, by, declared.kind);
    if (aggregation === undefined) {
        throw new BoardRefusedError(path, `Column '${column}' has no aggregation, and a trend along '${by}' is of the figure each group and the grand total show; `
            + "one of a row's own columns names them in 'of'.");
    }
    return Object.freeze({ column, as, by, kind: declared.kind, every });
}

function drawingOf(trend: JsonObject, path: string): GridTrendDrawing {
    const written = jsonMember(trend, 'as');
    if (written === undefined) return 'line';
    const as = drawings.find(one => one === written);
    if (as === undefined) throw new BoardRefusedError(`${path}.as`, 'A trend is drawn as "line", "columns", a column a number from zero, or "winLoss", columns of one height by sign.');
    return as;
}

function columnsOf(list: JsonValue, as: GridTrendDrawing, shown: ShapedColumn, data: string, shape: DataShape, path: string): readonly string[] {
    const listed = "'of' lists two or more of the input's number columns, in the order they are drawn.";
    if (!isJsonArray(list) || list.length < 2) throw new BoardRefusedError(path, listed);
    const names: string[] = [];
    list.forEach((name, i) => {
        const at = `${path}[${i}]`;
        if (typeof name !== 'string') throw new BoardRefusedError(at, listed);
        const declared = shapeColumn(shape, name);
        if (declared === undefined) throw new BoardRefusedError(at, `The trend is of column '${name}', which input '${data}' does not declare.`);
        if (!isNumberKind(declared.kind)) throw new BoardRefusedError(at, `Column '${name}' is ${declared.kind}, and a trend is of numbers.`);
        if (names.includes(name)) throw new BoardRefusedError(at, `The trend is of column '${name}' twice.`);
        // What a group's row draws of it is the figure this column shows, which must have a meaning for that one too.
        aggregationOf(declared, shown.aggregation, at);
        names.push(name);
    });
    checkCount(names.length, as, path, `The trend is of ${grouped(names.length)} columns`, as === 'line' ? 'draw a chart' : 'draw a line');
    return Object.freeze(names);
}

function checkCount(places: number, as: GridTrendDrawing, path: string, what: string, instead: string): void {
    const most = as === 'line' ? trendPositions : mostColumns;
    if (places <= most) return;
    throw new BoardRefusedError(path, `${what}, and ${as === 'line' ? `a line in a cell is drawn at no more than ${grouped(most)}` : `a cell draws no more than ${most} columns`}: ${instead}.`);
}

/** The places `trend` runs along: each value of its column, or each period, `snapshot` has rows of. */
function placesOf(trend: Extract<GridTrend, { readonly by: string }>, snapshot: Snapshot): readonly TrendPlace[] {
    const by = snapshot.column(trend.by);
    const period = periods(trend.every);
    const met = new Map<TrendPlace['key'], TrendPlace>();
    for (let row = 0; row < snapshot.rowCount; row++) {
        const place = placeOf(by.valueAt(row), by.kind, period);
        if (place !== undefined && !met.has(place.key)) met.set(place.key, place);
    }
    // A text's stand in the order the data first shows them, and any other's in its own.
    return trend.kind === 'text' ? [...met.values()] : [...met.values()].toSorted((a, b) => a.position - b.position);
}

/** Refuses, under `path`, a grid's trend along a column of `snapshot` with more places than a cell can show. */
export function checkTrendPlaces(trends: readonly GridTrend[], grid: GridViewSpecReading, snapshot: Snapshot, path: string): void {
    for (const trend of trends) {
        if ('of' in trend) continue;
        const places = placesOf(trend, snapshot).length;
        const at = grid.columns.findIndex(({ column }) => column === trend.column);
        checkCount(places, trend.as, `${path}.columns[${at}].trend`, `Column '${trend.by}' has ${counted(places, trend.every === undefined ? 'value' : trend.every)}`,
            trend.kind === 'date' && trend.every !== 'year' ? "group its dates by a longer 'every', or draw a chart" : 'draw a chart');
    }
}

/** What `trends` draw, in words, each with how many places it is drawn at; `snapshot` undefined where the rows are held on a server. */
export function sayTrends(trends: readonly GridTrend[], grid: GridViewSpecReading, header: (column: string) => string, snapshot: Snapshot | undefined): readonly string[] {
    return trends.map(trend => {
        const drawn = `${header(trend.column)} with ${drawnAs[trend.as]} over ${along(trend)}`;
        // Columns of one height have no scale.
        const scale = trend.as === 'winLoss' ? '' : ', each row on a scale of its own';
        if ('of' in trend) {
            // A row that stands for others draws the column's own Aggregation of each, where it has one.
            const made = grid.groupBy.length > 0 || grid.grandTotalRow;
            const drawing = made && specColumn(grid, trend.column).aggregation === undefined ? 'each row of the data' : 'each row';
            return `${drawn} in ${drawing} (${counted(trend.of.length, 'place')}${scale})`;
        }
        const beside = and([...(grid.groupBy.length === 0 ? [] : ["each group's figure"]), ...(grid.grandTotalRow ? ['the grand total'] : [])]);
        return `${drawn} beside ${beside} (${counted(placesOf(trend, defined(snapshot, 'the rows a trend is figured over')).length, 'place')}${scale})`;
    });
}

const drawnAs: Readonly<Record<GridTrendDrawing, string>> = Object.freeze({ line: 'a line', columns: 'columns', winLoss: 'wins and losses' });

// What a trend runs over, in words: `day by month`, `jan and feb`, `jan to dec`.
function along(trend: GridTrend): string {
    if ('by' in trend) return trendAxis(trend);
    return trend.of.length > 3 ? `${elementAt(trend.of, 0)} to ${elementAt(trend.of, trend.of.length - 1)}` : and(trend.of);
}

// ---- What a cell draws ----

/** One number of a trend: where it stands in words, and the number, as the data or an Aggregation holds it; undefined for a gap. */
interface Point {
    readonly at: string;
    readonly held: number | bigint | SnapshotDecimal | undefined;
}

/** How wide a cell's drawing is, in pixels: a line, and columns by how many there are. */
const lineWidthPx = 100;
const columnsWidthPx = { least: 72, each: 6, most: 180 } as const;

const nameOfDrawing: Readonly<Record<GridTrendDrawing, string>> = Object.freeze({ line: 'Line', columns: 'Columns', winLoss: 'Wins and losses' });

/** What `trends` draw in a cell of a grid over `shape`, its numbers told in `locale`: the same function for as long as the grid stands. */
export function trendSparklines(trends: readonly GridTrend[], grid: GridViewSpecReading, shape: DataShape, locale: string): (row: ShapedRow, column: GridColumn<ShapedRow>) => CellSparkline | undefined {
    const drawers = new Map(trends.map(trend => {
        const shown = specColumn(grid, trend.column);
        const points = 'of' in trend ? pointsOf(trend.of, shown, shape) : pointsAlong(trend, shown, grid);
        const code = figureCode(shown, shown.aggregation);
        const drawn = new WeakMap<ShapedRow, { readonly sparkline: CellSparkline | undefined }>();
        return [trend.column, (row: ShapedRow): CellSparkline | undefined => {
            const known = drawn.get(row);
            if (known !== undefined) return known.sparkline;
            const sparkline = drawnOf(trend, points(row), code, locale);
            drawn.set(row, { sparkline });
            return sparkline;
        }] as const;
    }));
    return (row, { name }) => drawers.get(name)?.(row);
}

// The numbers of several columns of a row, or what the column's own Aggregation answers of each over the rows it stands for.
function pointsOf(of: readonly string[], { aggregation }: ShapedColumn, shape: DataShape): (row: ShapedRow) => readonly Point[] {
    const columns = of.map(name => defined(shapeColumn(shape, name), `column '${name}'`));
    return row => {
        if (row.kind === 'detail') return columns.map(({ name }) => ({ at: name, held: numberHeld(row.snapshot.column(name).valueAt(row.at)) }));
        const [first] = row.rows;
        if (aggregation === undefined || first === undefined) return [];
        return columns.map(({ name, computed }) => ({ at: name, held: figureHeld(aggregated(name, computed, aggregation, first.snapshot, row.rows)) }));
    };
}

// The figure of a row that stands for others at each place of the column its trend runs along.
function pointsAlong(trend: Extract<GridTrend, { readonly by: string }>, { column, computed, aggregation }: ShapedColumn, { groupBy }: GridViewSpecReading): (row: ShapedRow) => readonly Point[] {
    const figure = defined(aggregation, `the aggregation of '${column}'`);
    const gathered = groupBy.indexOf(trend.by);
    const period = periods(trend.every);
    const places = new WeakMap<Snapshot, readonly TrendPlace[]>();
    const placesIn = (snapshot: Snapshot): readonly TrendPlace[] => {
        const known = places.get(snapshot);
        if (known !== undefined) return known;
        const met = placesOf(trend, snapshot);
        places.set(snapshot, met);
        return met;
    };
    return row => {
        // A row of the data, and a group gathered by the column itself, stand at one place of it.
        if (row.kind === 'detail' || (row.kind === 'group' && gathered >= 0 && gathered <= row.level)) return [];
        const [first] = row.rows;
        if (first === undefined) return [];
        const { snapshot } = first;
        const all = placesIn(snapshot);
        const by = snapshot.column(trend.by);
        const rows = new Map<TrendPlace['key'], ShapedDetailRow[]>();
        for (const each of row.rows) {
            const place = placeOf(by.valueAt(each.at), by.kind, period);
            if (place === undefined) continue;
            const held = rows.get(place.key);
            if (held === undefined) rows.set(place.key, [each]);
            else held.push(each);
        }
        return all.map(({ key, at }) => {
            const held = rows.get(key);
            // Where no row stands a count counts none, and any other figure is none.
            if (held === undefined) return { at, held: figure === 'count' ? 0 : undefined };
            return { at, held: figureHeld(aggregated(column, computed, figure, snapshot, held)) };
        });
    };
}

function figureHeld(result: ReturnType<typeof aggregated>): Point['held'] {
    if (result.kind !== 'number' || !Number.isFinite(result.number)) return undefined;
    return result.exact === undefined ? result.number : result.exact;
}

function numberHeld(value: ReturnType<ReturnType<Snapshot['column']>['valueAt']>): Point['held'] {
    return typeof value === 'bigint' || (typeof value === 'object' && value !== null) || (typeof value === 'number' && Number.isFinite(value)) ? value : undefined;
}

function asNumber(held: Point['held']): number | null {
    return held === undefined ? null : typeof held === 'object' ? decimalToNumber(held) : Number(held);
}

function widthOfColumns(count: number): number {
    return Math.min(columnsWidthPx.most, Math.max(columnsWidthPx.least, count * columnsWidthPx.each));
}

function drawnOf(trend: GridTrend, points: readonly Point[], code: FormatCode, locale: string): CellSparkline | undefined {
    const values = points.map(({ held }) => asNumber(held));
    const numbers = values.flatMap((value, i) => (value === null ? [] : [{ value, point: elementAt(points, i) }]));
    const [first, last] = [numbers[0], numbers.at(-1)];
    if (first === undefined || last === undefined) return undefined;
    const said = ({ point: { at, held } }: { readonly point: Point }): string => `${code.format(defined(held, 'a number met'), locale)} at ${at}`;
    const [lowest, highest] = [numbers.reduce((a, b) => (b.value < a.value ? b : a)), numbers.reduce((a, b) => (b.value > a.value ? b : a))];
    const { above, below, axis } = barColours;
    return cellSparkline(values, {
        kind: trend.as, colour: above,
        label: `${nameOfDrawing[trend.as]} over ${along(trend)}: ${numbers.length === 1 ? said(first) : `from ${said(first)} to ${said(last)}, lowest ${said(lowest)}, highest ${said(highest)}`}`,
        ...(trend.as === 'line' ? { widthPx: lineWidthPx, marks: { last: above } }
            : { widthPx: widthOfColumns(values.length), negativeColour: below, ...(trend.as === 'columns' ? { axisColour: axis } : {}) }),
    });
}
