// A Board's chart view (ADR-0320 as rewritten by ADR-0340, Q4), read as ExBoard's BoardSpec reads it: the inputs its
// series, its lines and its events name are checked in the Board's words, and the rest is the Chart Spec's reader's, read against the
// declarations alone so that a column an input does not declare is refused with the rest of the Board.

import { BoardRefusedError, isJsonArray, isJsonObject, jsonMember, jsonRawText, type DataShape, type JsonObject, type JsonValue } from '@ex-grid/data';
import { checkChartSpec, ChartSpecRefusedError, readChartSpec, type AxisValues, type ChartData, type ChartPeriod } from '@ex-grid/chart';

/** What a series of a chart view reads its points from (ADR-0936). */
export interface BoardChartSeries {
    /** The input. */
    readonly data: string;
    /** The column that places its points along the axis; undefined for the slices of one circle, which stand at one place. */
    readonly x: string | undefined;
}

/** What a chart view reads: the inputs its series, their targets, its lines and its events name, in the order first named, and each of its series. */
export interface ChartViewReads {
    readonly data: readonly string[];
    readonly series: readonly BoardChartSeries[];
    readonly axis: AxisValues | undefined;
    readonly shows: ChartPeriod | undefined;
    readonly isSurface: boolean;
}

/** Reads a chart view's spec standing at `path`. */
export function readChartView(spec: JsonValue, path: string, shape: (name: string) => DataShape | undefined): ChartViewReads {
    if (!isJsonObject(spec)) throw new BoardRefusedError(path, 'A chart is a Chart Spec, an object.');
    const data: string[] = [];
    const tables = (name: string): ChartData | undefined => {
        const declared = shape(name);
        return declared === undefined ? undefined : declarationOf(declared);
    };
    const surface = jsonMember(spec, 'surface');
    if (surface !== undefined) {
        // A surface stands on the rows' own grid, which a declaration has none of: its columns are checked, and its rows once they are bound (ADR-0965).
        if (isJsonObject(surface)) {
            checkData(surface, `${path}.surface`, shape, data);
            const triangles = jsonMember(surface, 'triangles');
            if (isJsonObject(triangles)) checkData(triangles, `${path}.surface.triangles`, shape, data);
        }
        inBoard(path, () => { checkChartSpec(jsonRawText(spec), tables); });
        return Object.freeze({ data: Object.freeze(data), series: Object.freeze([]), axis: undefined, shows: undefined, isSurface: true });
    }
    const series = jsonMember(spec, 'series');
    if (isJsonArray(series)) {
        series.forEach((one, i) => {
            const at = `${path}.series[${i}]`;
            if (!isJsonObject(one)) return;
            checkData(one, at, shape, data);
            for (const key of ['edges', 'links']) {
                const joins = jsonMember(one, key);
                if (isJsonObject(joins)) checkData(joins, `${at}.${key}`, shape, data);
            }
            const target = jsonMember(one, 'target');
            if (isJsonObject(target) && jsonMember(target, 'data') !== undefined) checkData(target, `${at}.target`, shape, data);
        });
    }
    const lines = jsonMember(spec, 'referenceLines');
    if (isJsonArray(lines)) {
        lines.forEach((line, i) => {
            for (const end of ['at', 'from', 'to']) {
                const value = isJsonObject(line) ? jsonMember(line, end) : undefined;
                if (isJsonObject(value)) checkData(value, `${path}.referenceLines[${i}].${end}`, shape, data);
            }
        });
    }
    const events = jsonMember(spec, 'eventMarks');
    if (isJsonArray(events)) {
        events.forEach((event, i) => {
            if (isJsonObject(event) && jsonMember(event, 'data') !== undefined) checkData(event, `${path}.eventMarks[${i}]`, shape, data);
        });
    }
    const map = jsonMember(spec, 'map');
    if (isJsonObject(map)) {
        for (const key of ['outlines', 'places']) {
            const table = jsonMember(map, key);
            if (isJsonObject(table)) checkData(table, `${path}.map.${key}`, shape, data);
        }
    }
    const { shows } = inBoard(path, () => readChartSpec(jsonRawText(spec), tables));
    // Each has its input, and every one but the slices of one circle and the row of one dial its x: the reader has refused any that lacks them.
    const read = (isJsonArray(series) ? series : []).flatMap((one): BoardChartSeries[] => {
        const from = isJsonObject(one) ? jsonMember(one, 'data') : undefined;
        // A task stands where it begins (ADR-0962).
        const x = isJsonObject(one) ? jsonMember(one, jsonMember(one, 'kind') === 'task' ? 'from' : 'x') : undefined;
        return typeof from === 'string' ? [Object.freeze({ data: from, x: typeof x === 'string' ? x : undefined })] : [];
    });
    const axis = jsonMember(spec, 'axis');
    const isAlong = ['round', 'gauge', 'polar', 'map'].every(way => jsonMember(spec, way) === undefined)
        && !(isJsonArray(series) ? series : []).some(one => isJsonObject(one) && ['profile', 'part', 'flow', 'stage', 'node'].some(kind => jsonMember(one, 'kind') === kind));
    const values = isJsonObject(axis) && isAlong ? jsonMember(axis, 'values') : undefined;
    return Object.freeze({
        data: Object.freeze(data), series: Object.freeze(read), axis: values === 'dates' || values === 'numbers' || values === 'labels' ? values : undefined,
        shows, isSurface: false,
    });
}

/** Why nothing is drawn on the chart of `spec`, a spec that says nothing of it (ADR-0966): what the reader refuses of the same spec with an empty `sketches`; undefined where a user may draw. */
export function drawingRefusal(spec: string, shape: (name: string) => DataShape): string | undefined {
    try {
        readChartSpec(`{"sketches":[],${spec.trimStart().slice(1)}`, name => declarationOf(shape(name)));
        return undefined;
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0966: which charts take a drawing is the reader's to say, and what it says goes to the AI
        if (!(error instanceof ChartSpecRefusedError)) throw error;
        return error.message;
    }
}

// What the Chart Spec's reader refuses, refused by the Board where the spec stands in it.
function inBoard<T>(path: string, read: () => T): T {
    try {
        return read();
    } catch (error) {
        if (!(error instanceof ChartSpecRefusedError)) throw error;
        throw new BoardRefusedError(error.path === '' ? path : `${path}.${error.path}`, error.message, { cause: error });
    }
}

/** An input's declared columns as a table of no rows. */
export function declarationOf(shape: DataShape): ChartData {
    return Object.freeze({
        columns: Object.freeze(shape.columns.map(column => column.name)),
        rowCount: 0,
        value(_column: string, row: number): unknown {
            throw new RangeError(`Row ${row}: a declaration holds no rows.`);
        },
    });
}

function checkData(owner: JsonObject, path: string, shape: (name: string) => DataShape | undefined, data: string[]): void {
    const name = jsonMember(owner, 'data');
    if (typeof name !== 'string') return;
    if (shape(name) === undefined) throw new BoardRefusedError(`${path}.data`, `The chart reads input '${name}', which the Board does not declare.`);
    if (!data.includes(name)) data.push(name);
}
