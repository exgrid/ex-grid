// A Board's grid view read (ADR-0342): C#'s GridViewSpec, with the View State's reader from @ex-grid/core reading
// the widths, the pinning, the sort and the filter, so that a Board's grid and a saved view never mean two things.

import {
    FormatCode, GridViewStateJsonError, GridViewStateJson, readGridViewStateJson, type GridViewState,
} from '@ex-grid/core';
import {
    BoardRefusedError, isJsonArray, isJsonObject, jsonMember, JsonNumber, jsonRawText, shapeColumn, type Aggregation, type ComputedColumn, type DataShape, type DataShapeColumn,
    type JsonObject, type JsonValue, type SnapshotKind,
} from '@ex-grid/data';
import { members } from './json-members';
import { elementAt } from './must';
import { count, quoted } from './words';

/** A grid view's spec read (ADR-0342): the input it shows, the columns in display order, how it gathers its rows
 * (ADR-0801), and the View State it opens under. */
export interface GridViewSpecReading {
    /** The Board Input the view shows. */
    readonly data: string;
    /** The columns shown, in display order. */
    readonly columns: readonly ShapedColumn[];
    /** The columns the rows are gathered into groups by, outermost first (ADR-0801); empty for none. */
    readonly groupBy: readonly string[];
    /** How many levels of groups are open at first; 0, every group closed, unless the spec says. */
    readonly openLevels: number;
    /** Whether a row of the grand total stands last, pinned: where a column has an aggregation, unless the spec says
     * `false`. */
    readonly grandTotalRow: boolean;
    /** The widths, the pinning, the sort and the filter, in the View State's form (ADR-0207). */
    readonly viewState: GridViewState;
}

/** One column of a grid built from a source's shape (ADR-0342). */
export interface ShapedColumn {
    /** The source's column it shows. */
    readonly column: string;
    /** The column's kind, as the input declares it. */
    readonly kind: SnapshotKind;
    /** The header; the column's name when the spec gives none. */
    readonly header: string;
    /** The Excel format code the spec writes, in the invariant spelling (ADR-0120); undefined where the kind's
     * default applies: an integer `#,##0`, a date `yyyy-mm-dd`, text and a boolean as they are. A decimal or a
     * double column always carries one. */
    readonly format: string | undefined;
    /** How a number column is toned by its value's sign (ADR-0721): `sign`, a gain positive and a loss negative;
     * `negative`, a loss alone; undefined, no tone. The colours are the theme's, by the tone tokens (ADR-0006). */
    readonly tone: ShapedTone | undefined;
    /** The figure each group and the grand total show in the column (ADR-0801): `sum`, `count`, `average`, `max` or
     * `min`, or a ratio's own `ratioOfSums` (ADR-0802); undefined for none. */
    readonly aggregation: ShapedAggregation | undefined;
    /** What the Board computes it by (ADR-0802), or undefined for a column the source holds. */
    readonly computed: ComputedColumn | undefined;
}

/** How a Board's number column is toned by its value's sign (ADR-0721). */
export type ShapedTone = 'sign' | 'negative';

const specKeys = ['data', 'columns', 'groupBy', 'openLevels', 'grandTotalRow', 'sorts', 'filter'];
const columnKeys = ['column', 'header', 'format', 'tone', 'aggregation', 'width', 'pinned'];

/**
 * The figure a grid's column shows in each group and in the grand total (ADR-0801); the other Aggregations are a pivot's.
 * `ratioOfSums` is the total of a column the Board computes by dividing by a column (ADR-0802): what is above the division,
 * summed, by what is below it, summed over the same rows.
 */
export type ShapedAggregation = Extract<Aggregation, 'sum' | 'count' | 'average' | 'max' | 'min'> | 'ratioOfSums';

const gridAggregations: readonly ShapedAggregation[] = Object.freeze(['sum', 'count', 'average', 'max', 'min', 'ratioOfSums']);

/** The least width a column is drawn at, C#'s ColumnWidthSpec.DefaultMinWidthPx. */
const leastWidth = 40;

/**
 * Reads `spec`, standing at `path` in a Board (`views[0].grid`), taking each input's shape from `inputs`, which
 * answers undefined for an input the Board does not declare. Refused, with a {@link @ex-grid/data#BoardRefusedError} naming the
 * path: a member the spec does not have; an input the Board does not declare; a column the input does not
 * declare, or one shown twice; a decimal or double column with no format, its places being the composer's to
 * choose; a format outside the subset a grid shows, or a date format on a number and the reverse; a format on
 * text or a boolean; a tone other than `sign` or `negative`, or one on a column that is not a number; an aggregation
 * the column's kind does not take, or one nothing shows; groups by a column the grid does not show, or by one twice; levels
 * the groups do not have (ADR-0801); and whatever the View State's reader refuses.
 */
export function readGridViewSpec(spec: JsonValue, inputs: (name: string) => DataShape | undefined, path: string): GridViewSpecReading {
    const at = (member: string): string => path === '' ? member : `${path}.${member}`;
    if (!isJsonObject(spec)) throw new BoardRefusedError(path, "A grid's spec is an object.");
    members(spec, specKeys, path, "A grid's spec");
    const data = jsonMember(spec, 'data');
    if (typeof data !== 'string' || data === '') throw new BoardRefusedError(at('data'), "A grid names the input it shows in 'data'.");
    const shape = inputs(data);
    if (shape === undefined) throw new BoardRefusedError(at('data'), `The grid shows input '${data}', which the Board does not declare.`);
    const list = jsonMember(spec, 'columns');
    if (!isJsonArray(list) || list.length === 0) {
        throw new BoardRefusedError(at('columns'), "A grid lists the columns it shows, in order, in 'columns'.");
    }

    const columns: ShapedColumn[] = [];
    const viewColumns: string[] = [];
    list.forEach((column, i) => {
        const where = `${at('columns')}[${i}]`;
        if (!isJsonObject(column)) throw new BoardRefusedError(where, "A grid's column is an object.");
        members(column, columnKeys, where, "A grid's column");
        const name = jsonMember(column, 'column');
        if (typeof name !== 'string' || name === '') {
            throw new BoardRefusedError(`${where}.column`, "A grid's column names the input's column it shows in 'column'.");
        }
        const declared = shapeColumn(shape, name);
        if (declared === undefined) throw new BoardRefusedError(`${where}.column`, `The grid shows column '${name}', which input '${data}' does not declare.`);
        let header = name;
        const headerValue = jsonMember(column, 'header');
        if (headerValue !== undefined) {
            if (typeof headerValue !== 'string' || headerValue === '') throw new BoardRefusedError(`${where}.header`, `Column '${name}': a header is text.`);
            header = headerValue;
        }
        let format: string | undefined;
        const formatValue = jsonMember(column, 'format');
        if (formatValue !== undefined) {
            if (typeof formatValue !== 'string') {
                throw new BoardRefusedError(`${where}.format`, `Column '${name}': a format is an Excel format code, as text.`);
            }
            format = formatValue;
        }
        checkFormat(name, declared.kind, format, `${where}.format`);
        const tone = toneOf(name, declared.kind, jsonMember(column, 'tone'), `${where}.tone`);
        const aggregation = aggregationOf(declared, jsonMember(column, 'aggregation'), `${where}.aggregation`);
        if (aggregation === 'average' && declared.kind === 'integer' && format === undefined) {
            throw new BoardRefusedError(`${where}.format`, `Column '${name}' is averaged and has no format; the places of an average are yours to choose.`);
        }
        columns.push(Object.freeze({ column: name, kind: declared.kind, header, format, tone, aggregation, computed: declared.computed }));
        const width = jsonMember(column, 'width');
        const pinned = jsonMember(column, 'pinned');
        viewColumns.push(`{"column":${JSON.stringify(name)},"width":${width === undefined ? '"Auto"' : jsonRawText(width)},`
            + `"pinned":${pinned === undefined ? 'false' : jsonRawText(pinned)}}`);
    });

    const groups = readGroups(spec, columns, at);

    // The rest is the View State's, read by its own reader.
    const sorts = jsonMember(spec, 'sorts');
    const filter = jsonMember(spec, 'filter');
    const view = `{"version":${GridViewStateJson.version},"columns":[${viewColumns.join(',')}],"sorts":${sorts === undefined ? '[]' : jsonRawText(sorts)}`
        + `${filter === undefined ? '' : `,"filter":${jsonRawText(filter)}`}}`;
    let viewState: GridViewState;
    try {
        viewState = readGridViewStateJson(view, shape.columns.map(column => column.name));
    } catch (error) {
        if (!(error instanceof GridViewStateJsonError)) throw error;
        throw refusedAt(error, path);
    }
    for (const shown of viewState.columns) {
        if ('px' in shown.width && shown.width.px < leastWidth) {
            throw new BoardRefusedError(at('columns'),
                `Column '${shown.column}': a width of ${shown.width.px} is below the least a column is drawn at (${leastWidth}).`);
        }
    }
    return Object.freeze({ data, columns: Object.freeze(columns), ...groups, viewState });
}

// How the grid gathers its rows and totals them (ADR-0801), over the columns it shows.
function readGroups(spec: JsonObject, columns: readonly ShapedColumn[], at: (member: string) => string): Pick<GridViewSpecReading, 'groupBy' | 'openLevels' | 'grandTotalRow'> {
    const groupBy: string[] = [];
    const list = jsonMember(spec, 'groupBy');
    if (list !== undefined) {
        const listed = 'A grid groups by a list of its columns, outermost first.';
        if (!isJsonArray(list) || list.length === 0) throw new BoardRefusedError(at('groupBy'), listed);
        list.forEach((name, i) => {
            const where = `${at('groupBy')}[${i}]`;
            if (typeof name !== 'string') throw new BoardRefusedError(where, listed);
            if (!columns.some(column => column.column === name)) throw new BoardRefusedError(where, `The grid groups by column '${name}', which it does not show.`);
            if (groupBy.includes(name)) throw new BoardRefusedError(where, `The grid groups by column '${name}' twice.`);
            groupBy.push(name);
        });
    }
    columns.forEach(({ column, aggregation }, i) => {
        if (aggregation !== undefined && groupBy.includes(column)) {
            throw new BoardRefusedError(`${at('columns')}[${i}].aggregation`, `Column '${column}' names the groups, so it shows no figure of its own.`);
        }
    });
    let openLevels = 0;
    const levels = jsonMember(spec, 'openLevels');
    if (levels !== undefined) {
        if (groupBy.length === 0) throw new BoardRefusedError(at('openLevels'), 'The grid opens levels of groups, and groups by no column.');
        const opened = levels instanceof JsonNumber ? levels.int32 : undefined;
        if (opened === undefined || opened < 0 || opened > groupBy.length) {
            throw new BoardRefusedError(at('openLevels'), `The grid opens a number of its ${count(groupBy.length, 'level')}, 0 to ${groupBy.length}.`);
        }
        openLevels = opened;
    }
    const totalled = columns.some(column => column.aggregation !== undefined);
    const total = jsonMember(spec, 'grandTotalRow');
    if (total !== undefined && typeof total !== 'boolean') throw new BoardRefusedError(at('grandTotalRow'), "'grandTotalRow' is true or false.");
    if (total === true && !totalled) {
        throw new BoardRefusedError(at('grandTotalRow'), 'The grid has a grand total row, and no column has an aggregation for it to show.');
    }
    if (total === false && totalled && groupBy.length === 0) {
        throw new BoardRefusedError(at('grandTotalRow'), "The grid's columns have aggregations, and nothing shows them: no groups, and no grand total row.");
    }
    return { groupBy: Object.freeze(groupBy), openLevels, grandTotalRow: totalled && total !== false };
}

/** @internal Refuses, under `path`, a grid that groups or totals the rows of an input held on a server, which it reads a page
 * at a time (ADR-0801): a figure over them would be of what the user happened to have scrolled to. */
export function checkUngathered(spec: GridViewSpecReading, path: string): void {
    const at = spec.columns.findIndex(column => column.aggregation !== undefined);
    if (spec.groupBy.length === 0 && at < 0) return;
    throw new BoardRefusedError(`${path === '' ? '' : `${path}.`}${spec.groupBy.length > 0 ? 'groupBy' : `columns[${at}].aggregation`}`,
        `Input '${spec.data}' is held on a server, whose rows a grid reads a page at a time and cannot group or total; a pivot over it asks the source for its figures.`);
}

/** @internal The column `name` of a grid's spec, which the grid shows. */
export function specColumn(spec: GridViewSpecReading, name: string): ShapedColumn {
    return elementAt(spec.columns, spec.columns.findIndex(column => column.column === name));
}

/** @internal The header a column is drawn under: what its figures are is said beside it, unless they are sums (ADR-0801). */
export function drawnHeader({ header, aggregation }: ShapedColumn): string {
    return aggregation === undefined || aggregation === 'sum' || aggregation === 'ratioOfSums' ? header : `${header} (${aggregation})`;
}

/** The View State's refusal as a Board's, its JSON path (`$.filter…`) made a path under the grid's, `path`. */
export function refusedAt(error: GridViewStateJsonError, path: string): BoardRefusedError {
    const jsonPath = error.path;
    const where = jsonPath !== undefined && jsonPath.length > 1 && jsonPath.startsWith('$.') ? jsonPath.slice(2) : '';
    return new BoardRefusedError(where === '' ? path : path === '' ? where : `${path}.${where}`, error.message);
}

function checkFormat(name: string, kind: SnapshotKind, format: string | undefined, path: string): void {
    if (format === undefined) {
        if (kind === 'decimal' || kind === 'double') {
            throw new BoardRefusedError(path, `Column '${name}' is a ${kind} and needs a format, such as "#,##0.00", `
                + '"0.00%" or "0.00000": its places are chosen for what it holds, never guessed from the type (ADR-0342).');
        }
        return;
    }
    if (kind === 'text' || kind === 'boolean') throw new BoardRefusedError(path, `Column '${name}' is ${kind} and shows as it is; it takes no format.`);
    const reading = FormatCode.tryParse(format);
    if ('reason' in reading) throw new BoardRefusedError(path, `Column '${name}': the format code "${format}" ${reading.reason}.`);
    if (reading.format.isDate !== (kind === 'date')) {
        throw new BoardRefusedError(path, reading.format.isDate
            ? `Column '${name}' is a number, and "${format}" formats dates.`
            : `Column '${name}' is a date, and "${format}" formats numbers.`);
    }
}

/** @internal Whether a column of `kind` holds numbers. */
export function isNumberKind(kind: SnapshotKind): boolean {
    return kind === 'decimal' || kind === 'integer' || kind === 'double';
}

/** @internal A column's aggregation as `value` writes it at `path` (ADR-0801): a value that is no number is counted, and never read as one (ADR-0060). */
export function aggregationOf({ name, kind, computed }: DataShapeColumn, value: JsonValue | undefined, path: string): ShapedAggregation | undefined {
    if (value === undefined) return undefined;
    const aggregation = gridAggregations.find(one => one === value);
    if (aggregation === undefined) throw new BoardRefusedError(path, `Column '${name}' is aggregated by sum, count, average, max, min or ratioOfSums.`);
    if (aggregation !== 'count' && !isNumberKind(kind)) {
        throw new BoardRefusedError(path, `Column '${name}' is ${kind}, which a grid counts; its aggregation is count.`);
    }
    if (aggregation === 'ratioOfSums') {
        if (computed?.isRatio !== true) throw new BoardRefusedError(path, `Column '${name}' divides by no column; "ratioOfSums" is for one that does.`);
        if (computed.noRatioOfSums !== undefined) throw new BoardRefusedError(path, `Column '${name}' ${computed.noRatioOfSums}, so its ratio of sums has no one meaning.`);
    }
    if (aggregation === 'sum' && computed?.isRatio === true) {
        throw new BoardRefusedError(path, `Column '${name}' divides by ${quoted(computed.dividesBy)}, and a sum of ratios is no figure; `
            + (computed.noRatioOfSums === undefined ? '"ratioOfSums" divides the sums.' : 'its average, max and min are.'));
    }
    return aggregation;
}

// A column's tone (ADR-0721): a number column's alone, since only a number has a sign.
function toneOf(name: string, kind: SnapshotKind, value: JsonValue | undefined, path: string): ShapedTone | undefined {
    if (value === undefined) return undefined;
    if (value !== 'sign' && value !== 'negative') {
        throw new BoardRefusedError(path, `Column '${name}': a tone is "sign", a gain and a loss each toned, or "negative", a loss alone.`);
    }
    if (!isNumberKind(kind)) {
        throw new BoardRefusedError(path, `Column '${name}' is ${kind}, and only a number has a sign to tone.`);
    }
    return value;
}
