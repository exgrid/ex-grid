// A Board with every input bound to its data (ADR-0341): C#'s BoundBoard, over Snapshots held in memory and over
// sources held where the data lives (ADR-0343 to ADR-0345). Each view is made what it draws, a link's selection
// narrows the views it reaches (ADR-0340, Q5), and an output is raised only by the user's confirm (Q6).

import {
    chartSourceOver, ChartSpecRefusedError, readChartSpec, readChartSpecThrough, type AxisScale, type ChartRange, type ChartSource, type ChartSourceReading,
    type ChartPointRows, type ChartSpecReading, type SelectedPoint, type Sketch,
} from '@ex-grid/chart';
import {
    engineFilterOf, FetchingGridSource, foldCase, GridViewState, GridViewStateJsonError, InMemoryGridSource, sameGridFilter, type ColumnViewState, type GridColumn, type GridFilter,
    type GridSelection, type GridSource, type TemporalLike,
} from '@ex-grid/core';
import {
    BoardRefusedError, shapeColumn, type BoardInput, type ComputedSnapshot, type DataShape, type DataShapeColumn, type EnteredColumn, type Snapshot, type SnapshotKind,
} from '@ex-grid/data';
import { localToday, SnapshotPivotSource, writePivotLayoutJson, type PivotLayout, type PivotSource } from '@ex-grid/pivot-engine';
import { sketchesChanged, sketchesOver, writtenSketches, type SketchesChange } from './chart-sketches';
import { BoardChartChange, BoardDiff, BoardGridChange, BoardGridGroups, BoardPivotChange, kindsOf, periodAlone, placed, rangeSaid, rangeShown, type BoardSheetChange } from './board-diff';
import { BoardOutput, valueJson } from './board-output';
import { filters, valuesUnder, type BoardCellsQuery, type BoardSource, type PivotCellItems } from './board-source';
import {
    declaredInput, type BoardChartView, type BoardFigureView, type BoardGridView, type BoardLink, type BoardOutputDeclaration, type BoardPivotChartView, type BoardPivotView, type BoardReading,
} from './board-spec';
import { BoundSheetView } from './bound-sheet';
import { EnteredInput, type BoardEntry } from './entered-input';
import { enteredCells, entryText, fillable, notAChoice, readEntered, type EnteredCell, type TypedReading } from './entered-text';
import { divided, figureOver, figureShown, trendMeasured, trendOf, trendOver, type FigureAnswer, type FigureAnswers, type FigureShown, type TrendMeasured } from './figure';
import { askSource, measureServed, sameQuestion, trendServed, type AskServed, type ServedAnswer, type ServedQuestion } from './figure-served';
import type { FigureMeasure, FigurePart, FigureTrend } from './figure-spec';
import { checkUnpainted } from './grid-highlight';
import { checkTrendPlaces } from './grid-trend';
import { checkUngathered } from './grid-view-spec';
import { LinkCondition, narrowedPositions, narrowedSnapshot, valueAt, type BoardValue } from './link-condition';
import {
    checkedColumns, checkShapedPage, checkShownDigits, checkSortsShown, engineFilterAt, fetchedColumns, gatheringOf, resized, rowsOptions, shapedRows, totalled,
    type ShapedDetailRow, type ShapedGathering, type ShapedRow,
} from './shaped-grid';
import { boardValueOf, declaredChartData, gridValueOf, valueOfChart } from './snapshot-values';
import { defined, elementAt, messageOf } from './must';
import { taggedFilter } from './tagged-filter';
import { and, quoted } from './words';

/** What a grid's selection is read by: its rectangles, in the rows the grid shows; a {@link @ex-grid/core#GridSelection} is one. */
export type SelectedRows = Pick<GridSelection, 'ranges'>;

// The grand total's cell, which stands for every row a pivot shows.
const everyRow: readonly PivotCellItems[] = Object.freeze([Object.freeze({ row: Object.freeze([]), column: Object.freeze([]) })]);

/** How a Board is bound. */
export interface BindBoardOptions {
    /** The locale a grid's text is written in, a BCP 47 tag or `invariant`, the default (ADR-0370 section 10). */
    readonly locale?: string;
    /** What the user changed last time, laid over the Board (ADR-0340, Q7): what still fits applies, and what does not
     * is dropped and named in {@link BoundBoard.dropped}. */
    readonly diff?: BoardDiff;
    /** The Board `diff` was made on, when it is not the Board bound (ADR-0722): each part the Board bound sets
     * differently from this one drops the user's change to it ({@link BoardDiff.since}), named in
     * {@link BoundBoard.dropped}. Left out, the Diff is laid as made on the Board bound. */
    readonly drawn?: BoardReading;
}

/** How a Board over sources held where the data lives is bound. */
export interface BindBoardThroughOptions extends BindBoardOptions {
    /** Aborts the questions to the sources: their shapes, and a chart's first points. */
    readonly signal?: AbortSignal;
}

/** A view of a bound Board. */
export type BoundView = BoundGridView | BoundPivotView | BoundChartView | BoundPivotChartView | BoundFigureView | BoundSheetView;

/**
 * How many pixels a chart over a server input asks its source for (ADR-0344): the device pixels of a plot 1,024 CSS
 * pixels wide, at the two device pixels a CSS pixel ExChart counts in. A wider plot thins on top in the browser, which
 * keeps every extreme the source kept. The counterpart of C#'s `BoundBoard.ChartPixels`.
 */
export const boardChartPixels = 2048;

/**
 * Binds each of `board`'s inputs to the Snapshot `data` holds under its name, computes the columns it computes, once
 * and over every row (ADR-0802), and makes each view. Nothing is
 * drawn unless every input binds and every view can be made: an input with no data, a Snapshot whose shape is not
 * the declaration, or that already holds a column the input computes, an answer wider than a decimal, a chart its spec
 * cannot draw from the data and a sheet in a locale ExSheet holds no culture for are refused, with a {@link @ex-grid/data#BoardRefusedError}
 * naming the input or the path. Data for a name the Board does not declare is not read.
 */
export function bindBoard(board: BoardReading, data: Readonly<Record<string, Snapshot>>, options: BindBoardOptions = {}): BoundBoard {
    const laid = laidOver(board, options);
    const made = make(board, bindData(board, data, new Map(), laid), new Map(), options, laid);
    if (made.thinned.length > 0) throw new Error('Internal: a Board over no source reads a chart through one.');
    return made.board;
}

/**
 * Binds each of `board`'s inputs to the Snapshot `data` holds under its name, or to the source held where the data
 * lives that `sources` holds (ADR-0343), and makes each view. Each source is asked its shape, and checked against the
 * input's declaration, before any view is made or any row is fetched (ADR-0341); nothing is drawn unless every input
 * binds and every view can be made. Over a source, a grid's rows are fetched a page at a time, each fetch handed the
 * narrowing the Board's links put on it; a pivot's source is made by the source's {@link BoardSource.pivot}, given
 * that narrowing; a chart is read through its {@link BoardSource.thin} (ADR-0344), from its first answers before the
 * Board is handed back; and a link from a pivot asks its {@link BoardSource.under} (ADR-0345). An input named in both
 * `data` and `sources`, one that computes columns held where the data lives (ADR-0802), whose source answers them itself,
 * and a pivot, a chart or such a link over a source that does not answer what it asks, is
 * refused with a {@link @ex-grid/data#BoardRefusedError} naming the path. The counterpart of C#'s `BoundBoard.BindAsync`.
 */
export async function bindBoardThrough(board: BoardReading, data: Readonly<Record<string, Snapshot>>, sources: Readonly<Record<string, BoardSource>>,
    options: BindBoardThroughOptions = {}): Promise<BoundBoard> {
    const held = new Map<string, BoardSource>();
    for (const input of board.inputs) {
        const source = Object.hasOwn(sources, input.name) ? sources[input.name] : undefined;
        if (source === undefined) continue;
        if (Object.hasOwn(data, input.name)) {
            throw new BoardRefusedError(`inputs.${input.name}`, `Input '${input.name}' is bound both to a Snapshot and to a source held on a server.`);
        }
        // Its sort, its filter and its pivots run there, over the source's own columns: one computed here would be shown and
        // could not be sorted by (ADR-0802).
        if (input.computed.length > 0) {
            throw new BoardRefusedError(input.name, `Input '${input.name}' is held on a server, which computes no column for a Board; `
                + `have the source answer ${quoted(input.computed.map(column => column.name))}, and declare ${input.computed.length === 1 ? 'it' : 'them'} in columns.`);
        }
        if (input.entered.length > 0) {
            throw new BoardRefusedError(input.name, `Input '${input.name}' is held on a server, whose rows hold no column the user fills in; bind it to a Snapshot.`);
        }
        held.set(input.name, source);
    }
    // Every source is asked at once, and the first refusal in the Board's order is the one said, whichever answers
    // first (spine rule 6).
    const shapes = await Promise.allSettled([...held].map(async ([name, source]) => {
        try {
            await declaredInput(board, name).checkSource(source, options.signal);
        } catch (error) {
            if (!(error instanceof BoardRefusedError)) throw error;
            throw new BoardRefusedError(`inputs.${name}`, error.message, { cause: error });
        }
    }));
    firstFailure(shapes);
    // A binding dropped while its sources answered asks them nothing more: no grid fetches, no chart thins.
    options.signal?.throwIfAborted();
    const laid = laidOver(board, options);
    const made = make(board, bindData(board, data, held, laid), held, options, laid);
    try {
        // The views a pivot's filters narrow from the start (ADR-0884) are narrowed before the Board is handed back.
        await made.board.settled();
        options.signal?.throwIfAborted();
        // A figure over a server input is asked with the charts, and waited for, so that it is drawn, and said to an AI,
        // with its number; a source that fails one says so in its place, as a pivot's does (ADR-0760, section 10).
        const figures = Promise.all(made.figures.map(figure => made.board.askFigure(figure.view.id, options.signal)));
        // A chart over a server input is read from its sources' first answers before the Board is handed back, and a
        // spec they cannot draw is refused by path, as one over a Snapshot is. The charts are asked together.
        const readings = await Promise.allSettled(made.thinned.map(async ({ chart, at }) => {
            const path = `views[${at}].chart`;
            try {
                return await made.board.readThrough(chart, made.board.narrowingOf(chart.view.id), options.signal);
            } catch (error) {
                if (!(error instanceof ChartSpecRefusedError)) throw error;
                throw new BoardRefusedError(error.path === '' ? path : `${path}.${error.path}`, error.message, { cause: error });
            }
        }));
        firstFailure(readings).forEach((reading, i) => { elementAt(made.thinned, i).chart.read(reading); });
        await figures;
        options.signal?.throwIfAborted();
        made.board.begin();
    } catch (error) {
        // A Board that is not handed back lets go of the sources its grids already asked, and the failure goes on.
        made.board.dispose();
        throw error;
    }
    return made.board;
}

// The values of questions asked together, or the first failure in the order they were asked.
function firstFailure<T>(settled: readonly PromiseSettledResult<T>[]): T[] {
    return settled.map(result => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
    });
}

// The Diff as it is laid over `board`, and what of it no longer fits, to which what the data no longer holds is added.
interface Laid {
    readonly diff: BoardDiff;
    readonly dropped: string[];
}

function laidOver(board: BoardReading, { diff = BoardDiff.empty, drawn }: BindBoardOptions): Laid {
    const since = drawn === undefined || drawn === board ? undefined : diff.since(drawn, board);
    const fitted = (since === undefined ? diff : since.diff).fitTo(board);
    return { diff: fitted.diff, dropped: [...(since === undefined ? [] : since.dropped), ...fitted.dropped] };
}

// What the inputs held in memory are bound to: the Snapshots the host gave, what the user filled in of those that take it
// (ADR-0806), what each that computes columns came to (ADR-0802), and the Snapshots the views read, which hold them all. The
// maps are the Board's own, written again as the user fills one in, and read by its views.
interface BoundData {
    readonly host: ReadonlyMap<string, Snapshot>;
    readonly entered: Map<string, EnteredInput>;
    readonly computed: Map<string, ComputedSnapshot>;
    readonly read: Map<string, Snapshot>;
}

function bindData(board: BoardReading, data: Readonly<Record<string, Snapshot>>, held: ReadonlyMap<string, BoardSource>, laid: Laid): BoundData {
    const host = new Map<string, Snapshot>();
    const entered = new Map<string, EnteredInput>();
    const computed = new Map<string, ComputedSnapshot>();
    const read = new Map<string, Snapshot>();
    for (const input of board.inputs) {
        if (held.has(input.name)) continue;
        const snapshot = Object.hasOwn(data, input.name) ? data[input.name] : undefined;
        if (snapshot === undefined) throw new BoardRefusedError(`inputs.${input.name}`, `Input '${input.name}' is bound to no data.`);
        host.set(input.name, input.bind(snapshot));
        const filled = input.entered.length === 0 ? undefined : EnteredInput.bind(input, snapshot, laid.diff.inputs.get(input.name), laid.dropped);
        if (filled !== undefined) entered.set(input.name, filled);
        const whole = filled === undefined ? snapshot : filled.snapshot;
        const answered = input.computed.length === 0 ? undefined : input.withComputed(whole);
        if (answered !== undefined) computed.set(input.name, answered);
        read.set(input.name, answered === undefined ? whole : answered.snapshot);
    }
    return { host, entered, computed, read };
}

// The views made, the Diff laid over them, each chart to be read through its sources, by its place in the Board, and each
// figure to be asked of one.
function make(board: BoardReading, data: BoundData, held: ReadonlyMap<string, BoardSource>, { locale = 'invariant' }: BindBoardOptions, { diff, dropped }: Laid): {
    readonly board: BoundBoard;
    readonly thinned: readonly { readonly chart: BoundChartView; readonly at: number }[];
    readonly figures: readonly BoundFigureView[];
} {
    const bound = data.read;
    const inputs = new Map(board.inputs.map(input => [input.name, input]));
    function madeView(view: BoardReading['views'][number], i: number): BoundView {
        switch (view.kind) {
            case 'grid': {
                const source = held.get(view.grid.data);
                if (source === undefined) {
                    const snapshot = heldData(bound, view.grid.data);
                    checkTrendPlaces(view.trends, view.grid, snapshot, `views[${i}].grid`);
                    return new BoundGridView(view, { snapshot, input: declaredInput(board, view.grid.data) }, locale, `views[${i}].grid`);
                }
                checkUnpainted(view.highlight, view.grid.data, `views[${i}].grid`);
                // A figure over the pages scrolled to would be a total of what the user happened to have read (ADR-0801).
                checkUngathered(view.grid, `views[${i}].grid`);
                // A page is checked for the columns the grid's links, outputs, looks and trends read too, which it may not show.
                const input = declaredInput(board, view.grid.data);
                const read = new Set([...[...board.links, ...board.outputs].filter(l => l.from === view.id).flatMap(l => l.on),
                    ...view.highlight.flatMap(entry => ('look' in entry ? entry.when.map(condition => condition.column) : [])),
                    ...view.trends.flatMap(trend => ('of' in trend ? trend.of : []))]);
                const alsoRead = input.columns.filter(column => read.has(column.name));
                return new BoundGridView(view, { source, alsoRead }, locale, `views[${i}].grid`);
            }
            case 'pivot': {
                const shape = declaredInput(board, view.input).shape;
                const source = held.get(view.input);
                if (source === undefined) return new BoundPivotView(view, shape, heldData(bound, view.input), undefined);
                if (source.pivot === undefined) {
                    throw new BoardRefusedError(`views[${i}].pivot`, `Input '${view.input}' is held on a server, and its source makes no pivot source (BoardSource.pivot).`);
                }
                return new BoundPivotView(view, shape, undefined, source.pivot([]));
            }
            case 'chart': {
                const whole = view.isSurface ? view.data.find(name => held.has(name)) : undefined;
                if (whole !== undefined) {
                    throw new BoardRefusedError(`views[${i}].chart`, `Input '${whole}' is held on a server, and a 3D surface stands on every row of its grid, which no source thins: bind it to a Snapshot.`);
                }
                const unthinned = view.data.find(name => held.has(name) && held.get(name)?.thin === undefined);
                if (unthinned !== undefined) {
                    throw new BoardRefusedError(`views[${i}].chart`, `Input '${unthinned}' is held on a server, and its source thins no chart's points (BoardSource.thin).`);
                }
                // Read through Chart Sources, the server's thinning where the data lives, once bound (ADR-0344).
                if (view.data.some(name => held.has(name))) return new BoundChartView(view, undefined);
                return view.isSurface ? surfaceOf(board, view, bound, inputs, `views[${i}].chart`)
                    : new BoundChartView(view, readChart(view, bound, inputs, `views[${i}].chart`, undefined, []));
            }
            case 'pivotChart': return new BoundPivotChartView(view);
            case 'figure': {
                const { figure } = view;
                const at = `views[${i}].figure`;
                const compares = figure.compare.map((one, c) => [one, figure.compare.length === 1 ? `${at}.compare` : `${at}.compare[${c}]`] as const);
                const { trend } = figure;
                const parts: readonly (readonly [FigureMeasure, string])[] = [[figure, at] as const, ...compares, ...(trend === undefined ? [] : [[trend, `${at}.trend`] as const])]
                    .flatMap(([part, path]) => [[part, path] as const, ...(part.per === undefined ? [] : [[part.per, `${path}.per`] as const])]);
                for (const [part, path] of parts) {
                    const source = held.get(part.data);
                    if (source === undefined) continue;
                    if (source.pivot === undefined) {
                        throw new BoardRefusedError(path, `Input '${part.data}' is held on a server, and its source makes no pivot source (BoardSource.pivot), which a figure is asked of.`);
                    }
                }
                // A source answers a text's values in no order a line could follow: the data's own is the rows', which it
                // holds, and a line in another would show a rise or a fall that never was (ADR-0762, section 4).
                const remote = trend === undefined ? undefined : [trend.data, ...(trend.per === undefined ? [] : [trend.per.data])].find(name => held.has(name));
                if (trend?.kind === 'text' && remote !== undefined) {
                    throw new BoardRefusedError(`${at}.trend.by`, `Input '${remote}' is held on a server, which answers the values of text column '${trend.by}' in no order of its own: `
                        + 'draw the line along a date or a number, or the values as a chart.');
                }
                return new BoundFigureView(view, parts.some(([part]) => held.has(part.data)), locale);
            }
            case 'sheet': {
                // A Linked Table is pushed whole (ADR-0049): there is no page of one a Formula could sum.
                const served = view.data.find(name => held.has(name));
                if (served !== undefined) {
                    throw new BoardRefusedError(`views[${i}].sheet`, `Input '${served}' is held on a server, and a sheet's Formulas read their inputs whole: bind it to a Snapshot.`);
                }
                return new BoundSheetView(view, inputs, bound, locale, `views[${i}].sheet`);
            }
            default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
        }
    }
    const views: BoundView[] = [];
    try {
        board.views.forEach((view, i) => { views.push(madeView(view, i)); });
        board.links.forEach((link, l) => {
            const from = board.views.find(view => view.id === link.from);
            if (from?.kind === 'chart') checkChartLink(from, link, `links[${l}]`, held);
            if (from?.kind !== 'pivot') return;
            const source = held.get(from.input);
            if (source !== undefined && source.under === undefined) {
                throw new BoardRefusedError(`links[${l}].from`, `Pivot '${from.id}' is over input '${from.input}', held on a server, where the rows under a cell are, `
                    + 'and its source answers no values under cells (BoardSource.under).');
            }
        });
    } catch (error) {
        // A Board refused lets go of the sources its grids already asked, and the refusal goes on.
        for (const view of views) if (view.kind === 'grid') view.fetched?.dispose();
        throw error;
    }
    for (const view of views) {
        switch (view.kind) {
            case 'grid': {
                const change = diff.grids.get(view.view.id);
                if (change !== undefined) view.layOver(change, dropped);
                break;
            }
            case 'pivot': {
                const change = diff.pivots.get(view.view.id);
                if (change !== undefined) view.changeLayout(change.layout);
                break;
            }
            case 'chart':
            case 'pivotChart': {
                const change = diff.charts.get(view.view.id);
                if (change !== undefined) view.layOver(change);
                break;
            }
            // The user changes nothing in a figure (ADR-0760, section 9).
            case 'figure': break;
            case 'sheet': {
                const change = diff.sheets.get(view.view.id);
                if (change !== undefined) view.edit(change.workbook, change.moved);
                break;
            }
            default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
        }
    }
    // Told of a layout only once what the Diff laid out is laid: a range the user chose is of that report.
    for (const view of views) {
        if (view.kind !== 'pivotChart') continue;
        const pivot = views.find(one => one.view.id === view.view.chart.pivot);
        if (pivot?.kind !== 'pivot') throw new Error(`Internal: chart '${view.view.id}' is of no pivot.`);
        view.follow(pivot);
    }
    const made = new BoundBoard(board, data.host, data.read, data.computed, held, inputs, views, dropped, locale);
    fillFrom(made, data.entered);
    // What each pivot's filters narrow, from the start (ADR-0884); over a server, asked for and still to come.
    for (const view of views) if (view.kind === 'pivot') void made.applyFiltersThrough(view.view.id);
    for (const view of views) if (view.kind === 'grid') view.begin(() => { made.tellFailed(); });
    const thinned = views.flatMap((view, at) => view.kind === 'chart' && view.thinned ? [{ chart: view, at }] : []);
    for (const { chart } of thinned) chart.asks(() => made.askChart(chart.view.id));
    const figures = views.filter(view => view.kind === 'figure');
    for (const figure of figures) if (!figure.served) made.readFigure(figure);
    // What the user had gone into is read, and narrows by its links, once the Board that holds them is made (ADR-0937).
    for (const view of views) if (view.kind === 'chart' && view.opened.length > 0) made.drawChart(view);
    return { board: made, thinned, figures: figures.filter(figure => figure.served) };
}

// A surface over every row (ADR-0965), or, where those stand on no one grid and a link narrows it, as one table holds the surfaces of many currency pairs, one that waits for a
// selection. That one would draw it is seen from the rows alike to the first: where they cannot be drawn either, the Board is refused.
function surfaceOf(board: BoardReading, view: BoardChartView, bound: ReadonlyMap<string, Snapshot>, inputs: ReadonlyMap<string, BoardInput>, path: string): BoundChartView {
    try {
        return new BoundChartView(view, readChart(view, bound, inputs, path, undefined, []));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- refused again below unless a selection mends it, and said until one does
        const links = board.links.filter(link => link.to.includes(view.id));
        const [first] = view.data;
        if (!(error instanceof BoardRefusedError) || links.length === 0 || first === undefined || heldData(bound, first).rowCount === 0) throw error;
        const held = heldData(bound, first);
        const alike = links.map(({ on }) => new LinkCondition(on, [on.map(name => valueAt(held.column(name), 0))]));
        readChart(view, bound, inputs, path, name => narrowedPositions(heldData(bound, name), alike), []);
        const from = [...new Set(links.map(link => link.from))].map(id => board.views.find(one => one.id === id));
        return new BoundChartView(view, undefined, Object.freeze({
            shown: `Select in ${and(from.map(one => `"${one === undefined || one.title === '' ? String(one?.id) : one.title}"`))} to draw this surface.`,
            reason: error.message,
        }));
    }
}

// A chart read through its sources holds the points they kept and no rows, so of a point it knows its place alone (ADR-0936).
function checkChartLink(chart: BoardChartView, link: BoardLink, path: string, held: ReadonlyMap<string, BoardSource>): void {
    const served = chart.data.find(name => held.has(name));
    if (served === undefined) return;
    link.on.forEach((column, c) => {
        const other = chart.series.find(s => s.x !== column);
        if (other !== undefined) {
            throw new BoardRefusedError(`${path}.on[${c}]`, `The link compares column '${column}', and chart '${chart.id}' is over input '${served}', held on a server, `
                + `which answers its points and not its rows: a link from it compares the column they stand at, '${String(other.x)}', and no other.`);
        }
    });
}

function heldData(bound: ReadonlyMap<string, Snapshot>, name: string): Snapshot {
    const snapshot = bound.get(name);
    if (snapshot === undefined) throw new Error(`Internal: input '${name}' is not bound.`);
    return snapshot;
}

// Hands a Board just made what the user filled in of its inputs, which nothing outside this file makes.
let fillFrom: (bound: BoundBoard, entered: Map<string, EnteredInput>) => void;

/**
 * A Board with every input bound to its data (ADR-0341), made by {@link bindBoard} or {@link bindBoardThrough}. A view
 * narrowed by a link is made again from the rows let through, or asks its source again, and every listener
 * {@link BoundBoard.subscribe}d is told once per step, and when a chart's source answers.
 */
export class BoundBoard {
    readonly #inputs: ReadonlyMap<string, BoardInput>;
    readonly #read: Map<string, Snapshot>;
    #entered = new Map<string, EnteredInput>();
    readonly #computed: Map<string, ComputedSnapshot>;
    // Each grid's Selection as it was last raised, and the order it was made against.
    readonly #selections = new Map<string, { readonly selection: SelectedRows; readonly version: number }>();
    readonly #conditions = new Map<BoardLink, LinkCondition>();
    readonly #taken = new Map<string, { readonly condition: LinkCondition; readonly from: Snapshot }>();
    readonly #listeners = new Set<() => void>();
    readonly #disposed = new AbortController();
    readonly #locale: string;
    // The questions for what a pivot's filters let through, still to be answered.
    readonly #filtering = new Set<Promise<boolean>>();
    // Whether the charts and the figures read through their sources were asked a first time: until then a narrowing asks
    // nothing of them.
    #begun = false;

    /** The Board. */
    readonly board: BoardReading;
    /** The Snapshot each input held in memory is bound to: the one the host gave, without the columns the user fills in and those
     * the Board computes, which the views read from Snapshots of their own (ADR-0802, ADR-0806). */
    readonly data: ReadonlyMap<string, Snapshot>;
    /** The source each input held where the data lives is bound to (ADR-0343). */
    readonly sources: ReadonlyMap<string, BoardSource>;
    /** The views, in the Board's order. */
    readonly views: readonly BoundView[];
    /** What of the Diff laid over at binding no longer fit the Board, one sentence per part naming its path
     * ({@link BoardDiff.fitTo}); empty when everything applied. */
    readonly dropped: readonly string[];
    /** @internal For each input that computes columns, the Snapshot its views read, and how many rows of each column are
     * Blank and why (ADR-0802). */
    get computed(): ReadonlyMap<string, ComputedSnapshot> {
        return this.#computed;
    }

    /** What the user has filled in of input `name` (ADR-0806): the positions of the rows filled in, in the data's order. Empty for
     * an input with no Entered Column. */
    enteredRows(name: string): readonly number[] {
        const entered = this.#entered.get(name);
        return entered === undefined ? [] : entered.positions;
    }

    /** @internal The Snapshot the views over input `name` read: the host's, with the Entered and the Computed Columns after its
     * own; undefined for an input held on a server. */
    readBy(name: string): Snapshot | undefined {
        return this.#read.get(name);
    }

    static {
        fillFrom = (bound, entered) => { bound.#entered = entered; };
    }

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}. */
    constructor(board: BoardReading, data: ReadonlyMap<string, Snapshot>, read: Map<string, Snapshot>, computed: Map<string, ComputedSnapshot>,
        sources: ReadonlyMap<string, BoardSource>, inputs: ReadonlyMap<string, BoardInput>, views: readonly BoundView[], dropped: readonly string[],
        locale: string) {
        this.#locale = locale;
        this.board = board;
        this.data = data;
        this.#computed = computed;
        this.#read = read;
        this.sources = sources;
        this.#inputs = inputs;
        this.views = Object.freeze([...views]);
        this.dropped = Object.freeze([...dropped]);
    }

    /** What the user has changed, as one Board Diff (ADR-0340, Q7): each view's part that differs from what the Board
     * writes. The Board itself is never rewritten. */
    get diff(): BoardDiff {
        const grids = new Map<string, BoardGridChange>();
        const pivots = new Map<string, BoardPivotChange>();
        const charts = new Map<string, BoardChartChange>();
        const sheets = new Map<string, BoardSheetChange>();
        for (const view of this.views) {
            const id = view.view.id;
            switch (view.kind) {
                case 'grid': { const change = view.change; if (change !== undefined) grids.set(id, change); break; }
                case 'pivot': { const change = view.change; if (change !== undefined) pivots.set(id, change); break; }
                case 'chart':
                case 'pivotChart': { const change = view.change; if (change !== undefined) charts.set(id, change); break; }
                case 'figure': break;
                case 'sheet': { const change = view.change; if (change !== undefined) sheets.set(id, change); break; }
                default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
            }
        }
        return new BoardDiff({ grids, pivots, charts, sheets, inputs: new Map([...this.#entered].flatMap(([name, { change }]) => (change === undefined ? [] : [[name, change] as const]))) });
    }

    /**
     * Writes what the user fills in (ADR-0806): `entries`, each a value of its Entered Column's kind for a row of input `name`, all
     * of them or none. Every view that reads one of the columns changed follows before this returns, each asked of a source once it
     * answers; a grid whose rows stay in their order keeps its Selection, and what that narrows. Answers `undefined`, or the
     * sentence that says why nothing was written: a text that is none of the column's choices, or a Computed Column with
     * no answer a decimal, or a grid, holds. An input the Board does not declare, a column the user does not fill in and a row the
     * data does not have are refused with a `RangeError`.
     */
    enter(name: string, entries: readonly BoardEntry[]): string | undefined {
        const input = this.#inputs.get(name);
        const was = this.#entered.get(name);
        if (input === undefined || was === undefined) throw new RangeError(`The Board has no input '${name}' the user fills in.`);
        if (entries.length === 0) return undefined;
        for (const { column, value } of entries) {
            const choices = input.column(column)?.entered?.choices;
            if (choices !== undefined && typeof value === 'string' && !choices.includes(value)) return notAChoice(column, value, choices);
        }
        return this.#take(input, was.with(entries), entries.map(entry => entry.column));
    }

    /** The rows of input `name` its AI Column `column` has no answer for yet (ADR-0893), by their positions, in the data's order: not one the
     * user has filled in, nor one whose columns to read are all Blank. A column no AI answers is refused with a `RangeError`. */
    unanswered(name: string, column: string): readonly number[] {
        const { entered, declared } = this.#aiColumn(name, column);
        return entered.unanswered(declared);
    }

    /**
     * Writes what an AI answered of input `name`'s AI Column `column` (ADR-0893): each a value of its kind for a row, or `null` where the
     * row does not tell, all of them or none. What the user wrote in a row stands over it. The views follow, and the refusals are, as
     * {@link BoundBoard.enter}'s.
     */
    answer(name: string, column: string, answers: readonly { readonly row: number; readonly value: BoardValue }[]): string | undefined {
        const { input, entered, declared } = this.#aiColumn(name, column);
        if (answers.length === 0) return undefined;
        for (const { row, value } of answers) {
            if (!Number.isInteger(row) || row < 0 || row >= heldData(this.data, name).rowCount) throw new RangeError(`Input '${name}' has no row ${String(row)}.`);
            if (declared.choices !== undefined && typeof value === 'string' && !declared.choices.includes(value)) return notAChoice(column, value, declared.choices);
        }
        return this.#take(input, entered.withAnswers(column, answers.map(({ row, value }) => [row, value])), [column]);
    }

    /** What an AI answered of `column` in the row at `row` of input `name`, whether the user has written over it or not (ADR-0893): `null`
     * where it said that the row does not tell, and undefined where it has not answered. */
    answered(name: string, row: number, column: string): BoardValue | undefined {
        return this.#entered.get(name)?.answer(row, column);
    }

    /** How many rows of input `name` an AI has answered in its AI Column `column` (ADR-0893). */
    answeredCount(name: string, column: string): number {
        return this.#aiColumn(name, column).entered.answeredCount(column);
    }

    #aiColumn(name: string, column: string): { readonly input: BoardInput; readonly entered: EnteredInput; readonly declared: EnteredColumn } {
        const input = this.#inputs.get(name);
        const entered = this.#entered.get(name);
        const declared = input?.column(column)?.entered;
        if (input === undefined || entered === undefined || declared?.ask === undefined) throw new RangeError(`Column '${column}' of input '${name}' is not one an AI answers.`);
        return { input, entered, declared };
    }

    // Shows `now` in place of what was filled in of `input`, or answers why it cannot be: every view that reads one of `columns` follows.
    #take(input: BoardInput, now: EnteredInput, columns: readonly string[]): string | undefined {
        const { name } = input;
        const grids = this.views.filter(view => view.kind === 'grid').filter(view => view.view.grid.data === name);
        let computed: ComputedSnapshot | undefined;
        const { snapshot } = now;
        try {
            if (input.computed.length > 0) computed = input.withComputed(snapshot);
            for (const grid of grids) grid.checkRead(computed === undefined ? snapshot : computed.snapshot);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0806: an entry a Computed Column has no answer for is refused with why, and nothing is written
            if (!(error instanceof BoardRefusedError)) throw error;
            return error.message;
        }
        const read = computed === undefined ? snapshot : computed.snapshot;
        this.#entered.set(name, now);
        this.#read.set(name, read);
        if (computed !== undefined) this.#computed.set(name, computed);
        const changed = new Set([...columns, ...input.computed.map(column => column.name)]);
        for (const grid of grids) {
            grid.refresh(read, this.narrowingOf(grid.view.id));
            const id = grid.view.id;
            const last = this.#selections.get(id);
            if (last === undefined) continue;
            // Its rows stand as they did, so the Selection is of them still, and is read again for what they now hold.
            if (last.version === grid.source.snapshot().rowSequenceVersion) this.select(id, last.selection);
            else this.select(id, { ranges: [] });
        }
        for (const view of this.views) {
            const { id } = view.view;
            switch (view.kind) {
                case 'grid': break;
                case 'pivot':
                    // One that places nothing of what changed keeps its report, its selection and what that narrows; one whose
                    // filters narrow by a column that changed is read again for what they let through (ADR-0884).
                    if (view.view.input === name) view.refresh(read, changed, this.#linksFrom(id, 'filters').flatMap(link => link.on), () => { this.#narrowView(id); });
                    break;
                case 'chart':
                    if (!view.view.data.includes(name)) break;
                    // What is selected in it stands, as a grid's selection does, and narrows by what its rows now hold (ADR-0936).
                    view.isDated = true;
                    this.#readChart(view);
                    if (view.selected.length > 0 || view.opened.length > 0) this.selectPoints(id, view.selected);
                    break;
                // It is made again as its pivot's source or layout is.
                case 'pivotChart': break;
                case 'figure':
                    if (!view.view.data.includes(name)) break;
                    if (view.served) void this.askFigure(id);
                    else this.readFigure(view);
                    break;
                case 'sheet': if (view.view.data.includes(name)) view.refresh(); break;
                default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
            }
        }
        this.#tell();
        return undefined;
    }

    /** Whether the user wrote `column` in the row at `row` of input `name`. */
    isEntered(name: string, row: number, column: string): boolean {
        return this.#entered.get(name)?.has(row, column) === true;
    }

    /** Whether what stands in `column` of the row at `row` of input `name` is an AI's, and no person has written over it (ADR-0893). */
    isFromAi(name: string, row: number, column: string): boolean {
        const answer = this.answered(name, row, column);
        return answer !== undefined && answer !== null && !this.isEntered(name, row, column);
    }

    /** The positions of the rows of input `name` that the user or an AI has filled in: those an output of what is filled in hands on. */
    filledRows(name: string): readonly number[] {
        const entered = this.#entered.get(name);
        return entered === undefined ? [] : entered.filled;
    }

    /** The view whose id is `id`; an id the Board does not have is refused with a `RangeError`. */
    view(id: string): BoundView {
        const found = this.views.find(view => view.view.id === id);
        if (found === undefined) throw new RangeError(`The Board has no view '${id}'.`);
        return found;
    }

    /** Hears each step that narrowed a view or changed what can be confirmed, each answer a chart's or a
     * figure's source gave, and each question a fetched grid's source failed; answers the call that stops it. */
    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    }

    /** @internal Waits until every question for what a pivot's filters let through is answered, or has failed. */
    async settled(): Promise<void> {
        while (this.#filtering.size > 0) await Promise.all(this.#filtering);
    }

    /** @internal The charts and the figures read through their sources were asked a first time: from now on a narrowing asks
     * them again. */
    begin(): void {
        this.#begun = true;
    }

    /** Lets go of the Board's questions to its sources: each fetched grid's source is disposed, and a chart's question
     * still on its way is aborted and its answer dropped. A Board drawn again over new data lets go of the old one. */
    dispose(): void {
        if (this.#disposed.signal.aborted) return;
        this.#disposed.abort();
        for (const view of this.views) {
            if (view.kind === 'grid') view.fetched?.dispose();
            else if (view.kind === 'chart' || view.kind === 'figure') view.stopAsking();
        }
    }

    /** The condition `link` narrows by now, or undefined while its view selects nothing. */
    conditionOf(link: BoardLink): LinkCondition | undefined {
        this.#linkFrom(link);
        return this.#conditions.get(link);
    }

    /**
     * The condition `selection`, made in `link`'s grid, narrows by: the values in the link's columns of every row
     * the selection covers, in any column, read from the rows the grid shows, a group's row standing for its rows and the
     * grand total for every row, shown or not (ADR-0801); undefined when it selects nothing,
     * which narrows nothing (ADR-0011), or reaches rows the grid does not hold. A link not the Board's, or one from
     * another view than a grid, is refused with a `RangeError`.
     */
    gridCondition(link: BoardLink, selection: SelectedRows): LinkCondition | undefined {
        const from = this.#linkFrom(link);
        if (from.kind !== 'grid') throw new RangeError(`The link starts at ${from.kind} '${link.from}', and rows are selected in a grid.`);
        const selected = from.selected(selection);
        return selected === undefined ? undefined : conditionOn(link.on, selected.stoodFor).condition;
    }

    /**
     * The condition `cells`, selected in `link`'s pivot, narrows by (ADR-0340, Q5): the values in the link's columns
     * of every row of the pivot's data under any of the cells, read from the rows the pivot shows, as
     * {@link valuesUnder} reads them. Undefined when no cell is selected. A link not the Board's, or one from another view than a pivot,
     * is refused with a `RangeError`; one from a pivot over a source held on a server, whose rows are asked for there
     * ({@link BoundBoard.selectCellsThrough}), with an `Error`.
     */
    cellCondition(link: BoardLink, cells: readonly PivotCellItems[]): LinkCondition | undefined {
        const from = this.#linkFrom(link);
        if (from.kind !== 'pivot') throw new RangeError(`The link starts at ${from.kind} '${link.from}', and cells are selected in a pivot.`);
        if (link.by !== 'selection') throw new RangeError(`The link narrows by the filters of pivot '${link.from}', not by its cells.`);
        return cells.length === 0 ? undefined : valuesUnder(from.shownData(), this.#under(from, cells, link, []));
    }

    // The question for the values of a link's columns under cells of a pivot, as its layout is now.
    #under(pivot: BoundPivotView, cells: readonly PivotCellItems[], link: BoardLink, narrowing: readonly LinkCondition[]): BoardCellsQuery {
        return { view: pivot.view.id, layout: pivot.layout, cells, on: link.on, narrowing, locale: this.#locale, today: localToday() };
    }

    /**
     * Narrows every view `link` reaches by `condition`, or, given undefined, takes the link's narrowing away. A view
     * narrowed by several links shows the rows all of them let through. A condition comparing other columns than
     * the link does is refused with a `RangeError`.
     */
    narrow(link: BoardLink, condition: LinkCondition | undefined): void {
        if (this.#set(link, condition)) {
            for (const target of link.to) this.#narrowView(target);
            this.#tell();
        }
    }

    /**
     * Narrows by `selection`, made in grid view `from`: each link from it narrows by the condition the selection
     * makes, each view they reach is narrowed once, and each output from it takes what the selection holds. A
     * selection that moves within the same values narrows nothing again. Over a source held on a server, a selection
     * reaching rows not fetched narrows nothing and hands nothing on, and the grid says so in
     * {@link BoundGridView.unread} (ADR-0343). One holding a group's row, or the grand total's, without every row it stands
     * for narrows by them all and hands nothing on, and {@link BoundGridView.withheld} says why (ADR-0801). Answers whether
     * any view was narrowed.
     */
    select(from: string, selection: SelectedRows): boolean {
        const grid = this.view(from);
        if (grid.kind !== 'grid') throw new RangeError(`View '${from}' is not a grid.`);
        this.#selections.set(from, { selection, version: grid.source.snapshot().rowSequenceVersion });
        const unread = grid.unread;
        grid.unread = grid.fetched !== undefined && !grid.holds(selection)
            ? 'The selection reaches rows not fetched from the source, so it narrows nothing and hands nothing on.'
            : undefined;
        const { withheld } = grid;
        const selected = grid.selected(selection);
        grid.withheld = selected?.withheld;
        let changed = grid.withheld !== withheld;
        for (const output of this.board.outputs.filter(o => o.from === from && !o.entered)) {
            const read = selected === undefined || selected.withheld !== undefined ? undefined : conditionOn(output.on, selected.rows);
            if (read !== undefined && read.from === undefined) grid.unread = 'The selected rows were read at different versions of the source, so nothing is handed on.';
            const was = this.#taken.get(output.name);
            if (read?.from === undefined) changed = this.#taken.delete(output.name) || changed;
            else {
                changed = changed || was === undefined || !was.condition.letsThroughAs(read.condition);
                this.#taken.set(output.name, { condition: read.condition, from: read.from });
            }
        }
        changed = changed || grid.unread !== unread;
        const targets = new Set<string>();
        for (const link of this.board.links.filter(l => l.from === from)) {
            if (this.#set(link, selected === undefined ? undefined : conditionOn(link.on, selected.stoodFor).condition)) for (const target of link.to) targets.add(target);
        }
        for (const target of targets) this.#narrowView(target);
        if (changed || targets.size > 0) this.#tell();
        return targets.size > 0;
    }

    /**
     * Narrows by `cells`, selected in pivot view `from`: each link from it narrows by the condition the cells make,
     * and each view they reach is narrowed once. Undefined, a selection the pivot could not read, narrows nothing,
     * as no selection does. Answers whether any view was narrowed. A pivot over a source held on a server, whose rows
     * are asked for there, is refused with an `Error`: select its cells with {@link BoundBoard.selectCellsThrough}.
     */
    selectCells(from: string, cells: readonly PivotCellItems[] | undefined): boolean {
        const pivot = this.view(from);
        if (pivot.kind !== 'pivot') throw new RangeError(`View '${from}' is not a pivot.`);
        if (pivot.served) {
            throw new Error(`Pivot '${from}' is over a source held on a server, which is asked for the values under its cells: select them with selectCellsThrough.`);
        }
        const targets = new Set<string>();
        for (const link of this.#linksFrom(from, 'selection')) {
            const condition = cells === undefined || cells.length === 0 ? undefined : this.cellCondition(link, cells);
            if (this.#set(link, condition)) for (const target of link.to) targets.add(target);
        }
        for (const target of targets) this.#narrowView(target);
        if (targets.size > 0) this.#tell();
        return targets.size > 0;
    }

    /**
     * {@link BoundBoard.selectCells} for any pivot: over a source held on a server, each link from it asks the
     * source's {@link BoardSource.under} for the values under the cells (ADR-0345), all at once, and the views it
     * reaches are narrowed once every answer has come. A selection a later one has replaced narrows nothing when its
     * answers come, and answers false (spine rule 6). A source that fails the newest selection lets its links go, so
     * no view stays narrowed by the selection before it, and the promise rejects with its failure.
     */
    async selectCellsThrough(from: string, cells: readonly PivotCellItems[] | undefined): Promise<boolean> {
        const pivot = this.view(from);
        if (pivot.kind !== 'pivot') throw new RangeError(`View '${from}' is not a pivot.`);
        if (!pivot.served) return this.selectCells(from, cells);
        const { selected, signal } = pivot.select(this.#disposed.signal);
        const links = this.#linksFrom(from, 'selection');
        let conditions: readonly (LinkCondition | undefined)[] = links.map(() => undefined);
        if (cells !== undefined && cells.length > 0) {
            const narrowing = this.narrowingOf(from);
            const source = this.#source(pivot.view.input);
            const under = source.under?.bind(source);
            if (under === undefined) throw new Error(`Internal: pivot '${from}' is linked over a source that answers nothing under cells.`);
            try {
                conditions = await Promise.all(links.map(link => under(this.#under(pivot, cells, link, narrowing), signal)));
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a selection a later one replaced is dropped, failure and all (spine rule 6); the newest's failure is rethrown
                // A selection a later one replaced, or a Board let go: its failure says nothing about what is shown.
                if (selected !== pivot.selected || this.#disposed.signal.aborted) return false;
                // The newest selection was not answered: its links let go, so no view stays narrowed by the selection
                // before it while the pivot shows this one (spine rule 1).
                const released = new Set<string>();
                for (const link of links) if (this.#set(link, undefined)) for (const target of link.to) released.add(target);
                for (const target of released) this.#narrowView(target);
                if (released.size > 0) this.#tell();
                throw error;
            }
        }
        if (selected !== pivot.selected || this.#disposed.signal.aborted) return false;
        return this.#narrowBy(links, conditions);
    }

    /**
     * Narrows by the filters of pivot view `from` as its layout has them now (ADR-0884): each link from it by `filters`
     * narrows by the values in its columns of the rows the pivot shows, once its Hidden Items and its Label, Date and Value
     * Filters are judged, a slicer's and a timeline's among them, and each view they reach is narrowed once. A pivot that
     * leaves no row out narrows nothing. The Board does so itself as it is bound and as a link narrows the pivot; call it
     * when the pivot's layout changed. Answers whether any view was narrowed. A pivot over a source held on a server is
     * refused with an `Error`: see {@link BoundBoard.applyFiltersThrough}.
     */
    applyFilters(from: string): boolean {
        const pivot = this.view(from);
        if (pivot.kind !== 'pivot') throw new RangeError(`View '${from}' is not a pivot.`);
        if (pivot.served) {
            throw new Error(`Pivot '${from}' is over a source held on a server, which is asked for the rows its filters let through: apply them with applyFiltersThrough.`);
        }
        const links = this.#linksFrom(from, 'filters');
        let conditions: readonly (LinkCondition | undefined)[] = links.map(() => undefined);
        let failure: string | undefined;
        if (filters(pivot.layout)) {
            try {
                conditions = links.map(link => valuesUnder(pivot.shownData(), this.#under(pivot, everyRow, link, [])));
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a layout the pivot cannot lay out narrows nothing and says why in its place, as its report does (spine rule 1)
                failure = `The pivot's filters cannot be judged, so they narrow nothing: ${messageOf(error)}`;
            }
        }
        return this.#filtersJudged(pivot, links, conditions, failure);
    }

    // Narrows by what the filters were judged to let through, and says why where they were not.
    #filtersJudged(pivot: BoundPivotView, links: readonly BoardLink[], conditions: readonly (LinkCondition | undefined)[], failure: string | undefined): boolean {
        const said = pivot.filterFailure !== failure;
        pivot.filterFailure = failure;
        const narrowed = this.#narrowBy(links, conditions);
        if (said && !narrowed) this.#tell();
        return narrowed;
    }

    /**
     * {@link BoundBoard.applyFilters} for any pivot: over a source held on a server, each link by `filters` asks the
     * source's {@link BoardSource.under} for the values under the grand total, whose rows are all the pivot shows, and the
     * views it reaches are narrowed once every answer has come. Filters changed again meanwhile drop the answers for these,
     * and it answers false (spine rule 6). A source that fails for the newest filters lets its links go, and says so in the
     * pivot's {@link BoundPivotView.filterFailure}; the promise does not reject for it.
     */
    applyFiltersThrough(from: string): Promise<boolean> {
        const pivot = this.view(from);
        if (pivot.kind !== 'pivot') return Promise.reject(new RangeError(`View '${from}' is not a pivot.`));
        if (!pivot.served) return Promise.resolve(this.applyFilters(from));
        const asked = this.#applyServed(from, pivot);
        this.#filtering.add(asked);
        return asked.finally(() => { this.#filtering.delete(asked); });
    }

    async #applyServed(from: string, pivot: BoundPivotView): Promise<boolean> {
        const links = this.#linksFrom(from, 'filters');
        if (links.length === 0) return false;
        const { filtered, signal } = pivot.filter(this.#disposed.signal);
        let conditions: readonly (LinkCondition | undefined)[] = links.map(() => undefined);
        let failure: string | undefined;
        if (filters(pivot.layout)) {
            const narrowing = this.narrowingOf(from);
            const source = this.#source(pivot.view.input);
            const under = source.under?.bind(source);
            if (under === undefined) throw new Error(`Internal: pivot '${from}' is linked over a source that answers nothing under cells.`);
            try {
                conditions = await Promise.all(links.map(link => under(this.#under(pivot, everyRow, link, narrowing), signal)));
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the newest filters' failure is said in the pivot's place, and nothing stays narrowed by the filters before them (spine rule 1)
                failure = `The source did not answer for the pivot's filters, so they narrow nothing: ${messageOf(error)}`;
            }
            if (filtered !== pivot.filtered || this.#disposed.signal.aborted) return false;
        }
        return this.#filtersJudged(pivot, links, conditions, failure);
    }

    #linksFrom(from: string, by: BoardLink['by']): readonly BoardLink[] {
        return this.board.links.filter(link => link.from === from && link.by === by);
    }

    #narrowBy(links: readonly BoardLink[], conditions: readonly (LinkCondition | undefined)[]): boolean {
        const narrowed = this.#narrowTargets(links, conditions);
        if (narrowed) this.#tell();
        return narrowed;
    }

    // Sets each link's condition, and narrows each view they reach once; whether any was.
    #narrowTargets(links: readonly BoardLink[], conditions: readonly (LinkCondition | undefined)[]): boolean {
        const targets = new Set<string>();
        links.forEach((link, i) => {
            if (this.#set(link, conditions[i])) for (const target of link.to) targets.add(target);
        });
        for (const target of targets) this.#narrowView(target);
        return targets.size > 0;
    }

    /**
     * The condition `points`, selected in `link`'s chart, narrows by (ADR-0936): the values in the link's columns of every row
     * they were read from, as {@link @ex-grid/chart#ChartSpecReading.rowsAt} says them. With none selected it is what the user has
     * gone into there (ADR-0937), and undefined at the chart's top. A link not the Board's, or one from another view than a chart, is refused with a `RangeError`.
     */
    pointCondition(link: BoardLink, points: readonly SelectedPoint[]): LinkCondition | undefined {
        const from = this.#linkFrom(link);
        if (from.kind !== 'chart') throw new RangeError(`The link starts at ${from.kind} '${link.from}', and points are selected in a chart.`);
        return this.#conditionUnder(link, from.rowsUnder(points));
    }

    /**
     * Narrows by `points`, the whole of what is selected in chart view `from` now (ADR-0936): each link from it narrows by
     * the rows they were read from, and each view they reach is narrowed once. None narrows by what the user has gone into
     * there (ADR-0937), and at the chart's top by nothing. Answers whether any view was narrowed.
     */
    selectPoints(from: string, points: readonly SelectedPoint[]): boolean {
        const chart = this.view(from);
        if (chart.kind !== 'chart') throw new RangeError(`View '${from}' is not a chart.`);
        const narrowed = this.#narrowByPoints(from, chart.select(points));
        if (narrowed) this.#tell();
        return narrowed;
    }

    /**
     * Goes into `opened` in chart view `id` (ADR-0937): the names of the positions the user opened, outermost first, or none for the chart's top.
     * The chart is read again of what is there, over its whole range and with nothing selected, both of which were of the positions left; and each
     * link from it narrows by the rows under what was opened. Answers whether they were other names than the chart stood at. A list
     * longer than the chart's `axis.drill` is refused with a `RangeError`.
     */
    openChart(id: string, opened: readonly string[]): boolean {
        const chart = this.view(id);
        if (chart.kind !== 'chart') throw new RangeError(`View '${id}' is not a chart.`);
        if (!chart.open(opened)) return false;
        this.drawChart(chart);
        this.#tell();
        return true;
    }

    // Narrows each view the links from a chart reach by the rows under what is selected in it, once each; whether any was.
    #narrowByPoints(from: string, under: readonly ChartPointRows[]): boolean {
        const links = this.#linksFrom(from, 'selection');
        return this.#narrowTargets(links, links.map(link => this.#conditionUnder(link, under)));
    }

    /** @internal Reads a chart again: what is under the names gone into (ADR-0937), of the rows its links let through. Its points are others, so what
     * was selected of them is dropped, and what the chart narrows is now what is under those names (ADR-0936). */
    drawChart(view: BoundChartView): void {
        this.#readChart(view);
        this.#narrowByPoints(view.view.id, view.select([]));
    }

    // What the rows under the points of a chart hold in the link's columns: nothing lets none through, and no point is no condition.
    #conditionUnder(link: BoardLink, under: readonly ChartPointRows[]): LinkCondition | undefined {
        if (under.length === 0) return undefined;
        return new LinkCondition(link.on, under.flatMap(({ data, table, rows }) => {
            const { shape } = this.#input(data);
            const columns = link.on.map(name => {
                const column = shapeColumn(shape, name);
                if (column === undefined) throw new Error(`Internal: the link compares column '${name}', which input '${data}' does not declare.`);
                return column;
            });
            return rows.map(row => columns.map(({ name, kind }) => valueOfChart(table.value(name, row), kind, name)));
        }));
    }

    /** Whether output `name` can be confirmed: its grid selects something, and no group without all of its rows; for one of what
     * the user filled in, whether anything is. */
    canConfirm(name: string): boolean {
        const declared = this.board.outputs.find(output => output.name === name);
        if (declared?.entered === true) return this.filledRows(this.#gridOf(declared).view.grid.data).length > 0;
        return this.#taken.has(name);
    }

    /**
     * What confirming output `name` hands on (ADR-0340, Q6): the values its grid's selection holds in its columns,
     * on its input, with the version of the input's data they were taken against, over a source held on a server the
     * version of the page they were read from; undefined while its grid selects nothing, or what
     * {@link BoundGridView.withheld} says is not handed on. Its rows are of the Snapshot the host bound, never of the one
     * the Board computed columns into (ADR-0802). Nothing is raised by a selection on the way: only this, called
     * when the user confirms. An output of what the user filled in hands on every row filled in, whether the grid shows it or
     * not, and is undefined while none is (ADR-0806). A name the Board does not declare is refused with a `RangeError`.
     */
    confirm(name: string): BoardOutput | undefined {
        const declared = this.board.outputs.find(output => output.name === name);
        if (declared === undefined) throw new RangeError(`The Board declares no output '${name}'.`);
        const input = this.#input(this.#gridOf(declared).view.grid.data);
        const kinds = declared.on.map(column => {
            const kind = input.column(column)?.kind;
            if (kind === undefined) throw new Error(`Internal: output '${name}' hands on column '${column}', which input '${input.name}' does not declare.`);
            return kind;
        });
        if (declared.entered) {
            const rows = this.filledRows(input.name);
            if (rows.length === 0) return undefined;
            const columns = declared.on.map(column => heldData(this.#read, input.name).column(column));
            const filled = new LinkCondition(declared.on, rows.map(row => columns.map(column => valueAt(column, row))));
            return new BoardOutput(name, input.name, heldData(this.data, input.name), filled, kinds, input.entered.map(column => column.name),
                input.entered.some(({ ask }) => ask !== undefined) ? rows.map(row => input.entered.filter(({ name: column }) => this.isFromAi(input.name, row, column)).map(column => column.name)) : []);
        }
        const taken = this.#taken.get(name);
        if (taken === undefined) return undefined;
        // The rows stand where they stood; only the Snapshot they are told of is the host's.
        const from = taken.from === this.#read.get(input.name) ? heldData(this.data, input.name) : taken.from;
        return new BoardOutput(name, input.name, from, taken.condition, kinds);
    }

    #gridOf(output: BoardOutputDeclaration): BoundGridView {
        const grid = this.view(output.from);
        if (grid.kind !== 'grid') throw new Error(`Internal: output '${output.name}' is from view '${output.from}', which is not a grid.`);
        return grid;
    }

    /** @internal Asks a chart over a server input again, under the narrowing and the range it has now. Only the
     * newest ask is drawn, and never an answer older than the version the chart shows (ADR-0322); the Board's
     * listeners are told once it is taken, or has said why it is not drawn. */
    async askChart(id: string): Promise<void> {
        const chart = this.view(id);
        if (chart.kind !== 'chart' || !chart.thinned) throw new RangeError(`View '${id}' is not a chart read through its sources.`);
        const { asked, signal } = chart.ask(this.#disposed.signal);
        const at = this.board.views.findIndex(v => v.id === id);
        let refusal: string | undefined;
        let read: ChartSourceReading | undefined;
        try {
            read = await this.readThrough(chart, this.narrowingOf(id), signal);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a chart its sources do not answer says why in its place (spine rule 1)
            if (error instanceof ChartSpecRefusedError) refusal = `${error.path === '' ? `views[${at}].chart` : `views[${at}].chart.${error.path}`}: ${error.message}`;
            else refusal = `The source did not answer the chart: ${messageOf(error)}`;
        }
        if (!chart.answers(asked) || this.#disposed.signal.aborted) return;
        if (read === undefined) {
            if (refusal === undefined) throw new Error('Internal: a chart was neither read nor refused.');
            chart.refuse(refusal);
        } else {
            const older = [...read.versions].find(([name, version]) => {
                const shown = chart.versions.get(name);
                return shown !== undefined && version < shown;
            });
            // Never drawn over the newer data shown, and not left drawing what was asked before as if it were the
            // answer: the chart says so in its place (spine rule 1).
            if (older === undefined) chart.read(read);
            else {
                chart.refuse(`The source answered the chart from version ${older[1]} of '${older[0]}', older than version ${chart.versions.get(older[0])} `
                    + 'the chart was drawn from, so it is not drawn.');
            }
        }
        this.#tell();
    }

    /** @internal A chart read through Chart Sources: a server input through its source's thin, an input held in
     * memory through the reference implementation over its declared columns, each under `narrowing`. */
    readThrough(chart: BoundChartView, narrowing: readonly LinkCondition[], signal: AbortSignal | undefined): Promise<ChartSourceReading> {
        const id = chart.view.id;
        const sources = new Map<string, ChartSource>();
        for (const name of chart.view.data) {
            const input = this.#inputs.get(name);
            if (input === undefined) continue;
            const source = this.sources.get(name);
            if (source !== undefined) {
                const thin = source.thin?.bind(source);
                if (thin === undefined) throw new Error(`Internal: chart '${id}' reads input '${name}' through a source that thins nothing.`);
                sources.set(name, { thin: (query, asked) => thin({ view: id, chart: query, narrowing }, asked) });
            } else {
                const snapshot = heldData(this.#read, name);
                sources.set(name, chartSourceOver(declaredChartData(snapshot, input, narrowing.length === 0 ? undefined : narrowedPositions(snapshot, narrowing)), snapshot.version));
            }
        }
        const range = chart.range;
        // An end the range leaves out is the data's own (ADR-0273), and a period without where it begins is counted from what the sources hold (ADR-0939).
        return readChartSpecThrough(chart.view.spec, name => sources.get(name), boardChartPixels, {
            ...(range?.period === undefined || range.from !== undefined ? {} : { period: range.period }),
            ...(range?.from === undefined ? {} : { from: range.from }),
            ...(range?.to === undefined ? {} : { to: range.to }),
            ...(signal === undefined ? {} : { signal }),
        });
    }

    /** @internal Computes a figure over the Snapshots its inputs are bound to, under the narrowing it has now. */
    readFigure(view: BoundFigureView): void {
        const narrowing = this.narrowingOf(view.view.id);
        const { figure } = view.view;
        const data = (name: string): Snapshot => heldData(this.#read, name);
        view.show({
            figure: figureOver(data, figure, narrowing), compared: figure.compare.map(one => figureOver(data, one, narrowing)),
            trend: figure.trend === undefined ? undefined : { points: trendOver(data, figure.trend, narrowing) },
        });
    }

    // Asks a figure's sources its questions, one that is asked twice once: a figure, the one it is compared with and its
    // line often read the same leaves, and then tell one version of the data (ADR-0762, section 5).
    #asker(narrowing: readonly LinkCondition[], signal: AbortSignal): AskServed {
        const asked: { readonly question: ServedQuestion; readonly answer: Promise<ServedAnswer> }[] = [];
        return question => {
            const met = asked.find(one => sameQuestion(one.question, question));
            if (met !== undefined) return met.answer;
            const source = this.#source(question.data);
            const over = [...narrowing, ...question.lists];
            const pivot = question.ranges.length === 0 ? source.pivot?.(over) : source.pivotWithin?.(over, question.ranges);
            if (pivot === undefined) throw new Error(`Internal: a figure is asked of input '${question.data}', whose source makes no pivot source.`);
            const answer = askSource(pivot, question, signal);
            asked.push({ question, answer });
            return answer;
        };
    }

    /** @internal Asks a figure over a server input again, under the narrowing it has now, and shows the newest answer
     * alone (spine rule 6). Until it comes the figure is shown as asked, never as the number of other rows; a source that
     * fails says so in its place. */
    async askFigure(id: string, given?: AbortSignal): Promise<void> {
        const view = this.view(id);
        if (view.kind !== 'figure' || !view.served) throw new RangeError(`View '${id}' is not a figure asked of a source.`);
        const { asked, signal } = view.ask(given === undefined ? this.#disposed.signal : AbortSignal.any([this.#disposed.signal, given]));
        const narrowing = this.narrowingOf(id);
        const { figure } = view.view;
        const ask = this.#asker(narrowing, signal);
        const measured = async (measure: FigureMeasure): Promise<FigureAnswer> => {
            const source = this.sources.get(measure.data);
            return source === undefined ? figureOver(name => heldData(this.#read, name), { ...measure, per: undefined }, narrowing)
                : measureServed(ask, measure, source.pivotWithin !== undefined);
        };
        const over = async (part: FigurePart): Promise<FigureAnswer> => {
            const [above, below] = await Promise.all([measured(part), part.per === undefined ? undefined : measured(part.per)]);
            return below === undefined ? above : divided(above, below);
        };
        const along = async (measure: FigureMeasure, trend: FigureTrend): Promise<TrendMeasured> => {
            const source = this.sources.get(measure.data);
            return source === undefined ? trendMeasured(heldData(this.#read, measure.data), measure, trend, narrowing)
                : trendServed(ask, measure, trend, source.pivotWithin !== undefined);
        };
        const history = async (trend: FigureTrend): Promise<FigureAnswers['trend']> => {
            try {
                const [above, below] = await Promise.all([along(trend, trend), trend.per === undefined ? undefined : along(trend.per, trend)]);
                return { points: trendOf(trend, above, below) };
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a line its source does not answer says why in its place, under a figure that was answered (spine rule 1)
                return { failure: `The source did not answer the line: ${messageOf(error)}` };
            }
        };
        let failure: string | undefined;
        let answers: FigureAnswers | undefined;
        try {
            const line = figure.trend === undefined ? undefined : history(figure.trend);
            const [first, ...compared] = await Promise.all([over(figure), ...figure.compare.map(over)]);
            answers = { figure: first, compared, trend: await line };
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a figure its source does not answer says why in its place (spine rule 1)
            failure = `The source did not answer the figure: ${messageOf(error)}`;
        }
        if (!view.answers(asked) || this.#disposed.signal.aborted) return;
        if (answers !== undefined) view.show(answers);
        else view.fail(defined(failure, 'why the figure was not answered'));
        this.#tell();
    }

    /** @internal A fetched grid's source failed a question, said in its {@link BoundGridView.failure}. */
    tellFailed(): void {
        this.#tell();
    }

    #source(name: string): BoardSource {
        const source = this.sources.get(name);
        if (source === undefined) throw new Error(`Internal: input '${name}' is not held on a server.`);
        return source;
    }

    #input(name: string): BoardInput {
        const input = this.#inputs.get(name);
        if (input === undefined) throw new Error(`Internal: the Board declares no input '${name}'.`);
        return input;
    }

    #tell(): void {
        for (const listener of this.#listeners) listener();
    }

    /** @internal The conditions the links to view `id` narrow it by now. */
    narrowingOf(id: string): LinkCondition[] {
        return [...this.#conditions].filter(([link]) => link.to.includes(id)).map(([, condition]) => condition);
    }

    // Records the link's condition; false when it is the one already held, which narrows nothing again.
    #set(link: BoardLink, condition: LinkCondition | undefined): boolean {
        this.#linkFrom(link);
        if (condition !== undefined && (condition.on.length !== link.on.length || condition.on.some((name, i) => link.on[i] !== name))) {
            throw new RangeError(`The link compares ${link.on.join(', ')}, and the condition ${condition.on.join(', ')}.`);
        }
        const was = this.#conditions.get(link);
        if (was === undefined ? condition === undefined : was.letsThroughAs(condition)) return false;
        if (condition === undefined) this.#conditions.delete(link);
        else this.#conditions.set(link, condition);
        return true;
    }

    #linkFrom(link: BoardLink): BoundView {
        if (!this.board.links.includes(link)) throw new RangeError('The link is not one of the Board\'s.');
        return this.view(link.from);
    }

    #narrowView(id: string): void {
        const conditions = this.narrowingOf(id);
        const view = this.view(id);
        switch (view.kind) {
            case 'grid': {
                // Over a server, the source is asked again, handed the conditions to execute (ADR-0343).
                view.narrowTo(conditions);
                // Its rows changed, so its selection is dropped (ADR-0011): what it held is let go now, so nothing is
                // confirmed or narrowed by a selection the grid no longer shows.
                view.unread = undefined;
                view.withheld = undefined;
                for (const output of this.board.outputs.filter(o => o.from === id)) this.#taken.delete(output.name);
                this.#letGo(id);
                break;
            }
            case 'pivot': {
                if (view.served) {
                    const source = this.#source(view.view.input);
                    const pivot = source.pivot?.bind(source);
                    if (pivot === undefined) throw new Error(`Internal: pivot '${id}' is over a source that makes no pivot source.`);
                    view.narrowTo(undefined, pivot(conditions));
                } else {
                    const snapshot = view.snapshot;
                    if (snapshot === undefined) throw new Error(`Internal: pivot '${id}' holds no Snapshot.`);
                    view.narrowTo(conditions.length === 0 ? undefined : narrowedSnapshot(snapshot, narrowedPositions(snapshot, conditions)), undefined);
                }
                // Its report changed, so its selection is dropped, with an answer still on its way for it, and what it
                // narrowed is let go now (ADR-0345). What its filters let through changed with its rows (ADR-0884).
                this.#letGo(id);
                void this.applyFiltersThrough(id);
                break;
            }
            case 'chart': {
                this.drawChart(view);
                break;
            }
            // No link reaches it: its pivot is narrowed (ADR-0895).
            case 'pivotChart': break;
            case 'figure': {
                if (!view.served) this.readFigure(view);
                else if (this.#begun) void this.askFigure(id);
                break;
            }
            case 'sheet':
                // Its Formulas read the rows let through, and are computed again as they come; its cells are the user's.
                view.narrowTo(conditions);
                break;
            default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
        }
    }

    // Reads a chart again from the rows its links let through, under the names gone into (ADR-0937), or asks its sources to.
    #readChart(view: BoundChartView): void {
        const { id } = view.view;
        if (view.thinned) {
            // Asked again, handed the conditions, as a fetched grid is; drawn when the answer comes.
            if (this.#begun) void this.askChart(id);
            return;
        }
        const conditions = this.narrowingOf(id);
        const { waits } = view;
        if (conditions.length === 0 && waits !== undefined) {
            view.refuse(waits.shown);
            return;
        }
        if (conditions.length === 0 && view.opened.length === 0 && !view.isDated) {
            view.read(view.whole);
            return;
        }
        const path = `views[${this.board.views.findIndex(v => v.id === id)}].chart`;
        try {
            const reading = readChart(view.view, this.#read, this.#inputs, path,
                conditions.length === 0 ? undefined : name => narrowedPositions(heldData(this.#read, name), conditions), view.opened);
            // Each series looks as it does in the whole: a colour that changed hands would name another desk (ADR-0936). A surface has none.
            view.read(reading.surface === undefined ? reading.withLooksOf(view.whole) : reading);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a chart its spec cannot draw from the rows let through says why in its place (spine rule 1)
            if (!(error instanceof BoardRefusedError)) throw error;
            view.refuse(waits === undefined ? `${error.path}: ${error.message}` : `${waits.shown} What is selected now cannot be drawn: ${error.message}`);
        }
    }

    #letGo(id: string): void {
        for (const link of this.#linksFrom(id, 'selection')) {
            if (this.#set(link, undefined)) for (const target of link.to) this.#narrowView(target);
        }
    }
}

// What the status line says where a press hands nothing on although rows are selected.
const groupWithheld = 'The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.';
const totalWithheld = 'The selection holds the total, and not every row it counts. Select the rows to hand on.';

// The values `rows` hold in the columns `on`, and the data they were read from: the grid's Snapshot, or, over a fetched
// source, the page they came back in, undefined when they came back in pages of different versions.
function conditionOn(on: readonly string[], rows: readonly ShapedDetailRow[]): { readonly condition: LinkCondition; readonly from: Snapshot | undefined } {
    const versions = new Set<bigint>();
    let page: Snapshot | undefined;
    let columns: ReturnType<Snapshot['column']>[] = [];
    const tuples = rows.map(({ snapshot, at }) => {
        if (snapshot !== page) {
            page = snapshot;
            columns = on.map(name => snapshot.column(name));
            versions.add(snapshot.version);
        }
        return columns.map(column => valueAt(column, at));
    });
    return { condition: new LinkCondition(on, tuples), from: versions.size === 1 ? page : undefined };
}

/**
 * A grid view, its columns built from its input's shape (ADR-0342), and shown as the user has changed them since:
 * the columns' order, widths, pinning and those hidden. The Board's own spec is never rewritten (ADR-0340, Q7). Over
 * a source held where the data lives, its rows are fetched a page at a time (ADR-0343).
 */
export class BoundGridView {
    readonly #declared: ReadonlyMap<string, GridColumn<ShapedRow>>;
    readonly #held: InMemoryGridSource<ShapedRow> | undefined;
    #rows: readonly ShapedDetailRow[];
    #snapshot: Snapshot | undefined;
    // The kind and the date's form each Entered Column it shows takes a typed value in (ADR-0806).
    readonly #typed: ReadonlyMap<string, EnteredCell>;
    readonly #locale: string;
    readonly #gathering: ShapedGathering;
    #shown: ColumnViewState[];
    #hidden: string[] = [];
    // The filter in the View State's form, and the engine's filter it was set as: while the source holds that one, the
    // View State's is the one written, its operands as typed.
    #taggedFilter: GridFilter | undefined;
    #engineSet: GridFilter | undefined;
    readonly #kinds: ReadonlyMap<string, SnapshotKind>;
    // The conditions the Board's links narrow a fetched grid by now, handed to each fetch.
    #narrowing: readonly LinkCondition[] = Object.freeze([]);

    /** What kind of view it is. */
    readonly kind = 'grid';
    /** The view as the Board writes it. */
    readonly view: BoardGridView;
    /** The Snapshot its rows are of: the one its input is bound to, with the columns the user fills in, as they now are, and those
     * the input computes after its own (ADR-0802, ADR-0806); undefined where its rows are fetched from a source held on a server. */
    get snapshot(): Snapshot | undefined {
        return this.#snapshot;
    }

    /** The grid's source, over the rows its links let through, under the spec's sort and filter and the user's. */
    readonly source: GridSource<ShapedRow>;
    /** The source its rows are fetched from, where its input is held on a server (ADR-0343); undefined over a
     * Snapshot. */
    readonly fetched: FetchingGridSource<ShapedRow> | undefined;
    /** The columns shown, in the user's order at the user's widths: a new array each time they change. */
    columns: readonly GridColumn<ShapedRow>[];
    /** Why the last selection narrowed nothing and hands nothing on, over a source held on a server: it reached rows
     * not fetched, or rows read at different versions (ADR-0343). Undefined otherwise. */
    unread: string | undefined;
    /** Why the last selection hands nothing on although it selects rows (ADR-0801): it holds a group's row, or the grand
     * total's, and not every row that stands for. Its links narrow by them all. Undefined otherwise. */
    withheld: string | undefined;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}. */
    constructor(view: BoardGridView, rows: { readonly snapshot: Snapshot; readonly input: BoardInput } | { readonly source: BoardSource; readonly alsoRead: readonly DataShapeColumn[] },
        locale: string, path: string) {
        this.view = view;
        this.#kinds = new Map(view.grid.columns.map(column => [column.column, column.kind]));
        const declared = 'snapshot' in rows ? checkedColumns(rows.snapshot, view.grid, locale) : fetchedColumns(view.grid, locale);
        this.#locale = locale;
        this.#typed = 'snapshot' in rows ? enteredCells(rows.input, view.grid, rows.snapshot) : new Map();
        const shown = declared.map(column => (this.#typed.has(column.name) ? fillable(column) : column));
        this.#declared = new Map(shown.map(column => [column.name, column]));
        this.#gathering = gatheringOf(view.grid, declared);
        const columns = totalled(shown, view.grid);
        this.#shown = view.grid.viewState.columns.map(state => ({
            column: state.column,
            width: state.width,
            pinned: state.pinned,
        }));
        this.columns = columns;
        if ('snapshot' in rows) {
            this.#snapshot = rows.snapshot;
            this.#rows = shapedRows(rows.snapshot);
            // Its rows change only when a link narrows them, a step the user took, which reaches the grid at once.
            const held = InMemoryGridSource.from<ShapedRow>(this.#rows, rowsOptions(view.grid, declared));
            held.gatherInterval = 0;
            this.source = this.#held = held;
            held.setColumns(columns);
            checkSortsShown(view.grid.viewState.sorts, this.#declared, path);
        } else {
            const { source, alsoRead } = rows;
            this.#snapshot = undefined;
            this.#rows = Object.freeze([]);
            // Asked only once the grid is built and its query set, and the Diff laid over: a question its own query
            // replaced before then is never sent, so the server is asked once, under the whole query.
            let built: (() => void) | undefined;
            const ready = new Promise<void>(resolve => { built = resolve; });
            this.#built = built;
            this.source = this.fetched = FetchingGridSource.fetch<ShapedRow>(async (query, signal) => {
                await ready;
                signal.throwIfAborted();
                const page = await source.fetch({ view: view.id, grid: query, narrowing: this.#narrowing }, signal);
                checkShapedPage(page.rows, view.grid, alsoRead);
                return { rows: shapedRows(page.rows), start: page.start, totalCount: page.totalCount };
            }, {
                // Held in the source's lastError until an answer lands, said as the grid's failure, and told to the
                // Board's listeners, rather than thrown where nobody hears it.
                onFetchFailed: () => { this.#failed?.(); },
            });
        }
        this.#taggedFilter = view.grid.viewState.filter;
        this.#engineSet = engineFilterAt(view.grid.viewState.filter, this.#declared, path);
        this.source.setSorts(view.grid.viewState.sorts);
        this.source.setFilter(this.#engineSet);
        // The query first, so a fetched grid's first page is fetched under it.
        if (this.#held === undefined) this.source.setColumns(columns);
    }

    readonly #built: (() => void) | undefined;
    #failed: (() => void) | undefined;

    /** @internal Lets a fetched grid ask its source, once the Board is made, and tells `failed` each question its
     * source fails. */
    begin(failed: () => void): void {
        this.#failed = failed;
        this.#built?.();
    }

    /** Why the source did not answer the grid's last question, over a source held on a server; undefined while it
     * answers, or over a Snapshot. The rows shown are then the ones it answered before. */
    get failure(): string | undefined {
        const error = this.fetched?.snapshot().lastError;
        return error === undefined ? undefined : `The source did not answer the grid: ${messageOf(error)}`;
    }

    /** The View State the grid is shown under now (ADR-0207): the columns as the user left them, and the sort and the
     * filter its source holds, the filter's operands typed as ExBoard's C# grid types them. */
    get viewState(): GridViewState {
        const { sorts, filter } = this.source.snapshot();
        // The source holds a copy of the filter it was set, so it is compared, not taken by identity.
        const typed = sameGridFilter(filter, this.#engineSet) ? this.#taggedFilter : taggedFilter(filter, name => this.#kinds.get(name));
        const columns = this.#shown.map(shown => ({ ...shown }));
        return new GridViewState(typed === undefined ? { columns, sorts } : { columns, sorts, filter: typed });
    }

    /** What differs from the Board's spec, or undefined where nothing does. */
    get change(): BoardGridChange | undefined {
        const state = this.viewState;
        const { groupBy, openLevels } = this.view.grid;
        const paths = this.#held?.groups?.toggled;
        const groups = paths === undefined || paths.length === 0 ? undefined
            : new BoardGridGroups(groupBy, openLevels, paths.map(path => path.map((held, level) => boardValueOf(held, this.#kindOf(elementAt(groupBy, level))))));
        if (state.equals(this.view.grid.viewState) && this.#hidden.length === 0 && groups === undefined) return undefined;
        const read = [...(state.filter === undefined ? [] : Object.keys(state.filter.columns)), ...(groups === undefined ? [] : groupBy)];
        return new BoardGridChange(state, this.#hidden, new Map(read.map(column => [column, this.#kindOf(column)] as const)), groups);
    }

    #kindOf(column: string): SnapshotKind {
        const kind = this.#kinds.get(column);
        if (kind === undefined) throw new Error(`Internal: the grid reads column '${column}', which it does not show.`);
        return kind;
    }

    /** @internal A part of a Diff already fitted to this view ({@link BoardDiff.fitTo}). A filter whose operands the
     * grid cannot compare is dropped, named in `dropped`, and the rest applies. */
    layOver(change: BoardGridChange, dropped: string[]): void {
        this.#shown = change.viewState.columns.map(shown => ({ ...shown }));
        this.#hidden = [...change.hidden];
        this.#rebuild();
        const { groups } = change;
        if (groups !== undefined) {
            const kinds = groups.by.map(column => this.#kindOf(column));
            this.#held?.groups?.setToggled(groups.toggled.map(path => path.map((value, level) => gridValueOf(value, elementAt(kinds, level)))));
        }
        this.source.setSorts(change.viewState.sorts);
        try {
            this.#engineSet = engineFilterOf(change.viewState.filter, name => this.#declared.get(name));
            this.#taggedFilter = change.viewState.filter;
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a filter the grid cannot compare is dropped by name, as fitTo drops what no longer fits
            if (!(error instanceof GridViewStateJsonError)) throw error;
            dropped.push(`views.${this.view.id}.grid: ${error.message}`);
            return;
        }
        this.source.setFilter(this.#engineSet);
    }

    /** How many leading columns are pinned. */
    get pinnedColumnCount(): number {
        return this.#shown.filter(column => column.pinned).length;
    }

    /** How many trailing rows stay in sight at the bottom: 1, the grand total's, or 0 without one (ADR-0801). */
    get pinnedTrailingRowCount(): number {
        return this.#gathering.pinnedTrailingRowCount;
    }

    /** The column whose cells open and close the groups, the outermost grouped by; undefined without groups (ADR-0801). */
    get rowToggleColumn(): string | undefined {
        return this.#gathering.rowToggleColumn;
    }

    /** A group's row named by its path, `Rates, Ann`, which its toggle is called by; undefined for any other row: one function
     * for the view's life. */
    get rowToggleLabel(): (row: ShapedRow) => string | undefined {
        return this.#gathering.rowToggleLabel;
    }

    /** Whether a group's row shows open, or undefined for any other row: one function for the view's life. */
    readonly rowOpen = (row: ShapedRow): boolean | undefined => this.#held?.groups?.isOpen(row);

    /** The user opened or closed the group of a group's row (ADR-0801), named by any row that stood for it, so a press as its
     * figures move acts on the group it was on. False for a row that stands for none. */
    toggle(row: ShapedRow, open: boolean): boolean {
        const groups = this.#held?.groups;
        if (groups?.groupOf(row) === undefined) return false;
        groups.setOpen(row, open);
        return true;
    }

    /** The columns the user hid, in the order of their names. */
    get hidden(): readonly string[] {
        return Object.freeze([...this.#hidden]);
    }

    // A gesture is taken against the columns the grid was shown: one naming a column no longer shown, a round trip
    // behind a hide, is refused rather than applied to others (spine rule 6), and each says whether it was taken.

    /** A resize drag released (ADR-0016): the column takes the width as fixed. False for a column not shown, or a
     * width that is not a positive number. */
    resize(column: string, widthPx: number): boolean {
        const at = this.#at(column);
        const shown = this.#shown[at];
        if (shown === undefined || !Number.isFinite(widthPx) || widthPx <= 0) return false;
        this.#shown[at] = { ...shown, width: { px: widthPx } };
        this.#rebuild();
        return true;
    }

    /** A header drag dropped (ADR-0011/0032): the shown columns take `order`, the pinned ones still leading; a shown
     * column it leaves out keeps its place after them. False for an order naming a column not shown, or one twice. */
    reorder(order: readonly string[]): boolean {
        if (new Set(order).size !== order.length || order.some(name => this.#at(name) < 0)) return false;
        const pinned = this.pinnedColumnCount;
        const moved = [...order.map(name => this.#shownAt(this.#at(name))), ...this.#shown.filter(column => !order.includes(column.column))];
        this.#shown = moved.map((column, i) => ({ ...column, pinned: i < pinned }));
        this.#rebuild();
        return true;
    }

    /** The column menu's "hide this column" (ADR-0010). The last column shown is kept, and one the rows are grouped by, whose
     * groups would stand with no name (ADR-0801). False for a column not shown, or one kept. */
    hide(column: string): boolean {
        const at = this.#at(column);
        if (at < 0 || this.#shown.length === 1 || this.view.grid.groupBy.includes(column)) return false;
        this.#shown.splice(at, 1);
        this.#hidden = [...this.#hidden, column].toSorted();
        this.#rebuild();
        return true;
    }

    /** The column menu's "pin up to this column" (ADR-0004/0010): the leading `count` columns are pinned. False for
     * a count outside [0, the columns shown]. */
    pin(count: number): boolean {
        if (!Number.isInteger(count) || count < 0 || count > this.#shown.length) return false;
        this.#shown = this.#shown.map((column, i) => ({ ...column, pinned: i < count }));
        return true;
    }

    /** @internal Whether every row `selection` covers is one the grid holds. */
    holds(selection: SelectedRows): boolean {
        const { window, windowStart } = this.source.snapshot();
        return selection.ranges.every(range => range.topRow >= windowStart && range.topRow + range.rowCount <= windowStart + window.length);
    }

    /** @internal The rows the selection covers, each once and in the order met; undefined when it selects none, or reaches
     * past the rows held (ADR-0801): `rows`, those of the data selected themselves, which an output hands on; `stoodFor`, those and
     * the rows each group's row and the grand total stand for, shown or not, which a link narrows by; and `withheld`, why an
     * output takes none of them, where a row that stands for others is selected without every one of those. */
    selected(selection: SelectedRows): {
        readonly rows: readonly ShapedDetailRow[]; readonly stoodFor: readonly ShapedDetailRow[]; readonly withheld: string | undefined;
    } | undefined {
        // A selection taken against other rows than these is dropped, never read against them.
        if (selection.ranges.length === 0 || !this.holds(selection)) return undefined;
        const { window, windowStart } = this.source.snapshot();
        const taken = new Set<ShapedRow>();
        for (const range of selection.ranges) {
            for (let r = range.topRow; r < range.topRow + range.rowCount; r++) taken.add(elementAt(window, r - windowStart));
        }
        const rows = [...taken].filter(row => row.kind === 'detail');
        const made = [...taken].filter(row => row.kind !== 'detail');
        if (made.length === 0) return { rows, stoodFor: rows, withheld: undefined };
        const stoodFor = [...new Set([...taken].flatMap(row => (row.kind === 'detail' ? [row] : row.rows)))];
        // The total of a grid left with no row stands for none, and so selects nothing.
        if (stoodFor.length === 0) return undefined;
        const short = made.find(row => row.rows.length > rows.length || row.rows.some(under => !taken.has(under)));
        return {
            rows, stoodFor,
            withheld: short === undefined ? undefined : short.kind === 'group' ? groupWithheld : totalWithheld,
        };
    }

    /** @internal Shows the rows `conditions` let through, or every row given none: over a Snapshot, the rows at their
     * positions; over a source held on a server, the source asked again, handed the conditions (ADR-0343). */
    narrowTo(conditions: readonly LinkCondition[]): void {
        if (this.fetched !== undefined) {
            this.#narrowing = Object.freeze([...conditions]);
            this.fetched.requery();
            return;
        }
        const held = this.#held;
        const snapshot = this.snapshot;
        if (held === undefined || snapshot === undefined) throw new Error('Internal: a grid over a Snapshot holds no rows.');
        held.replaceAll(conditions.length === 0 ? this.#rows : narrowedPositions(snapshot, conditions).map(p => this.#rowAt(p)));
        held.publishGathered();
    }

    /** @internal Refuses a Snapshot a column of which the grid would show rounded (ADR-0802), as one it was built over is. */
    checkRead(snapshot: Snapshot): void {
        checkShownDigits(snapshot, this.view.grid);
    }

    /** @internal Shows the rows of `snapshot`, the same ones with what the user filled in since (ADR-0806), that `conditions` let
     * through. Each is a new version of the row that stood there, so a row that keeps its place keeps the Selection on it. */
    refresh(snapshot: Snapshot, conditions: readonly LinkCondition[]): void {
        this.#snapshot = snapshot;
        this.#rows = shapedRows(snapshot);
        this.narrowTo(conditions);
    }

    /** Whether the user fills in columns of this grid (ADR-0806). */
    get isEntered(): boolean {
        return this.#typed.size > 0;
    }

    /** The AI Columns this grid shows, in its columns' order as declared (ADR-0893). */
    get asked(): readonly string[] {
        return [...this.#typed.values()].filter(cell => cell.asked).map(cell => cell.column);
    }

    /** What an AI had answered where the user has written over it (ADR-0893); undefined for any other cell. */
    writtenOver(bound: BoundBoard, row: ShapedRow, column: string): string | undefined {
        const { data } = this.view.grid;
        if (row.kind !== 'detail' || !bound.isEntered(data, row.at, column)) return undefined;
        const answer = bound.answered(data, row.at, column);
        return answer === undefined ? undefined : answer === null ? 'The AI found no answer in this row.' : `The AI had written ${typeof answer === 'string' ? answer : valueJson(answer, this.#typed.get(column)?.kind, text => text, String)}.`;
    }

    /** What `text`, typed or pasted into an Entered Column, says: the value to write, `undefined` for an empty one, which takes away
     * what was written; or why it says none. A date is made with `temporal`; `invariant` reads a value a grid copied raw. */
    readTyped(column: string, text: string, temporal: TemporalLike | undefined, invariant = false): TypedReading {
        const cell = this.#typed.get(column);
        if (cell === undefined) throw new RangeError(`Column '${column}' is not one the user fills in.`);
        return readEntered(cell, text, invariant ? 'invariant' : this.#locale, temporal);
    }

    /** What the editor of an Entered Column's cell opens on: the value as it is typed, which {@link BoundGridView.readTyped} reads
     * back; undefined for a cell of any other. */
    typedText(row: ShapedRow, column: string): string | undefined {
        return row.kind === 'detail' && this.#typed.has(column) ? entryText(defined(this.#declared.get(column), `column '${column}'`).value(row), this.#locale) : undefined;
    }

    /** The choices of an Entered Column that begin as `text` does, or all of them for none; empty for a column with no choices. */
    choicesFor(column: string, text: string): readonly string[] {
        const choices = this.#typed.get(column)?.choices;
        if (choices === undefined) return [];
        const typed = foldCase(text.trim());
        return choices.filter(choice => foldCase(choice).startsWith(typed) && choice !== text);
    }

    #rowAt(position: number): ShapedDetailRow {
        const row = this.#rows[position];
        if (row === undefined) throw new Error(`Internal: row ${position} is not one of the grid's.`);
        return row;
    }

    #shownAt(at: number): ColumnViewState {
        const shown = this.#shown[at];
        if (shown === undefined) throw new Error(`Internal: no column is shown at ${at}.`);
        return shown;
    }

    #at(column: string): number {
        return this.#shown.findIndex(shown => shown.column === column);
    }

    #rebuild(): void {
        this.columns = totalled(Object.freeze(this.#shown.map(shown => {
            const declared = this.#declared.get(shown.column);
            if (declared === undefined) throw new Error(`Internal: column '${shown.column}' is not the grid's.`);
            return resized(declared, shown.width);
        })), this.view.grid);
    }
}

/** A pivot view over its input's Snapshot, or, while a link narrows it, over the rows let through; or over the source
 * its input's {@link BoardSource.pivot} makes, where the input is held on a server (ADR-0343). */
export class BoundPivotView {
    #unnarrowed: SnapshotPivotSource | undefined;
    #snapshot: Snapshot | undefined;
    // Shows what the user has filled in since its report was made, which the layout placed nothing of (ADR-0806).
    #overdue: (() => void) | undefined;
    #held: SnapshotPivotSource | undefined;
    readonly #shape: DataShape;
    #selected = 0;
    #asking: AbortController | undefined;
    readonly #charts: BoundPivotChartView[] = [];
    #filtered = 0;
    #filtering: AbortController | undefined;

    /** What kind of view it is. */
    readonly kind = 'pivot';
    /** The view as the Board writes it. */
    readonly view: BoardPivotView;
    /** The Snapshot it is computed over: the one its input is bound to, with the columns the input computes after its
     * own (ADR-0802); undefined where the input is held on a server. */
    get snapshot(): Snapshot | undefined {
        return this.#snapshot;
    }

    /** Whether its input is held on a server: its source is the one the input's {@link BoardSource.pivot} made, and the
     * rows under its cells are asked of {@link BoardSource.under} ({@link BoundBoard.selectCellsThrough}). */
    readonly served: boolean;
    /** The pivot's source: over its input's rows, or, while a link narrows it, over the rows let through; a new
     * source each time, which is what tells the pivot. */
    source: PivotSource;
    /** The layout shown: the Board's, until the user changes it. */
    layout: PivotLayout;
    /** Why the pivot's filters narrow nothing (ADR-0884): the source held on a server did not answer for them, or they
     * cannot be judged over the data; undefined while neither is so. */
    filterFailure: string | undefined;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}: over `snapshot`, or over `served`. */
    constructor(view: BoardPivotView, shape: DataShape, snapshot: Snapshot | undefined, served: PivotSource | undefined) {
        this.view = view;
        this.#snapshot = snapshot;
        this.#shape = shape;
        this.layout = view.layout;
        if (snapshot !== undefined) {
            this.served = false;
            this.source = this.#held = this.#unnarrowed = new SnapshotPivotSource(snapshot);
        } else if (served !== undefined) {
            this.served = true;
            this.source = served;
        } else throw new Error('Internal: a pivot over neither a Snapshot nor a source.');
    }

    /** The user changed the layout from the field list or a header (ADR-0059). */
    changeLayout(layout: PivotLayout): void {
        this.layout = layout;
        for (const chart of this.#charts) chart.laidOut();
        this.#overdue?.();
    }

    /** @internal Tells `chart`, which is of this pivot, of every layout from now on. */
    tells(chart: BoundPivotChartView): void {
        this.#charts.push(chart);
    }

    /** @internal Its input's rows as the user has filled them in now (ADR-0806). `show` draws them: at once where the report reads one
     * of the columns `changed`, and otherwise once a layout is laid that may, so that until then the report and its selection
     * stay. */
    refresh(snapshot: Snapshot, changed: ReadonlySet<string>, narrowsBy: readonly string[], show: () => void): void {
        this.#snapshot = snapshot;
        this.#unnarrowed = new SnapshotPivotSource(snapshot);
        if ([...placed(this.layout), ...narrowsBy].some(field => changed.has(field))) show();
        else this.#overdue = show;
    }

    /** The layout, or undefined where it is the Board's. */
    get change(): BoardPivotChange | undefined {
        return writePivotLayoutJson(this.layout) === writePivotLayoutJson(this.view.layout)
            ? undefined
            : new BoardPivotChange(this.layout, kindsOf(this.#shape, placed(this.layout)));
    }

    /** @internal The rows the pivot shows, which its cells are read against; a pivot over a source held on a server,
     * whose rows are there, is refused with an `Error`. */
    shownData(): Snapshot {
        if (this.#held === undefined) {
            throw new Error(`Pivot '${this.view.id}' is over a source held on a server, which is asked for the values under its cells: select them with selectCellsThrough.`);
        }
        return this.#held.snapshot;
    }

    /** @internal The selections made so far: a newer one, or a narrowing, drops the answer still on its way for an
     * older one (spine rule 6). */
    get selected(): number {
        return this.#selected;
    }

    /** @internal A selection made: its number, and the signal its questions are asked under, aborted by the next
     * selection, by a narrowing, and by `stop`. */
    select(stop: AbortSignal): { readonly selected: number; readonly signal: AbortSignal } {
        this.#asking?.abort();
        const asking = new AbortController();
        this.#asking = asking;
        return { selected: ++this.#selected, signal: AbortSignal.any([asking.signal, stop]) };
    }

    /** @internal The filters applied so far: newer ones drop the answer still on its way for older ones (spine rule 6). */
    get filtered(): number {
        return this.#filtered;
    }

    /** @internal Its filters are asked about: their number, and the signal the questions are asked under. */
    filter(stop: AbortSignal): { readonly filtered: number; readonly signal: AbortSignal } {
        this.#filtering?.abort();
        const filtering = new AbortController();
        this.#filtering = filtering;
        return { filtered: ++this.#filtered, signal: AbortSignal.any([filtering.signal, stop]) };
    }

    /** @internal Shows the rows of `narrowed`, or every row given undefined; over a server, the source made for the
     * narrowing now, which drops the selection with any answer still on its way for it. */
    narrowTo(narrowed: Snapshot | undefined, served: PivotSource | undefined): void {
        this.#overdue = undefined;
        if (this.served) {
            if (served === undefined) throw new Error('Internal: a served pivot narrowed to no source.');
            this.#selected++;
            this.#asking?.abort();
            this.source = served;
            return;
        }
        const unnarrowed = this.#unnarrowed;
        if (unnarrowed === undefined) throw new Error('Internal: a pivot over a Snapshot holds no source over it.');
        this.source = this.#held = narrowed === undefined ? unnarrowed : new SnapshotPivotSource(narrowed);
    }
}

/** A chart view, its Chart Spec read from its inputs' data, or, where an input is held on a server, through its
 * source's {@link BoardSource.thin} (ADR-0344). */
export class BoundChartView {
    #reading: ChartSpecReading | undefined;
    #ask: (() => Promise<void>) | undefined;
    #asked = 0;
    #controller: AbortController | undefined;
    #versions: ReadonlyMap<string, bigint> = new Map();

    /** What kind of view it is. */
    readonly kind = 'chart';
    /** The view as the Board writes it. */
    readonly view: BoardChartView;
    /** Whether the chart is read through Chart Sources (ADR-0344): an input of it is held on a server, thinned there,
     * so it holds only the points drawn, and is asked again as it is narrowed and as its range changes. */
    readonly thinned: boolean;
    /** Why the chart is not drawn, naming the path, when its spec cannot draw the rows its links let through, or its
     * source did not answer; undefined while it is drawn. {@link BoundChartView.reading} is then of other rows, and
     * not shown. */
    refusal: string | undefined;
    /** The keys of the series the user hid, in order: a new array each time it changes (ADR-0272). */
    hiddenSeries: readonly string[] = Object.freeze([]);
    /** The range the chart stands at, or undefined for the whole (ADR-0273): the period its axis `shows` (ADR-0939) until the user narrows it or returns it to the whole. */
    range: ChartRange | undefined;
    /** The axis the user switched to, or undefined for the declared one (ADR-0251). */
    scale: AxisScale | undefined;
    /** The points the user selected, where a link starts at the chart (ADR-0936): a new array each time they change. */
    selected: readonly SelectedPoint[] = Object.freeze([]);
    /** The names of the positions the user went into, outermost first (ADR-0937): a new array each time they change, and none at the chart's top. */
    opened: readonly string[] = Object.freeze([]);
    // What the user drew, changed and took off (ADR-0966), how many Sketches the Board writes, and whether the user may draw.
    #drawn: SketchesChange = { sketches: [], removed: [] };
    readonly #writes: number;
    #isDrawnOn: boolean;
    // The rows each was read from, as they were when it was selected.
    #under: ReadonlyMap<string, ChartPointRows> = new Map();
    // The chart of every row, read as the Board was bound: what a narrowed one takes its looks from (ADR-0936).
    readonly #whole: ChartSpecReading | undefined;
    /** @internal Whether the user has filled in a value of an input it reads since the Board was bound (ADR-0806), so that the whole is read again. */
    isDated = false;
    /** @internal Of a surface no one grid holds every row of, until a selection narrows it (ADR-0965): what is said in its place, and why the whole is not drawn. */
    readonly waits: { readonly shown: string; readonly reason: string } | undefined;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}: read, or, through its sources, read before the
     * Board is handed back. */
    constructor(view: BoardChartView, reading: ChartSpecReading | undefined, waits?: { readonly shown: string; readonly reason: string }) {
        this.view = view;
        this.#reading = reading;
        this.#whole = reading;
        this.waits = waits;
        this.refusal = waits?.shown;
        this.thinned = reading === undefined && waits === undefined;
        this.range = rangeShown(undefined, view.shows);
        const written = writtenSketches(view.spec);
        this.#writes = written.texts.length;
        this.#isDrawnOn = written.isDrawnOn;
    }

    /** @internal The chart of every row, as they stood when the Board was bound. */
    get whole(): ChartSpecReading {
        const whole = this.#whole;
        if (whole === undefined) throw new Error(`Internal: chart '${this.view.id}' has no whole: it is read through its sources, or waits for a selection.`);
        return whole;
    }

    /** The chart's title and definition, read from the rows its links let through; a new reading each time. */
    get reading(): ChartSpecReading {
        const reading = this.#reading;
        if (reading === undefined) throw new Error(`Internal: chart '${this.view.id}' is not read yet.`);
        return reading;
    }

    /** What the user changed, or undefined where nothing is. */
    get change(): BoardChartChange | undefined {
        const change = new BoardChartChange(this.hiddenSeries, rangeSaid(this.range, this.view.shows), this.scale, this.opened, this.#drawn.sketches, this.#drawn.removed);
        return change.isNone ? undefined : change;
    }

    /**
     * What is drawn on the chart (ADR-0966), as it takes it in its `sketches`: those the Board writes that its data has a place for, as the user has them, then the user's own.
     * Undefined where the Board's spec says nothing of drawing and the user has drawn nothing: nobody draws on the chart then.
     */
    get sketches(): readonly Sketch[] | undefined {
        return this.#isDrawnOn ? this.#shown() : undefined;
    }

    /** Everything drawn on the chart, as it hands it over (ADR-0942): what the user drew, changed and took off is kept as their change. */
    changeSketches(sketches: readonly Sketch[]): void {
        this.#drawn = sketchesChanged(this.#writes, this.#written(), this.#shown(), this.#drawn, sketches);
        this.#isDrawnOn = true;
    }

    // Those the Board writes that the data drawn has a place for.
    #written(): readonly Sketch[] {
        const reading = this.#reading;
        return reading?.sketches === undefined ? [] : reading.sketches;
    }

    #shown(): readonly Sketch[] {
        return sketchesOver(this.#writes, this.#written(), this.#drawn);
    }

    /** A series hidden or shown from the legend (ADR-0271). */
    changeVisibility(key: string, hidden: boolean): void {
        this.hiddenSeries = seriesHidden(this.hiddenSeries, key, hidden);
    }

    /** The range narrowed, or returned to the whole with undefined (ADR-0273). A chart over a server input asks its
     * sources again for the range, drawn at full detail when the answer comes (ADR-0344). */
    changeRange(range: ChartRange | undefined): void {
        const moved = range?.period !== this.range?.period || (range?.period === undefined && (range?.from !== this.range?.from || range?.to !== this.range?.to));
        this.range = range === undefined ? undefined : Object.freeze({ ...range });
        if (moved && this.#ask !== undefined) void this.#ask();
        // Where a period begins was so of what the chart held as it was raised: another ask, under another narrowing, counts it again (ADR-0939).
        if (range?.period !== undefined) this.range = periodAlone(range);
    }

    /** The axis switched under Chart Filters (ADR-0251). */
    changeScale(scale: AxisScale): void {
        this.scale = scale;
    }

    /** @internal The rows each of `points` was read from. One the user had selected before the chart was asked again, and whose answer now leaves it out
     * (ADR-0344), keeps the row it was selected on: what narrows is what was chosen, not what the last answer kept. With none selected they are the rows
     * under what the user went into (ADR-0937), where the chart is drawn. */
    rowsUnder(points: readonly SelectedPoint[]): readonly ChartPointRows[] {
        if (points.length === 0) return this.opened.length === 0 || this.refusal !== undefined ? [] : this.reading.rowsOpened;
        return points.map(point => {
            const read = this.reading.rowsAt(point);
            const held = this.#under.get(pointKey(point));
            return read.rows.length > 0 || held === undefined ? read : held;
        });
    }

    /** @internal Takes `points` as what is selected, and answers the rows under them. */
    select(points: readonly SelectedPoint[]): readonly ChartPointRows[] {
        const under = this.rowsUnder(points);
        this.selected = Object.freeze([...points]);
        this.#under = new Map(points.map((point, i) => [pointKey(point), elementAt(under, i)]));
        return under;
    }

    /** @internal Takes `opened` as what the user went into, over the whole range; false where it is what they stood at. */
    open(opened: readonly string[]): boolean {
        if (opened.length === this.opened.length && opened.every((name, i) => name === this.opened[i])) return false;
        const { length } = this.thinned ? [] : this.whole.opensInto;
        if (opened.length > length) throw new RangeError(`Chart '${this.view.id}' opens into ${String(length)} ${length === 1 ? 'column' : 'columns'}, and ${opened.join(' › ')} is ${String(opened.length)} deep.`);
        this.opened = Object.freeze([...opened]);
        this.range = undefined;
        return true;
    }

    /** @internal A part of a Diff already fitted to this view. */
    layOver(change: BoardChartChange): void {
        this.hiddenSeries = change.hiddenSeries;
        this.range = rangeShown(change.range, this.view.shows);
        this.scale = change.scale;
        this.opened = change.opened;
        this.#drawn = { sketches: change.sketches, removed: change.sketchesRemoved };
        // One they take off again leaves the chart to be drawn on.
        if (change.sketches.length > 0) this.#isDrawnOn = true;
    }

    /** @internal Takes a reading of the rows let through, and, read through its sources, the version of each input
     * it was read at. */
    read(reading: ChartSpecReading | ChartSourceReading): void {
        if ('reading' in reading) {
            this.#reading = reading.reading;
            this.#versions = reading.versions;
        } else this.#reading = reading;
        this.refusal = undefined;
    }

    /** @internal Says why the rows let through cannot be drawn. */
    refuse(refusal: string): void {
        this.refusal = refusal;
    }

    /** @internal The version of each input the reading drawn was read at. */
    get versions(): ReadonlyMap<string, bigint> {
        return this.#versions;
    }

    /** @internal How the Board asks the chart's sources again. */
    asks(ask: () => Promise<void>): void {
        this.#ask = ask;
    }

    /** @internal An ask begun: its number, and the signal that aborts it, aborted by the next ask and by `stop`. */
    ask(stop: AbortSignal): { readonly asked: number; readonly signal: AbortSignal } {
        this.#controller?.abort();
        const controller = new AbortController();
        this.#controller = controller;
        return { asked: ++this.#asked, signal: AbortSignal.any([controller.signal, stop]) };
    }

    /** @internal Whether ask `asked` is the newest, whose answer is drawn. */
    answers(asked: number): boolean {
        return asked === this.#asked;
    }

    /** @internal Aborts the ask on its way, whose answer is then dropped. */
    stopAsking(): void {
        this.#asked++;
        this.#controller?.abort();
    }
}

/** The chart of one of the Board's pivots (ADR-0895): made from that pivot's source and layout as they stand, by the Board as
 * it is drawn. What the user changes in it is kept here, in the data's terms. */
export class BoundPivotChartView {
    #pivot: BoundPivotView | undefined;

    /** What kind of view it is. */
    readonly kind = 'pivotChart';
    /** The view as the Board writes it. */
    readonly view: BoardPivotChartView;
    /** The keys of the series the user hid, in order: a new array each time it changes (ADR-0272). */
    hiddenSeries: readonly string[] = Object.freeze([]);
    /** The range the user narrowed the chart to, or undefined for the whole (ADR-0273). A new layout of the pivot returns it to
     * the whole, since a position is then another place in the report. */
    range: ChartRange | undefined;
    /** The axis the user switched to, or undefined for the declared one (ADR-0251). */
    scale: AxisScale | undefined;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}. */
    constructor(view: BoardPivotChartView) {
        this.view = view;
    }

    /** The pivot it is the chart of. */
    get pivot(): BoundPivotView {
        if (this.#pivot === undefined) throw new Error(`Internal: chart '${this.view.id}' follows no pivot yet.`);
        return this.#pivot;
    }

    /** What the user changed, or undefined where nothing is. */
    get change(): BoardChartChange | undefined {
        const change = new BoardChartChange(this.hiddenSeries, this.range, this.scale);
        return change.isNone ? undefined : change;
    }

    /** A series hidden or shown from the legend (ADR-0271). */
    changeVisibility(key: string, hidden: boolean): void {
        this.hiddenSeries = seriesHidden(this.hiddenSeries, key, hidden);
    }

    /** The range narrowed, or returned to the whole with undefined (ADR-0273). */
    changeRange(range: ChartRange | undefined): void {
        this.range = range === undefined ? undefined : Object.freeze({ ...range });
    }

    /** The axis switched under Chart Filters (ADR-0251). */
    changeScale(scale: AxisScale): void {
        this.scale = scale;
    }

    /** @internal A part of a Diff already fitted to this view. */
    layOver(change: BoardChartChange): void {
        this.hiddenSeries = change.hiddenSeries;
        this.range = change.range;
        this.scale = change.scale;
    }

    /** @internal Follows `pivot` from now on. */
    follow(pivot: BoundPivotView): void {
        this.#pivot = pivot;
        pivot.tells(this);
    }

    /** @internal Its pivot has a new layout. */
    laidOut(): void {
        this.range = undefined;
    }
}

// The hidden series with `key` hidden or shown: its keys once each, in order, and the same array where nothing changed.
function seriesHidden(were: readonly string[], key: string, hidden: boolean): readonly string[] {
    if (were.includes(key) === hidden) return were;
    return new BoardChartChange(hidden ? [...were, key] : were.filter(k => k !== key)).hiddenSeries;
}

// A point by what names it: a Chart Spec's Row Keys are text.
const pointKey = ({ seriesId, position, row }: SelectedPoint): string => JSON.stringify([seriesId, position, row]);

// A chart reads only what its inputs declare or compute: a column the source has beside them is not there for it (ADR-0341).
function readChart(view: BoardChartView, bound: ReadonlyMap<string, Snapshot>, inputs: ReadonlyMap<string, BoardInput>, path: string,
    narrowed: ((name: string) => readonly number[]) | undefined, opened: readonly string[]): ChartSpecReading {
    try {
        return readChartSpec(view.spec, name => {
            const snapshot = bound.get(name);
            const input = inputs.get(name);
            return snapshot === undefined || input === undefined ? undefined : declaredChartData(snapshot, input, narrowed?.(name));
        }, { opened });
    } catch (error) {
        if (!(error instanceof ChartSpecRefusedError)) throw error;
        throw new BoardRefusedError(error.path === '' ? path : `${path}.${error.path}`, error.message, { cause: error });
    }
}

/** A Figure View (ADR-0760): its figure over the rows its `where` keeps of those its links let through, and what it is
 * compared with; computed over Snapshots, or asked of the source its input is held at on a server. */
export class BoundFigureView {
    readonly #locale: string;
    #answers: FigureAnswers | undefined;
    #asked = 0;
    #controller: AbortController | undefined;

    /** What kind of view it is. */
    readonly kind = 'figure';
    /** The view as the Board writes it. */
    readonly view: BoardFigureView;
    /** Whether its input, or its comparison's, is held on a server, whose source is asked again as it is narrowed. */
    readonly served: boolean;
    /** The figure as shown, a new object each time it is computed; undefined while its source has not answered yet, or
     * did not answer. */
    shown: FigureShown | undefined;
    /** Why its source did not answer, or undefined. */
    failure: string | undefined;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}. */
    constructor(view: BoardFigureView, served: boolean, locale: string) {
        this.view = view;
        this.served = served;
        this.#locale = locale;
    }

    /** @internal The figure as shown, its numbers written in the invariant culture, as an AI is told it. */
    get said(): FigureShown | undefined {
        return this.#answers === undefined ? undefined : figureShown(this.view.figure, this.#answers, 'invariant');
    }

    /** @internal Takes the figure, and what stands under it. */
    show(answers: FigureAnswers): void {
        this.#answers = answers;
        this.shown = figureShown(this.view.figure, answers, this.#locale);
        this.failure = undefined;
    }

    /** @internal Says why there is no figure. */
    fail(failure: string): void {
        this.#let();
        this.failure = failure;
    }

    /** @internal An ask begun, which lets go of the figure of other rows: its number, and the signal that aborts it. */
    ask(stop: AbortSignal): { readonly asked: number; readonly signal: AbortSignal } {
        this.#controller?.abort();
        const controller = new AbortController();
        this.#controller = controller;
        this.#let();
        return { asked: ++this.#asked, signal: AbortSignal.any([controller.signal, stop]) };
    }

    /** @internal Whether ask `asked` is the newest, whose answer is shown. */
    answers(asked: number): boolean {
        return asked === this.#asked;
    }

    /** @internal Drops the ask on its way: the Board is let go. */
    stopAsking(): void {
        this.#controller?.abort();
        this.#asked++;
    }

    #let(): void {
        this.#answers = undefined;
        this.shown = undefined;
        this.failure = undefined;
    }
}
