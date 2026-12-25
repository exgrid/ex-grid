// The Board's JSON (ADR-0340), read as ExBoard's BoardSpec reads it: every refusal names the path and the reason
// in the words C# uses, so the shared cases of tests/cases/board/ hold both readers to one text, and a .NET host
// answering an AI's tool and a browser drawing the Board refuse the same Board alike (ADR-0370 section 3).

import {
    BoardInput, BoardRefusedError, JsonNumber, JsonTextError, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText,
    readJsonText, shapeColumn, type DataShape, type JsonObject, type JsonValue,
} from '@ex-grid/data';
import type { AxisValues, ChartPeriod } from '@ex-grid/chart';
import {
    aggregationTitle, isPivotTimeline, pivotCalculatedFieldReads, pivotCalculatedFieldUncomputable, pivotExpressionReads, pivotFoldedText, pivotTakesBaseField, PivotFormatError, PivotVersionError,
    readPivotLayoutJson, type PivotLayout,
} from '@ex-grid/pivot-engine';
import { readChartView, type BoardChartSeries } from './chart-view';
import { figureInputs, readFigureSpec, type FigureSpecReading } from './figure-spec';
import { readGridViewSpec, type GridViewSpecReading } from './grid-view-spec';
import { readHighlight, withoutHighlight, type GridHighlight } from './grid-highlight';
import { readTrends, withoutTrends, type GridTrend } from './grid-trend';
import { whereAsFilter } from './grid-where';
import { members, optionalText } from './json-members';
import { defined, elementAt } from './must';
import { checkPivotChart, namesPivot, readPivotChartSpec, type BoardPivotChartSpec } from './pivot-chart-spec';
import { readSheetViewSpec, type SheetViewSpecReading } from './sheet-view-spec';
import { count, quoted } from './words';

/** A grid view (ADR-0342): its spec read against its input's declaration. */
export interface BoardGridView {
    /** What the view is. */
    readonly kind: 'grid';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The grid's spec. */
    readonly grid: GridViewSpecReading;
    /** What it highlights by value (ADR-0896), in the order written; empty where nothing is. */
    readonly highlight: readonly GridHighlight[];
    /** The small lines and columns it draws beside its numbers (ADR-0958), in its columns' order; empty where none is. */
    readonly trends: readonly GridTrend[];
    /** The inputs the view reads: the grid's one. */
    readonly data: readonly string[];
}

/** A pivot view: the input it reads and its Pivot Layout (ADR-0059), every field it places declared by the input. */
export interface BoardPivotView {
    /** What the view is. */
    readonly kind: 'pivot';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The input the pivot reads. */
    readonly input: string;
    /** The pivot's layout. */
    readonly layout: PivotLayout;
    /** The inputs the view reads: the pivot's one. */
    readonly data: readonly string[];
}

/** A chart view: a Chart Spec whose tables are the Board's inputs (ADR-0320 as rewritten by ADR-0340), kept as
 * written and read against its inputs' data when the Board is drawn. */
export interface BoardChartView {
    /** What the view is. */
    readonly kind: 'chart';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The Chart Spec, as JSON. */
    readonly spec: string;
    /** The inputs its series read, in the order they first name them, and those its targets, its lines and its events do. */
    readonly data: readonly string[];
    /** What each of its series reads its points from: what a link that starts at the chart is held to (ADR-0936). */
    readonly series: readonly BoardChartSeries[];
    /** What the positions of its axis are: what charts read together share (ADR-0932). Undefined for one that shares none: circles, rows on several columns, the parts of a whole, flows, stages, names that edges join, dials, or names around a middle. */
    readonly axis: AxisValues | undefined;
    /** The Chart Period it opens at, its axis' `shows` (ADR-0939); undefined for the whole. */
    readonly shows: ChartPeriod | undefined;
    /** Whether it is a 3D surface or a contour map (ADR-0965), which has no series: a link may narrow it, and none starts at it. */
    readonly isSurface: boolean;
}

/** The chart of one of the Board's pivots (ADR-0895): made from that pivot's report, and following it. */
export interface BoardPivotChartView {
    /** What the view is; the Board writes it as a `chart` with the member `pivot`. */
    readonly kind: 'pivotChart';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The pivot it is the chart of, and how it is drawn. */
    readonly chart: BoardPivotChartSpec;
    /** The inputs the view reads: its pivot's one. */
    readonly data: readonly string[];
}

/** A Figure View (ADR-0760): one Aggregation of one column, large, with what it is compared with. */
export interface BoardFigureView {
    /** What the view is. */
    readonly kind: 'figure';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The figure's spec. */
    readonly figure: FigureSpecReading;
    /** The inputs the view reads: the figure's, and those of what it is divided by and compared with. */
    readonly data: readonly string[];
}

/** A sheet view (ADR-0800): Sheets of Entries, Formulas among them, that read the Board's inputs by name. */
export interface BoardSheetView {
    /** What the view is. */
    readonly kind: 'sheet';
    /** The view's id, by which the layout places it. */
    readonly id: string;
    /** The view's title, or empty when it gives none. */
    readonly title: string;
    /** The sheet's spec, as JSON. */
    readonly spec: string;
    /** The sheet's spec, read against its inputs' declarations. */
    readonly sheet: SheetViewSpecReading;
    /** The inputs its Formulas read by name; none for a sheet that stands on its own. */
    readonly data: readonly string[];
}

/** A view of a Board: a grid, a pivot, a chart, a pivot's chart, a figure or a sheet over its inputs. */
export type BoardView = BoardGridView | BoardPivotView | BoardChartView | BoardPivotChartView | BoardFigureView | BoardSheetView;

/** A view's place in a row: its id, and its share of the row's width, a whole number from 1 to 12. */
export interface BoardCell {
    /** The view's id. */
    readonly view: string;
    /** Its share of the row's width: views of widths 2 and 1 take two thirds and one third. */
    readonly width: number;
}

/** A row of a Board's layout: its views, left to right, and the height their data is drawn at. */
export interface BoardRow {
    /** The views in the row. */
    readonly cells: readonly BoardCell[];
    /** The height, in CSS pixels, of each view's data: a grid's or a pivot's viewport, a chart's stage, a sheet with
     * its Formula Bar. A view's title and a chart's toolbar stand above it, and a Figure View is as tall as its text
     * (ADR-0760). */
    readonly height: number;
}

/** What of a view narrows along a link (ADR-0340, ADR-0884): the selection the user makes in it, or, from a pivot, the
 * filters of its layout. */
export type BoardLinkBy = 'selection' | 'filters';

/** A link (ADR-0340, Q5): a selection in one view, or a pivot's filters (ADR-0884), narrows the views it reaches by the
 * values of `on`. */
export interface BoardLink {
    /** The view whose selection or filters narrow. */
    readonly from: string;
    /** The views it narrows. */
    readonly to: readonly string[];
    /** The columns compared. */
    readonly on: readonly string[];
    /** What of the view narrows: its selection, unless the Board says `filters`. */
    readonly by: BoardLinkBy;
}

/** An output a Board declares (ADR-0340, Q6): a grid's selected rows, or every row the user filled in (ADR-0806), handed on by a
 * confirm action. */
export interface BoardOutputDeclaration {
    /** The output's name. */
    readonly name: string;
    /** The grid whose selection it hands on. */
    readonly from: string;
    /** The columns whose values it hands on: for one of what the user filled in, the input's key and its Entered Columns. */
    readonly on: readonly string[];
    /** Whether it hands on every row the user filled in (ADR-0806), rather than the rows selected. */
    readonly entered: boolean;
    /** The confirm action's label. */
    readonly confirm: string;
}

/** A Board read (ADR-0340): its title, inputs, views, layout, links and outputs, each in the order written. */
export interface BoardReading {
    /** The Board's title, or empty when it gives none. */
    readonly title: string;
    /** The inputs, in the order the Board declares them. */
    readonly inputs: readonly BoardInput[];
    /** The views, in the order the Board lists them. */
    readonly views: readonly BoardView[];
    /** The rows the views are laid out in, top to bottom. */
    readonly layout: readonly BoardRow[];
    /** The links, in the order the Board lists them. */
    readonly links: readonly BoardLink[];
    /** The outputs, in the order the Board declares them. */
    readonly outputs: readonly BoardOutputDeclaration[];
    /** The charts read and narrowed together (ADR-0932), by their views' ids, a list for each that belong together. */
    readonly sync: readonly (readonly string[])[];
}

/** The version of the Board this reader reads. */
export const boardVersion = 1;

/** A row's height when the layout gives none, in CSS pixels. */
export const boardDefaultRowHeight = 320;

const rootKeys = ['version', 'title', 'inputs', 'views', 'layout', 'links', 'outputs', 'sync'];
const outputKeys = ['from', 'on', 'entered', 'confirm'];
const linkKeys = ['from', 'to', 'on', 'by'];
const viewKeys = ['id', 'title', 'grid', 'pivot', 'chart', 'figure', 'sheet'];
const kinds = ['grid', 'pivot', 'chart', 'figure', 'sheet'] as const;
const pivotKeys = ['data', 'layout'];
const rowKeys = ['views', 'widths', 'height'];

type Shapes = (name: string) => DataShape | undefined;

/**
 * Reads a Board's JSON (ADR-0340). What it refuses, with a {@link @ex-grid/data#BoardRefusedError} naming the path and the reason
 * in one sentence: text that is not JSON, or a member written twice; a version missing, or other than
 * {@link boardVersion}; a member the Board does not have; an input's declaration; a view with no id, an id twice, or
 * other than one of grid, pivot, chart, figure and sheet; a view naming an input the Board does not declare, or a column or field the
 * input does not declare; a pivot layout its reader refuses; a Chart Spec its reader refuses when read against the
 * declarations; a sheet's spec {@link readSheetViewSpec} refuses; a layout that places a view twice, leaves one out, names one that is not there, or gives widths or
 * heights that are no widths or heights; a link from a view that is not a grid, a pivot or a chart, on a field a pivot does
 * not place in its rows or columns or a column a chart's series do not all have, to a view that is not there, to its own view or one that narrows it, on a column
 * its views' inputs do not all declare of one kind; charts read together that are fewer than two, are no charts drawn along
 * an axis, stand in two lists, or whose axes hold other values; a pivot that sums a column dividing by another (ADR-0802); and an
 * output from a view that is not a grid, on a column its input does not declare or computes, or with no confirm action to raise it.
 */
export function readBoard(json: string): BoardReading {
    let root: JsonValue;
    try {
        root = readJsonText(json);
    } catch (error) {
        if (!(error instanceof JsonTextError)) throw error;
        throw new BoardRefusedError('', `The Board is not JSON: ${error.message}`, { cause: error });
    }
    return readRoot(root);
}

/** The input of `board` named `name`, or `undefined`. */
export function boardInput(board: BoardReading, name: string): BoardInput | undefined {
    return board.inputs.find(input => input.name === name);
}

/** @internal The input a view of `board` reads, which the reader has checked the Board declares. */
export function declaredInput(board: BoardReading, name: string): BoardInput {
    const input = boardInput(board, name);
    if (input === undefined) throw new Error(`Internal: a view reads input '${name}', which its Board's reader let through undeclared.`);
    return input;
}

/** The view of `board` whose id is `id`, or `undefined`. */
export function boardView(board: BoardReading, id: string): BoardView | undefined {
    return board.views.find(view => view.id === id);
}

function readRoot(root: JsonValue): BoardReading {
    if (!isJsonObject(root)) throw new BoardRefusedError('', 'A Board is a JSON object.');
    // The version first: a Board of another version is told so, not about a member it may have.
    const version = jsonMember(root, 'version');
    if (!(version instanceof JsonNumber)) throw new BoardRefusedError('version', `A Board says its version; this reader reads version ${boardVersion}.`);
    if (version.int32 !== boardVersion) {
        throw new BoardRefusedError('version', `The Board is version ${version.raw}, and this reader reads version ${boardVersion} only.`);
    }
    members(root, rootKeys, '', 'The Board');
    const title = optionalText(root, 'title', 'title', "The Board's title");

    const inputsValue = jsonMember(root, 'inputs');
    if (!isJsonObject(inputsValue)) throw new BoardRefusedError('inputs', "A Board declares its inputs, by name, in 'inputs'.");
    const inputs = jsonMemberNames(inputsValue).map(name => BoardInput.read(name, member(inputsValue, name), `inputs.${name}`));
    const shape: Shapes = name => inputs.find(input => input.name === name)?.shape;

    const viewsValue = jsonMember(root, 'views');
    // A sheet can stand on its own; every other view shows data (ADR-0800).
    if (inputs.length === 0 && !(isJsonArray(viewsValue) && viewsValue.length > 0 && viewsValue.every(view => isJsonObject(view) && jsonMember(view, 'sheet') !== undefined))) {
        throw new BoardRefusedError('inputs', 'A Board declares at least one input, unless every view is a sheet.');
    }
    if (!isJsonArray(viewsValue) || viewsValue.length === 0) throw new BoardRefusedError('views', "A Board lists its views in 'views'.");
    const views: BoardView[] = [];
    viewsValue.forEach((view, i) => {
        const read = readView(view, `views[${i}]`, shape);
        if (views.some(v => v.id === read.id)) throw new BoardRefusedError(`views[${i}].id`, `Two views have the id '${read.id}'.`);
        views.push(read);
    });
    // A pivot may stand after its chart, so a chart is read against it once every view is (ADR-0895).
    views.forEach((view, i) => {
        if (view.kind !== 'pivotChart') return;
        const { chart } = view;
        const path = `views[${i}].chart`;
        const pivot = views.find(v => v.id === chart.pivot);
        if (pivot === undefined) throw new BoardRefusedError(`${path}.pivot`, `The chart is of pivot '${chart.pivot}', which the Board does not have.`);
        if (pivot.kind !== 'pivot') throw new BoardRefusedError(`${path}.pivot`, `The chart is of view '${chart.pivot}', a ${kindOf(pivot)}; it names a pivot.`);
        checkPivotChart(chart, path, pivot, declared(shape, pivot.input));
        views[i] = Object.freeze({ ...view, data: pivot.data });
    });

    const layout = readLayout(root, views);
    const links = readLinks(root, views, shape);
    return Object.freeze({
        title, inputs: Object.freeze(inputs), views: Object.freeze(views), layout, links, outputs: readOutputs(root, views, inputs), sync: readSync(root, views),
    });
}

function member(object: JsonObject, name: string): JsonValue {
    const value = jsonMember(object, name);
    if (value === undefined) throw new Error(`Internal: member '${name}' is named and missing.`);
    return value;
}

function declared(shape: Shapes, name: string): DataShape {
    const found = shape(name);
    if (found === undefined) throw new Error(`Internal: input '${name}' was checked and is missing.`);
    return found;
}

function kindOf(view: BoardView): string {
    return view.kind === 'pivotChart' ? 'chart' : view.kind;
}

function readOutputs(root: JsonObject, views: readonly BoardView[], inputs: readonly BoardInput[]): readonly BoardOutputDeclaration[] {
    const outputs: BoardOutputDeclaration[] = [];
    const list = jsonMember(root, 'outputs');
    if (list === undefined) return Object.freeze(outputs);
    if (!isJsonObject(list)) throw new BoardRefusedError('outputs', "A Board declares its outputs, by name, in 'outputs'.");
    for (const name of jsonMemberNames(list)) {
        const path = `outputs.${name}`;
        const output = member(list, name);
        if (name === '') throw new BoardRefusedError('outputs', 'An output has a name.');
        if (!isJsonObject(output)) throw new BoardRefusedError(path, 'An output is an object.');
        members(output, outputKeys, path, 'An output');
        const fromId = jsonMember(output, 'from');
        if (typeof fromId !== 'string' || fromId === '') {
            throw new BoardRefusedError(`${path}.from`, "An output names the view whose selection it hands on, in 'from'.");
        }
        const from = views.find(v => v.id === fromId);
        if (from === undefined) throw new BoardRefusedError(`${path}.from`, `Output '${name}' is taken from view '${fromId}', which the Board does not have.`);
        if (from.kind !== 'grid') {
            throw new BoardRefusedError(`${path}.from`,
                `Output '${name}' is taken from view '${fromId}', a ${kindOf(from)}; an output is taken from a grid's selected rows.`);
        }
        const input = defined(inputs.find(one => one.name === from.grid.data), `input '${from.grid.data}'`);
        const entered = jsonMember(output, 'entered');
        if (entered !== undefined && entered !== true) throw new BoardRefusedError(`${path}.entered`, "'entered' is true, for an output of what the user filled in, or left out.");
        if (entered === true) {
            if (jsonMember(output, 'on') !== undefined) {
                throw new BoardRefusedError(`${path}.on`, `Output '${name}' hands on what the user filled in, by the input's key, and names no columns of its own.`);
            }
            if (input.entered.length === 0) {
                throw new BoardRefusedError(`${path}.entered`, `Output '${name}' hands on what the user filled in, and input '${input.name}' has no column to fill in; list them in its 'entered'.`);
            }
        }
        const on = entered === true ? Object.freeze([...input.key, ...input.entered.map(column => column.name)])
            : names(output, 'on', `${path}.on`, "An output names the columns whose values it hands on, in 'on'.");
        on.forEach((column, c) => {
            const handed = input.column(column);
            if (handed === undefined) {
                throw new BoardRefusedError(`${path}.on[${c}]`, `Output '${name}' hands on column '${column}', which input '${from.grid.data}' does not declare.`);
            }
            // A workflow looks the rows up in its own data, which has no such column (ADR-0802).
            if (handed.computed !== undefined) {
                throw new BoardRefusedError(`${path}.on[${c}]`, `Output '${name}' hands on column '${column}', which the Board computes and the workflow's data does not have.`);
            }
            if (handed.entered !== undefined && entered !== true) {
                throw new BoardRefusedError(`${path}.on[${c}]`, `Output '${name}' hands on column '${column}' of the rows selected, which the user fills in and the workflow's data does not have; `
                    + 'an output with "entered": true hands on every row filled in.');
            }
        });
        // Raised only by a confirm the Board declares, never by a selection on the way (Q6).
        const confirm = jsonMember(output, 'confirm');
        if (typeof confirm !== 'string' || confirm === '') {
            throw new BoardRefusedError(`${path}.confirm`, `Output '${name}' is raised by a confirm action, whose label is its 'confirm'.`);
        }
        outputs.push(Object.freeze({ name, from: fromId, on, entered: entered === true, confirm }));
    }
    return Object.freeze(outputs);
}

const opensAt = (shows: ChartPeriod | undefined): string => (shows === undefined ? 'the whole' : `"${shows}"`);

// The charts read together (ADR-0932), each held to the first of its list.
function readSync(root: JsonObject, views: readonly BoardView[]): readonly (readonly string[])[] {
    const list = jsonMember(root, 'sync');
    if (list === undefined) return Object.freeze([]);
    if (!isJsonArray(list)) throw new BoardRefusedError('sync', "A Board lists the charts read together in 'sync', a list of views for each that belong together.");
    const placed = new Set<string>();
    return Object.freeze(list.map((together, s) => {
        const path = `sync[${s}]`;
        const few = 'Charts are read together two or more at a time: a list names at least two views.';
        const ids = namesIn(together, path, few);
        if (ids.length < 2) throw new BoardRefusedError(path, few);
        let first: { readonly id: string; readonly axis: AxisValues; readonly shows: ChartPeriod | undefined } | undefined;
        ids.forEach((id, i) => {
            const at = `${path}[${i}]`;
            const view = views.find(v => v.id === id);
            if (view === undefined) throw new BoardRefusedError(at, `The list names view '${id}', which the Board does not have.`);
            if (view.kind === 'pivotChart') throw new BoardRefusedError(at, `The list names view '${id}', the chart of a pivot, which is read with no other chart.`);
            if (view.kind !== 'chart') throw new BoardRefusedError(at, `The list names view '${id}', a ${kindOf(view)}; charts are read together, and no other view.`);
            if (view.isSurface) throw new BoardRefusedError(at, `The list names view '${id}', a 3D surface, which is read with no other chart.`);
            if (view.axis === undefined) throw new BoardRefusedError(at, `The list names view '${id}', whose chart is read along no axis.`);
            if (placed.has(id)) throw new BoardRefusedError(at, `View '${id}' stands in another list already; a chart is read with those of one list.`);
            placed.add(id);
            first ??= { id, axis: view.axis, shows: view.shows };
            if (view.axis !== first.axis) {
                throw new BoardRefusedError(at, `View '${id}' is along ${view.axis} and view '${first.id}' along ${first.axis}; charts read together have axes that hold the same.`);
            }
            if (view.shows !== first.shows) {
                throw new BoardRefusedError(at, `View '${id}' opens at ${opensAt(view.shows)} and view '${first.id}' at ${opensAt(first.shows)}; charts read together show one range, so each says the same 'axis.shows'.`);
            }
        });
        return ids;
    }));
}

function readLinks(root: JsonObject, views: readonly BoardView[], shape: Shapes): readonly BoardLink[] {
    const links: BoardLink[] = [];
    const list = jsonMember(root, 'links');
    if (list === undefined) return Object.freeze(links);
    if (!isJsonArray(list)) throw new BoardRefusedError('links', "A Board lists its links in 'links'.");
    list.forEach((link, l) => {
        const path = `links[${l}]`;
        if (!isJsonObject(link)) throw new BoardRefusedError(path, 'A link is an object.');
        members(link, linkKeys, path, 'A link');
        const fromId = jsonMember(link, 'from');
        if (typeof fromId !== 'string' || fromId === '') throw new BoardRefusedError(`${path}.from`, "A link names the view whose selection narrows in 'from'.");
        const from = views.find(v => v.id === fromId);
        if (from === undefined) throw new BoardRefusedError(`${path}.from`, `The link starts at view '${fromId}', which the Board does not have.`);
        if (from.kind === 'pivotChart') {
            throw new BoardRefusedError(`${path}.from`, `The link starts at view '${fromId}', the chart of a pivot; start it at the pivot, whose selected cells narrow.`);
        }
        if (from.kind !== 'grid' && from.kind !== 'pivot' && from.kind !== 'chart') {
            throw new BoardRefusedError(`${path}.from`,
                `The link starts at view '${fromId}', a ${kindOf(from)}; a link starts at a grid, whose selected rows narrow, a pivot, whose selected cells do, or a chart, whose selected points do.`);
        }
        if (from.kind === 'chart' && from.isSurface) {
            throw new BoardRefusedError(`${path}.from`, `The link starts at view '${fromId}', a 3D surface, whose points are not selected; a link may narrow it, and starts at another view.`);
        }
        // A point of any of a chart's series may be selected, so each one's input says every column compared (ADR-0936).
        const [fromData, ...alsoFrom] = selectedIn(from);

        const by = linkBy(jsonMember(link, 'by'), `${path}.by`);
        if (by === 'filters' && from.kind !== 'pivot') {
            throw new BoardRefusedError(`${path}.by`, `The link narrows by the filters of view '${fromId}', a ${kindOf(from)}; only a pivot's filters narrow other views.`);
        }

        const to = names(link, 'to', `${path}.to`, "A link names the views it narrows, in 'to'.");
        to.forEach((target, t) => {
            if (target === fromId) throw new BoardRefusedError(`${path}.to[${t}]`, `The link narrows its own view '${fromId}'; a view's selection narrows other views.`);
            const narrowed = views.find(v => v.id === target);
            if (narrowed === undefined) throw new BoardRefusedError(`${path}.to[${t}]`, `The link narrows view '${target}', which the Board does not have.`);
            if (narrowed.kind === 'pivotChart') {
                throw new BoardRefusedError(`${path}.to[${t}]`, `The link narrows view '${target}', the chart of pivot '${narrowed.chart.pivot}', which follows it: `
                    + `${narrowed.chart.pivot === fromId ? "a pivot's own selection does not narrow it" : `name '${narrowed.chart.pivot}' instead`}.`);
            }
        });

        const on = names(link, 'on', `${path}.on`, "A link names the columns it compares, in 'on'.");
        const fromShape = declared(shape, fromData);
        on.forEach((column, c) => {
            const kind = shapeColumn(fromShape, column);
            if (kind === undefined) {
                throw new BoardRefusedError(`${path}.on[${c}]`, `The link compares column '${column}', which input '${fromData}' of view '${fromId}' does not declare.`);
            }
            // A pivot's cell names the Items of its rows and columns, never of a value or a filter: a link on one
            // would narrow by nothing the cell says (ADR-0340, Q5). A link by filters reads whole rows, so any column does.
            if (from.kind === 'pivot' && by === 'selection' && ![...from.layout.rows, ...from.layout.columns].some(f => sourceField(from.layout, f.field) === column)) {
                throw new BoardRefusedError(`${path}.on[${c}]`, `The link compares field '${column}', which pivot '${fromId}' does not place in its rows or columns; `
                    + "a pivot's cell names the items of its rows and columns.");
            }
            for (const target of [fromId, ...to]) {
                const view = views.find(v => v.id === target);
                if (view === undefined) throw new Error(`Internal: view '${target}' was checked and is missing.`);
                for (const data of target === fromId ? alsoFrom : view.data) {
                    const other = shapeColumn(declared(shape, data), column);
                    if (other === undefined) {
                        throw new BoardRefusedError(`${path}.on[${c}]`, `The link compares column '${column}', which input '${data}' of view '${target}' does not declare.`);
                    }
                    if (other.kind !== kind.kind) {
                        throw new BoardRefusedError(`${path}.on[${c}]`, `The link compares column '${column}', a ${kind.kind} in input `
                            + `'${fromData}' and a ${other.kind} in input '${data}'; a value is compared only with one of its kind.`);
                    }
                }
            }
        });
        links.push(Object.freeze({ from: fromId, to, on, by }));

        // Links run one way: a view narrowed, directly or along other links, by the view it would narrow would
        // drop its own selection each time it narrowed, and never settle.
        for (const target of to) {
            if (reaches(links, target, fromId)) {
                throw new BoardRefusedError(`${path}.to`, `The link narrows view '${target}', which already narrows view '${fromId}'; links run one way.`);
            }
        }
    });
    return Object.freeze(links);
}

function linkBy(value: JsonValue | undefined, path: string): BoardLinkBy {
    if (value === undefined || value === 'selection') return 'selection';
    if (value === 'filters') return 'filters';
    throw new BoardRefusedError(path, "A link narrows by 'selection', the view's own unless it says otherwise, or by 'filters', a pivot's.");
}

// The inputs the rows selected in a view are of: its one, or those of a chart's series.
function selectedIn(view: BoardGridView | BoardPivotView | BoardChartView): readonly [string, ...string[]] {
    switch (view.kind) {
        case 'grid': return [view.grid.data];
        case 'pivot': return [view.input];
        case 'chart': {
            const [first, ...others] = new Set(view.series.map(s => s.data));
            if (first === undefined) throw new Error(`Internal: chart '${view.id}' was read with no series.`);
            return [first, ...others];
        }
        default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
    }
}

function reaches(links: readonly BoardLink[], from: string, to: string): boolean {
    const seen = new Set<string>();
    const next = [from];
    for (let at = next.pop(); at !== undefined; at = next.pop()) {
        if (at === to) return true;
        if (seen.has(at)) continue;
        seen.add(at);
        for (const link of links) {
            if (link.from === at) next.push(...link.to);
        }
    }
    return false;
}

function names(owner: JsonObject, name: string, path: string, missing: string): readonly string[] {
    return namesIn(jsonMember(owner, name), path, missing);
}

function namesIn(list: JsonValue | undefined, path: string, missing: string): readonly string[] {
    if (!isJsonArray(list) || list.length === 0) throw new BoardRefusedError(path, missing);
    const read: string[] = [];
    list.forEach((item, i) => {
        if (typeof item !== 'string' || item === '') throw new BoardRefusedError(`${path}[${i}]`, 'A name is text.');
        if (read.includes(item)) throw new BoardRefusedError(`${path}[${i}]`, `'${item}' is named twice.`);
        read.push(item);
    });
    return Object.freeze(read);
}

function readView(view: JsonValue, path: string, shape: Shapes): BoardView {
    if (!isJsonObject(view)) throw new BoardRefusedError(path, 'A view is an object.');
    members(view, viewKeys, path, 'A view');
    const id = jsonMember(view, 'id');
    if (typeof id !== 'string' || id === '') throw new BoardRefusedError(`${path}.id`, 'A view has an id, by which the layout places it.');
    const title = optionalText(view, 'title', `${path}.title`, `View '${id}''s title`);
    const written = kinds.filter(k => jsonMember(view, k) !== undefined);
    const [kind] = written;
    if (written.length !== 1 || kind === undefined) {
        throw new BoardRefusedError(path, `View '${id}' is one of grid, pivot, chart, figure and sheet${written.length === 0 ? '' : `, not ${written.join(' and ')}`}.`);
    }
    const at = `${path}.${kind}`;
    const spec = member(view, kind);
    switch (kind) {
        case 'grid': {
            const grid = readGridViewSpec(withoutTrends(withoutHighlight(whereAsFilter(spec, shape, at))), shape, at);
            const input = declared(shape, grid.data);
            const highlight = readHighlight(spec, grid, input, at);
            return Object.freeze({ kind, id, title, grid, highlight, trends: readTrends(spec, grid, highlight, input, at), data: Object.freeze([grid.data]) });
        }
        case 'pivot': return readPivot(id, title, spec, at, shape);
        case 'chart': {
            // Its input is its pivot's, which may stand after it: filled in once every view is read.
            if (namesPivot(spec)) return Object.freeze({ kind: 'pivotChart', id, title, chart: readPivotChartSpec(spec, at), data: Object.freeze([]) });
            return Object.freeze({ kind, id, title, spec: jsonRawText(spec), ...readChartView(spec, at, shape) });
        }
        case 'figure': {
            const figure = readFigureSpec(spec, at, shape);
            return Object.freeze({ kind, id, title, figure, data: Object.freeze([...figureInputs(figure)]) });
        }
        case 'sheet': {
            const sheet = readSheetViewSpec(spec, shape, at);
            return Object.freeze({ kind, id, title, spec: jsonRawText(spec), sheet, data: sheet.data });
        }
        default: throw new Error(`Internal: ${String(kind satisfies never)} is not a kind.`);
    }
}

function readPivot(id: string, title: string, spec: JsonValue, path: string, shape: Shapes): BoardPivotView {
    if (!isJsonObject(spec)) throw new BoardRefusedError(path, "A pivot's spec is an object.");
    members(spec, pivotKeys, path, "A pivot's spec");
    const data = jsonMember(spec, 'data');
    if (typeof data !== 'string' || data === '') throw new BoardRefusedError(`${path}.data`, "A view names the input it reads in 'data'.");
    const input = shape(data);
    if (input === undefined) throw new BoardRefusedError(`${path}.data`, `The view reads input '${data}', which the Board does not declare.`);
    const layoutValue = jsonMember(spec, 'layout');
    if (!isJsonObject(layoutValue)) throw new BoardRefusedError(`${path}.layout`, "A pivot holds its Pivot Layout in 'layout'.");
    let layout: PivotLayout;
    try {
        layout = readPivotLayoutJson(jsonRawText(layoutValue));
    } catch (error) {
        if (!(error instanceof PivotFormatError || error instanceof PivotVersionError || error instanceof TypeError || error instanceof RangeError)) throw error;
        throw new BoardRefusedError(`${path}.layout`, `The pivot's layout cannot be read: ${error.message}`, { cause: error });
    }
    for (const group of layout.groups === undefined ? [] : layout.groups) {
        const column = shapeColumn(input, group.field);
        if (column === undefined) throw new BoardRefusedError(`${path}.layout`, `The pivot groups field '${group.field}', which input '${data}' does not declare.`);
        const taken = group.kind === 'range' ? column.kind === 'decimal' || column.kind === 'double' || column.kind === 'integer' : column.kind === 'date';
        if (!taken) {
            throw new BoardRefusedError(`${path}.layout`, `The pivot groups field '${group.field}' ${group.kind === 'range' ? 'in ranges of numbers' : 'by a unit of dates'}, `
                + `which input '${data}' declares ${column.kind}.`);
        }
        if (group.name !== group.field && shapeColumn(input, group.name) !== undefined) {
            throw new BoardRefusedError(`${path}.layout`, `The pivot groups field '${group.field}' as '${group.name}', which is a column of input '${data}'; a group takes the name of its own field, or one no column has.`);
        }
    }
    const calculated = calculatedReadsOf(layout, input, data, `${path}.layout`);
    const placed = [...layout.filters, ...layout.rows, ...layout.columns].map(f => sourceField(layout, f.field)).concat(layout.values.map(f => f.field).filter(name => !calculated.has(name)));
    for (const field of placed) {
        if (shapeColumn(input, field) === undefined) {
            throw new BoardRefusedError(`${path}.layout`, `The pivot places field '${field}', which input '${data}' does not declare.`);
        }
    }
    checkLayout(layout, input, `${path}.layout`);
    // Written by whoever wrote the Board: a user who drops a ratio on Values sees `Sum of margin`, said for what it is (ADR-0802).
    const reads = layout.values.flatMap(({ field, aggregation, customAggregation }, i) => {
        const sums = calculated.get(field);
        if (sums !== undefined) return sums.map(read => ({ field: read, aggregation: 'sum' as const }));
        if (customAggregation === undefined) return [{ field, aggregation }];
        return pivotExpressionReads(customAggregation.expression, field).map(read => {
            if (shapeColumn(input, read.field) !== undefined) return read;
            throw new BoardRefusedError(`${path}.layout.values[${String(i)}].customAggregation`, `The custom aggregation '${customAggregation.name}' reads '${read.field}', which input '${data}' does not declare.`);
        });
    });
    for (const { field, aggregation } of reads) {
        const computed = shapeColumn(input, field)?.computed;
        if (aggregation === 'sum' && computed?.isRatio === true) {
            throw new BoardRefusedError(`${path}.layout`, `The pivot sums '${field}', which divides by ${quoted(computed.dividesBy)}, and a sum of ratios is no figure; `
                + 'a grid grouped by the same columns shows it with "ratioOfSums".');
        }
    }
    for (const { showValuesAs, baseField } of layout.values) {
        if (pivotTakesBaseField(showValuesAs) && baseField !== undefined && shapeColumn(input, sourceField(layout, baseField)) === undefined) {
            throw new BoardRefusedError(`${path}.layout`, `The pivot is calculated in the Base Field '${baseField}', which input '${data}' does not declare.`);
        }
    }
    return Object.freeze({ kind: 'pivot', id, title, input: data, layout, data: Object.freeze([data]) });
}

// The calculated fields of a pivot's layout, each with the columns it sums (ADR-0914): what the engine would throw for once it
// computes is refused here by its path.
function calculatedReadsOf(layout: PivotLayout, input: DataShape, data: string, path: string): ReadonlyMap<string, readonly string[]> {
    const { calculatedFields } = layout;
    if (calculatedFields === undefined) return new Map();
    const columns = new Set(input.columns.map(({ name }) => pivotFoldedText(name)));
    const groups = new Set(layout.groups?.map(({ name }) => pivotFoldedText(name)));
    const reads = new Map(calculatedFields.map(({ name }, i) => {
        const at = `${path}.calculatedFields[${String(i)}]`;
        const folded = pivotFoldedText(name);
        if (columns.has(folded)) throw new BoardRefusedError(at, `The calculated field '${name}' has the name of a column of input '${data}'; name it otherwise.`);
        if (groups.has(folded)) throw new BoardRefusedError(at, `The calculated field '${name}' has the name of a group; name it otherwise.`);
        const uncomputable = pivotCalculatedFieldUncomputable(calculatedFields, name);
        if (uncomputable !== undefined) throw new BoardRefusedError(at, uncomputable);
        const fields = pivotCalculatedFieldReads(calculatedFields, name);
        const unknown = fields.find(field => shapeColumn(input, field) === undefined);
        if (unknown !== undefined) throw new BoardRefusedError(at, `The calculated field '${name}' reads '${unknown}', which input '${data}' does not declare.`);
        return [name, fields] as const;
    }));
    for (const area of ['filters', 'rows', 'columns'] as const) {
        layout[area].forEach(({ field }, i) => {
            if (reads.has(field)) throw new BoardRefusedError(`${path}.${area}[${String(i)}]`, `The pivot places the calculated field '${field}' in ${area}; one stands in values only.`);
        });
    }
    layout.values.forEach(({ field, aggregation, customAggregation }, i) => {
        if (reads.has(field) && (aggregation !== 'sum' || customAggregation !== undefined)) {
            throw new BoardRefusedError(`${path}.values[${String(i)}]`, `The calculated field '${field}' is summarised by ${customAggregation === undefined ? aggregationTitle(aggregation) : customAggregation.name}; a calculated field takes sum alone.`);
        }
    });
    return reads;
}

// What a Pivot Layout's own reader leaves to the engine, which throws for it once it computes (ADR-0060, ADR-0061, ADR-0641):
// here each is refused by its path, for the model that wrote it to correct.
function checkLayout(layout: PivotLayout, input: DataShape, path: string): void {
    const held = layout.values.length === 0 ? 'no values' : count(layout.values.length, 'value');
    const placed = new Map<string, string>();
    for (const area of ['filters', 'rows', 'columns'] as const) {
        layout[area].forEach(({ field, sort, labelFilter, valueFilter, dateFilter, slicer }, i) => {
            const at = `${path}.${area}[${String(i)}]`;
            const other = placed.get(field);
            if (other !== undefined) throw new BoardRefusedError(at, `The pivot places '${field}' in ${other === area ? `${area} twice` : `both ${other} and ${area}`}; a field stands in one place.`);
            placed.set(field, area);
            if (sort.byValue !== undefined && sort.byValue >= layout.values.length) {
                throw new BoardRefusedError(`${at}.sort.byValue`, `Field '${field}' is sorted by value ${String(sort.byValue)}, counted from 0, and the pivot has ${held}.`);
            }
            if (area === 'filters' && (labelFilter !== undefined || valueFilter !== undefined)) {
                throw new BoardRefusedError(`${at}.${labelFilter === undefined ? 'valueFilter' : 'labelFilter'}`, `Field '${field}' stands in filters, which narrow by hiddenItems or a dateFilter; a row or a column field carries a label or a value filter.`);
            }
            if (valueFilter !== undefined && valueFilter.value >= layout.values.length) {
                throw new BoardRefusedError(`${at}.valueFilter.value`, `Field '${field}' is filtered by value ${String(valueFilter.value)}, counted from 0, and the pivot has ${held}.`);
            }
            const dates = shapeColumn(input, field)?.kind === 'date' && layout.groups?.some(group => group.name === field) !== true;
            if (dateFilter !== undefined && !dates) {
                throw new BoardRefusedError(`${at}.dateFilter`, `Field '${field}' carries a dateFilter, which only a column of dates carries, and not in groups.`);
            }
            if (isPivotTimeline(slicer) && !dates) {
                throw new BoardRefusedError(`${at}.slicer`, `Field '${field}' has a timeline of ${slicer}, which only a column of dates has, and not in groups; "slicer": "buttons" is a button for each item.`);
            }
        });
    }
    const columns = new Set(input.columns.map(({ name }) => pivotFoldedText(name)));
    const calculated = new Set(layout.calculatedFields?.map(({ name }) => pivotFoldedText(name)));
    const captions = new Set<string>();
    layout.values.forEach(({ field, caption }, i) => {
        if (caption === undefined) return;
        const at = `${path}.values[${String(i)}].caption`;
        const folded = pivotFoldedText(caption);
        if (caption === '') throw new BoardRefusedError(at, `The value of '${field}' has an empty caption; leave it out for Excel's own, such as Sum of ${field}.`);
        if (columns.has(folded)) throw new BoardRefusedError(at, `The value of '${field}' is captioned '${caption}', which is a column's name; caption it otherwise, such as Total ${caption}.`);
        if (calculated.has(folded)) throw new BoardRefusedError(at, `The value of '${field}' is captioned '${caption}', which is a calculated field's name; caption it otherwise, such as Total ${caption}.`);
        if (captions.has(folded)) throw new BoardRefusedError(at, `Two values are captioned '${caption}'.`);
        captions.add(folded);
    });
}

/** The input's column a name a pivot's layout places is read from: a Field Group's is the field it groups (ADR-0783). */
export function sourceField(layout: PivotLayout, name: string): string {
    const group = layout.groups?.find(each => each.name === name);
    return group === undefined ? name : group.field;
}

function readLayout(root: JsonObject, views: readonly BoardView[]): readonly BoardRow[] {
    const layout = jsonMember(root, 'layout');
    if (!isJsonArray(layout) || layout.length === 0) throw new BoardRefusedError('layout', "A Board lays its views out in rows, in 'layout'.");
    const placed = new Set<string>();
    const rows = layout.map((row, r): BoardRow => {
        const path = `layout[${r}]`;
        if (!isJsonObject(row)) throw new BoardRefusedError(path, 'A row of the layout is an object.');
        members(row, rowKeys, path, 'A row of the layout');
        const ids = jsonMember(row, 'views');
        if (!isJsonArray(ids) || ids.length === 0) throw new BoardRefusedError(`${path}.views`, "A row lists its views, left to right, in 'views'.");
        const placedHere = ids.map((id, k) => {
            const at = `${path}.views[${k}]`;
            if (typeof id !== 'string') throw new BoardRefusedError(at, 'A row names a view by its id.');
            if (!views.some(v => v.id === id)) throw new BoardRefusedError(at, `The layout places view '${id}', which the Board does not have.`);
            if (placed.has(id)) throw new BoardRefusedError(at, `The layout places view '${id}' twice; a view stands in one place.`);
            placed.add(id);
            return id;
        });
        let widths = placedHere.map(() => 1);
        const widthsValue = jsonMember(row, 'widths');
        if (widthsValue !== undefined) {
            if (!isJsonArray(widthsValue) || widthsValue.length !== placedHere.length) {
                throw new BoardRefusedError(`${path}.widths`, `A row gives one width per view; this row has ${placedHere.length}.`);
            }
            widths = widthsValue.map((width, w) => {
                const share = width instanceof JsonNumber ? width.int32 : undefined;
                if (share === undefined || share < 1 || share > 12) {
                    throw new BoardRefusedError(`${path}.widths[${w}]`, "A width is a whole number from 1 to 12, the view's share of the row.");
                }
                return share;
            });
        }
        let height = boardDefaultRowHeight;
        const heightValue = jsonMember(row, 'height');
        if (heightValue !== undefined) {
            const written = heightValue instanceof JsonNumber ? heightValue.double : Number.NaN;
            if (!Number.isFinite(written) || written < 80 || written > 4000) {
                throw new BoardRefusedError(`${path}.height`, "A row's height is a number of CSS pixels from 80 to 4000.");
            }
            height = written;
        }
        return Object.freeze({
            cells: Object.freeze(placedHere.map((view, i) => Object.freeze({ view, width: elementAt(widths, i) }))),
            height,
        });
    });
    for (const view of views) {
        if (!placed.has(view.id)) throw new BoardRefusedError('layout', `The layout leaves out view '${view.id}'; every view stands in it once.`);
    }
    return Object.freeze(rows);
}
