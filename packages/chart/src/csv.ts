// What a chart shows, as CSV (ticket 07): the series and range left after the Chart Filters, every point
// before Thinning (ADR-0254), each value with the digits it was handed in with. Invariant, unformatted, a
// byte-order mark first so Excel reads it as UTF-8; a missing value is an empty field, never a zero. The
// port of the C# engine's `ChartCsv`, held to it by the shared cases under tests/cases/chart/.
import { edgesOf } from './bin-edges';
import { clockOf, finerClock, momentText, wholeDay } from './day-numbers';
import { ChartDefinition } from './definition';
import { isWhole } from './distributions';
import { writeEvent } from './event-marks';
import { forecastAt, standForecastAt } from './forecast';
import { roundTrip } from './invariant-text';
import type { ChartMetrics, ChartView } from './metrics';
import type { ChartAxis, ChartPart, ChartPoint, ChartSeries, ChartValue, DistributionBox, EventMark, NodeDrawing, PriceBar, ProfileColumn, SeriesInterval } from './model';
import { defined, elementAt, unreachable } from './must';
import { firstBy } from './numbers';
import { flowsOf } from './flows';
import { doneOf, isMilestone, isWithin, lengthSaid, planIn, reachOfTask } from './tasks';
import { graphOfNodes, hasDetail, hasValues, treeOf, valueOf } from './nodes';
import { partsOf } from './parts';
import { profileName } from './point-labels';
import { hasOpen } from './price-ranges';
import { profilesOf } from './profiles';
import { frameOf, quotesOf } from './scene';
import { sample, segmentAt } from './series-drawing';
import { invariantText, labelName, standsAt, toNumber, writeObject } from './values';
import { partOf, walkOf } from './walks';

/** A table of what the chart shows: a header and rows of invariant text. */
export interface ChartTable {
    /** The column headers: the axis' title, then a column per series. */
    readonly header: readonly string[];
    /** A row per position. */
    readonly rows: readonly (readonly string[])[];
}

const bom = '﻿';

/** How a chart's CSV is written. */
export interface ChartCsvOptions {
    /**
     * Puts a single quote (`'`) before every field a spreadsheet would read as a formula: one that begins with `=`,
     * `+`, `-` or `@`, their full-width forms, a tab, a carriage return or a line feed, and is not a number, so
     * `-5` and `1.5E-7` are written as they are (ADR-0591). Headers, series names, labels and point names are fields
     * too. Off unless asked: it changes the text the file carries, and a file read back by a program keeps the quote.
     */
    readonly sanitizeFormulas?: boolean;
}

/**
 * A row per point, after a byte-order mark: Series, the axis' title, Value, Kind (quoted, interpolated,
 * extrapolated, forecast; a Price Range's columns are "price range", a Distribution's "distribution", a Span's "span", an Interval's bounds "interval", what an Amount is read against "target"; a Change's are change,
 * total and sum, a forecast's too) and Method (the Segment's, or what a forecast is). Its empty Value is only ever a missing one, but in the rows after the points: one per
 * Event Mark in the range (ADR-0815), its name as the Series, of the Kind "event", which has no value.
 */
export function chartCsvLong(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}, options: ChartCsvOptions = {}): string {
    const row = rowOf(options);
    const axis = definition.axis;
    const named = definition.series.some(s => s.kind === 'observation');
    if (definition.profiles !== undefined) {
        return bom + longRows(definition, metrics, view).map(row).join('');
    }
    if (definition.parts !== undefined) {
        return bom + longParts(definition, metrics, view).map(row).join('');
    }
    if (definition.flows !== undefined) {
        return bom + longFlows(definition, metrics, view).map(row).join('');
    }
    if (definition.nodes !== undefined) {
        return bom + longNodes(definition, definition.nodes, metrics, view).map(row).join('');
    }
    if (definition.tasks !== undefined) {
        return bom + [taskColumns.map(([header]) => header), ...taskRows(definition, metrics, view).map(r => taskColumns.map(([, value]) => value(r)))].map(row).join('');
    }
    let csv = bom + row(named ? ['Series', 'Point', axisTitle(axis), 'Value', 'Kind', 'Method'] : ['Series', axisTitle(axis), 'Value', 'Kind', 'Method']);
    for (const [s, points] of shown(definition, metrics, view)) {
        // An Observation's bounds follow each of its points, one a row (ADR-0304).
        if (s.kind === 'observation') {
            for (const [p, i] of observed(s, points)) {
                csv += row([s.name, nameOf(p), position(axis, p.x), text(p.y), 'observed', '']);
                for (const [iv, which] of [[s.interval, s.xInterval === undefined ? '' : 'y '], [s.xInterval, 'x ']] as const) {
                    if (iv !== undefined) {
                        const b = elementAt(iv.bounds, i);
                        csv += row([`${s.name} ${which}lower (${iv.meaning})`, nameOf(p), position(axis, p.x), text(b.lower), 'interval', '']);
                        csv += row([`${s.name} ${which}upper (${iv.meaning})`, nameOf(p), position(axis, p.x), text(b.upper), 'interval', '']);
                    }
                }
            }
            continue;
        }
        const more = extra(s, points);
        if (more.length > 0) {
            // A Price Range's every row, and an Interval's bounds named by their meaning (ADR-0300, ADR-0303).
            const kind = s.kind === 'priceRange' ? 'price range' : s.kind === 'distribution' || s.kind === 'span' ? s.kind : s.target === undefined ? 'interval' : 'target';
            if (s.kind !== 'priceRange' && s.kind !== 'distribution' && s.kind !== 'span') {
                for (const p of points) {
                    const [pk, pm] = kindOf(s, p.x);
                    csv += row([s.name, position(axis, p.x), text(p.y), pk, pm]);
                }
            }
            for (const [header, values] of more) {
                for (const [x, v] of [...values].toSorted((a, b) => a[0] - b[0])) {
                    csv += row([header, position(axis, x), v, kind, '']);
                }
            }
            continue;
        }
        for (const p of points) {
            const [kind, method] = s.kind === 'change' ? partKind(s, p) : kindOf(s, p.x);
            const tail = [position(axis, p.x), text(p.y), kind, method];
            csv += row(named ? [s.name, nameOf(p), ...tail] : [s.name, ...tail]);
        }
    }
    for (const mark of shownEvents(definition, metrics, view)) {
        const { text: says = '' } = mark;
        csv += row([mark.name, ...(named ? [''] : []), place(axis, mark.at), '', 'event', says]);
    }
    return csv;
}

/**
 * A row per position, a column per series, after a byte-order mark — an Interpolated series' column says
 * so, a series with extrapolated points, or forecast ones (ADR-0812), has a column of its own for them, and a Change has two: its
 * changes, and where its walk stands after each position; a chart with Event Marks in the range has one of what happened, last
 * (ADR-0815). An empty cell cannot tell a missing value from a position the series has no point at; the long form can.
 */
export function chartCsvWide(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}, options: ChartCsvOptions = {}): string {
    const row = rowOf(options);
    const table = chartTable(definition, metrics, view);
    return bom + row(table.header) + table.rows.map(row).join('');
}

/** The wide form's header and rows, unquoted: what "View as table" shows (ADR-0275), the same content as {@link chartCsvWide}. */
export function chartTable(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}): ChartTable {
    const axis = definition.axis;
    if (definition.profiles !== undefined) {
        return rowsTable(definition, metrics, view);
    }
    if (definition.parts !== undefined) {
        return partsTable(definition, metrics, view);
    }
    if (definition.flows !== undefined) {
        return flowsTable(definition, metrics, view);
    }
    if (definition.nodes !== undefined) {
        return nodesTable(definition, definition.nodes, metrics, view);
    }
    if (definition.tasks !== undefined) {
        return tasksTable(definition, metrics, view);
    }
    const all = shown(definition, metrics, view);
    const events = shownEvents(definition, metrics, view);
    // A scatter's points share positions across, so its table is a row per point, never a column per series
    // keyed by position, which would keep one point of each position (ADR-0290).
    if (definition.series.some(s => s.kind === 'observation')) {
        return observations(definition, all, events);
    }
    const columns: Column[] = [];
    for (const [s, points] of all) {
        if (s.kind === 'priceRange' || s.kind === 'distribution' || s.kind === 'span') {
            columns.push(...extra(s, points));
            continue;
        }
        if (s.kind === 'change') {
            columns.push(...walkColumns(s, points));
            continue;
        }
        const main = new Map<number, string>();
        const extrapolated = new Map<number, string>();
        const forecasts = new Map(s.forecasts.map(f => [f.meaning, new Map<number, string>()] as const));
        for (const p of points) {
            const [kind, method] = kindOf(s, p.x);
            const into = kind === 'extrapolated' ? extrapolated : kind === 'forecast' ? defined(forecasts.get(method), method) : main;
            into.set(p.x, text(p.y));
        }
        columns.push([s.interpolated ? `${s.name} (interpolated)` : s.name, main]);
        if (extrapolated.size > 0) {
            columns.push([`${s.name} (extrapolated)`, extrapolated]);
        }
        for (const [meaning, values] of forecasts) {
            if (values.size > 0) {
                columns.push([`${s.name} (${meaning})`, values]);
            }
        }
        columns.push(...extra(s, points));
    }
    const held = new Set(columns.flatMap(([, values]) => [...values.keys()]));
    if (events.length > 0) {
        const happened = new Map<number, string>();
        for (const mark of events) {
            // One with a time on a chart of days has its day's row, and says its time (ADR-0816).
            const at = standsAt(axis, mark.at);
            const says = at === mark.at ? writeEvent(mark) : `${place(axis, mark.at)} ${writeEvent(mark)}`;
            const before = happened.get(at);
            happened.set(at, before === undefined ? says : `${before}; ${says}`);
        }
        columns.push(['Events', happened]);
    }
    const xs = [...new Set(columns.flatMap(([, values]) => [...values.keys()]))].toSorted((a, b) => a - b);
    // A position a column has no value at is an empty cell (ticket 07), which only the long form tells from a missing value.
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- ticket 07: the wide form leaves a position a series has no point at empty
    const rows = xs.map(x => [held.has(x) ? position(axis, x) : place(axis, x), ...columns.map(([, values]) => values.get(x) ?? '')]);
    return frozenTable([axisTitle(axis), ...columns.map(([header]) => header)], rows);
}

// What colours the rows, each a column of the files, which carry every value (ADR-0320).
const coloursOf = (series: readonly ChartSeries[]): string[] => distinct(series.flatMap(s => (s.colourBy === undefined ? [] : [s.colourBy.title])));

const colourOf = ({ colourBy }: ChartSeries, title: string, i: number): ChartValue | null | undefined => (colourBy?.title === title ? elementAt(colourBy.values, i) : undefined);

// A column's value as the files write it: a name of a column of names, or every digit.
const heldIn = ({ names }: ProfileColumn, v: ChartValue | null): string => (v === null || names === undefined ? text(v) : elementAt(names, toNumber(v)));

// A row a row, with a value on each column (ADR-0949).
function rowsTable({ axis, series, profiles }: ChartDefinition, metrics: ChartMetrics, view: ChartView): ChartTable {
    const { visible } = frameOf(new ChartDefinition({ axis, series }), metrics, view);
    const { columns } = defined(profiles, 'how the Profiles are drawn');
    const colours = coloursOf(visible);
    return frozenTable(['Series', 'Row', ...axis.labels.map((_, i) => labelName(axis, i)), ...colours], visible.flatMap(s => profilesOf(s).map(({ values }, i) =>
        [s.name, profileName(s, elementAt(s.points, i)), ...values.map((v, c) => heldIn(elementAt(columns, c), v)), ...colours.map(title => text(colourOf(s, title, i)))])));
}

// The same a value a row: a missing one is an empty Value.
function longRows(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): string[][] {
    const { header, rows } = rowsTable(definition, metrics, view);
    const { length } = definition.axis.labels;
    return [['Series', 'Row', axisTitle(definition.axis), 'Value', 'Kind'], ...rows.flatMap(([series = '', name = '', ...held]) =>
        held.flatMap((value, i) => (i >= length && value === '' ? [] : [[series, name, elementAt(header, i + 2), value, i < length ? 'profile' : 'colour']])))];
}

// The names of a part at every level, an empty one where it ends early (ADR-0950).
const namesAt = ({ axis }: ChartDefinition, s: ChartSeries, { path }: ChartPart): readonly string[] => {
    const names = [s.name, ...path];
    return axis.labels.map((_, i) => (i < names.length ? elementAt(names, i) : ''));
};

const levelsOf = ({ axis }: ChartDefinition): readonly string[] => axis.labels.map((_, i) => labelName(axis, i));

// A part a row, with its names, its value and what colours it (ADR-0950).
function partsTable(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): ChartTable {
    const visible = visibleParts(definition, metrics, view);
    const colours = coloursOf(visible);
    return frozenTable([...levelsOf(definition), defined(definition.parts, 'how the Parts are drawn').title, ...colours], visible.flatMap(s => partsOf(s).map((p, i) =>
        [...namesAt(definition, s, p), text(p.value), ...colours.map(title => text(colourOf(s, title, i)))])));
}

// The same a value a row: a missing one is an empty Value.
function longParts(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): string[][] {
    const { title } = defined(definition.parts, 'how the Parts are drawn');
    return [[...levelsOf(definition), 'Quantity', 'Value', 'Kind'], ...visibleParts(definition, metrics, view).flatMap(s => partsOf(s).flatMap((p, i) => {
        const names = namesAt(definition, s, p);
        const colour = s.colourBy === undefined ? null : elementAt(s.colourBy.values, i);
        return [[...names, title, text(p.value), 'part'], ...(s.colourBy === undefined || colour === null ? [] : [[...names, s.colourBy.title, text(colour), 'colour']])];
    }))];
}

const visibleParts = ({ axis, series, flows, nodes }: ChartDefinition, metrics: ChartMetrics, view: ChartView): readonly ChartSeries[] =>
    frameOf(new ChartDefinition({ axis, series, ...(flows === undefined ? {} : { flows }), ...(nodes === undefined ? {} : { nodes }) }), metrics, view).visible;

// A flow a row, with the names it runs between, its series and its value (ADR-0951).
const flowRows = (definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): readonly string[][] =>
    visibleParts(definition, metrics, view).flatMap(s => flowsOf(s).map(({ from, to, value }) => [from, to, s.name, text(value)]));

const flowsTable = (definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): ChartTable =>
    frozenTable(['From', 'To', 'Series', defined(definition.flows, 'what the Flows are').title], flowRows(definition, metrics, view));

// The same with what the value is beside it: a missing one is an empty Value.
function longFlows(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): string[][] {
    const { title } = defined(definition.flows, 'what the Flows are');
    return [['From', 'To', 'Series', 'Quantity', 'Value', 'Kind'], ...flowRows(definition, metrics, view).map(([from = '', to = '', name = '', value = '']) => [from, to, name, title, value, 'flow'])];
}

// A Node a row: its name, or its name and its Row Key where another has that name; in a tree who is above it, and what the Edge from there says; its second line, its
// series and its value. In a network the Edges between them follow, each from a name to another with what it says as its second line (ADR-0954).
interface NodeRow { readonly name: string; readonly to: string; readonly edge: string; readonly detail: string; readonly series: string; readonly value: string; readonly isEdge: boolean }

function nodeRows(definition: ChartDefinition, drawing: Required<NodeDrawing>, metrics: ChartMetrics, view: ChartView): readonly NodeRow[] {
    // The series by their identities: `frameOf` answers for a definition made anew.
    const shownIds = new Set(visibleParts(definition, metrics, view).map(s => s.id));
    const graph = graphOfNodes(definition.series, drawing);
    const { nodes, edges } = graph;
    const names = new Map<string, number>();
    nodes.forEach(({ node: { name } }) => { const count = names.get(name); names.set(name, count === undefined ? 1 : count + 1); });
    const called = (i: number): string => {
        const { node: { name, row } } = elementAt(nodes, i);
        return names.get(name) === 1 || row === undefined || row === null ? name : `${name} (${writeObject(row)})`;
    };
    const isShown = (i: number): boolean => shownIds.has(elementAt(nodes, i).series.id);
    const above = drawing.as === 'tree' ? treeOf(graph).above : [];
    return [
        ...nodes.flatMap(({ series, node }, i): readonly NodeRow[] => {
            const edge = above[i];
            const own = edge === undefined || edge === null ? null : elementAt(edges, edge);
            return !isShown(i) ? [] : [{
                name: called(i), to: own === null ? '' : called(own.from), edge: own === null || own.text === null ? '' : own.text,
                detail: node.detail !== undefined && hasDetail(node) ? node.detail : '', series: series.name, value: text(valueOf(node)), isEdge: false,
            }];
        }),
        ...(drawing.as === 'tree' ? [] : edges.filter(e => isShown(e.from) && isShown(e.to)).map((e): NodeRow =>
            ({ name: called(e.from), to: called(e.to), edge: '', detail: e.text === null ? '' : e.text, series: '', value: '', isEdge: true }))),
    ];
}

const joinedTitle = ({ as, directed }: Required<NodeDrawing>): string => (as === 'tree' ? 'Under' : directed ? 'To' : 'Joined to');

// A column nothing is in is left out.
function nodesTable(definition: ChartDefinition, drawing: Required<NodeDrawing>, metrics: ChartMetrics, view: ChartView): ChartTable {
    const rows = nodeRows(definition, drawing, metrics, view);
    const isIn = (value: (row: NodeRow) => string): boolean => rows.some(row => value(row) !== '');
    const columns: readonly (readonly [header: string, value: (row: NodeRow) => string])[] = [
        ['Name', r => r.name], [joinedTitle(drawing), r => r.to], ...(isIn(r => r.edge) ? [['Edge', (r: NodeRow) => r.edge] as const] : []),
        ...(isIn(r => r.detail) ? [['Detail', (r: NodeRow) => r.detail] as const] : []), ['Series', r => r.series],
        ...(hasValues(definition.series) ? [[drawing.title, (r: NodeRow) => r.value] as const] : []),
    ];
    return frozenTable(columns.map(([header]) => header), rows.map(r => columns.map(([, value]) => value(r))));
}

// The same with what each row is, and what its value is beside it: an empty Value beside a Quantity is a missing one.
function longNodes(definition: ChartDefinition, drawing: Required<NodeDrawing>, metrics: ChartMetrics, view: ChartView): string[][] {
    const quantity = hasValues(definition.series) ? drawing.title : '';
    return [['Name', joinedTitle(drawing), 'Edge', 'Detail', 'Series', 'Quantity', 'Value', 'Kind'],
        ...nodeRows(definition, drawing, metrics, view).map(r => [r.name, r.to, r.edge, r.detail, r.series, r.isEdge ? '' : quantity, r.value, r.isEdge ? 'edge' : 'node'])];
}

// A task a row (ADR-0962), those in the range shown whole: the heading and the row it stands in, from when to when and how long, how far it is done, what is written in it, what it waits
// for, its series, and whether it is a task, one without an end yet or a milestone. What happened follows, an Event Mark a row.
interface TaskFileRow {
    readonly group: string;
    readonly name: string;
    readonly from: string;
    readonly to: string;
    readonly length: string;
    readonly done: string;
    readonly label: string;
    readonly waits: string;
    readonly series: string;
    readonly kind: string;
}

const taskColumns: readonly (readonly [header: string, value: (row: TaskFileRow) => string])[] = [
    ['Group', r => r.group], ['Task', r => r.name], ['From', r => r.from], ['To', r => r.to], ['Length', r => r.length], ['Done', r => r.done], ['Label', r => r.label],
    ['Waits for', r => r.waits], ['Series', r => r.series], ['Kind', r => r.kind],
];

function taskRows(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): readonly TaskFileRow[] {
    const { visible, from, to } = frameOf(definition, metrics, view);
    const { axis } = definition;
    const { tasks, links } = planIn(definition);
    const none = { group: '', to: '', length: '', done: '', label: '', waits: '', series: '' };
    return [
        ...tasks.flatMap(({ series, task }, i): readonly TaskFileRow[] => {
            if (!visible.includes(series) || !isWithin(axis, reachOfTask(axis, task), from, to)) {
                return [];
            }
            const { group = '', label = '' } = task;
            const [length, done] = [lengthSaid(axis, task), doneOf(task)];
            const waits = links.filter(l => l.to === i).map(l => elementAt(tasks, l.from).task.name).join('; ');
            return [{
                group, name: task.name, from: position(axis, task.from), to: task.to === null || isMilestone(task) ? '' : position(axis, task.to), length: length === null ? '' : length,
                done: done === null ? '' : roundTrip(done), label, waits, series: series.name, kind: isMilestone(task) ? 'milestone' : task.to === null ? 'no end yet' : 'task',
            }];
        }),
        ...shownEvents(definition, metrics, view).map((mark): TaskFileRow => ({ ...none, name: writeEvent(mark), from: place(axis, mark.at), kind: 'event' })),
    ];
}

// A column nothing is in is left out, and so is the kind where every row is a task that has ended.
function tasksTable(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView): ChartTable {
    const rows = taskRows(definition, metrics, view);
    const usual = new Set(['Task', 'From', 'To', 'Series']);
    const columns = taskColumns.filter(([header, value]) => usual.has(header) || rows.some(r => value(r) !== '' && value(r) !== 'task'));
    return frozenTable(columns.map(([header]) => header), rows.map(r => columns.map(([, value]) => value(r))));
}

/** The horizontal axis' title in the files and the summary: its own, or what its positions are. */
export function axisTitle(axis: ChartAxis): string {
    return axis.title.length > 0 ? axis.title : axis.values === 'dates' ? 'Date' : 'X';
}

type Column = readonly [header: string, values: ReadonlyMap<number, string>];

type Shown = readonly [series: ChartSeries, points: readonly ChartPoint[]];

// The Event Marks in the range shown, in the order of their positions; one about a series is hidden with it (ADR-0815).
function shownEvents(d: ChartDefinition, metrics: ChartMetrics, view: ChartView): readonly EventMark[] {
    const { visible, from, to } = frameOf(d, metrics, view);
    return visible.length === 0 ? []
        : d.eventMarks.filter(m => standsAt(d.axis, m.at) >= from && standsAt(d.axis, m.at) <= to && (m.series === undefined || visible.some(s => s.id === m.series))).toSorted((a, b) => a.at - b.at);
}

function frozenTable(header: readonly string[], rows: readonly (readonly string[])[]): ChartTable {
    return Object.freeze({ header: Object.freeze([...header]), rows: Object.freeze(rows.map(r => Object.freeze([...r]))) });
}

// The visible series and the points each shows: those in range, or a sampled series' samples.
function shown(d: ChartDefinition, metrics: ChartMetrics, view: ChartView): Shown[] {
    const { axis, visible, from, to, devicePixels } = frameOf(d, metrics, view);
    return visible.map(s => [s, s.kind === 'change'
        // A sum is written as what it comes to (ADR-0751).
        ? walkOf(s).filter(step => step.x >= from && step.x <= to).map(step => ({ x: step.x, y: step.value, part: step.part }))
        : s.sampler === undefined ? s.points.filter(p => p.x >= from && p.x <= to)
        : sample(s.sampler, s.segments, from, to, devicePixels, quotesOf(s, visible), axis.effectiveScale === 'logarithmic')]);
}

// A scatter's table, a row per point, with a lower and an upper column for each quantity that has an
// interval: named by its meaning when every series means the same, else with the meaning in a column of its
// own (ADR-0304).
function observations(d: ChartDefinition, all: readonly Shown[], events: readonly EventMark[]): ChartTable {
    const title = axisTitle(d.axis);
    const header = ['Series', 'Point', title, 'Value'];
    const observing = all.filter(([s]) => s.kind === 'observation').map(([s]) => s);
    const quantities: { readonly of: (s: ChartSeries) => SeriesInterval | undefined; readonly plain: boolean }[] = [];
    for (const [of, name] of [[(s: ChartSeries) => s.interval, 'Value'], [(s: ChartSeries) => s.xInterval, title]] as const) {
        const meanings = distinct(observing.flatMap(s => {
            const iv = of(s);
            return iv === undefined ? [] : [iv.meaning];
        }));
        const [meaning] = meanings;
        if (meaning === undefined) {
            continue;
        }
        const plain = meanings.length > 1 || observing.some(s => of(s) === undefined);
        header.push(...(plain ? [`${name} lower`, `${name} upper`, `${name} interval`] : [`${name} lower (${meaning})`, `${name} upper (${meaning})`]));
        quantities.push({ of, plain });
    }
    // A colour or a size read from a column is a column of the file: files carry every value (ADR-0320).
    const scales = distinct(observing.flatMap(s => [s.colourBy?.title, s.sizeBy?.title].filter(t => t !== undefined)));
    header.push(...scales);
    // So is a column the tooltip says (ADR-0321).
    const details = distinct(observing.flatMap(s => s.details.map(x => x.title)).filter(t => !scales.includes(t)));
    header.push(...details);
    const rows: string[][] = [];
    for (const [s, points] of all) {
        for (const [p, i] of observed(s, points)) {
            const r = [s.name, nameOf(p), position(d.axis, p.x), text(p.y)];
            for (const { of, plain } of quantities) {
                const iv = s.kind === 'observation' ? of(s) : undefined;
                const b = iv === undefined ? undefined : elementAt(iv.bounds, i);
                r.push(b === undefined ? '' : text(b.lower), b === undefined ? '' : text(b.upper));
                if (plain) {
                    r.push(iv === undefined ? '' : iv.meaning);
                }
            }
            for (const t of scales) {
                const values = s.colourBy?.title === t ? s.colourBy.values : s.sizeBy?.title === t ? s.sizeBy.values : undefined;
                r.push(values === undefined ? '' : text(elementAt(values, i)));
            }
            for (const t of details) {
                const detail = s.details.find(x => x.title === t);
                const v = detail === undefined ? null : elementAt(detail.values, i);
                r.push(v === null ? '' : v);
            }
            rows.push(r);
        }
    }
    // A node series lists its edges after its nodes (ADR-0321).
    for (const [s] of all.filter(([series]) => series.edges.length > 0)) {
        for (const e of s.edges) {
            const r = [s.name, `edge ${writeObject(e.from)} → ${writeObject(e.to)}`];
            while (r.length < header.length) {
                r.push('');
            }
            rows.push(r);
        }
    }
    // What happened comes last, each named where a point is (ADR-0815).
    for (const mark of events) {
        const r = ['Events', writeEvent(mark), place(d.axis, mark.at)];
        while (r.length < header.length) {
            r.push('');
        }
        rows.push(r);
    }
    return frozenTable(header, rows);
}

// The points shown with their rows: an Observation's every point in range, a sampled series' samples (row -1).
function observed(s: ChartSeries, points: readonly ChartPoint[]): (readonly [point: ChartPoint, row: number])[] {
    if (s.kind !== 'observation' || s.sampler !== undefined) {
        return points.map(p => [p, -1] as const);
    }
    const kept = new Set(points);
    return s.points.flatMap((p, i) => (kept.has(p) ? [[p, i] as const] : []));
}

// A walk's changes, and where it stands after each position (ADR-0751), and the same again for each thing its forecasts are (ADR-0812).
function walkColumns(s: ChartSeries, points: readonly ChartPoint[]): Column[] {
    const xs = new Set(points.map(p => p.x));
    const steps = walkOf(s).filter(step => xs.has(step.x));
    return [undefined, ...distinct(s.forecasts.map(f => f.meaning))].flatMap((meaning): Column[] => {
        const changes = steps.filter(step => step.part === 'change' && forecastAt(s, step.x)?.meaning === meaning);
        const stands = steps.filter(step => standForecastAt(s, step.x)?.meaning === meaning);
        const says = meaning === undefined ? '' : ` (${meaning})`;
        return changes.length + stands.length === 0 && meaning !== undefined ? [] : [
            [`${s.name} change${says}`, new Map(changes.map(step => [step.x, text(step.value)] as const))],
            [`${s.name}${says}`, new Map(stands.map(step => [step.x, text(step.stands)] as const))],
        ];
    });
}

// The columns a series carries beyond its points: a Price Range's open, high, low, close and volume, a Distribution's figures, a Span's two ends, and an
// Interval's lower and upper bounds, each named by its meaning.
function extra(s: ChartSeries, points: readonly ChartPoint[]): Column[] {
    const xs = new Set(points.map(p => p.x));
    const columns = (cols: readonly (readonly [name: string, value: (x: number) => string])[]): Column[] =>
        cols.map(([name, value]) => [`${s.name} ${name}`, new Map([...xs].map(x => [x, value(x)] as const))]);
    if (s.kind === 'priceRange') {
        const bars = new Map(s.bars.filter(b => xs.has(b.x)).map(b => [b.x, b] as const));
        const bar = (x: number): PriceBar => defined(bars.get(x), `the row of ${roundTrip(x)}`);
        const cols: (readonly [string, (x: number) => string])[] = [];
        if (hasOpen(s.bars)) {
            cols.push(['open', x => text(bar(x).open)]);
        }
        cols.push(['high', x => text(bar(x).high)], ['low', x => text(bar(x).low)], ['close', x => text(bar(x).close)]);
        if (s.bars.some(b => b.volume !== undefined && b.volume !== null)) {
            cols.push(['volume', x => text(bar(x).volume)]);
        }
        return columns(cols);
    }
    if (s.distribution !== undefined) {
        const boxes = new Map(s.distribution.boxes.filter(b => xs.has(b.x)).map(b => [b.x, b] as const));
        const of = (figure: (box: DistributionBox) => ChartValue | null | undefined) => (x: number): string => text(figure(defined(boxes.get(x), `the box at ${roundTrip(x)}`)));
        const beyond = [...boxes.values()].some(b => b.beyond !== undefined && b.beyond.length > 0);
        // The values beyond the whiskers are too many for a table: how far they reach, and how many they are (ADR-0907).
        const end = (furthest: (a: number, b: number) => boolean, whisker: 'low' | 'high') => of(b => (b[whisker] === null ? null
            : firstBy([b[whisker], ...(b.beyond === undefined ? [] : b.beyond)], toNumber, furthest)));
        return columns([
            ...(beyond ? [['lowest', end((a, b) => a < b, 'low')] as const] : []),
            ['lower whisker', of(b => b.low)], ['lower quartile', of(b => b.lowerQuartile)], ['median', of(b => b.median)], ['upper quartile', of(b => b.upperQuartile)], ['upper whisker', of(b => b.high)],
            ...(beyond ? [['highest', end((a, b) => a > b, 'high')] as const, ['values beyond the whiskers', of(b => (isWhole(b) && b.beyond !== undefined ? b.beyond.length : null))] as const] : []),
            ...([...boxes.values()].some(b => b.mean !== undefined && b.mean !== null) ? [['mean', of(b => b.mean)] as const] : []),
            ...([...boxes.values()].some(b => b.count !== undefined && b.count !== null) ? [['values', of(b => b.count)] as const] : []),
        ]);
    }
    if (s.spans !== undefined) {
        const spans = new Map(s.spans.filter(b => xs.has(b.x)).map(b => [b.x, b] as const));
        const { from, to } = s.ends === undefined ? { from: 'from', to: 'to' } : s.ends;
        const of = (end: 'from' | 'to') => (x: number): string => text(defined(spans.get(x), `the span at ${roundTrip(x)}`)[end]);
        return columns([[from, of('from')], [to, of('to')]]);
    }
    if (s.target !== undefined) {
        const against = new Map(s.target.values.map(t => [t.x, t.value] as const));
        return columns([[s.target.name, x => text(against.get(x))]]);
    }
    const iv = s.interval;
    if (iv !== undefined) {
        const bounds = new Map(iv.bounds.filter(b => xs.has(b.x)).map(b => [b.x, b] as const));
        return columns([
            [`lower (${iv.meaning})`, x => {
                const b = bounds.get(x);
                return b === undefined ? '' : text(b.lower);
            }],
            [`upper (${iv.meaning})`, x => {
                const b = bounds.get(x);
                return b === undefined ? '' : text(b.upper);
            }],
        ]);
    }
    return [];
}

// A step of a walk is the part of it that it is (ADR-0751), and a forecast one says what it is as its method (ADR-0812).
function partKind(s: ChartSeries, p: ChartPoint): readonly [kind: string, method: string] {
    const part = forecastAt(s, p.x);
    return [partOf(p), part === undefined ? '' : part.meaning];
}

function kindOf(s: ChartSeries, x: number): readonly [kind: string, method: string] {
    if (s.kind === 'observation') {
        return ['observed', ''];
    }
    const part = forecastAt(s, x);
    if (part !== undefined) {
        return ['forecast', part.meaning];
    }
    const g = segmentAt(s, x);
    if (g !== undefined && g.extrapolated === true) {
        return ['extrapolated', g.method];
    }
    return [s.interpolated ? 'interpolated' : 'quoted', g === undefined ? '' : g.method];
}

// A value as the files write it: invariantly with every digit, a missing one as an empty field (ticket 07).
function text(v: ChartValue | null | undefined): string {
    return v === null || v === undefined ? '' : invariantText(v);
}

// A point's name, a point with none an empty field.
function nameOf(p: ChartPoint): string {
    return p.name === undefined ? '' : p.name;
}

// A series' position as the files write it: one in bins by its bin's edges, as the chart says it (ADR-0903).
const position = (axis: ChartAxis, x: number): string => (axis.binWidth === undefined ? place(axis, x) : edgesOf(x, axis.binWidth).map(roundTrip).join(' – '));

// A place on the axis as the files write it: a date as yyyy-MM-dd, with its time where it has one (ADR-0816), a category by its label, a number with every digit.
function place(axis: ChartAxis, x: number): string {
    switch (axis.values) {
        case 'dates':
            return momentText(x, finerClock(axis.clock, clockOf(x)));
        case 'labels': {
            const i = wholeDay(x);
            if (axis.labels[i] === undefined) {
                throw new RangeError(`${roundTrip(x)} is not one of the axis' ${String(axis.labels.length)} labels.`);
            }
            return labelName(axis, i);
        }
        case 'numbers':
            return roundTrip(x);
        default:
            return unreachable(axis.values);
    }
}

// A row of fields, each made safe for a spreadsheet first when asked (ADR-0591), then quoted where CSV needs it.
function rowOf(options: ChartCsvOptions): (fields: readonly string[]) => string {
    const made = options.sanitizeFormulas === true ? (f: string) => field(formulaSafe(f)) : field;
    return fields => `${fields.map(made).join(',')}\r\n`;
}

function field(f: string): string {
    return /[,"\r\n]/.test(f) ? `"${f.replaceAll('"', '""')}"` : f;
}

// What a spreadsheet reads as the start of a formula, as AG Grid's sanitizeFormulas and OWASP list it; a number is
// a value whatever its sign, as the file writes it.
const formulaStart = /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n]/;
const plainNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function formulaSafe(f: string): string {
    return formulaStart.test(f) && !plainNumber.test(f) ? `'${f}` : f;
}

function distinct(values: readonly string[]): string[] {
    return [...new Set(values)];
}
