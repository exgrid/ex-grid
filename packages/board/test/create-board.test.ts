// @vitest-environment happy-dom
// A Board drawn into an element (layer 2, ADR-0350 section 13). What a grid, a pivot, a chart and a sheet draw is theirs, tested in
// their packages: here each is a stand-in that records what the Board hands it, and the tests judge what the Board
// decides — what it lays out, what a selection narrows, what a press hands on, which Diff it raises, what it refuses.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    ChartSync, thinChartData, type ChartChrome, type ChartHandle, type ChartOptions, type SurfaceHandle, type SurfaceOptions, type SurfaceSlice, type SurfaceView,
} from '@ex-grid/chart';
import type { GridHandle, GridOptions, GridSelection } from '@ex-grid/core';
import { ticksFromText, type Snapshot } from '@ex-grid/data';
import type { PivotHandle, PivotViewOptions } from '@ex-grid/pivot';
import { readPivotLayoutJson, SnapshotPivotSource, textItemKey } from '@ex-grid/pivot-engine';
import type { SheetHandle, SheetOptions } from '@ex-grid/sheet';
import { CellAddress, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { BoardDrawing, type BoardMounts, type BoardOptions } from '../src/create-board';
import {
    boardInput, BoardDiff, narrowedPositions, narrowedSnapshot, readBoard, valuesUnder, type BoardOutput, type BoardReading, type BoardSource, type LinkCondition,
    type SheetTableRows, type ShapedRow,
} from '../src/index';
import { declaredChartData } from '../src/snapshot-values';

const views = [
    '{"id": "blotter", "title": "Blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0", "width": 90}]}}',
    '{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}',
    '{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}]}}',
];

const grouped = '{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0", "aggregation": "sum"}], "groupBy": ["desk"]}}';

// The Board's JSON as an object, to send again with a view written anew.
function boardJson(): Record<string, unknown> {
    return JSON.parse(`{"version": 1, "title": "Desk review",
      "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
      "views": [], "layout": [{"views": ["blotter", "byDesk"], "height": 300}, {"views": ["curve"], "height": 200}]}`) as Record<string, unknown>;
}

// The Board sent again with its blotter written as `blotter` (ADR-0722).
function sent(blotter: string): BoardReading {
    const written: unknown[] = [blotter, ...views.slice(1)].map(view => JSON.parse(view) as unknown);
    return readBoard(JSON.stringify({ ...boardJson(), views: written }));
}

function board(extra = ''): BoardReading {
    return readBoard(`{"version": 1, "title": "Desk review",
      "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
      "views": [${views.join(', ')}], "layout": [{"views": ["blotter", "byDesk"], "height": 300}, {"views": ["curve"], "height": 200}]${extra}}`);
}

const linked = board(', "links": [{"from": "blotter", "to": ["curve"], "on": ["desk"]}], "outputs": {"chosen": {"from": "blotter", "on": ["desk"], "confirm": "Use these"}}');

function data(reading: BoardReading): Record<string, Snapshot> {
    const trades = boardInput(reading, 'trades');
    if (trades === undefined) throw new Error('No input trades.');
    return {
        trades: trades.fromJson(`[{"desk": "Rates", "pnl": 100, "day": "2026-10-19"}, {"desk": "FX", "pnl": -50, "day": "2026-10-20"},
            {"desk": "Rates", "pnl": 75, "day": "2026-10-21"}]`),
    };
}

/** Each view's stand-in: the options it was last handed, how often, and whether it was destroyed. */
class Mounted<O> {
    options: O;
    updates = 0;
    destroyed = false;
    readonly element: HTMLElement;

    constructor(element: HTMLElement, options: O) {
        this.element = element;
        this.options = options;
    }

    handle() {
        return {
            update: (next: O) => { this.options = next; this.updates++; },
            destroy: () => { this.destroyed = true; },
        };
    }
}

/** A Chrome slot's mount function, which the stand-ins never call: each made is another. */
const slot = () => () => () => undefined;

/** A member of a handle the Board never calls. */
const unused = (what: string) => () => { throw new Error(`The Board does not ${what}.`); };

/** The documents whose Sheets say the user moved cells of them. */
const moved = new WeakSet<object>();

class StandIns implements BoardMounts {
    readonly grids: Mounted<GridOptions<ShapedRow>>[] = [];
    readonly pivots: Mounted<PivotViewOptions>[] = [];
    readonly charts: Mounted<ChartOptions>[] = [];
    readonly surfaces: Mounted<SurfaceOptions>[] = [];
    readonly sheets: Mounted<SheetOptions>[] = [];
    readonly pushed: (readonly [string, SheetTableRows])[] = [];

    readonly grid = (element: HTMLElement, options: GridOptions<ShapedRow>): GridHandle<ShapedRow> => {
        const made = new Mounted(element, options);
        this.grids.push(made);
        return {
            ...made.handle(),
            placeSelection: unused('place a selection'),
            placeMatch: unused('place a match'),
            readView: unused('read a grid\'s view'),
            writePointedText: unused('write a grid\'s pointed text'),
            takeBackPointedText: unused('take back a grid\'s pointed text'),
            showViewWith: unused('hand a grid a view'),
            showNewView: unused('hand a grid a new view'),
            readEditText: unused('read a grid\'s edit text'),
            search: unused('search a grid'),
            commitEdit: unused('commit a grid\'s edit'),
            openColumnPanel: unused('open a grid\'s Column Panel'),
            focus: unused('hand a grid the keyboard'),
            keyName: unused('name a grid\'s keys'),
            openPopover: unused('open a grid\'s popover'),
            closePopover: unused('close a grid\'s popover'),
            holdSettled: unused('hold a grid\'s Settled Mark'),
            canSummarize: false,
            refreshSummary: unused('refresh a grid\'s summary'),
            returnKeyboard: unused('return a grid\'s keyboard'),
            handKeyboardTo: unused('hand a grid\'s keyboard on'),
            inOrder: unused('place work in a grid\'s order'),
            cancellableInOrder: unused('place cancellable work in a grid\'s order'),
            announce: unused('announce through a grid'),
        };
    };

    readonly pivot = (element: HTMLElement, options: PivotViewOptions): PivotHandle => {
        const made = new Mounted(element, options);
        this.pivots.push(made);
        return {
            ...made.handle(), openDetails: unused('open the records of a cell'), gridAround: unused('find a pivot\'s grid'),
            holdSettled: unused('hold a pivot\'s Settled Mark'), returnKeyboard: unused('give a pivot\'s grid the keyboard'),
        };
    };

    readonly chart = (element: HTMLElement, options: ChartOptions): ChartHandle => {
        const made = new Mounted(element, options);
        this.charts.push(made);
        return { ...made.handle(), download: () => Promise.resolve(false), raiseSelection: () => { throw new Error('A Board raises no selection of its charts again.'); }, dropRange: () => { throw new Error('A Board drops no range of its charts.'); } };
    };

    readonly surface = (element: HTMLElement, options: SurfaceOptions): SurfaceHandle => {
        const made = new Mounted(element, options);
        this.surfaces.push(made);
        return { ...made.handle(), download: () => Promise.resolve(false), svgText: () => undefined };
    };

    readonly sheet = (element: HTMLElement, options: SheetOptions): SheetHandle => {
        const made = new Mounted(element, options);
        this.sheets.push(made);
        // The one member a Board calls beside the handle's own: a table's rows, whole.
        const workbook = Workbook.open(options.document ?? new Workbook(Culture.invariant).toDocument());
        const members: Pick<SheetHandle, 'update' | 'destroy' | 'pushLinkedTable' | 'fitColumns' | 'workbook' | 'cellsMoved' | 'revise'> = {
            ...made.handle(),
            workbook,
            get cellsMoved() { return options.document !== undefined && moved.has(options.document); },
            revise: document => workbook.revise(document) !== undefined,
            pushLinkedTable: (name, held) => { this.pushed.push([name, [...held]]); },
            fitColumns: () => undefined,
        };
        return new Proxy(members as SheetHandle, {
            get: (target, name) => Reflect.has(target, name) ? Reflect.get(target, name) as unknown : unused(`call a Sheet's ${String(name)}`),
        });
    };
}

function only<T>(items: readonly T[]): T {
    expect(items).toHaveLength(1);
    const [item] = items;
    if (item === undefined) throw new Error('None.');
    return item;
}

const drawn: BoardDrawing[] = [];

afterEach(() => {
    for (const view of drawn.splice(0)) view.destroy();
    document.body.replaceChildren();
});

function draw(options: Partial<BoardOptions> & Pick<BoardOptions, 'board'>, mounts = new StandIns()) {
    const element = document.createElement('div');
    document.body.append(element);
    const diffs: BoardDiff[] = [];
    const outputs: BoardOutput[] = [];
    const { data: handed = data(options.board) } = options;
    const full: BoardOptions = { data: handed, onDiff: diff => { diffs.push(diff); }, onOutput: output => { outputs.push(output); }, ...options };
    const view = new BoardDrawing(element, full, mounts);
    drawn.push(view);
    return { element, view, mounts, diffs, outputs, options: full };
}

/** Whole rows selected, in the order the grid shows them. */
function rows(...shown: number[]): GridSelection {
    return { ranges: shown.map(topRow => ({ topRow, leftColumn: 0, rowCount: 1, columnCount: 1 })) } as unknown as GridSelection;
}

function call<A extends unknown[]>(handler: ((...args: A) => void) | undefined, ...args: A): void {
    if (handler === undefined) throw new Error('The Board handed the view no such handler.');
    handler(...args);
}

/** A chart's view of the trades' P&L by day, by its id. */
const pnlChart = (id: string) => ({ id, chart: { version: 1, axis: { values: 'dates' }, series: [{ id: 'pnl', name: 'P&L', kind: 'level', data: 'trades', x: 'day', y: 'pnl' }] } });

/** A grid of pairs that narrows a 3D surface beside it (ADR-0965). */
const pairs = (surface = {}): BoardReading => readBoard(JSON.stringify({
    version: 1,
    inputs: { vols: { columns: [['pair', 'text'], ['tenor', 'text'], ['delta', 'integer'], ['vol', 'decimal']].map(([name, type]) => ({ name, type })) } },
    views: [{ id: 'pairs', title: 'Pairs', grid: { data: 'vols', columns: [{ column: 'pair' }] } },
        { id: 'smile', chart: { version: 1, title: 'Volatility', surface: { data: 'vols', x: 'tenor', y: 'delta', z: 'vol', ...surface } } }],
    layout: [{ views: ['pairs', 'smile'], widths: [1, 3], height: 360 }], links: [{ from: 'pairs', to: ['smile'], on: ['pair'] }],
}));
const volOf = (pair: string, tenor: string, delta: number) => ({ pair, tenor, delta, vol: (pair === 'EURUSD' ? 7 : 9) + delta / 100 });
/** What `pairs` reads: two tenors by two deltas of each pair. */
const vols = (reading: BoardReading, ...of: string[]): Record<string, Snapshot> => {
    const input = boardInput(reading, 'vols');
    if (input === undefined) throw new Error('No input vols.');
    return { vols: input.fromJson(JSON.stringify(of.flatMap(pair => ['1M', '1Y'].flatMap(tenor => [25, 50].map(delta => volOf(pair, tenor, delta)))))) };
};

describe('createBoard (ADR-0340)', () => {
    it('lays out each row\'s views at the row\'s height, a chart at its share of the Board\'s width', () => {
        const { element, mounts } = draw({ board: board(), width: 1000 });

        expect(element.querySelector('.ex-board-title')?.textContent).toBe('Desk review');
        expect([...element.querySelectorAll('.ex-board-row')].map(row => [...row.querySelectorAll('section')].map(s => s.dataset['exView'])))
            .toEqual([['blotter', 'byDesk'], ['curve']]);
        expect(element.querySelector('[data-ex-view="blotter"] .ex-board-view-title')?.textContent).toBe('Blotter');
        expect(element.querySelector('[data-ex-view="byDesk"]')?.getAttribute('aria-label')).toBe('byDesk');
        expect(only(mounts.grids).options.viewportHeight).toBe(300);
        expect(only(mounts.pivots).options).toMatchObject({ viewportHeight: 300, showFieldList: false, locale: 'invariant' });
        expect(only(mounts.charts).options).toMatchObject({ width: 1000, height: 200, title: '' });
    });

    it('ADR-0963, CH-145: hands its charts no motion, on new values either, so each says what the Board now holds at once', () => {
        const { mounts } = draw({ board: linked });
        const chart = only(mounts.charts);
        const points = () => chart.options.definition.series.map(series => series.points.length);

        expect([points(), chart.options.motion]).toEqual([[3], undefined]);
        call(only(mounts.grids).options.onSelectionChanged, rows(1));
        expect([points(), chart.options.motion]).toEqual([[1], undefined]);
    });

    it('draws nothing of a Board that does not bind but the refusal, naming its path (spine rule 1)', () => {
        const reading = board();
        const { element, mounts, view } = draw({ board: reading, data: {} });

        expect(element.querySelector('[role="alert"]')?.textContent).toMatch(/^inputs\.trades: /u);
        expect(element.querySelectorAll('section')).toHaveLength(0);
        expect(mounts.grids.length + mounts.pivots.length + mounts.charts.length).toBe(0);
        expect(view.bound).toBeUndefined();
    });

    it('narrows a linked chart by the grid\'s selection, and lets go when it is dropped (ADR-0340 Q5, ADR-0011)', () => {
        const { mounts } = draw({ board: linked });
        const grid = only(mounts.grids);
        const chart = only(mounts.charts);
        const points = () => chart.options.definition.series.map(series => series.points.length);

        expect(points()).toEqual([3]);
        call(grid.options.onSelectionChanged, rows(1));
        expect(points()).toEqual([1]);
        call(grid.options.onSelectionChanged, rows());
        expect(points()).toEqual([3]);
    });

    it('hands on what is selected only when the user confirms, and says so with nothing selected (ADR-0340 Q6)', () => {
        const { element, mounts, outputs } = draw({ board: linked });
        const button = element.querySelector<HTMLButtonElement>('button[data-ex-output="chosen"]');
        const status = element.querySelector('.ex-board-confirm-status');
        if (button === null) throw new Error('No confirm button.');

        button.click();
        expect(status?.textContent).toBe('Select the rows to hand on first.');
        expect(button.disabled).toBe(false);
        call(only(mounts.grids).options.onSelectionChanged, rows(0, 2));
        expect(status?.textContent).toBe('');
        expect(outputs).toEqual([]);
        button.click();
        expect(only(outputs).name).toBe('chosen');
        expect(only(outputs).condition.values).toEqual([['Rates']]);
    });

    it('ADR-0801: hands a grid that groups its rows what draws, pins and toggles them, and one that does not nothing', () => {
        const plain = only(draw({ board: linked }).mounts.grids).options;
        expect(plain).not.toHaveProperty('rowKind');
        expect(plain).not.toHaveProperty('rowToggleColumn');
        expect(plain).not.toHaveProperty('pinnedTrailingRowCount');

        const { mounts } = draw({ board: sent(grouped) });
        const { options } = only(mounts.grids);
        expect(options).toMatchObject({ rowToggleColumn: 'desk', pinnedTrailingRowCount: 1 });
        const shown = () => (options.source === undefined ? [] : options.source.snapshot().window);
        expect(shown().map(row => options.rowKind?.(row))).toEqual(['group', 'group', 'total']);
        const rates = shown()[1];
        if (rates === undefined) throw new Error('No second group.');
        expect([options.rowToggleLabel?.(rates), options.rowOpen?.(rates)]).toEqual(['Rates', false]);
        call(options.onRowToggled, { row: rates, open: true });
        expect(shown().map(row => options.rowKind?.(row))).toEqual(['group', 'group', 'detail', 'detail', 'total']);
    });

    it('ADR-0801: hands on no closed group, says why where the button is pressed, and hands its rows on once they are selected', () => {
        const { element, mounts, outputs } = draw({ board: readBoard(JSON.stringify({
            ...boardJson(), views: [grouped, ...views.slice(1)].map(view => JSON.parse(view) as unknown),
            outputs: { chosen: { from: 'blotter', on: ['desk'], confirm: 'Use these' } },
        })) });
        const button = element.querySelector<HTMLButtonElement>('button[data-ex-output="chosen"]');
        const status = element.querySelector('.ex-board-confirm-status');
        const { options } = only(mounts.grids);
        if (button === null) throw new Error('No confirm button.');

        call(options.onSelectionChanged, rows(1));
        expect(status?.textContent).toBe('');
        button.click();
        expect(status?.textContent).toBe('The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.');
        expect(outputs).toEqual([]);
        const rates = options.source?.snapshot().window[1];
        if (rates === undefined) throw new Error('No second group.');
        call(options.onRowToggled, { row: rates, open: true });
        call(options.onSelectionChanged, rows(1, 2, 3));
        button.click();
        expect(only(outputs).condition.values).toEqual([['Rates']]);
    });

    it('raises the whole Diff on each change the user makes, and nothing for a gesture refused (ADR-0340 Q7)', () => {
        const { mounts, diffs } = draw({ board: board() });
        const grid = only(mounts.grids);
        expect(diffs).toEqual([]);

        call(grid.options.onColumnWidthChanged, { column: 'desk', widthPx: 140 });
        expect(grid.options.columns.map(column => column.width)).toEqual([{ px: 140 }, { px: 90 }]);
        call(grid.options.onColumnHidden, 'desk');
        call(grid.options.onColumnHidden, 'desk');
        call(grid.options.onColumnWidthChanged, { column: 'desk', widthPx: 200 });
        call(only(mounts.charts).options.onSeriesVisibilityChanged, { key: 'pnl', hidden: true });
        call(only(mounts.pivots).options.onLayoutChanged, { layout: readPivotLayoutJson('{"version": 1, "rows": [{"field": "day"}], "values": [{"field": "pnl", "aggregation": "sum"}]}') });

        expect(diffs).toHaveLength(4);
        const last = diffs.at(-1);
        expect(last?.grids.get('blotter')?.hidden).toEqual(['desk']);
        expect(last?.charts.get('curve')?.hiddenSeries).toEqual(['pnl']);
        expect(last?.pivots.get('byDesk')?.layout.rows.map(field => field.field)).toEqual(['day']);
        expect(only(mounts.charts).options.hiddenSeries).toEqual(['pnl']);
    });

    it('ADR-0801: raises the Diff when the user opens a group, and keeps it open over new data', () => {
        const { view, options, mounts, diffs } = draw({ board: sent(grouped) });
        const grid = only(mounts.grids);
        const rates = grid.options.source?.snapshot().window[1];
        if (rates === undefined) throw new Error('No second group.');
        call(grid.options.onRowToggled, { row: rates, open: true });
        expect(diffs.map(diff => diff.grids.get('blotter')?.groups?.toggled)).toEqual([[['Rates']]]);
        // Told again as it stands, it is no change.
        call(grid.options.onRowToggled, { row: rates, open: true });
        expect(diffs).toHaveLength(1);
        view.update({ ...options, data: data(options.board) });
        expect(mounts.grids).toHaveLength(2);
        expect(only(mounts.grids.slice(-1)).options.source?.snapshot().window.map(row => row.kind)).toEqual(['group', 'group', 'detail', 'detail', 'total']);
        expect(diffs).toHaveLength(1);
    });

    it('raises a Diff for a sort set on a grid\'s source, which the grid sets itself (ADR-0001)', () => {
        const { mounts, diffs } = draw({ board: board() });
        const source = only(mounts.grids).options.source;
        if (source === undefined) throw new Error('No source.');

        source.setSorts([{ column: 'pnl', direction: 'descending' }]);
        source.publishGathered?.();

        expect(only(diffs).grids.get('blotter')?.viewState.sorts).toEqual([{ column: 'pnl', direction: 'descending' }]);
    });

    it('says what of a Diff no longer fits, and raises the Diff that did apply', () => {
        const json = '{"version":1,"views":{"gone":{"chart":{"hidden":["pnl"]}},"curve":{"chart":{"hidden":["pnl"]}}}}';
        const { element, diffs, mounts } = draw({ board: board(), diff: BoardDiff.read(json) });

        expect(element.querySelector('.ex-board-dropped')?.getAttribute('role')).toBe('status');
        expect(element.querySelectorAll('.ex-board-dropped-part')).toHaveLength(1);
        expect(only(diffs).toJson()).toBe('{"version":1,"views":{"curve":{"chart":{"hidden":["pnl"]}}}}');
        expect(only(mounts.charts).options.hiddenSeries).toEqual(['pnl']);
    });

    it('does not bind again for the Diff it raised, and keeps the user\'s changes when bound again for new data', () => {
        const { view, mounts, diffs, options } = draw({ board: board() });
        call(only(mounts.charts).options.onSeriesVisibilityChanged, { key: 'pnl', hidden: true });
        view.update({ ...options, diff: only(diffs) });
        expect(mounts.charts).toHaveLength(1);

        view.update({ ...options, diff: only(diffs), data: data(options.board) });
        expect(mounts.charts).toHaveLength(2);
        expect(mounts.charts[0]?.destroyed).toBe(true);
        expect(mounts.charts[1]?.options.hiddenSeries).toEqual(['pnl']);
        expect(diffs).toHaveLength(1);

        view.update({ ...options, diff: BoardDiff.empty, data: data(options.board) });
        expect(mounts.charts[2]?.options.hiddenSeries).toEqual([]);
    });

    it('ADR-0722: keeps the user\'s sort through a Board sent again, unless that Board sorts anew, and says what it dropped', () => {
        const { element, view, mounts, diffs, options } = draw({ board: board() });
        const first = only(mounts.grids).options.source;
        if (first === undefined) throw new Error('No source.');
        first.setSorts([{ column: 'pnl', direction: 'descending' }]);
        first.publishGathered?.();

        view.update({ ...options, board: sent('{"id": "blotter", "title": "Blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0", "width": 90, "tone": "sign"}]}}') });
        expect(mounts.grids.at(-1)?.options.source?.snapshot().sorts).toEqual([{ column: 'pnl', direction: 'descending' }]);
        expect(element.querySelector('.ex-board-dropped')).toBeNull();

        view.update({ ...options, board: sent('{"id": "blotter", "title": "Blotter", "grid": {"data": "trades", "sorts": [{"column": "desk", "direction": "Ascending"}], "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0", "width": 90}]}}') });
        expect(mounts.grids.at(-1)?.options.source?.snapshot().sorts).toEqual([{ column: 'desk', direction: 'ascending' }]);
        expect(element.querySelector('.ex-board-dropped-part')?.textContent).toContain('views.blotter.grid.sorts');
        // What applied is raised: the user's sort is gone from it.
        expect(diffs.at(-1)?.grids.get('blotter')).toBeUndefined();
    });

    it('keeps the user\'s changes through a refusal between two bindings, and raises no Diff for them again', () => {
        const { element, view, mounts, diffs, options } = draw({ board: board() });
        call(only(mounts.charts).options.onSeriesVisibilityChanged, { key: 'pnl', hidden: true });
        view.update({ ...options, data: {} });
        expect(element.querySelector('[role="alert"]')?.textContent).toMatch(/trades/u);

        view.update({ ...options, data: data(options.board) });
        expect(mounts.charts.at(-1)?.options.hiddenSeries).toEqual(['pnl']);
        expect(diffs).toHaveLength(1);
    });

    it('binds again for the same options after a binding threw, rather than keep the emptied Board', () => {
        const mounts = new StandIns();
        let failing = false;
        const flaky: BoardMounts = {
            grid: mounts.grid,
            pivot: mounts.pivot,
            sheet: mounts.sheet,
            chart: (element, chartOptions) => { if (failing) throw new RangeError('No chart.'); return mounts.chart(element, chartOptions); },
        };
        const element = document.createElement('div');
        const reading = board();
        const view = new BoardDrawing(element, { board: reading, data: data(reading) }, flaky);
        drawn.push(view);
        const again = { board: reading, data: data(reading) };
        failing = true;
        expect(() => { view.update(again); }).toThrow('No chart.');
        expect(element.querySelectorAll('section')).toHaveLength(0);

        failing = false;
        view.update(again);
        expect(element.querySelectorAll('section')).toHaveLength(3);
        expect(view.bound).toBeDefined();
    });

    it('takes no gesture from a view of an earlier binding', () => {
        const { view, mounts, diffs, options } = draw({ board: linked });
        const earlier = only(mounts.grids).options;
        const earlierChart = only(mounts.charts).options;
        view.update({ ...options, data: data(options.board) });

        call(earlier.onSelectionChanged, rows(1));
        call(earlierChart.onSeriesVisibilityChanged, { key: 'pnl', hidden: true });
        expect(mounts.charts.at(-1)?.options.definition.series.map(series => series.points.length)).toEqual([3]);
        expect(diffs).toHaveLength(0);
        expect(view.bound?.diff.isEmpty).toBe(true);
    });

    it('keeps what it says of a pivot\'s selection while a link leaves the pivot as it was', () => {
        const fromPivot = board(', "links": [{"from": "byDesk", "to": ["curve"], "on": ["desk"]}, {"from": "blotter", "to": ["byDesk"], "on": ["desk"]}]');
        const { element, mounts } = draw({ board: fromPivot });
        const status = element.querySelector('[data-ex-view="byDesk"] .ex-board-link-status');
        call(only(mounts.grids).options.onSelectionChanged, rows(0));
        call(only(mounts.pivots).options.onSelectionChanged, { selection: rows(0), items: undefined });

        // Row 2 is Rates too: the pivot is not narrowed again, and keeps its selection.
        call(only(mounts.grids).options.onSelectionChanged, rows(2));
        expect(status?.textContent).toBe('The selection cannot be read from the report as drawn, so it narrows nothing.');
    });

    it('refuses, before drawing any view, a grid showing dates on a Board given no Temporal (ADR-0350 section 16)', () => {
        const dated = readBoard(`{"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}]}},
          "views": [{"id": "desks", "grid": {"data": "trades", "columns": [{"column": "desk"}]}},
                    {"id": "days", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "day"}]}}],
          "layout": [{"views": ["desks", "days"]}]}`);
        const { element, mounts, view } = draw({ board: dated });

        expect(element.querySelector('[role="alert"]')?.textContent).toMatch(/^views\[1\]\.grid: Column 'day' holds dates/u);
        expect(mounts.grids).toHaveLength(0);
        expect(view.bound).toBeUndefined();
    });

    it('leaves no view running when one cannot be mounted', () => {
        const mounts = new StandIns();
        const failing: BoardMounts = { grid: mounts.grid, pivot: mounts.pivot, sheet: mounts.sheet, chart: () => { throw new RangeError('No chart.'); } };
        const element = document.createElement('div');

        expect(() => new BoardDrawing(element, { board: board(), data: data(board()) }, failing)).toThrow('No chart.');
        expect([only(mounts.grids).destroyed, only(mounts.pivots).destroyed]).toEqual([true, true]);
        expect(element.children).toHaveLength(0);
    });

    it('narrows a chart by a pivot\'s selected cells, says when it cannot read them, and lets go of a dropped selection (ADR-0340 Q5)', () => {
        const fromPivot = board(', "links": [{"from": "byDesk", "to": ["curve"], "on": ["desk"]}, {"from": "blotter", "to": ["byDesk"], "on": ["desk"]}]');
        const { element, mounts } = draw({ board: fromPivot });
        const pivot = only(mounts.pivots);
        const chart = only(mounts.charts);
        const status = element.querySelector('[data-ex-view="byDesk"] .ex-board-link-status');
        const points = () => chart.options.definition.series.map(series => series.points.length);
        const rates = { row: [{ field: 'desk', item: textItemKey('Rates') }], column: [] };

        call(pivot.options.onSelectionChanged, { selection: rows(0), items: [rates] });
        expect(points()).toEqual([2]);
        call(pivot.options.onSelectionChanged, { selection: rows(0), items: undefined });
        expect(status?.textContent).toBe('The selection cannot be read from the report as drawn, so it narrows nothing.');
        expect(points()).toEqual([3]);

        // The blotter narrows the pivot again, which lets go of its selection, and of what was said of it.
        call(only(mounts.grids).options.onSelectionChanged, rows(1));
        expect(status?.textContent).toBe('');
        call(pivot.options.onSelectionChanged, { selection: rows(0), items: [{ row: [{ field: 'desk', item: textItemKey('FX') }], column: [] }] });
        expect(points()).toEqual([1]);
        call(pivot.options.onSelectionChanged, { selection: rows(), items: [] });
        expect(points()).toEqual([3]);
    });

    it('narrows a chart by a pivot\'s filters from the start and as its layout changes, and says why where they cannot be judged (ADR-0884)', () => {
        const byFilters = board(', "links": [{"from": "byDesk", "to": ["curve"], "on": ["desk"], "by": "filters"}]');
        const { element, mounts } = draw({ board: byFilters });
        const pivot = only(mounts.pivots);
        const chart = only(mounts.charts);
        const status = element.querySelector('[data-ex-view="byDesk"] .ex-board-link-status');
        const points = () => chart.options.definition.series.map(series => series.points.length);
        const { layout } = pivot.options;
        if (layout === undefined) throw new Error('No layout.');
        const [desk] = layout.rows;
        if (desk === undefined) throw new Error('No desk.');
        expect(pivot.options.onSelectionChanged).toBeUndefined();
        expect(points()).toEqual([3]);

        call(pivot.options.onLayoutChanged, { layout: { ...layout, rows: [{ ...desk, hiddenItems: [textItemKey('FX')], slicer: 'buttons' }] } });
        expect(points()).toEqual([2]);
        call(pivot.options.onLayoutChanged, { layout: { ...layout, rows: [{ ...desk, dateFilter: { comparison: 'thisYear' } }] } });
        expect(status?.textContent).toMatch(/^The pivot's filters cannot be judged, so they narrow nothing: /);
        expect(points()).toEqual([3]);
        call(pivot.options.onLayoutChanged, { layout });
        expect(status?.textContent).toBe('');
    });

    it('narrows by the points selected in a chart a link leaves, drawn selected, and lets go when the chart is narrowed (ADR-0936)', () => {
        const fromChart = board(', "links": [{"from": "curve", "to": ["byDesk"], "on": ["desk"]}, {"from": "blotter", "to": ["curve"], "on": ["desk"]}]');
        const { mounts, diffs } = draw({ board: fromChart });
        const chart = only(mounts.charts);
        const pivot = only(mounts.pivots);
        const before = pivot.options.source;
        const fx = { seriesId: 'pnl', position: Number(ticksFromText('2026-10-20') / 864_000_000_000n) };
        expect(only(chart.options.definition.series).points.map(point => point.x)).toContain(fx.position);
        expect(chart.options.selected).toEqual([]);

        const { updates } = chart;
        call(chart.options.onSelectionChanged, [fx]);
        expect(chart.options.selected).toEqual([fx]);
        expect(chart.updates).toBe(updates + 1);
        expect(pivot.options.source).not.toBe(before);

        call(only(mounts.grids).options.onSelectionChanged, rows(0));
        expect(chart.options.selected).toEqual([]);
        expect(pivot.options.source).toBe(before);
        // A selection narrows the page while it is made, and is no change of the user's to keep.
        expect(diffs).toEqual([]);
    });

    describe('a 3D surface (ADR-0965)', () => {
        it('is drawn as a surface at its share of the width and its row\'s height, under the title its spec gives', () => {
            const reading = pairs();
            const { mounts } = draw({ board: reading, data: vols(reading, 'EURUSD'), width: 1012 });
            expect(mounts.charts).toHaveLength(0);
            expect(only(mounts.surfaces).options).toMatchObject({ title: 'Volatility', width: 750, height: 360, view: null });
            expect(only(mounts.surfaces).options.definition.x.values).toEqual(['1M', '1Y']);
            expect(only(mounts.surfaces).options).toMatchObject({ slices: null });
            expect(only(mounts.surfaces).options.chrome).toBeUndefined();
        });

        it('stands as its reader turned it, narrowed or the Board sent again, until the Board writes it anew, and that is no change of the user\'s', () => {
            const reading = pairs();
            const { view, mounts, diffs, options } = draw({ board: reading, data: vols(reading, 'EURUSD') });
            const turned: SurfaceView = { yaw: 10, pitch: 20, zoom: 1, panX: 0, panY: 0 };
            call(only(mounts.surfaces).options.onViewChanged, turned);
            expect(only(mounts.surfaces).options.view).toBe(turned);
            call(only(mounts.grids).options.onSelectionChanged, rows(0));
            expect(only(mounts.surfaces).options.view).toBe(turned);
            expect(diffs).toEqual([]);

            const again = pairs();
            view.update({ ...options, board: again, data: vols(again, 'EURUSD') });
            expect(mounts.surfaces[0]?.destroyed).toBe(true);
            expect(mounts.surfaces[1]?.options.view).toBe(turned);
            const flat = pairs({ flat: true });
            view.update({ ...options, board: flat, data: vols(flat, 'EURUSD') });
            expect(mounts.surfaces[2]?.options.view).toBeNull();
        });

        it('keeps the slices its reader opened beside it as it keeps how it is turned, and takes the charts\' Chrome (ADR-0969)', () => {
            const reading = pairs();
            const chart: ChartChrome = { toolbar: () => () => undefined };
            const { view, mounts, diffs, options } = draw({ board: reading, data: vols(reading, 'EURUSD'), chrome: { chart } });
            const slices: readonly SurfaceSlice[] = [{ axis: 'x', value: '1M' }, { axis: 'x', value: '1Y' }];
            const turned: SurfaceView = { yaw: 10, pitch: 20, zoom: 1, panX: 0, panY: 0 };
            call(only(mounts.surfaces).options.onSlicesChanged, slices);
            call(only(mounts.surfaces).options.onViewChanged, turned);
            expect(only(mounts.surfaces).options).toMatchObject({ slices, view: turned });
            expect(only(mounts.surfaces).options.chrome).toBe(chart);
            const again = pairs();
            view.update({ ...options, board: again, data: vols(again, 'EURUSD') });
            expect(mounts.surfaces[1]?.options).toMatchObject({ slices, view: turned });
            const flat = pairs({ flat: true });
            view.update({ ...options, board: flat, data: vols(flat, 'EURUSD') });
            expect(mounts.surfaces[2]?.options).toMatchObject({ slices: null, view: null });
            expect(diffs).toEqual([]);
        });

        it('waits, where its rows hold those of many pairs, for the selection that narrows it, and says so in its place', () => {
            const reading = pairs();
            const { element, mounts } = draw({ board: reading, data: vols(reading, 'EURUSD', 'USDJPY') });
            const said = () => element.querySelector('[data-ex-view="smile"] .ex-board-refusal')?.textContent;
            expect(said()).toBe('Select in "Pairs" to draw this surface.');
            expect(mounts.surfaces).toHaveLength(0);

            call(only(mounts.grids).options.onSelectionChanged, rows(4));
            expect(said()).toBeUndefined();
            expect(only(mounts.surfaces).options.definition.z.flat().map(Number)).toEqual([9.25, 9.25, 9.5, 9.5]);

            call(only(mounts.grids).options.onSelectionChanged, rows(0, 4));
            expect(said()).toMatch(/^Select in "Pairs" to draw this surface\. What is selected now cannot be drawn: surface: two rows of "vols" lie at tenor 1M and delta 25/);
            call(only(mounts.grids).options.onSelectionChanged, rows());
            expect(said()).toBe('Select in "Pairs" to draw this surface.');
        });
    });

    it('hands the charts the Board lists together one Chart Sync, and the others none; each narrowed is its own change of the user\'s (ADR-0932)', () => {
        const ids = ['a', 'b', 'c', 'd', 'alone'];
        const { mounts, diffs } = draw({ board: readBoard(JSON.stringify({ ...boardJson(), views: ids.map(pnlChart), layout: [{ views: ids }], sync: [['a', 'c'], ['d', 'b']] })) });
        const [a, b, c, d, alone] = mounts.charts.map(chart => chart.options.sync);
        expect(a).toBeInstanceOf(ChartSync);
        expect([c === a, d === b, b === a, alone]).toEqual([true, true, false, undefined]);
        for (const chart of [mounts.charts[0], mounts.charts[2]]) {
            if (chart === undefined) throw new Error('No chart.');
            call(chart.options.onRangeChanged, { from: 739_908, to: 739_909 });
        }
        const last = diffs.at(-1);
        if (last === undefined) throw new Error('No change raised.');
        expect([...last.charts.keys()]).toEqual(['a', 'c']);
    });

    it('stands a chart in what was opened, narrows the views beside it, and raises it as a change of the user\'s (ADR-0937)', () => {
        const reading = readBoard(JSON.stringify({
            ...boardJson(),
            views: [...views.slice(0, 2).map(view => JSON.parse(view) as unknown), {
                id: 'curve', chart: {
                    version: 1, axis: { values: 'labels', drill: ['day'] },
                    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', data: 'trades', x: 'desk', y: 'pnl' }],
                },
            }],
            links: [{ from: 'curve', to: ['byDesk'], on: ['desk'] }],
        }));
        const { mounts, diffs } = draw({ board: reading });
        const chart = only(mounts.charts);
        const pivot = only(mounts.pivots);
        const before = pivot.options.source;
        expect(chart.options.opened).toEqual([]);
        expect(chart.options.definition.axis.labels).toEqual(['Rates', 'FX']);

        call(chart.options.onOpenedChanged, ['Rates']);
        expect(chart.options.opened).toEqual(['Rates']);
        expect(chart.options.definition.axis.labels).toHaveLength(2);
        expect(pivot.options.source).not.toBe(before);
        expect(only(diffs).charts.get('curve')?.opened).toEqual(['Rates']);

        call(chart.options.onOpenedChanged, []);
        expect(pivot.options.source).toBe(before);
        expect(diffs.at(-1)?.isEmpty).toBe(true);
    });

    it('has a chart drawn on where the Board says so, and raises what the user draws as a change of theirs (ADR-0966)', () => {
        const drawnOn = readBoard(JSON.stringify({ ...boardJson(), views: views.map(view => {
            const one = JSON.parse(view) as { readonly id: string; readonly chart?: object };
            return one.chart === undefined ? one : { ...one, chart: { ...one.chart, sketches: [{ kind: 'level', from: { value: 90 } }] } };
        }) }));
        const plain = only(draw({ board: board() }).mounts.charts);
        expect([plain.options.sketches, plain.options.onSketchesChanged]).toEqual([undefined, undefined]);
        const { mounts, diffs } = draw({ board: drawnOn });
        const chart = only(mounts.charts);
        const level = { id: 's1', kind: 'level', from: { value: 90 } } as const;
        expect(chart.options.sketches).toEqual([level]);
        const own = { id: '1', kind: 'upright', from: { at: 739_908 } } as const;
        call(chart.options.onSketchesChanged, [level, own]);
        expect(chart.options.sketches).toEqual([level, own]);
        expect(only(diffs).charts.get('curve')?.sketches).toEqual([own]);
    });

    it('hears no selection from a chart no link leaves, which is then not offered', () => {
        const { options } = only(draw({ board: board() }).mounts.charts);
        expect(options.onSelectionChanged).toBeUndefined();
        expect(options.selected).toBeUndefined();
    });

    it('hears no selection from a pivot no link leaves', () => {
        expect(only(draw({ board: board() }).mounts.pivots).options.onSelectionChanged).toBeUndefined();
    });

    it('binds again for an earlier Diff handed back, as a host undoing the user\'s changes does', () => {
        const first = BoardDiff.read('{"version":1,"views":{"curve":{"chart":{"hidden":["pnl"]}}}}');
        const { view, mounts, diffs, options } = draw({ board: board(), diff: first });
        call(mounts.charts[0]?.options.onSeriesVisibilityChanged, { key: 'pnl', hidden: false });
        view.update({ ...options, diff: only(diffs) });
        expect(mounts.charts).toHaveLength(1);

        view.update({ ...options, diff: first });
        expect(mounts.charts).toHaveLength(2);
        expect(mounts.charts[1]?.options.hiddenSeries).toEqual(['pnl']);
    });

    it('redraws only its charts for another width, and empties its element when destroyed', () => {
        const { view, mounts, element, options } = draw({ board: board(), width: 1000 });
        element.style.margin = '0 auto';
        view.update({ ...options, width: 500 });
        expect(only(mounts.charts).options.width).toBe(500);
        expect(mounts.grids).toHaveLength(1);

        view.destroy();
        expect(element.children).toHaveLength(0);
        expect(element.classList.contains('ex-board')).toBe(false);
        expect([element.style.display, element.style.gap, element.style.margin]).toEqual(['', '', '0px auto']);
        expect([mounts.grids[0]?.destroyed, mounts.pivots[0]?.destroyed, mounts.charts[0]?.destroyed]).toEqual([true, true, true]);
    });

    it('hands each kind of view its Chrome, the grids\' to the pivots\' report grids where the pivot names none, and a new one again (ADR-0390)', () => {
        const grid = { columnMenu: slot() };
        const pivotGrid = { contextMenu: slot() };
        const chart = { menu: slot() };
        const { view, mounts, options } = draw({ board: board(), chrome: { grid, chart } });
        const [shownGrid, pivotView, chartView] = [only(mounts.grids), only(mounts.pivots), only(mounts.charts)];

        expect([shownGrid.options.chrome, pivotView.options.chrome, chartView.options.chrome]).toEqual([grid, { grid }, chart]);
        // The same Chrome handed again asks no view anything.
        view.update({ ...options });
        expect([shownGrid.updates, pivotView.updates, chartView.updates]).toEqual([0, 0, 0]);

        const menu = slot();
        view.update({ ...options, chrome: { grid, pivot: { menu, grid: pivotGrid } } });
        expect(mounts.grids).toHaveLength(1);
        expect([shownGrid.options.chrome, pivotView.options.chrome, chartView.options.chrome]).toEqual([grid, { menu, grid: pivotGrid }, undefined]);
        // Dressed again with another width, a chart is drawn once.
        const before = chartView.updates;
        view.update({ ...options, width: 600, chrome: { grid } });
        expect([chartView.updates - before, chartView.options.width]).toEqual([1, 600]);
    });
});

/** A server holding the trades, answering as a host's own code would, its shape question held until the test lets it go. */
function served(reading: BoardReading, failCells = false) {
    const trades = data(reading)['trades'];
    if (trades === undefined) throw new Error('No trades.');
    let release: (() => void) | undefined;
    const shapeAnswered = new Promise<void>(resolve => { release = resolve; });
    const counts = { shape: 0, shapeAbandoned: 0, cells: 0 };
    const input = boardInput(reading, 'trades');
    if (input === undefined || release === undefined) throw new Error('No input trades.');
    const through = (narrowing: readonly LinkCondition[]) => narrowedSnapshot(trades, narrowedPositions(trades, narrowing));
    const source: BoardSource = {
        shape: async signal => {
            counts.shape++;
            signal?.addEventListener('abort', () => { counts.shapeAbandoned++; });
            await shapeAnswered;
            return input.shape;
        },
        fetch: query => {
            const kept = through(query.narrowing);
            const start = Math.min(query.grid.range.start, kept.rowCount);
            const count = Math.min(query.grid.range.count, kept.rowCount - start);
            return Promise.resolve({ rows: narrowedSnapshot(kept, Array.from({ length: count }, (_, i) => start + i)), start, totalCount: kept.rowCount });
        },
        pivot: narrowing => new SnapshotPivotSource(through(narrowing)),
        thin: query => Promise.resolve(thinChartData(declaredChartData(through(query.narrowing), input, undefined), query.chart, trades.version)),
        under: query => {
            counts.cells++;
            return failCells ? Promise.reject(new Error('the server is down')) : Promise.resolve(valuesUnder(trades, query));
        },
    };
    return { sources: { trades: source }, counts, release };
}

describe('createBoard over sources held on a server (ADR-0343)', () => {
    it('says it is asking the sources, then draws its views over them', async () => {
        const reading = board();
        const server = served(reading);
        const { element, mounts, view } = draw({ board: reading, data: {}, sources: server.sources });

        expect(element.querySelector('.ex-board-binding[role="status"]')?.textContent).toBe('Asking the sources for their shapes.');
        expect(element.querySelectorAll('section')).toHaveLength(0);
        server.release();

        await vi.waitFor(() => { expect(view.bound).toBeDefined(); });
        expect(element.querySelector('.ex-board-binding')).toBeNull();
        expect(element.querySelectorAll('section')).toHaveLength(3);
        expect(only(mounts.grids).options.source).toBe(gridView(view, 'blotter').fetched);
        expect(only(mounts.charts).options.definition.series.map(series => series.points.length)).toEqual([3]);
        expect(server.counts.shape).toBe(1);
    });

    it('drops a binding over sources the options changed under, and lets go of its questions (spine rule 6)', () => {
        const reading = board();
        const server = served(reading);
        const { view, mounts, options } = draw({ board: reading, data: {}, sources: server.sources });

        view.update({ ...options, data: data(reading), sources: undefined });

        expect(server.counts.shapeAbandoned).toBe(1);
        expect(only(mounts.grids).options.source).toBe(gridView(view, 'blotter').source);
        expect(gridView(view, 'blotter').fetched).toBeUndefined();
    });

    it('says under a pivot over a server that its source did not answer for the cells selected (ADR-0345)', async () => {
        const reading = board(', "links": [{"from": "byDesk", "to": ["curve"], "on": ["desk"]}]');
        const server = served(reading, true);
        const { element, mounts, view } = draw({ board: reading, data: {}, sources: server.sources });
        server.release();
        await vi.waitFor(() => { expect(view.bound).toBeDefined(); });
        const status = element.querySelector('[data-ex-view="byDesk"] .ex-board-link-status');

        call(only(mounts.pivots).options.onSelectionChanged, { selection: rows(0), items: [{ row: [{ field: 'desk', item: textItemKey('Rates') }], column: [] }] });

        await vi.waitFor(() => { expect(status?.textContent).toBe('The source did not answer for the cells selected, so they narrow nothing: the server is down'); });
        expect(server.counts.cells).toBe(1);
    });

    it('says under a fetched grid that a selection reaching rows not fetched hands nothing on (ADR-0343)', async () => {
        const server = served(linked);
        const { element, mounts, view } = draw({ board: linked, data: {}, sources: server.sources });
        server.release();
        await vi.waitFor(() => { expect(view.bound).toBeDefined(); });
        const unread = 'The selection reaches rows not fetched from the source, so it narrows nothing and hands nothing on.';
        const button = element.querySelector<HTMLButtonElement>('button[data-ex-output="chosen"]');
        await vi.waitFor(() => { expect(gridView(view, 'blotter').source.snapshot().window).toHaveLength(3); });

        call(only(mounts.grids).options.onSelectionChanged, rows(1, 900));
        button?.click();

        expect(element.querySelector('[data-ex-view="blotter"] .ex-board-link-status')?.textContent).toBe(unread);
        expect(element.querySelector('.ex-board-confirm-status')?.textContent).toBe(unread);
    });
});

function figures(figure: string, links = ''): BoardReading {
    return readBoard(`{"version": 1,
      "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
      "views": [${views.slice(0, 1).join()}, {"id": "total", "figure": {"data": "trades", "column": "pnl", "format": "#,##0"${figure}}}],
      "layout": [{"views": ["total"]}, {"views": ["blotter"], "height": 200}]${links}}`);
}

function drawnTotal(element: HTMLElement) {
    const section = element.querySelector<HTMLElement>('[data-ex-view="total"]');
    if (section === null) throw new Error('The total is not drawn.');
    return { section, text: (part: string) => section.querySelector(`.ex-board-figure-${part}`)?.textContent, part: (part: string) => section.querySelector<HTMLElement>(`.ex-board-figure-${part}`) };
}

describe('a Figure View drawn (ADR-0760, section 8)', () => {
    it('is its text under its name, with what it is compared with, the difference and what it keeps, each toned by the theme', () => {
        const { element } = draw({ board: figures(', "tone": "sign", "where": {"desk": ["FX"]}, "compare": {"label": "Rates", "where": {"desk": ["Rates"]}, "tone": "negative"}') });
        const { section, text, part } = drawnTotal(element);

        expect(section.getAttribute('aria-label')).toBe('Sum of pnl');
        expect(section.querySelector('.ex-board-view-title')?.textContent).toBe('Sum of pnl');
        expect(text('value')).toBe('-50');
        expect(text('compared')).toBe('Rates 175 -225 (-128.6%)');
        expect(text('difference')).toBe('-225 (-128.6%)');
        expect(text('where')).toBe('desk: FX');
        expect(part('value')?.dataset['exTone']).toBe('negative');
        expect(part('value')?.style.color).toBe('var(--ex-tone-negative-color, inherit)');
        expect(part('difference')?.dataset['exTone']).toBe('negative');
    });

    it('takes no height of its row, and wraps rather than be cut', () => {
        const { element } = draw({ board: figures('') });
        const { section, part } = drawnTotal(element);

        expect(section.querySelector<HTMLElement>('.ex-board-figure')?.style.height).toBe('');
        expect(part('value')?.style.overflow).toBe('');
        expect(part('value')?.style.overflowWrap).toBe('anywhere');
    });

    it('draws its history as a line with its scale written under it, broken where a position has no value, and hidden from a screen reader, which reads the scale', () => {
        const { element } = draw({ board: figures(', "trend": {"by": "day"}'), data: {
            trades: only(figures('').inputs).fromJson(`[{"desk": "Rates", "pnl": 100, "day": "2026-10-19"}, {"desk": "FX", "pnl": -50, "day": "2026-10-20"},
                {"desk": "FX", "pnl": null, "day": "2026-10-21"}, {"desk": "Rates", "pnl": 75, "day": "2026-10-23"}]`),
        } });
        const { section, text } = drawnTotal(element);
        const line = section.querySelector('svg.ex-board-figure-trend');

        expect([...section.querySelectorAll('svg.ex-board-figure-trend path')].map(path => path.getAttribute('d'))).toEqual(['M0 66.67H100', 'M0.00 0.00h0L25.00 100.00M100.00 16.67h0']);
        expect(line?.getAttribute('aria-hidden')).toBe('true');
        expect(text('scale')).toBe('2026-10-19 to 2026-10-23, least -50, greatest 100');
    });

    it('is drawn again as a link narrows it, and not for a narrowing that does not reach it', () => {
        const { element, mounts } = draw({ board: figures('', ', "links": [{"from": "blotter", "to": ["total"], "on": ["desk"]}]') });
        const { text } = drawnTotal(element);

        expect(text('value')).toBe('125');
        call(only(mounts.grids).options.onSelectionChanged, rows(1));
        expect(text('value')).toBe('-50');
        call(only(mounts.grids).options.onSelectionChanged, rows());
        expect(text('value')).toBe('125');
    });
});

function planOf(view: BoardDrawing) {
    const plan = view.bound?.view('plan');
    if (plan?.kind !== 'sheet') throw new Error('\'plan\' is not a sheet.');
    return plan;
}

/** The Workbook Document the user leaves by typing `typed` into `address` of the Plan. */
function typedInto(document: WorkbookDocument, address: string, typed: string): WorkbookDocument {
    const workbook = Workbook.open(document);
    workbook.do('Plan', SheetEdit.enter(CellAddress.parse(address), typed));
    return workbook.toDocument();
}

describe('a sheet view drawn (ADR-0800)', () => {
    const written = '{"name": "Plan", "cells": {"A1": "Rates", "B1": "=SUMIFS(trades[pnl],trades[desk],$A1)"}}';
    const sheets = (more = '', extra = ''): BoardReading => readBoard(`{"version": 1,
      "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
      "views": [${String(views[0])}, {"id": "plan", "title": "Plan", "sheet": {"data": ["trades"], "sheets": [${written}${more}]}}],
      "layout": [{"views": ["blotter", "plan"], "height": 260}]${extra}}`);

    it('hands ExSheet the Workbook written and its table\'s rows, at the row\'s height, its Sheet Tabs only where there are Sheets to choose', () => {
        const { mounts, view } = draw({ board: sheets() });
        const { options } = only(mounts.sheets);

        expect(options).toMatchObject({ viewportHeight: 260, viewportWidth: 'stretch', locale: 'invariant', showSheetTabs: false });
        expect(options.document).toBe(planOf(view).written);
        expect(mounts.pushed.map(([name, held]) => [name, held.length])).toEqual([['trades', 3]]);
        expect(only(draw({ board: sheets(', {"name": "Notes", "cells": {"A1": "x"}}') }).mounts.sheets).options.showSheetTabs).toBe(true);
    });

    it('is handed the rows a link lets through, and nothing for a narrowing that does not reach it', () => {
        const links = ', "links": [{"from": "blotter", "to": ["plan"], "on": ["desk"]}]';
        const { mounts } = draw({ board: sheets('', links) });
        call(only(mounts.grids).options.onSelectionChanged, rows(1));
        call(only(mounts.grids).options.onSelectionChanged, rows());

        expect(mounts.pushed.map(([, held]) => held.length)).toEqual([3, 1, 3]);
        expect(only(mounts.sheets).updates).toBe(0);
        const apart = draw({ board: sheets() });
        call(only(apart.mounts.grids).options.onSelectionChanged, rows(1));
        expect(apart.mounts.pushed).toHaveLength(1);
    });

    it('raises what the user typed as the sheet\'s part of the Diff, drops the part when it is undone, and draws it again when it is handed back', () => {
        const reading = sheets();
        const { mounts, view, diffs } = draw({ board: reading });
        const plan = planOf(view);
        const typed = typedInto(plan.written, 'A1', 'FX');
        call(only(mounts.sheets).options.onWorkbookChanged, typed);

        expect(diffs.at(-1)?.sheets.get('plan')?.workbook).toBe(typed);
        expect(diffs.at(-1)?.sheets.get('plan')?.written).toBe(plan.written);
        const [raised] = diffs;
        if (raised === undefined) throw new Error('No Diff was raised.');
        const kept = BoardDiff.read(raised.toJson());
        const again = planOf(draw({ board: reading, diff: kept }).view);
        expect(again.document.toJson()).toBe(typed.toJson());

        call(only(mounts.sheets).options.onWorkbookChanged, typedInto(typed, 'A1', 'Rates'));
        expect(diffs.at(-1)?.isEmpty).toBe(true);
    });

    it('ADR-0804: keeps the Sheet for the next Board that draws the view, with its element and what that Board changes done on it', () => {
        const { mounts, view, options, element } = draw({ board: sheets() });
        const sheet = only(mounts.sheets);
        view.update({ ...options, board: sheets(', {"name": "Notes", "cells": {"A1": "x"}}') });

        expect(only(mounts.sheets)).toBe(sheet);
        expect(sheet.destroyed).toBe(false);
        expect(element.contains(sheet.element)).toBe(true);
        expect(sheet.options.showSheetTabs).toBe(true);
        expect(planOf(view).change).toBeUndefined();
        view.destroy();
        expect(sheet.destroyed).toBe(true);
    });

    it('ADR-0804: draws the Sheet anew where the user moved cells of it and the Board writes another, and lets it go where no view is left for it, or in another locale', () => {
        const { mounts, view, options } = draw({ board: sheets() });
        const { document } = only(mounts.sheets).options;
        if (document === undefined) throw new Error('The Sheet was given no document.');
        moved.add(document);
        view.update({ ...options, board: sheets() });
        expect(mounts.sheets).toHaveLength(1);
        view.update({ ...options, board: sheets(', {"name": "Notes", "cells": {"A1": "x"}}') });
        expect(mounts.sheets.map(sheet => sheet.destroyed)).toEqual([true, false]);
        view.update({ ...options, board: sheets(), locale: 'de-DE' });
        expect(mounts.sheets.map(sheet => sheet.destroyed)).toEqual([true, true, false]);
        view.update({ ...options, board: board() });
        expect(mounts.sheets.map(sheet => sheet.destroyed)).toEqual([true, true, true]);
    });

    it('is computed over the rows shown, a column that holds no sheet number named with how many', () => {
        const reading = sheets('', ', "links": [{"from": "blotter", "to": ["plan"], "on": ["desk"]}]');
        const { mounts, view } = draw({ board: reading });
        const plan = planOf(view);
        const total = () => plan.computed().sheets[0]?.getValue(CellAddress.parse('B1'))?.toString();

        expect(total()).toBe('175');
        call(only(mounts.grids).options.onSelectionChanged, rows(1));
        expect(total()).toBe('0');
        expect(plan.unheld).toEqual([]);
        const old = draw({ board: reading, data: { trades: only(reading.inputs).fromJson('[{"desk": "Rates", "pnl": 1, "day": "1850-01-01"}, {"desk": "FX", "pnl": 1, "day": "2026-01-01"}]') } });
        expect(planOf(old.view).unheld).toEqual([{ column: 'trades[day]', count: 1 }]);
    });

    it('holds nothing open: in an element as wide as what it holds it takes its share of the Board\'s width, never Excel\'s last column\'s', () => {
        const reading = sheets();
        const { mounts, view, options } = draw({ board: reading, width: 1000 });
        const { style } = only(mounts.sheets).element;
        const asked = () => Number.parseFloat(style.getPropertyValue('contain-intrinsic-inline-size'));

        expect(style.getPropertyValue('contain')).toBe('inline-size');
        const before = asked();
        expect(before).toBeGreaterThan(450);
        expect(before).toBeLessThanOrEqual(500);
        view.update({ ...options, width: 600 });
        expect(asked()).toBeLessThanOrEqual(300);
    });

    it('asks of every view its share of the Board\'s width, whatever the view holds, so one that narrows draws nothing in around another', () => {
        const { element, view, options } = draw({ board: board(), width: 1000 });
        const asked = () => [...element.querySelectorAll<HTMLElement>('.ex-board-row')].map(line => [...line.querySelectorAll<HTMLElement>('.ex-board-view')]
            .reduce((sum, { style }) => sum + Number.parseFloat(style.getPropertyValue('contain-intrinsic-inline-size')), Number.parseFloat(line.style.gap) * (line.children.length - 1)));

        for (const width of asked()) { expect(width).toBeGreaterThan(995); expect(width).toBeLessThanOrEqual(1000); }
        for (const { style } of element.querySelectorAll<HTMLElement>('.ex-board-view')) expect(style.getPropertyValue('contain')).toBe('inline-size');
        view.update({ ...options, width: 600 });
        for (const width of asked()) { expect(width).toBeGreaterThan(595); expect(width).toBeLessThanOrEqual(600); }
    });

    it('takes the sheets\' Chrome, and the grids\' where none is named', () => {
        const grid = { contextMenu: slot() };
        const sheet = { contextMenu: slot() };

        expect(only(draw({ board: sheets(), chrome: { grid, sheet } }).mounts.sheets).options.chrome).toBe(sheet);
        expect(only(draw({ board: sheets(), chrome: { grid } }).mounts.sheets).options.chrome).toBe(grid);
    });
});

function gridView(view: BoardDrawing, id: string) {
    const found = view.bound?.view(id);
    if (found?.kind !== 'grid') throw new Error(`'${id}' is not a grid.`);
    return found;
}
