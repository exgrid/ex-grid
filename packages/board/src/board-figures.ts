// The key figures of a bound Board, as its views show them (ADR-0761): what draw_board's answer ends with, so that the
// AI says the numbers the user is looking at. C#'s BoardFigures, held to the same words by the shared cases.

import { buildScene, chartFigures, ChartRefusedError, periodStart, sketchesSaid, surfaceFigures } from '@ex-grid/chart';
import { aggregatePartsOf, AggregateAccumulator, jsonDoubleText, type Aggregation, type SnapshotColumn } from '@ex-grid/data';
import { computeSnapshotPivot, createPivotLayout, type PivotLayout, type PivotReport } from '@ex-grid/pivot-engine';
import { valueJson } from './board-output';
import type { BoundBoard, BoundChartView, BoundFigureView, BoundGridView, BoundPivotView, BoundView } from './bound-board';
import { extremesOf, isPercent, textOf, type FigureTrendPoint, type FigureTrendShown } from './figure';
import { trendAxis } from './figure-spec';
import { drawnHeader, isNumberKind, specColumn } from './grid-view-spec';
import { defined, elementAt, unreachable } from './must';
import { columnsIn, integerFormat, pathTexts, type ShapedGroupRow, type ShapedTotalRow } from './shaped-grid';
import { sheetFigures } from './sheet-said';
import { foldSnapshotValue } from './snapshot-values';
import { and, count, grouped, label, oneLine } from './words';

/** How many figures a pivot's report is told whole up to. */
const wholeReport = 60;
/** How many of its outermost Items a larger one is told by, and of its outermost groups a grid. */
const outermost = 10;
/** How many value columns a larger one is told across; past them, by its grand total's. */
const across = 6;
/** How many number columns of a grid are told. */
const numberColumns = 12;
/** How many rows the user filled in are told. */
const filledRows = 20;
/** How many series of a chart are told. */
const seriesTold = 8;

const elsewhere = 'computed where its data is held, on a server, so its figures are not told here.';

/**
 * The key figures of a Board, as its views show them now (ADR-0761): a line for each view in the layout's order, a
 * pivot's followed by its report as a table, and a grid's that gathers or totals its rows by the figures of its outermost
 * groups and of its total (ADR-0801). What the user changed is in them, and what a link narrows. A view over a
 * source held on a server is said to be, except a Figure View, whose answer the Board holds. Written in the invariant
 * culture, whatever locale the Board is drawn in; no row of the data is in it, and its length is bounded by what the
 * Board shows. The counterpart of C#'s `BoardSpec.SayFigures`.
 */
export function sayFigures(bound: BoundBoard): string {
    const lines = bound.board.layout.flatMap(row => row.cells).map(cell => {
        const view = bound.view(cell.view);
        const { id, title } = view.view;
        return `- ${title === '' ? id : `${id} ("${oneLine(title)}")`}${told(view)}`;
    });
    return ['Figures, as the views show them:', ...lines, ...enteredLines(bound)].join('\n');
}

// What the user has filled in (ADR-0806), a row a line by its key: theirs to say, and what the AI is asked about next.
function enteredLines(bound: BoundBoard): string[] {
    return bound.board.inputs.flatMap(input => {
        const rows = bound.enteredRows(input.name);
        if (rows.length === 0) return [];
        const read = defined(bound.readBy(input.name), `input '${input.name}'`);
        const said = (name: string, row: number): string => {
            const column = read.column(name);
            return `${oneLine(name)} ${label(valueJson(column.valueAt(row), column.kind, text => text, jsonDoubleText))}`;
        };
        const lines = rows.slice(0, filledRows).map(row => {
            const values = input.entered.filter(column => bound.isEntered(input.name, row, column.name)).map(column => said(column.name, row));
            return `  - ${input.key.map(name => said(name, row)).join(', ')}: ${values.join('; ')}`;
        });
        return [`- filled in by the user, ${count(rows.length, 'row')} of ${oneLine(input.name)}${rows.length > filledRows ? `, the first ${String(filledRows)}` : ''}:`, ...lines];
    });
}

function told(view: BoundView): string {
    switch (view.kind) {
        case 'grid': return grid(view);
        case 'pivot': return pivot(view);
        case 'chart': return chart(view);
        // Said once, under the pivot (ADR-0895).
        case 'pivotChart': return `: the figures of ${oneLine(view.view.chart.pivot)}.`;
        case 'figure': return figure(view);
        case 'sheet': return sheetFigures(view);
        default: return unreachable(view);
    }
}

function figure(view: BoundFigureView): string {
    const { said, failure } = view;
    if (failure !== undefined) return `: no figure. ${oneLine(failure)}`;
    if (said === undefined) return ': its source has not answered yet.';
    const parts = [`${said.text}${over(said.rowCount)}`];
    for (const { label: name, text, rowCount, difference } of said.compared) {
        parts.push(`${oneLine(name)} ${text}${over(rowCount)}${difference === undefined ? '' : `, difference ${difference}`}`);
    }
    if (said.trend !== undefined) parts.push(`trend along ${trendAxis(defined(view.view.figure.trend, 'the trend'))}: ${trendSaid(said.trend)}`);
    return `: ${parts.join('; ')}.`;
}

function over(rows: number): string {
    return rows === 0 ? '' : `, over ${count(rows, 'row')}`;
}

// A trend as a chart's series is told: how many values, the first, the last, the least and the greatest.
function trendSaid({ points, scale }: FigureTrendShown): string {
    const valued = points.filter(point => point.value !== undefined);
    const [first] = valued;
    const last = valued.at(-1);
    const ends = extremesOf(valued);
    if (first === undefined || last === undefined || ends === undefined) return oneLine(scale).replace(/\.$/u, '');
    return valued.length === 1 ? `1 value, ${pointSaid(first)}`
        : `${count(valued.length, 'value')}, first ${pointSaid(first)}, last ${pointSaid(last)}, least ${pointSaid(ends.least)}, greatest ${pointSaid(ends.greatest)}`;
}

function pointSaid({ text, at }: FigureTrendPoint): string {
    return `${text} at ${label(at)}`;
}

function grid(view: BoundGridView): string {
    const { snapshot } = view;
    if (snapshot === undefined) return `: ${elsewhere}`;
    const { grid: spec } = view.view;
    const { window } = view.source.snapshot();
    // Every row the grid holds is under one of its outermost groups, open or closed; without groups each is in the window.
    const groups = window.filter(row => row.kind === 'group').filter(row => row.level === 0);
    const rows = (spec.groupBy.length === 0 ? window.filter(row => row.kind === 'detail') : groups.flatMap(group => group.rows)).map(row => row.at);
    const parts = [rows.length === snapshot.rowCount ? count(rows.length, 'row') : `${grouped(rows.length)} of ${count(snapshot.rowCount, 'row')}`];
    if (rows.length === 0) return `: ${parts.join('')}.`;
    const shown = view.columns.map(({ name }) => specColumn(spec, name));
    // A column with an Aggregation is told by the table of its figures, below.
    const numbers = shown.flatMap(({ column, kind, format, header: named, aggregation, computed }) => (aggregation === undefined && isNumberKind(kind)
        ? [{ column: snapshot.column(column), named: label(named), format: format === undefined ? integerFormat : format, isRatio: computed?.isRatio === true }] : []));
    for (const { column, named, format, isRatio } of numbers.slice(0, numberColumns)) {
        const figures = summed(column, rows);
        const text = (aggregation: Aggregation) => textOf({ result: figures.read(aggregation), rows: rows.length }, format, 'invariant');
        const least = text('min');
        if (figures.read('min').kind === 'empty') parts.push(`${named} has no value`);
        // Percents do not add up, and no more does a ratio shown another way (ADR-0802).
        else if (isRatio || isPercent(format)) parts.push(`${named} from ${least} to ${text('max')}`);
        else parts.push(`${named} sums to ${text('sum')}, from ${least} to ${text('max')}`);
    }
    if (numbers.length > numberColumns) parts.push(`and ${count(numbers.length - numberColumns, 'more number column')}`);
    const figured = shown.filter(({ aggregation }) => aggregation !== undefined);
    if (figured.length === 0) return `: ${parts.join('; ')}.`;
    const total = window.filter(row => row.kind === 'total');
    const cells = (row: ShapedGroupRow | ShapedTotalRow) => figured.map(({ column }) => {
        const held = row.figures.get(column);
        return held === undefined ? '' : held.text();
    });
    const heads = figured.map(column => label(drawnHeader(column)));
    const [outermostColumn] = spec.groupBy;
    if (outermostColumn === undefined) {
        return `: ${[...parts, 'its total row'].join('; ')}:${lined([heads, ...total.map(cells)])}`;
    }
    // Its outermost groups, the first of them in the order shown, and its grand total, as a larger pivot's items are told.
    const by = label(specColumn(spec, outermostColumn).header);
    const named = pathTexts(spec, columnsIn(snapshot, spec, 'invariant'));
    parts.push(groups.length > outermost ? `the first ${String(outermost)} of ${count(groups.length, 'group')} of ${by}` : `each group of ${by}`);
    return `: ${parts.join('; ')}:${lined([
        [by, ...heads],
        ...groups.slice(0, outermost).map(group => [...named(group).map(label), ...cells(group)]),
        ...total.map(row => ['Total', ...cells(row)]),
    ])}`;
}

function summed(column: SnapshotColumn, rows: readonly number[]): AggregateAccumulator {
    const sum = new AggregateAccumulator(aggregatePartsOf('sum') | aggregatePartsOf('min'));
    for (const row of rows) foldSnapshotValue(sum, column.valueAt(row), column.kind);
    return sum;
}

function pivot(view: BoundPivotView): string {
    if (view.served) return `: ${elsewhere}`;
    if (view.layout.values.length === 0) return ': no values.';
    const data = view.shownData();
    if (data.rowCount === 0) return ': no rows.';
    // Each row its Items' names in full and each Value Field a column, whatever form the view is shown in: a form
    // arranges the figures and changes none.
    const { valuesPosition: _position, ...placed } = view.layout;
    const flat = createPivotLayout({ ...placed, form: 'tabular', repeatItemLabels: true, valuesAxis: 'columns' });
    const whole = computeSnapshotPivot(data, flat, { locale: 'invariant' });
    const values = `, ${and(whole.valueCaptions.map(label))}`;
    const rows = whole.rows.filter(row => row.carriesValues);
    if (rows.length === 0 || whole.valueColumns.length === 0) return `${values}: no figures.`;
    if (rows.length * whole.valueColumns.length <= wholeReport) return `${values}:${table(whole, whole.rows, whole.valueColumns.map((_, c) => c))}`;
    return shortened(data, flat, values);
}

// A larger report: its outermost Items' totals, the first of them in its order, and its grand total.
function shortened(data: Parameters<typeof computeSnapshotPivot>[0], flat: PivotLayout, values: string): string {
    const [outer, ...inner] = flat.rows;
    const rows = outer === undefined ? [] : [{ ...outer, collapsed: inner.length > 0, toggledItems: [] }, ...inner];
    const report = computeSnapshotPivot(data, createPivotLayout({ ...flat, rows, grandTotalRow: true, grandTotalColumn: true }), { locale: 'invariant' });
    const items = report.rows.filter(row => row.role !== 'grandTotal');
    const notes: string[] = [];
    if (outer !== undefined) {
        const field = label(outer.field);
        notes.push(items.length > outermost ? `the first ${String(outermost)} of ${count(items.length, 'item')} of ${field}` : `each item of ${field}`);
    }
    let columns = report.valueColumns.map((_, c) => c);
    if (flat.columns.length > 0 && columns.length > across) {
        const total = columns.filter(c => elementAt(report.valueColumns, c).role === 'grandTotal');
        notes.push(`its ${count(columns.length - total.length, 'column')} told by their total`);
        columns = total;
    }
    return `${values}, ${notes.join(', ')}:${table(report, [...items.slice(0, outermost), ...report.rows.filter(row => row.role === 'grandTotal')], columns)}`;
}

function table(report: PivotReport, rows: PivotReport['rows'], columns: readonly number[]): string {
    const heads = [...report.labelColumns.map(column => label(column.header)), ...columns.map(c => header(report, c))];
    const lines = rows.filter(row => row.carriesValues).map(row => [
        ...row.labels.map(one => (one.text === undefined ? '' : label(one.text))),
        ...columns.map(c => { const value = report.valueAt(row, c); return value === undefined ? '' : value.text; }),
    ]);
    return lined([heads, ...lines]);
}

// Lines of cells, each on its own line under what they are the figures of.
function lined(lines: readonly (readonly string[])[]): string {
    return lines.map(cells => `\n  ${cells.join(' | ')}`.trimEnd()).join('');
}

// A value column's header with those over it, outermost first: `Q3 / Sum of pnl`.
function header(report: PivotReport, at: number): string {
    const spans = report.headerSpans.filter(span => span.firstColumn <= at && at < span.firstColumn + span.columnCount)
        .toSorted((a, b) => b.tier - a.tier).map(span => span.label);
    return [...spans, elementAt(report.valueColumns, at).header].map(label).join(' / ');
}

// Where the chart's range begins and ends: a period is counted back from the last position its series hold (ADR-0939), as the chart counts it.
function stretchOf({ range, reading: { definition } }: BoundChartView): { readonly from?: number | undefined; readonly to?: number | undefined } {
    if (range === undefined) return {};
    if (range.period === undefined || range.from !== undefined) return range;
    let [first, last] = [Infinity, -Infinity];
    for (const { points, tasks = [] } of definition.series) {
        for (const x of [...points.map(p => p.x), ...tasks.flatMap(t => (t.to === null ? [t.from] : [t.from, t.to]))]) [first, last] = [Math.min(first, x), Math.max(last, x)];
    }
    if (first > last) return {};
    const from = periodStart(range.period, last, definition.axis.clock);
    return from <= first ? {} : { from, to: last };
}

// What is drawn on it goes with its figures (ADR-0966): a value the user drew at is theirs to be asked about.
function chart(view: BoundChartView): string {
    const drawn = view.sketches;
    return drawn === undefined || drawn.length === 0 || view.refusal !== undefined ? seriesOf(view) : `${seriesOf(view)} ${oneLine(sketchesSaid(view.reading.definition.axis, drawn))}`;
}

function seriesOf(view: BoundChartView): string {
    if (view.thinned) return `: ${elsewhere}`;
    if (view.refusal !== undefined) return `: not drawn. ${oneLine(view.refusal)}`;
    const { surface } = view.reading;
    if (surface !== undefined) return `: ${oneLine(surfaceFigures(surface))}`;
    const { definition } = view.reading;
    const { scale } = view;
    const { from, to } = stretchOf(view);
    let lines: readonly string[];
    try {
        lines = chartFigures(definition, buildScene(definition, { width: 800, height: 400 }, { view: {
            hidden: view.hiddenSeries,
            ...(from === undefined ? {} : { from }),
            ...(to === undefined ? {} : { to }),
            ...(scale === undefined ? {} : { scale }),
        } }));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0761: a chart its definition refuses is said in the answer, as sayBoard says it; anything else is rethrown
        if (!(error instanceof ChartRefusedError)) throw error;
        return `: not drawn. ${oneLine(error.message)}`;
    }
    if (lines.length === 0) return ': no series shown.';
    const more = lines.length - seriesTold;
    return `: ${lines.slice(0, seriesTold).map(oneLine).join(' ')}${more > 0 ? ` And ${String(more)} more series.` : ''}`;
}
