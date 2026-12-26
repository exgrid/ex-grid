// A bound Board's links and outputs (ADR-0340, Q5 and Q6), as ExBoard.Tests' BoardLinkTests and BoardOutputTests
// hold the C# BoundBoard to them.
import { describe, expect, it } from 'vitest';
import type { SelectedPoint } from '@ex-grid/chart';
import { BoardRefusedError, createSnapshot, ticksFromText, type Snapshot } from '@ex-grid/data';
import { SnapshotPivotSource, textItemKey } from '@ex-grid/pivot-engine';
import {
    bindBoard, boardInput, LinkCondition, readBoard, type BoardDiff, type BoardReading, type BoundBoard, type BoundView, type SelectedRows,
} from '../src/index';

const inputs = `"inputs": {
  "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "text"},
                         {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]},
  "limits": {"columns": [{"name": "desk", "type": "text"}, {"name": "limit", "type": "decimal"}]}}`;

const blotter = '{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "month"}, {"column": "pnl", "format": "#,##0.00"}]}}';
const other = '{"id": "other", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "month"}]}}';
const limits = '{"id": "limits", "grid": {"data": "limits", "columns": [{"column": "desk"}, {"column": "limit", "format": "#,##0"}]}}';
const pivot = '{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}';
const chart = '{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}]}}';

function board(links: string, outputs = ''): BoardReading {
    return readBoard(`{"version": 1, ${inputs}, "views": [${blotter}, ${other}, ${limits}, ${pivot}, ${chart}],
      "layout": [{"views": ["blotter", "other", "limits", "byDesk", "curve"]}], "links": [${links}]${outputs === '' ? '' : `, "outputs": {${outputs}}`}}`);
}

function data(reading: BoardReading): Record<string, Snapshot> {
    const declared = (name: string) => {
        const input = boardInput(reading, name);
        if (input === undefined) throw new Error(`No input '${name}'.`);
        return input;
    };
    return {
        trades: declared('trades').fromJson(`[{"desk": "Rates", "month": "Jan", "pnl": 100, "day": "2026-01-05"},
            {"desk": "Credit", "month": "Feb", "pnl": 200, "day": "2026-01-06"},
            {"desk": "Rates", "month": "Feb", "pnl": 300, "day": "2026-01-07"},
            {"desk": "Credit", "month": "Jan", "pnl": 400, "day": "2026-01-08"},
            {"desk": "FX", "month": "Jan", "pnl": 500, "day": "2026-01-09"}]`),
        limits: declared('limits').fromJson('[{"desk": "rates", "limit": 1000}, {"desk": "Credit", "limit": 2000}, {"desk": "FX", "limit": 3000}]'),
    };
}

/** Whole rows selected, in the order the grid shows them. */
function rows(...shown: number[]): SelectedRows {
    return { ranges: shown.map(topRow => ({ topRow, leftColumn: 0, rowCount: 1, columnCount: 1 })) };
}

const none: SelectedRows = { ranges: [] };

function grid(bound: BoundBoard, id: string) {
    const view: BoundView = bound.view(id);
    if (view.kind !== 'grid') throw new Error(`'${id}' is not a grid.`);
    return view;
}

function desks(bound: BoundBoard, id: string): (string | null)[] {
    return grid(bound, id).source.snapshot().window.filter(row => row.kind === 'detail').map(row => {
        const desk = row.snapshot.column('desk');
        return desk.kind === 'text' ? desk.valueAt(row.at) : null;
    });
}

function link(reading: BoardReading, at = 0) {
    const found = reading.links[at];
    if (found === undefined) throw new Error(`No link at ${at}.`);
    return found;
}

describe('a link (ADR-0340 Q5)', () => {
    it('lets through only the tuples selected, never a cross product of lists', () => {
        const condition = new LinkCondition(['desk', 'month'], [['Rates', 'Jan'], ['Credit', 'Feb'], ['rates', 'jan']]);

        expect(condition.values).toHaveLength(2);
        expect(condition.matches(['Rates', 'Jan'])).toBe(true);
        expect(condition.matches(['CREDIT', 'feb'])).toBe(true);
        expect(condition.matches(['Rates', 'Feb'])).toBe(false);
        expect(condition.matches(['Credit', 'Jan'])).toBe(false);
        expect(condition.matches([null, 'Jan'])).toBe(false);
        expect(new LinkCondition(['desk'], [[null]]).matches([null])).toBe(true);
        expect(new LinkCondition(['pnl'], [[{ mantissa: 1n, scale: 0 }]]).matches([1])).toBe(false);
    });

    it('narrows a grid, a pivot and a chart by a grid\'s selected rows, and a drop restores them (ADR-0011)', () => {
        const reading = board('{"from": "blotter", "to": ["other", "byDesk", "curve", "limits"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        const narrowing = link(reading);
        let told = 0;
        bound.subscribe(() => { told++; });

        const condition = bound.gridCondition(narrowing, rows(0, 2));
        expect(condition?.values).toEqual([['Rates']]);
        bound.narrow(narrowing, condition);

        expect(bound.conditionOf(narrowing)).toBe(condition);
        expect(desks(bound, 'other')).toEqual(['Rates', 'Rates']);
        // Across inputs that share the column, and as the grid's value list compares text.
        expect(desks(bound, 'limits')).toEqual(['rates']);
        const byDesk = bound.view('byDesk');
        expect(byDesk.kind === 'pivot' && byDesk.source instanceof SnapshotPivotSource && byDesk.source.snapshot.rowCount).toBe(2);
        const curve = bound.view('curve');
        expect(curve.kind === 'chart' && curve.reading.definition.series[0]?.points.map(p => Number(p.y))).toEqual([100, 300]);
        expect(told).toBe(1);

        bound.narrow(narrowing, bound.gridCondition(narrowing, none));

        expect(bound.conditionOf(narrowing)).toBeUndefined();
        expect(desks(bound, 'other')).toHaveLength(5);
        expect(byDesk.kind === 'pivot' && byDesk.source instanceof SnapshotPivotSource && byDesk.source.snapshot).toBe(bound.data.get('trades'));
        expect(curve.kind === 'chart' && curve.reading.definition.series[0]?.points).toHaveLength(5);
        expect(told).toBe(2);
    });

    it('narrows on two columns to its own rows: (Rates, Jan) and (Credit, Feb) let through no (Rates, Feb)', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk", "month"]}');
        const bound = bindBoard(reading, data(reading));

        bound.narrow(link(reading), bound.gridCondition(link(reading), rows(0, 1)));

        expect(grid(bound, 'other').source.snapshot().window.filter(row => row.kind === 'detail').map(row => row.at)).toEqual([0, 1]);
    });

    it('reads a selection against the rows as the grid shows them, and refuses one past them', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        grid(bound, 'blotter').source.setSorts([{ column: 'pnl', direction: 'descending' }]);

        expect(bound.gridCondition(link(reading), rows(0))?.values).toEqual([['FX']]);
        expect(bound.gridCondition(link(reading), rows(9))).toBeUndefined();
    });

    it('narrows a view two links reach to what both let through', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk"]}, {"from": "limits", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));

        bound.select('blotter', rows(0, 1));
        expect(desks(bound, 'other')).toEqual(['Rates', 'Credit', 'Rates', 'Credit']);
        bound.select('limits', rows(1));
        expect(desks(bound, 'other')).toEqual(['Credit', 'Credit']);
    });

    it('draws a chart narrowed to no rows with none, never the rows it drew before', () => {
        const reading = board('{"from": "limits", "to": ["curve"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        bound.narrow(link(reading), new LinkCondition(['desk'], [['Nobody']]));

        const curve = bound.view('curve');
        expect(curve.kind === 'chart' && curve.reading.definition.series[0]?.points).toHaveLength(0);
    });

    it("narrows a chart's limit with its points, so one desk's limit is never read against another's (ADR-0814)", () => {
        const limited = `${chart.slice(0, -2)}, "referenceLines": [{"name": "Credit limit",
            "at": {"data": "limits", "column": "limit", "where": {"column": "desk", "equals": "Credit"}}}]}}`;
        const reading = readBoard(`{"version": 1, ${inputs}, "views": [${blotter}, ${limited}], "layout": [{"views": ["blotter", "curve"]}],
          "links": [{"from": "blotter", "to": ["curve"], "on": ["desk"]}]}`);
        const bound = bindBoard(reading, data(reading));
        const curve = bound.view('curve');
        if (curve.kind !== 'chart') throw new Error("'curve' is no chart.");
        const drawn = () => curve.reading.definition.referenceLines.map(l => Number(l.at));

        expect(drawn()).toEqual([2000]);

        bound.select('blotter', rows(1));
        expect(drawn()).toEqual([2000]);

        bound.select('blotter', rows(0));
        expect(curve.refusal).toBeUndefined();
        expect(drawn()).toEqual([]);
        expect(curve.reading.definition.notes).toEqual(['Credit limit is not shown: "limit" of "limits" holds no value where "desk" is "Credit".']);
    });

    it("narrows a chart's events with its points, so only the selected desk's stand on it (ADR-0815)", () => {
        const happened = `${chart.slice(0, -2)}, "eventMarks": [{"data": "trades", "x": "day", "label": "desk"}, {"at": "2026-10-01", "name": "Audit"}]}}`;
        const reading = readBoard(`{"version": 1, ${inputs}, "views": [${blotter}, ${happened}], "layout": [{"views": ["blotter", "curve"]}],
          "links": [{"from": "blotter", "to": ["curve"], "on": ["desk"]}]}`);
        const bound = bindBoard(reading, data(reading));
        const curve = bound.view('curve');
        if (curve.kind !== 'chart') throw new Error("'curve' is no chart.");
        const named = () => [...new Set(curve.reading.definition.eventMarks.map(m => m.name))].toSorted();

        expect(named()).toEqual(['Audit', 'Credit', 'FX', 'Rates']);

        bound.select('blotter', rows(0));
        expect(curve.refusal).toBeUndefined();
        expect(named()).toEqual(['Audit', 'Rates']);
    });

    it('narrows nothing again for a selection that moves within the same values', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));

        expect(bound.select('blotter', rows(0))).toBe(true);
        expect(bound.select('blotter', rows(2))).toBe(false);
        expect(bound.select('blotter', rows(1))).toBe(true);
    });

    it('narrows by the rows under a pivot\'s cells: a subtotal stands for every Item below it, a grand total for all', () => {
        const reading = board('{"from": "byDesk", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        const narrowing = link(reading);
        const rates = { row: [{ field: 'desk', item: textItemKey('RATES') }], column: [] };

        expect(bound.cellCondition(narrowing, [rates])?.values).toEqual([['Rates']]);
        expect(bound.cellCondition(narrowing, [{ row: [], column: [] }])?.values).toEqual([['Rates'], ['Credit'], ['FX']]);
        expect(bound.cellCondition(narrowing, [])).toBeUndefined();

        expect(bound.selectCells('byDesk', [rates])).toBe(true);
        expect(desks(bound, 'other')).toEqual(['Rates', 'Rates']);
        expect(bound.selectCells('byDesk', undefined)).toBe(true);
        expect(desks(bound, 'other')).toHaveLength(5);
    });

    it('reads a selection by the kind of view it starts at', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk"]}, {"from": "byDesk", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));

        expect(() => bound.cellCondition(link(reading, 0), [])).toThrow(RangeError);
        expect(() => bound.gridCondition(link(reading, 1), none)).toThrow(RangeError);
    });

    it('lets go of what a pivot\'s cells narrowed when the pivot is narrowed again', () => {
        const reading = board('{"from": "blotter", "to": ["byDesk"], "on": ["desk"]}, {"from": "byDesk", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        bound.selectCells('byDesk', [{ row: [{ field: 'desk', item: textItemKey('FX') }], column: [] }]);
        expect(desks(bound, 'other')).toEqual(['FX']);

        bound.select('blotter', rows(0));

        expect(bound.conditionOf(link(reading, 1))).toBeUndefined();
        expect(desks(bound, 'other')).toHaveLength(5);
    });
});

const filterable = (filters: string) => `{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 5, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]${filters}}}}`;

function boardFiltered(filters: string, links: string): BoundBoard {
    const reading = readBoard(`{"version": 1, ${inputs}, "views": [${blotter}, ${other}, ${limits}, ${filterable(filters)}, ${chart}],
      "layout": [{"views": ["blotter", "other", "limits", "byDesk", "curve"]}], "links": [${links}]}`);
    return bindBoard(reading, data(reading));
}

function pivotOf(bound: BoundBoard) {
    const view = bound.view('byDesk');
    if (view.kind !== 'pivot') throw new Error('Not a pivot.');
    return view;
}

function days(bound: BoundBoard): number {
    const view = bound.view('curve');
    if (view.kind !== 'chart') throw new Error('Not a chart.');
    const [series] = view.reading.definition.series;
    if (series === undefined || !('points' in series)) throw new Error('No points.');
    return series.points.length;
}

const january6 = ', "filters": [{"field": "day", "dateFilter": {"comparison": "after", "value": "2026-01-06"}}]';

describe('a link by a pivot\'s filters (ADR-0884)', () => {
    const everything = '{"from": "byDesk", "to": ["blotter", "curve"], "on": ["day"], "by": "filters"}';

    it('narrows from the start by the rows the pivot\'s filters let through, on any column of its input', () => {
        const bound = boardFiltered(january6, everything);
        expect(desks(bound, 'blotter')).toEqual(['Rates', 'Credit', 'FX']);
        expect(days(bound)).toBe(3);
        expect(desks(bound, 'other')).toHaveLength(5);
    });

    it('follows the filters as the layout changes, and narrows nothing once none is left', () => {
        const bound = boardFiltered('', everything);
        const report = pivotOf(bound);
        const unfiltered = report.layout;
        expect(bound.conditionOf(link(bound.board))).toBeUndefined();
        expect(bound.applyFilters('byDesk')).toBe(false);

        report.changeLayout(pivotOf(boardFiltered(january6, '')).layout);
        expect(bound.applyFilters('byDesk')).toBe(true);
        expect(desks(bound, 'blotter')).toEqual(['Rates', 'Credit', 'FX']);
        expect(bound.applyFilters('byDesk')).toBe(false);

        report.changeLayout(unfiltered);
        expect(bound.applyFilters('byDesk')).toBe(true);
        expect(desks(bound, 'blotter')).toHaveLength(5);
    });

    it('stays as the pivot\'s cells are selected and let go, which narrow along their own links', () => {
        const bound = boardFiltered(january6, `${everything}, {"from": "byDesk", "to": ["other"], "on": ["desk"]}`);
        const fx = { row: [{ field: 'desk', item: textItemKey('FX') }], column: [] };
        expect(bound.selectCells('byDesk', [fx])).toBe(true);
        expect(desks(bound, 'other')).toEqual(['FX']);
        expect(desks(bound, 'blotter')).toHaveLength(3);
        bound.selectCells('byDesk', []);
        expect(desks(bound, 'other')).toHaveLength(5);
        expect(desks(bound, 'blotter')).toHaveLength(3);
        expect(() => bound.cellCondition(link(bound.board), [fx])).toThrow(RangeError);
    });

    it('is judged again as another link narrows the pivot', () => {
        const bound = boardFiltered('', '{"from": "other", "to": ["byDesk"], "on": ["month"]}, {"from": "byDesk", "to": ["limits"], "on": ["desk"], "by": "filters"}');
        const report = pivotOf(bound);
        const [desk] = report.layout.rows;
        if (desk === undefined) throw new Error('No desk.');
        report.changeLayout({ ...report.layout, rows: [{ ...desk, valueFilter: { value: 0, comparison: 'top', operand: 1, basis: 'items' } }] });
        bound.applyFilters('byDesk');
        expect(desks(bound, 'limits')).toEqual(['Credit']);
        // January's rows alone: FX's 500 is above Credit's 400.
        bound.select('other', rows(0));
        expect(desks(bound, 'limits')).toEqual(['FX']);
        bound.select('other', none);
        expect(desks(bound, 'limits')).toEqual(['Credit']);
    });

    it('says why in the pivot\'s place where its filters cannot be judged, and narrows nothing by them', () => {
        const bound = boardFiltered(january6, everything);
        const report = pivotOf(bound);
        const { layout } = report;
        const [desk] = layout.rows;
        const [day] = layout.filters;
        if (desk === undefined || day?.dateFilter === undefined) throw new Error('No fields.');
        report.changeLayout({ ...layout, rows: [{ ...desk, dateFilter: day.dateFilter }], filters: [] });
        bound.applyFilters('byDesk');
        expect(report.filterFailure).toMatch(/^The pivot's filters cannot be judged, so they narrow nothing: 'desk' carries a Date Filter/);
        expect(desks(bound, 'blotter')).toHaveLength(5);
        report.changeLayout(layout);
        bound.applyFilters('byDesk');
        expect(report.filterFailure).toBeUndefined();
        expect(desks(bound, 'blotter')).toHaveLength(3);
    });

    it('ADR-0641: a pivot\'s cells stand for no row its filters leave out', () => {
        const bound = boardFiltered(january6.replace('01-06', '01-07'), '{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}');
        expect(bound.cellCondition(link(bound.board), [{ row: [], column: [] }])?.values).toEqual([['Credit'], ['FX']]);
    });
});

const day = (text: string) => Number(ticksFromText(text) / 864_000_000_000n);

const at = (text: string): SelectedPoint => ({ seriesId: 'pnl', position: day(text) });

function curveOf(bound: BoundBoard) {
    const view = bound.view('curve');
    if (view.kind !== 'chart') throw new Error('The curve is a chart.');
    return view;
}

// A bar a desk over the trades, split and coloured by month where `split` is given, that opens into its months.
const drilled = (split = ''): string => `{"id": "curve", "chart": {"version": 1, "axis": {"values": "labels", "drill": ["month"]}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "desk", "y": "pnl"${split}}]}}`;

function opening(links: string, chartView = drilled(), diff?: BoardDiff): BoundBoard {
    const reading = readBoard(`{"version": 1, ${inputs}, "views": [${blotter}, ${other}, ${limits}, ${chartView}],
      "layout": [{"views": ["blotter", "other", "limits", "curve"]}], "links": [${links}]}`);
    return bindBoard(reading, data(reading), diff === undefined ? {} : { diff });
}

const labelsOf = (bound: BoundBoard): readonly string[] => curveOf(bound).reading.definition.axis.labels;

describe('a chart whose bars open (ADR-0937)', () => {
    it('is read again of what is under the name, over its whole range and with nothing selected, and is told once', () => {
        const bound = opening('');
        curveOf(bound).changeRange({ from: 1, to: 2 });
        let told = 0;
        bound.subscribe(() => { told += 1; });
        expect(labelsOf(bound)).toEqual(['Rates', 'Credit', 'FX']);

        expect(bound.openChart('curve', ['Rates'])).toBe(true);
        expect(labelsOf(bound)).toEqual(['Jan', 'Feb']);
        expect(curveOf(bound).range).toBeUndefined();
        expect(bound.diff.charts.get('curve')?.opened).toEqual(['Rates']);
        expect(bound.openChart('curve', ['Rates'])).toBe(false);
        expect(told).toBe(1);

        expect(bound.openChart('curve', [])).toBe(true);
        expect(labelsOf(bound)).toEqual(['Rates', 'Credit', 'FX']);
        expect(bound.diff.isEmpty).toBe(true);
    });

    it('narrows by the rows under what was opened, further by what is selected there, and lets go as the user goes back', () => {
        const bound = opening('{"from": "curve", "to": ["other"], "on": ["desk", "month"]}, {"from": "curve", "to": ["limits"], "on": ["desk"]}');
        bound.openChart('curve', ['Rates']);
        expect(desks(bound, 'other')).toEqual(['Rates', 'Rates']);
        expect(desks(bound, 'limits')).toEqual(['rates']);

        bound.selectPoints('curve', [{ seriesId: 'pnl', position: 1 }]);
        expect(bound.conditionOf(link(bound.board))?.values).toEqual([['Rates', 'Feb']]);
        expect(desks(bound, 'other')).toEqual(['Rates']);
        // Let go of, it is what was opened again, and not every row.
        bound.selectPoints('curve', []);
        expect(desks(bound, 'other')).toEqual(['Rates', 'Rates']);
        expect(bound.pointCondition(link(bound.board, 1), [])?.values).toEqual([['Rates']]);

        bound.selectPoints('curve', [{ seriesId: 'pnl', position: 0 }]);
        bound.openChart('curve', []);
        expect(curveOf(bound).selected).toEqual([]);
        expect(bound.conditionOf(link(bound.board))).toBeUndefined();
        expect(desks(bound, 'other')).toHaveLength(5);
    });

    it('stands where the user had gone into as it is narrowed itself, and narrows by the rows left there', () => {
        const bound = opening('{"from": "blotter", "to": ["curve"], "on": ["month"]}, {"from": "curve", "to": ["other"], "on": ["desk", "month"]}');
        bound.openChart('curve', ['Rates']);

        bound.select('blotter', rows(1));
        expect(curveOf(bound).opened).toEqual(['Rates']);
        expect(labelsOf(bound)).toEqual(['Feb']);
        expect(bound.conditionOf(link(bound.board, 1))?.values).toEqual([['Rates', 'Feb']]);

        // No row of FX is in February: the chart is of nothing, says where it stands, and lets no row through.
        bound.openChart('curve', ['FX']);
        expect(labelsOf(bound)).toEqual([]);
        expect(desks(bound, 'other')).toEqual([]);
        bound.select('blotter', none);
        expect(labelsOf(bound)).toEqual(['Jan']);
        expect(desks(bound, 'other')).toEqual(['FX']);
    });

    it('draws each series in the colour it has at the top', () => {
        const bound = opening('', drilled(', "split": "month", "stack": "All"'));
        const colours = () => curveOf(bound).reading.definition.firstKeys.map(k => k.colour);
        const whole = curveOf(bound).reading.definition.series.map(s => s.effectiveKeys.colour);
        bound.openChart('curve', ['FX']);
        expect(curveOf(bound).reading.definition.series.map(s => s.name)).toEqual(['Jan']);
        expect(colours()).toEqual(whole);
    });

    it('stands, and narrows, where a Diff of an earlier look had gone into', () => {
        const first = opening('{"from": "curve", "to": ["other"], "on": ["desk"]}');
        first.openChart('curve', ['Credit']);
        curveOf(first).changeRange({ from: 0, to: 0 });
        const { diff } = first;

        const bound = opening('{"from": "curve", "to": ["other"], "on": ["desk"]}', drilled(), diff);
        expect(labelsOf(bound)).toEqual(['Feb', 'Jan']);
        expect(curveOf(bound).range).toEqual({ from: 0, to: 0 });
        expect(desks(bound, 'other')).toEqual(['Credit', 'Credit']);
        expect(bound.diff.toJson()).toBe(diff.toJson());
    });

    it('opens no further than its drill, and nothing but a chart opens', () => {
        const bound = opening('');
        expect(() => bound.openChart('curve', ['Rates', 'Jan'])).toThrow(RangeError);
        expect(() => bound.openChart('blotter', [])).toThrow(RangeError);
        expect(curveOf(bound).opened).toEqual([]);
    });
});

describe('a link that starts at a chart (ADR-0936)', () => {
    it('narrows by the rows its selected points were read from, on a column that is not its axis\'', () => {
        const reading = board('{"from": "curve", "to": ["other", "limits"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));

        expect(bound.selectPoints('curve', [at('2026-01-06')])).toBe(true);
        expect(bound.conditionOf(link(reading))?.values).toEqual([['Credit']]);
        expect(desks(bound, 'other')).toEqual(['Credit', 'Credit']);
        expect(desks(bound, 'limits')).toEqual(['Credit']);
        // Another day of the same desk narrows nothing again.
        expect(bound.selectPoints('curve', [at('2026-01-06'), at('2026-01-08')])).toBe(false);
        expect(bound.selectPoints('curve', [at('2026-01-06'), at('2026-01-05')])).toBe(true);
        expect(desks(bound, 'limits')).toEqual(['rates', 'Credit']);

        expect(bound.selectPoints('curve', [])).toBe(true);
        expect(desks(bound, 'other')).toHaveLength(5);
    });

    it('compares the date and the desk of a point as one tuple', () => {
        const reading = board('{"from": "curve", "to": ["other"], "on": ["day", "desk"]}');
        const bound = bindBoard(reading, data(reading));

        expect(bound.pointCondition(link(reading), [at('2026-01-05'), at('2026-01-06')])?.values)
            .toEqual([[ticksFromText('2026-01-05'), 'Rates'], [ticksFromText('2026-01-06'), 'Credit']]);
        expect(bound.pointCondition(link(reading), [])).toBeUndefined();
        bound.selectPoints('curve', [at('2026-01-05')]);
        expect(desks(bound, 'other')).toEqual(['Rates']);
    });

    it('lets no row through for a 0 read where there is no row (ADR-0905)', () => {
        const stacked = '{"id": "curve", "chart": {"version": 1, "axis": {"values": "labels"}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "month", "y": "pnl", "split": "desk", "stack": "All", "noRow": "zero"}]}}';
        const reading = readBoard(`{"version": 1, ${inputs}, "views": [${other}, ${stacked}], "layout": [{"views": ["other", "curve"]}], "links": [{"from": "curve", "to": ["other"], "on": ["desk", "month"]}]}`);
        const bound = bindBoard(reading, data(reading));

        bound.selectPoints('curve', [{ seriesId: 'pnl/FX', position: 1 }]);
        expect(desks(bound, 'other')).toEqual([]);
        bound.selectPoints('curve', [{ seriesId: 'pnl/FX', position: 1 }, { seriesId: 'pnl/FX', position: 0 }]);
        expect(desks(bound, 'other')).toEqual(['FX']);
    });

    it('lets go of its selection, and of what that narrowed, when the chart is narrowed itself (ADR-0011)', () => {
        const reading = board('{"from": "blotter", "to": ["curve"], "on": ["desk"]}, {"from": "curve", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        bound.selectPoints('curve', [at('2026-01-06')]);
        expect(curveOf(bound).selected).toEqual([at('2026-01-06')]);
        expect(desks(bound, 'other')).toEqual(['Credit', 'Credit']);

        bound.select('blotter', rows(0));

        expect(curveOf(bound).selected).toEqual([]);
        expect(bound.conditionOf(link(reading, 1))).toBeUndefined();
        expect(desks(bound, 'other')).toHaveLength(5);
    });

    it('draws each series of a chart it narrows in the colour it has in the whole (ADR-0936)', () => {
        const stacked = `{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "day", "y": "pnl", "split": "desk", "stack": "all"}]}}`;
        const reading = readBoard(`{"version": 1, ${inputs}, "views": [${other}, ${stacked}], "layout": [{"views": ["other", "curve"]}], "links": [{"from": "other", "to": ["curve"], "on": ["desk"]}]}`);
        const bound = bindBoard(reading, data(reading));
        const whole = curveOf(bound).reading;
        const names = () => curveOf(bound).reading.definition.series.map(s => s.name);
        expect(names()).toEqual(['Rates', 'Credit', 'FX']);

        bound.select('other', rows(4));

        expect(names()).toEqual(['FX']);
        expect(curveOf(bound).reading.definition.firstKeys.map(k => k.colour)).toEqual(['Rates', 'Credit', 'FX']);
        bound.select('other', none);
        expect(curveOf(bound).reading).toBe(whole);
    });

    it('keeps its selection through a range, a hidden series and another axis, which change no row', () => {
        const reading = board('{"from": "curve", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));
        bound.selectPoints('curve', [at('2026-01-09')]);

        curveOf(bound).changeRange({ to: day('2026-01-07') });
        curveOf(bound).changeVisibility('pnl', true);
        curveOf(bound).changeScale('categories');

        expect(curveOf(bound).selected).toHaveLength(1);
        expect(desks(bound, 'other')).toEqual(['FX']);
    });

    it('is read as points of a chart, and nothing else is', () => {
        const reading = board('{"from": "blotter", "to": ["other"], "on": ["desk"]}, {"from": "curve", "to": ["other"], "on": ["desk"]}');
        const bound = bindBoard(reading, data(reading));

        expect(() => bound.pointCondition(link(reading, 0), [])).toThrow(RangeError);
        expect(() => bound.gridCondition(link(reading, 1), none)).toThrow(RangeError);
        expect(() => bound.cellCondition(link(reading, 1), [])).toThrow(RangeError);
        expect(() => bound.selectPoints('blotter', [])).toThrow(RangeError);
    });
});

function withGrid(spec: string): BoardReading {
    return readBoard(`{"version": 1, ${inputs}, "views": [{"id": "blotter", "grid": ${spec}}], "layout": [{"views": ["blotter"]}]}`);
}

describe('a grid view (ADR-0342)', () => {
    it('opens under its spec\'s filter, a Blank among In\'s operands included', () => {
        const reading = withGrid('{"data": "trades", "columns": [{"column": "desk"}], "filter": {"columns": {"desk": {"combinator": "Or", '
            + '"clauses": [{"operator": "In", "values": [null, {"type": "String", "value": "rates"}]}]}}}}');
        const bound = bindBoard(reading, data(reading));

        expect(desks(bound, 'blotter')).toEqual(['Rates', 'Rates']);
    });

    it('refuses a filter on a column it does not show, and one comparing a decimal with text, naming the column\'s filter', () => {
        const hidden = withGrid('{"data": "trades", "columns": [{"column": "desk"}], "filter": {"columns": {"month": {"combinator": "And", '
            + '"clauses": [{"operator": "Equals", "value": {"type": "String", "value": "Oct"}}]}}}}');
        expect(() => bindBoard(hidden, data(hidden))).toThrow(expect.objectContaining({
            path: "views[0].grid.filter.columns['month']", message: "The filter is on column 'month', which the grid does not show.",
        }));
        const pnl = withGrid('{"data": "trades", "columns": [{"column": "pnl", "format": "#,##0"}], "filter": {"columns": {"pnl": {"combinator": "And", '
            + '"clauses": [{"operator": "Equals", "value": {"type": "String", "value": "1"}}]}}}}');
        expect(() => bindBoard(pnl, data(pnl))).toThrow("Column 'pnl' is number, and its filter compares it with a string.");
    });

    it('refuses a sort by a column it does not show, and a filter compared with another type, naming the path', () => {
        const sorted = withGrid('{"data": "trades", "columns": [{"column": "desk"}], "sorts": [{"column": "day", "direction": "Ascending"}]}');
        expect(() => bindBoard(sorted, data(sorted))).toThrow(expect.objectContaining({ path: 'views[0].grid.sorts[0]' }));
        const filtered = withGrid('{"data": "trades", "columns": [{"column": "desk"}], "filter": {"columns": {"desk": {"combinator": "And", '
            + '"clauses": [{"operator": "Equals", "value": {"type": "Int32", "value": "1"}}]}}}}');
        expect(() => bindBoard(filtered, data(filtered))).toThrow(expect.objectContaining({
            path: "views[0].grid.filter.columns['desk']", message: "Column 'desk' is text, and its filter compares it with a int32.",
        }));
    });
});

describe('an output (ADR-0340 Q6)', () => {
    const chosen = '"chosen": {"from": "blotter", "on": ["desk", "month"], "confirm": "Use these"}';

    it('is raised by no selection; a confirm hands on its values with the version', () => {
        const reading = board('', chosen);
        const bound = bindBoard(reading, data(reading));
        expect(bound.canConfirm('chosen')).toBe(false);
        expect(bound.confirm('chosen')).toBeUndefined();

        bound.select('blotter', rows(0, 4));
        const output = bound.confirm('chosen');

        expect(output?.condition.values).toEqual([['Rates', 'Jan'], ['FX', 'Jan']]);
        expect(output?.sourceVersion).toBe(0n);
        expect(output?.toJson()).toBe('{"output":"chosen","input":"trades","version":0,"on":["desk","month"],"values":[["Rates","Jan"],["FX","Jan"]]}');
        const trades = bound.data.get('trades');
        if (trades === undefined) throw new Error('No trades.');
        expect(output?.take(trades).rowCount).toBe(2);
        expect(() => bound.confirm('nothing')).toThrow(RangeError);
    });

    it('takes its rows only from the version it was taken against', () => {
        const reading = board('', chosen);
        const trades = createSnapshot({
            version: 3,
            columns: [
                { name: 'desk', kind: 'text', values: ['Rates', 'FX'] }, { name: 'month', kind: 'text', values: ['Jan', 'Jan'] },
                { name: 'pnl', kind: 'decimal', values: [null, null] }, { name: 'day', kind: 'date', values: [ticksFromText('2026-01-05'), ticksFromText('2026-01-06')] },
            ],
        });
        const bound = bindBoard(reading, { ...data(reading), trades });
        bound.select('blotter', rows(1));
        const output = bound.confirm('chosen');
        if (output === undefined) throw new Error('Nothing to confirm.');
        const later = createSnapshot({ version: 4, columns: trades.columns.map(column => ({ name: column.name, kind: 'text', values: [] })) });

        expect(() => output.take(later)).toThrow(BoardRefusedError);
        expect(() => output.take(later)).toThrow("Output 'chosen' was taken against version 3 of input 'trades', and the data is version 4; the values the user chose may no longer be these.");
        const again = createSnapshot({ version: 3, columns: [{ name: 'desk', kind: 'text', values: ['FX'] }, { name: 'month', kind: 'integer', values: [1] }] });
        expect(() => output.take(again)).toThrow("Output 'chosen', column 'month': chosen as a text, and the data holds a integer.");
    });

    it('is let go at once when a link narrows its grid', () => {
        const reading = board('{"from": "limits", "to": ["blotter"], "on": ["desk"]}', chosen);
        const bound = bindBoard(reading, data(reading));
        bound.select('blotter', rows(0));
        expect(bound.canConfirm('chosen')).toBe(true);

        bound.select('limits', rows(2));

        expect(bound.canConfirm('chosen')).toBe(false);
    });
});
