// A grid's `highlight` (ADR-0896): the rows and cells its looks fall on, and the columns whose numbers are painted against one
// another. Read as ExBoard's GridHighlighting reads it, in the same words; painted here alone, since the browser draws a Board.

import type { CellAppearance, CellBar, GridColumn } from '@ex-grid/core';
import {
    BoardRefusedError, decimalToNumber, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, jsonStringText, readJsonText,
    type DataShape, type JsonObject, type JsonValue, type Snapshot,
} from '@ex-grid/data';
import { highlightWhere, whereText, type FigureCondition } from './figure-spec';
import { conditionKeeper } from './figure';
import { isNumberKind, specColumn, type GridViewSpecReading } from './grid-view-spec';
import { members } from './json-members';
import { defined, elementAt } from './must';
import type { ShapedRow } from './shaped-grid';
import { and, count as counted, grouped } from './words';

/** What a highlighted row or cell is said to be (ADR-0896): Excel's three presets, dark red on light red, dark yellow on yellow and dark
 * green on green. */
export type GridLook = 'bad' | 'warning' | 'good';

/** How a column's numbers are painted against one another (ADR-0896): a bar as long as the number, the ground from red over yellow to
 * green with the high numbers green or the low ones, or the ground from white to blue. */
export type GridPaint = 'bar' | 'highGood' | 'lowGood' | 'strength';

/** One entry of a grid's `highlight` (ADR-0896): a look where its conditions hold, or a paint of whole columns. */
export type GridHighlight =
    | {
        /** The look. */
        readonly look: GridLook;
        /** The conditions a row meets, every one of them. */
        readonly when: readonly FigureCondition[];
        /** The columns that take it; undefined for the whole row. */
        readonly columns: readonly string[] | undefined;
    }
    | {
        /** The paint. */
        readonly paint: GridPaint;
        /** The columns it is of, numbers the grid shows. */
        readonly columns: readonly string[];
    };

const keys = ['when', 'columns', 'look', 'paint'];
const looks: readonly GridLook[] = ['bad', 'warning', 'good'];
const paints: readonly GridPaint[] = ['bar', 'highGood', 'lowGood', 'strength'];

/** `spec`, a grid's, without its `highlight`, as a grid's reader takes it. */
export function withoutHighlight(spec: JsonValue): JsonValue {
    if (!isJsonObject(spec) || jsonMember(spec, 'highlight') === undefined) return spec;
    return readJsonText(`{${jsonMemberNames(spec).filter(name => name !== 'highlight')
        .map(name => `${jsonStringText(name)}:${jsonRawText(defined(jsonMember(spec, name), `the grid's '${name}'`))}`).join(',')}}`);
}

/** The `highlight` of `spec`, a grid's standing at `path`, over `shape`, the input it shows and `grid` is read from; empty where it
 * writes none. */
export function readHighlight(spec: JsonValue, grid: GridViewSpecReading, shape: DataShape, path: string): readonly GridHighlight[] {
    const list = isJsonObject(spec) ? jsonMember(spec, 'highlight') : undefined;
    if (list === undefined) return Object.freeze([]);
    const at = `${path}.highlight`;
    if (!isJsonArray(list)) throw new BoardRefusedError(at, "A grid lists what it highlights in 'highlight', the first look that holds deciding.");
    return Object.freeze(list.map((entry, i) => readEntry(entry, grid, shape, `${at}[${i}]`)));
}

function readEntry(entry: JsonValue, grid: GridViewSpecReading, shape: DataShape, path: string): GridHighlight {
    if (!isJsonObject(entry)) throw new BoardRefusedError(path, "An entry of 'highlight' is an object.");
    members(entry, keys, path, "An entry of 'highlight'");
    const [look, paint] = [jsonMember(entry, 'look'), jsonMember(entry, 'paint')];
    if ((look === undefined) === (paint === undefined)) {
        throw new BoardRefusedError(path, "An entry of 'highlight' has a 'look', for the rows its 'when' holds on, or a 'paint', of every number of its columns.");
    }
    const columns = columnsOf(entry, grid, path);
    if (paint !== undefined) {
        const named = paintNamed(paint, path);
        if (jsonMember(entry, 'when') !== undefined) throw new BoardRefusedError(`${path}.when`, "A paint shows every number against the others, so it takes no 'when'; a 'look' does.");
        if (columns === undefined) throw new BoardRefusedError(`${path}.columns`, "A paint names the columns of numbers it is of in 'columns'.");
        columns.forEach((name, i) => {
            const { kind } = specColumn(grid, name);
            if (!isNumberKind(kind)) throw new BoardRefusedError(`${path}.columns[${i}]`, `Column '${name}' is ${kind}, and a paint is of numbers.`);
        });
        return Object.freeze({ paint: named, columns });
    }
    const named = lookNamed(look, path, 'row');
    const when = highlightWhere(entry, path, grid.data, shape);
    if (when.length === 0) throw new BoardRefusedError(`${path}.when`, "A look says which rows it falls on in 'when', by column, as a grid's 'where' does.");
    return Object.freeze({ look: named, when, columns });
}

/** The look `written` names, in an entry at `path` whose looks fall on a `what`. */
export function lookNamed(written: JsonValue | undefined, path: string, what: 'row' | 'cell'): GridLook {
    const named = looks.find(one => one === written);
    if (named === undefined) throw new BoardRefusedError(`${path}.look`, `A look is "bad", "warning" or "good": what the ${what} is, and never a colour.`);
    return named;
}

/** The paint `written` names, in an entry at `path`. */
export function paintNamed(written: JsonValue, path: string): GridPaint {
    const named = paints.find(one => one === written);
    if (named === undefined) {
        throw new BoardRefusedError(`${path}.paint`, "A paint is \"bar\", \"highGood\", red up to green, \"lowGood\", green up to red, or \"strength\", white up to blue.");
    }
    return named;
}

function columnsOf(entry: JsonObject, grid: GridViewSpecReading, path: string): readonly string[] | undefined {
    const list = jsonMember(entry, 'columns');
    if (list === undefined) return undefined;
    if (!isJsonArray(list) || list.length === 0) throw new BoardRefusedError(`${path}.columns`, "'columns' lists the columns highlighted; leave it out for the whole row.");
    return Object.freeze(list.map((name, i) => {
        if (typeof name !== 'string') throw new BoardRefusedError(`${path}.columns[${i}]`, "'columns' lists the columns highlighted; leave it out for the whole row.");
        if (!grid.columns.some(column => column.column === name)) throw new BoardRefusedError(`${path}.columns[${i}]`, `The grid highlights column '${name}', which it does not show.`);
        return name;
    }));
}

/** Refuses, under `path`, a paint in a grid whose rows are held on a server: the lowest and the highest number of them all are not in the
 * page the grid holds. */
export function checkUnpainted(highlight: readonly GridHighlight[], input: string, path: string): void {
    const at = highlight.findIndex(entry => 'paint' in entry);
    if (at < 0) return;
    throw new BoardRefusedError(`${path}.highlight[${at}].paint`,
        `Input '${input}' is held on a server, whose rows a grid reads a page at a time, so it does not know the lowest and the highest to paint between; a 'look' with a limit says it of each row.`);
}

/** How many rows of `snapshot` a look falls on. */
export function rowsHeld(when: readonly FigureCondition[], snapshot: Snapshot): number {
    const holds = rowTest(when, snapshot);
    let count = 0;
    for (let row = 0; row < snapshot.rowCount; row++) if (holds(row)) count++;
    return count;
}

/** What a paint does to its cells, in words. */
export const painted: Readonly<Record<GridPaint, string>> = Object.freeze({
    bar: 'with a bar in each cell', highGood: 'coloured from red, the lowest, up to green', lowGood: 'coloured from green, the lowest, up to red',
    strength: 'coloured from white, the lowest, up to blue',
});

/** What `highlight` does, in words, each look with how many of the rows it falls on; `snapshot` undefined where they are held on a server. */
export function sayHighlight(highlight: readonly GridHighlight[], header: (column: string) => string, snapshot: Snapshot | undefined): readonly string[] {
    return highlight.map(entry => {
        const where = entry.columns === undefined ? 'the whole row' : and(entry.columns.map(header));
        if ('paint' in entry) return `${where} ${painted[entry.paint]}`;
        const held = snapshot === undefined ? '' : ` (${sayHeld(rowsHeld(entry.when, snapshot), snapshot.rowCount)})`;
        return `${where} marked ${entry.look} where ${whereText(entry.when)}${held}`;
    });
}

// A look on no row, and one on nearly all, is how a limit written the wrong way round is seen.
function sayHeld(rows: number, all: number): string {
    return rows === 0 ? `none of ${counted(all, 'row')}` : `${grouped(rows)} of ${counted(all, 'row')}`;
}

function rowTest(when: readonly FigureCondition[], snapshot: Snapshot): (row: number) => boolean {
    const tests = when.map(condition => ({ held: snapshot.column(condition.column), keeps: conditionKeeper(condition) }));
    return row => tests.every(({ held, keeps }) => keeps(held.valueAt(row)));
}

// ---- What a cell is painted with ----

/** The colours of a look, Excel's own. */
export const lookPaint: Readonly<Record<GridLook, { readonly fontColour: number; readonly fill: number }>> = Object.freeze({
    bad: Object.freeze({ fontColour: 0x9C0006, fill: 0xFFC7CE }),
    warning: Object.freeze({ fontColour: 0x9C5700, fill: 0xFFEB9C }),
    good: Object.freeze({ fontColour: 0x006100, fill: 0xC6EFCE }),
});
const [red, yellow, green, white, blue] = [0xF8696B, 0xFFEB84, 0x63BE7B, 0xFFFFFF, 0x5A8AC6];
/** The colours of a ground, from the lowest number to the highest. */
export const scales: Readonly<Record<Exclude<GridPaint, 'bar'>, readonly number[]>> = Object.freeze({
    highGood: Object.freeze([red, yellow, green]), lowGood: Object.freeze([green, yellow, red]), strength: Object.freeze([white, blue]),
});
/** The colours of a bar above zero and below it, and of the line between. */
export const barColours = Object.freeze({ above: 0x638EC6, below: 0xF8696B, axis: 0x7F7F7F });
const nothing: CellAppearance = Object.freeze({});

/** The numbers of a column its paint measures against. */
interface Extent {
    readonly low: number;
    readonly middle: number;
    readonly high: number;
}

/** What `highlight` paints a grid's cells with: the same function for as long as the grid stands, since what a row is measured against is
 * read from the Snapshot it is a row of. */
export function highlightAppearance(highlight: readonly GridHighlight[]): (row: ShapedRow, column: GridColumn<ShapedRow>) => CellAppearance {
    const tests = new WeakMap<Snapshot, readonly ((row: number) => boolean)[]>();
    const extents = new WeakMap<Snapshot, Map<string, Extent | undefined>>();
    const testsOf = (snapshot: Snapshot): readonly ((row: number) => boolean)[] => {
        const known = tests.get(snapshot);
        if (known !== undefined) return known;
        const made = highlight.map(entry => ('look' in entry ? rowTest(entry.when, snapshot) : () => true));
        tests.set(snapshot, made);
        return made;
    };
    const extentOf = (snapshot: Snapshot, column: string): Extent | undefined => {
        let known = extents.get(snapshot);
        if (known === undefined) {
            known = new Map();
            extents.set(snapshot, known);
        }
        if (!known.has(column)) known.set(column, measured(snapshot, column));
        return known.get(column);
    };
    return (row, { name }) => {
        // A group's figure and the grand total's are of another size than a row's.
        if (row.kind !== 'detail') return nothing;
        const holds = testsOf(row.snapshot);
        let look: CellAppearance | undefined;
        let ground: CellAppearance | undefined;
        let bar: CellBar | undefined;
        highlight.forEach((entry, i) => {
            if (entry.columns?.includes(name) === false) return;
            if ('look' in entry) {
                if (look === undefined && elementAt(holds, i)(row.at)) look = lookPaint[entry.look];
                return;
            }
            if (entry.paint === 'bar' ? bar !== undefined : ground !== undefined) return;
            const value = numberAt(row.snapshot, name, row.at);
            const extent = value === undefined ? undefined : extentOf(row.snapshot, name);
            if (value === undefined || extent === undefined) return;
            if (entry.paint === 'bar') bar = barOf(value, extent);
            else ground = { fill: groundOf(value, extent, scales[entry.paint]), fontColour: 0x000000 };
        });
        // A look stands over the ground a paint gives.
        const shown = look ?? ground;
        return shown === undefined && bar === undefined ? nothing : { ...shown, ...(bar === undefined ? {} : { bar }) };
    };
}

function numberAt(snapshot: Snapshot, column: string, row: number): number | undefined {
    const value = snapshot.column(column).valueAt(row);
    const number = value === null ? undefined : typeof value === 'object' ? decimalToNumber(value) : typeof value === 'number' || typeof value === 'bigint' ? Number(value) : undefined;
    return number === undefined || !Number.isFinite(number) ? undefined : number;
}

function measured(snapshot: Snapshot, column: string): Extent | undefined {
    const numbers: number[] = [];
    for (let row = 0; row < snapshot.rowCount; row++) {
        const number = numberAt(snapshot, column, row);
        if (number !== undefined) numbers.push(number);
    }
    if (numbers.length === 0) return undefined;
    const sorted = numbers.toSorted((a, b) => a - b);
    const half = (sorted.length - 1) / 2;
    return {
        low: elementAt(sorted, 0), high: elementAt(sorted, sorted.length - 1),
        middle: elementAt(sorted, Math.floor(half)) / 2 + elementAt(sorted, Math.ceil(half)) / 2,
    };
}

// A bar as Excel's automatic one lies (ADR-0772, section 2): from zero, which stands inside the cell where numbers of both signs occur.
function barOf(value: number, { low, high }: Extent): CellBar | undefined {
    const [from, to] = [Math.min(low, 0), Math.max(high, 0)];
    if (from === to) return undefined;
    const share = (number: number): number => (number / to - from / to) / (1 - from / to);
    const place = (number: number): number => Math.min(1, Math.max(0, to === 0 ? 1 - number / from : share(number)));
    const [zero, end] = [place(0), place(value)];
    return {
        from: Math.min(zero, end), to: Math.max(zero, end), colour: value < 0 ? barColours.below : barColours.above, fade: value < 0 ? 'left' : 'right',
        ...(from < 0 && to > 0 ? { axis: { at: zero, colour: barColours.axis } } : {}),
    };
}

// The colour a number's place between the lowest, the middle one and the highest has, each of red, green and blue on its own.
function groundOf(value: number, { low, middle, high }: Extent, scale: readonly number[]): number {
    const points = scale.length === 2 ? [low, high] : [low, middle, high];
    const above = points.findIndex(point => value <= point);
    if (above <= 0) return elementAt(scale, above < 0 ? scale.length - 1 : 0);
    const [from, to] = [elementAt(points, above - 1), elementAt(points, above)];
    const share = to === from ? 1 : (value / 2 - from / 2) / (to / 2 - from / 2);
    const [a, b] = [elementAt(scale, above - 1), elementAt(scale, above)];
    return [16, 8, 0].reduce((colour, shift) => {
        const [x, y] = [a >> shift & 0xFF, b >> shift & 0xFF];
        return colour | Math.round(x + (y - x) * share) << shift;
    }, 0);
}
