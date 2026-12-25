// A Board's grid that gathers its rows into groups and totals them (ADR-0801): its rows, their figures and their words, what
// a toggle does, and what a selected group stands for. What the spec's reader refuses and what the tool's answer says are
// the shared cases' (tests/cases/board/).
import { describe, expect, it } from 'vitest';
import { displayText, GridViewState, type GridColumn } from '@ex-grid/core';
import { BoardInput, readJsonText } from '@ex-grid/data';
import {
    bindBoard, bindBoardThrough, BoardDiff, BoardGridChange, BoardGridGroups, fetchedColumns, readBoard, readGridViewSpec, ShapedFigure, shapedGrid, shapedRowKind,
    type BoardSource, type BoundBoard, type BoundGridView, type SelectedRows, type ShapedRow,
} from '../src/index';

const trades = BoardInput.read('trades', readJsonText(`{"columns": [{"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
    {"name": "tradeId", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "lots", "type": "integer"}, {"name": "price", "type": "double"}]}`), 'inputs.trades');

const snapshot = trades.fromJson(`[
    {"desk": "Rates", "trader": "Ann", "tradeId": "t1", "pnl": 100.25, "lots": 10, "price": 0.5},
    {"desk": "FX", "trader": "Cho", "tradeId": "t2", "pnl": -40, "lots": 4, "price": null},
    {"desk": "Rates", "trader": "Bob", "tradeId": "t3", "pnl": 7, "lots": null, "price": 0.25},
    {"desk": "Rates", "trader": "Ann", "tradeId": null, "pnl": null, "lots": 1, "price": 1},
    {"desk": null, "trader": "Dee", "tradeId": "t5", "pnl": null, "lots": null, "price": null}]`);

const columns = `{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"},
    {"column": "tradeId", "header": "Trades", "aggregation": "count"}, {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
    {"column": "lots", "header": "Lots", "format": "0.0", "aggregation": "average"}`;

const read = (members: string) => readGridViewSpec(readJsonText(`{"data": "trades", "columns": [${columns}]${members}}`),
    name => (name === trades.name ? trades.shape : undefined), '');
const over = (members: string, locale?: string) => shapedGrid(snapshot, read(members), locale);

/** What a cell of `column` shows, as the grid writes it: a Blank nothing, a value through its column's format. */
function shows(column: GridColumn<ShapedRow>, row: ShapedRow): string {
    const value = column.value(row);
    if (value === undefined || value === null) return '';
    return column.format === undefined ? displayText(value) : column.format(value);
}

/** The rows as the screen reads them, each cell's text. */
function screen({ columns: shown, source }: { readonly columns: readonly GridColumn<ShapedRow>[]; readonly source: BoundGridView['source'] }): string[] {
    return source.snapshot().window.map(row => `${row.kind}: ${shown.map(column => shows(column, row)).join(' | ')}`);
}

const board = (members: string, more = '') => readBoard(`{"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
    {"name": "tradeId", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "lots", "type": "integer"}, {"name": "price", "type": "double"}]}},
    "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [${columns}]${members}}},
        {"id": "detail", "grid": {"data": "trades", "columns": [{"column": "tradeId", "aggregation": "count"}, {"column": "desk"}, {"column": "pnl", "format": "0", "aggregation": "sum"}],
            "groupBy": ["desk"]}}],
    "layout": [{"views": ["blotter"]}, {"views": ["detail"]}]${more}}`);
const linked = `, "links": [{"from": "blotter", "to": ["detail"], "on": ["desk", "trader"]}],
    "outputs": {"approved": {"from": "blotter", "on": ["tradeId"], "confirm": "Approve"}}`;

function grid(bound: BoundBoard, id: string): BoundGridView {
    const view = bound.view(id);
    if (view.kind !== 'grid') throw new Error(`'${id}' is not a grid.`);
    return view;
}

/** The rows shown at `at` selected, whole. */
function rows(...at: number[]): SelectedRows {
    return { ranges: at.map(topRow => ({ topRow, leftColumn: 0, rowCount: 1, columnCount: 5 })) };
}

const withheld = 'The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.';
const twoLevels = ', "groupBy": ["desk", "trader"]';

describe('a grid that groups its rows (ADR-0801)', () => {
    it('ADR-0801: every group is closed at first, each shows its path and its figures, and the total is the last row', () => {
        const grouped = over(twoLevels);
        expect(screen(grouped)).toEqual([
            'group: FX |  | 1 | -40.00 | 4.0',
            'group: Rates |  | 2 | 107.25 | 5.5',
            'group: (Blank) |  | 1 |  | ',
            'total: Total |  | 4 | 67.25 | 5.0',
        ]);
        expect([grouped.pinnedTrailingRowCount, grouped.rowToggleColumn]).toEqual([1, 'desk']);
        expect(grouped.source.snapshot().window.map(shapedRowKind)).toEqual(['group', 'group', 'group', 'total']);
    });

    it('ADR-0801: the levels the Board opens show their rows under their groups, and an inner group its whole path', () => {
        expect(screen(over(`${twoLevels}, "openLevels": 1`))).toEqual([
            'group: FX |  | 1 | -40.00 | 4.0',
            'group: FX | Cho | 1 | -40.00 | 4.0',
            'group: Rates |  | 2 | 107.25 | 5.5',
            'group: Rates | Ann | 1 | 100.25 | 5.5',
            'group: Rates | Bob | 1 | 7.00 | ',
            'group: (Blank) |  | 1 |  | ',
            'group: (Blank) | Dee | 1 |  | ',
            'total: Total |  | 4 | 67.25 | 5.0',
        ]);
        expect(screen(over(`${twoLevels}, "openLevels": 2`)).filter(row => row.startsWith('detail'))).toEqual([
            'detail: FX | Cho | t2 | -40.00 | 4.0', 'detail: Rates | Ann | t1 | 100.25 | 10.0', 'detail: Rates | Ann |  |  | 1.0',
            'detail: Rates | Bob | t3 | 7.00 | ', 'detail:  | Dee | t5 |  | ',
        ]);
    });

    it('ADR-0801: a sort orders the groups by their own figures, a count in a column of text among them, and the rows inside each', () => {
        const first = (members: string) => screen(over(`${twoLevels}${members}`)).map(row => row.slice(row.indexOf(':') + 2, row.indexOf(' |')));
        expect(first(', "sorts": [{"column": "pnl", "direction": "Descending"}]')).toEqual(['Rates', 'FX', '(Blank)', 'Total']);
        expect(first(', "sorts": [{"column": "tradeId", "direction": "Descending"}]')).toEqual(['Rates', 'FX', '(Blank)', 'Total']);
        // A column of values, not of figures, names the groups or says nothing of them.
        expect(first(', "sorts": [{"column": "desk", "direction": "Descending"}]')).toEqual(['Rates', 'FX', '(Blank)', 'Total']);
        const opened = shapedGrid(snapshot, read(', "groupBy": ["desk"], "openLevels": 1, "sorts": [{"column": "pnl", "direction": "Ascending"}]'));
        expect(screen(opened).filter(row => row.startsWith('detail: Rates'))).toEqual(
            ['detail: Rates | Bob | t3 | 7.00 | ', 'detail: Rates | Ann | t1 | 100.25 | 10.0', 'detail: Rates | Ann |  |  | 1.0']);
    });

    it('ADR-0801: a filter is applied before the rows are gathered, so a figure is of the rows the grid holds', () => {
        const some = over(`${twoLevels}, "filter": {"columns": {"trader": {"combinator": "And", "clauses": [{"operator": "Equals", "value": {"type": "String", "value": "Ann"}}]}}}`);
        expect(screen(some)).toEqual(['group: Rates |  | 1 | 100.25 | 5.5', 'total: Total |  | 1 | 100.25 | 5.5']);
        expect(screen(over(', "filter": {"columns": {"trader": {"combinator": "And", "clauses": [{"operator": "Equals", "value": {"type": "String", "value": "Zed"}}]}}}')))
            .toEqual(['total: Total |  |  |  | ']);
    });

    it('ADR-0801: a list without groups has one total row, its word in the first column with no figure', () => {
        const spec = readGridViewSpec(readJsonText(`{"data": "trades", "columns": [{"column": "pnl", "format": "0.00", "aggregation": "min"}, {"column": "trader"}, {"column": "desk"}]}`),
            () => trades.shape, '');
        const list = shapedGrid(snapshot, spec);
        expect(screen(list).at(-1)).toBe('total: -40.00 | Total | ');
        expect(list.columns.map(column => column.header)).toEqual(['pnl (min)', 'trader', 'desk']);
        expect([list.pinnedTrailingRowCount, list.rowToggleColumn, list.source.groups]).toEqual([1, undefined, undefined]);
        // Every column shows a figure: the row is the total by its place and its kind, and no figure is written over.
        const figures = shapedGrid(snapshot, readGridViewSpec(readJsonText('{"data": "trades", "columns": [{"column": "lots", "aggregation": "max"}]}'), () => trades.shape, ''));
        expect(screen(figures).at(-1)).toBe('total: 10');
    });

    it('ADR-0801: a header says what its figure is, unless it is a sum', () => {
        expect(over(twoLevels).columns.map(column => column.header)).toEqual(['Desk', 'Trader', 'Trades (count)', 'P&L', 'Lots (average)']);
    });

    it('ADR-0801: a figure is toned by its column\'s tone, and a count and a word by none', () => {
        const { columns: shown, source } = shapedGrid(snapshot, readGridViewSpec(readJsonText(`{"data": "trades", "columns": [{"column": "desk"},
            {"column": "pnl", "format": "0", "tone": "sign", "aggregation": "sum"}, {"column": "lots", "tone": "sign", "aggregation": "count"}], "groupBy": ["desk"]}`), () => trades.shape, ''));
        const tones = (at: number) => source.snapshot().window.map(row => {
            const [, pnl, lots] = shown;
            const column = at === 1 ? pnl : lots;
            const value = column?.value(row);
            return value === undefined ? 'blank' : column?.tone?.(value);
        });
        expect(tones(1)).toEqual(['negative', 'positive', 'blank', 'positive']);
        expect(tones(2)).toEqual(['none', 'none', 'blank', 'none']);
    });

    it('ADR-0801: a figure is exact past a grid number\'s digits, in its text and in what a copy carries', () => {
        const large = trades.fromJson(`[{"desk": "a", "trader": "", "tradeId": "", "pnl": "9000000000000.11", "lots": 1, "price": 0.1},
            {"desk": "a", "trader": "", "tradeId": "", "pnl": "1000000000000.01", "lots": 9007199254740993, "price": 0.2}]`);
        const spec = readGridViewSpec(readJsonText(`{"data": "trades", "columns": [{"column": "pnl", "format": "#,##0.00", "aggregation": "sum"},
            {"column": "lots", "aggregation": "sum"}, {"column": "price", "format": "0.0", "aggregation": "sum"}]}`), () => trades.shape, '');
        const { columns: shown, source } = shapedGrid(large, spec, 'de-DE');
        const total = source.snapshot().window.at(-1);
        if (total === undefined) throw new Error('No total row.');
        const values = shown.map(column => column.value(total));
        expect(values.every(value => value instanceof ShapedFigure)).toBe(true);
        expect(shown.map(column => shows(column, total))).toEqual(['10.000.000.000.000,12', '9.007.199.254.740.994', '0,3']);
        expect(values.map(String)).toEqual(['10000000000000.12', '9007199254740994', '0.30000000000000004']);
    });

    it('ADR-0801: a group\'s toggle is called by its path', () => {
        const { source, rowToggleLabel } = over(`${twoLevels}, "openLevels": 1`);
        expect(source.snapshot().window.map(rowToggleLabel)).toEqual(
            ['FX', 'FX, Cho', 'Rates', 'Rates, Ann', 'Rates, Bob', '(Blank)', '(Blank), Dee', undefined]);
    });

    it('ADR-0801: a grid whose rows are fetched a page at a time takes neither groups nor figures', async () => {
        expect(() => fetchedColumns(read(twoLevels))).toThrow(expect.objectContaining({ path: 'groupBy' }));
        expect(() => fetchedColumns(read(''))).toThrow(expect.objectContaining({ path: 'columns[2].aggregation' }));
        const server: BoardSource = {
            shape: () => Promise.resolve(trades.shape), fetch: () => Promise.reject(new Error('A refused grid asks for no page.')),
        };
        await expect(bindBoardThrough(board(twoLevels), {}, { trades: server })).rejects.toThrow(expect.objectContaining({ path: 'views[0].grid.groupBy',
            message: 'Input \'trades\' is held on a server, whose rows a grid reads a page at a time and cannot group or total; a pivot over it asks the source for its figures.' }));
        await expect(bindBoardThrough(board(''), {}, { trades: server })).rejects.toThrow(expect.objectContaining({ path: 'views[0].grid.columns[2].aggregation' }));
    });
});

describe('a Board\'s grouped grid, bound (ADR-0801)', () => {
    it('ADR-0801: the user opens and closes a group by any row that stood for it, and the total\'s row opens nothing', () => {
        const view = grid(bindBoard(board(twoLevels), { trades: snapshot }), 'blotter');
        const { window: closed } = view.source.snapshot();
        const [, rates] = closed;
        const total = closed.at(-1);
        if (rates === undefined || total === undefined) throw new Error('No second row, or no last.');
        expect([view.rowOpen(rates), view.toggle(rates, true)]).toEqual([false, true]);
        expect(screen(view).slice(1, 4)).toEqual(['group: Rates |  | 2 | 107.25 | 5.5', 'group: Rates | Ann | 1 | 100.25 | 5.5', 'group: Rates | Bob | 1 | 7.00 | ']);
        expect([view.rowOpen(total), view.toggle(total, true)]).toEqual([undefined, false]);
        const [, open] = view.source.snapshot().window;
        if (open === undefined) throw new Error('No second row.');
        expect(view.rowOpen(open)).toBe(true);
        // No row changed, so the total is the same row, which the grid does not paint again.
        expect(view.source.snapshot().window.at(-1)).toBe(total);
        // The row as it was before it opened names the same group.
        expect(view.toggle(rates, false)).toBe(true);
        expect(view.source.snapshot().window).toHaveLength(4);
    });

    it('ADR-0801: a column the rows are grouped by cannot be hidden, and any other can', () => {
        const view = grid(bindBoard(board(twoLevels), { trades: snapshot }), 'blotter');
        expect([view.hide('desk'), view.hide('trader'), view.hide('tradeId')]).toEqual([false, false, true]);
        expect(screen(view).at(-1)).toBe('total: Total |  | 67.25 | 5.0');
    });

    it('ADR-0801: without groups the total\'s word moves to the first column shown with no figure', () => {
        const view = grid(bindBoard(board(''), { trades: snapshot }), 'blotter');
        expect(screen(view).at(-1)).toBe('total: Total |  | 4 | 67.25 | 5.0');
        view.hide('desk');
        expect(screen(view).at(-1)).toBe('total: Total | 4 | 67.25 | 5.0');
    });

    it('ADR-0801: a selected group, open or closed, narrows by its rows, and the total by every row the grid shows', () => {
        const bound = bindBoard(board(twoLevels, linked), { trades: snapshot });
        const blotter = grid(bound, 'blotter');
        const detail = grid(bound, 'detail');
        bound.select('blotter', rows(1));
        expect(screen(detail)).toEqual(['group: 2 | Rates | 107', 'total: 2 | Total | 107']);
        // The figures of the narrowed grid are of what is left, and its groups are what is left of them.
        bound.select('blotter', rows(0, 2));
        expect(screen(detail)).toEqual(['group: 1 | FX | -40', 'group: 1 | (Blank) | ', 'total: 2 | Total | -40']);
        bound.select('blotter', rows(3));
        expect(screen(detail)).toHaveLength(4);
        bound.select('blotter', { ranges: [] });
        expect(screen(detail)).toHaveLength(4);
        const [, rates] = blotter.source.snapshot().window;
        if (rates === undefined) throw new Error('No second row.');
        blotter.toggle(rates, true);
        bound.select('blotter', rows(3));
        expect(screen(detail)).toEqual(['group: 1 | Rates | 7', 'total: 1 | Total | 7']);
    });

    it('ADR-0801: a group is handed on only when every row of it is selected, and the reason is said', () => {
        const bound = bindBoard(board(`, "groupBy": ["desk"], "openLevels": 1`, linked), { trades: snapshot });
        const blotter = grid(bound, 'blotter');
        const handed = () => bound.confirm('approved')?.toJson();
        expect(screen(blotter)).toEqual([
            'group: FX |  | 1 | -40.00 | 4.0', 'detail: FX | Cho | t2 | -40.00 | 4.0',
            'group: Rates |  | 2 | 107.25 | 5.5', 'detail: Rates | Ann | t1 | 100.25 | 10.0', 'detail: Rates | Bob | t3 | 7.00 | ', 'detail: Rates | Ann |  |  | 1.0',
            'group: (Blank) |  | 1 |  | ', 'detail:  | Dee | t5 |  | ', 'total: Total |  | 4 | 67.25 | 5.0',
        ]);
        bound.select('blotter', rows(1, 3));
        expect([blotter.withheld, bound.canConfirm('approved')]).toEqual([undefined, true]);
        expect(handed()).toContain('"values":[["t2"],["t1"]]');
        // The group and two of its three rows.
        expect(bound.select('blotter', rows(1, 2, 3, 4))).toBe(true);
        expect([blotter.withheld, bound.canConfirm('approved'), handed()]).toEqual([withheld, false, undefined]);
        // It narrows all the same, by every row under it.
        expect(screen(grid(bound, 'detail')).at(-1)).toBe('total: 3 | Total | 67');
        bound.select('blotter', rows(2, 3, 4, 5));
        expect([blotter.withheld, bound.canConfirm('approved')]).toEqual([undefined, true]);
        expect(handed()).toContain('"values":[["t1"],["t3"],[null]]');
        // Everything, the total among it, hands on every row.
        bound.select('blotter', rows(0, 1, 2, 3, 4, 5, 6, 7, 8));
        expect(handed()).toContain('"values":[["t2"],["t1"],["t3"],[null],["t5"]]');
        bound.select('blotter', rows(1, 8));
        expect([blotter.withheld, handed()]).toEqual(['The selection holds the total, and not every row it counts. Select the rows to hand on.', undefined]);
        bound.select('blotter', { ranges: [] });
        expect([blotter.withheld, bound.canConfirm('approved')]).toEqual([undefined, false]);
    });

    it('ADR-0801: the total of a grid left with no row selects nothing: it narrows nothing and hands nothing on', () => {
        const nobody = ', "filter": {"columns": {"trader": {"combinator": "And", "clauses": [{"operator": "Equals", "value": {"type": "String", "value": "Zed"}}]}}}';
        const bound = bindBoard(board(`${twoLevels}${nobody}`, linked), { trades: snapshot });
        const blotter = grid(bound, 'blotter');
        expect(screen(blotter)).toEqual(['total: Total |  |  |  | ']);
        expect(bound.select('blotter', rows(0))).toBe(false);
        expect([blotter.withheld, blotter.unread, bound.confirm('approved')]).toEqual([undefined, undefined, undefined]);
        expect(screen(grid(bound, 'detail')).at(-1)).toBe('total: 4 | Total | 67');
    });

    it('ADR-0801: a closed group is never handed on, since its rows are not on the screen', () => {
        const bound = bindBoard(board(twoLevels, linked), { trades: snapshot });
        const blotter = grid(bound, 'blotter');
        bound.select('blotter', rows(1));
        expect([blotter.withheld, bound.confirm('approved')]).toEqual([withheld, undefined]);
        expect(screen(grid(bound, 'detail')).at(-1)).toBe('total: 2 | Total | 107');
    });

    it('ADR-0801: what the user opened and closed is in the Diff by the groups\' own values, and a group put back is not', () => {
        const levels = ', "groupBy": ["desk", "pnl"], "openLevels": 1';
        const shown = `{"column": "desk"}, {"column": "pnl", "format": "0.00"}, {"column": "tradeId", "aggregation": "count"}`;
        const grouped = () => bindBoard(readBoard(JSON.stringify({
            version: 1, inputs: { trades: { columns: trades.columns.map(({ name, kind }) => ({ name, type: kind })) } },
            views: [{ id: 'blotter', grid: { data: 'trades', ...JSON.parse(`{"columns": [${shown}]${levels}}`) as object } }], layout: [{ views: ['blotter'] }],
        })), { trades: snapshot });
        const bound = grouped();
        const view = grid(bound, 'blotter');
        expect(bound.diff.isEmpty).toBe(true);
        const row = (text: string) => {
            const found = view.source.snapshot().window[screen(view).indexOf(text)];
            if (found === undefined) throw new Error(`No row '${text}'.`);
            return found;
        };
        view.toggle(row('group: Rates | 100.25 | 1'), true);
        view.toggle(row('group: (Blank) |  | 1'), false);
        view.toggle(row('group: FX |  | 1'), false);
        view.toggle(row('group: FX |  | 1'), true);
        const { grids } = bound.diff;
        expect(grids.get('blotter')?.groups).toMatchObject({ by: ['desk', 'pnl'], openLevels: 1, toggled: [['Rates', { mantissa: 10025n, scale: 2 }], [null]] });
        expect(bound.diff.toJson()).toContain('"kinds":{"desk":"text","pnl":"decimal"},"groups":{"by":["desk","pnl"],"openLevels":1,"toggled":[["Rates",100.25],[null]]}}');

        const again = bindBoard(bound.board, { trades: snapshot }, { diff: BoardDiff.read(bound.diff.toJson()) });
        expect(again.dropped).toEqual([]);
        expect(screen(grid(again, 'blotter'))).toEqual(screen(view));
        expect(again.diff.sameAs(bound.diff)).toBe(true);
    });

    it('ADR-0801, ADR-0722: the groups opened stay open over new data and a Board that groups alike, and over one that does not are dropped', () => {
        const drawn = board(twoLevels);
        const bound = bindBoard(drawn, { trades: snapshot });
        const view = grid(bound, 'blotter');
        const [fx, rates] = view.source.snapshot().window;
        if (fx === undefined || rates === undefined) throw new Error('No two groups.');
        view.toggle(fx, true);
        view.toggle(rates, true);
        const { diff } = bound;
        const without = trades.fromJson('[{"desk": "Rates", "trader": "Eve", "tradeId": "t9", "pnl": 1, "lots": 1, "price": 1}]');
        const later = bindBoard(board(`${twoLevels}, "sorts": [{"column": "pnl", "direction": "Descending"}]`), { trades: without }, { diff, drawn });
        expect(later.dropped).toEqual([]);
        expect(screen(grid(later, 'blotter')).slice(0, 2)).toEqual(['group: Rates |  | 1 | 1.00 | 1.0', 'group: Rates | Eve | 1 | 1.00 | 1.0']);
        // The desk no trade is on today is kept, and is open when one is.
        expect(later.diff.grids.get('blotter')?.groups?.toggled).toEqual([['FX'], ['Rates']]);

        for (const members of [', "groupBy": ["trader", "desk"]', `${twoLevels}, "openLevels": 1`, '']) {
            const anew = bindBoard(board(members), { trades: snapshot }, { diff, drawn });
            expect(anew.dropped).toEqual(['views.blotter.grid.groups: the Board groups this grid anew.']);
            expect(anew.diff.isEmpty).toBe(true);
        }
    });

    it('ADR-0801: the groups of a Diff are refused where no grid could have them', () => {
        const state = new GridViewState({ columns: [], sorts: [] });
        expect(() => new BoardGridGroups([], 0, [])).toThrow(RangeError);
        expect(() => new BoardGridGroups(['desk', 'desk'], 0, [])).toThrow('a column once');
        expect(() => new BoardGridGroups(['desk'], 2, [])).toThrow('opens 0 to 1 of them, not 2');
        expect(() => new BoardGridGroups(['desk'], 0, [['Rates', 'Ann']])).toThrow('named by 1 to 1 values, and 2 are given');
        expect(new BoardGridGroups(['desk'], 0, [['Rates'], ['rates'], [null]]).toggled).toEqual([['Rates'], [null]]);
        expect(() => new BoardGridChange(state, [], new Map(), new BoardGridGroups(['desk'], 0, [['Rates']]))).toThrow('column \'desk\', whose kind is not given');
    });

    it('ADR-0801: a Diff that hid a column the Board now groups by shows it, and keeps what else the user changed', () => {
        const kept = bindBoard(board(twoLevels), { trades: snapshot }, {
            diff: BoardDiff.read(`{"version":1,"views":{"blotter":{"grid":{"viewState":{"version":1,"columns":[{"column":"trader","width":"Auto","pinned":false},
                {"column":"pnl","width":90,"pinned":false}],"sorts":[]},"hidden":["desk","lots","tradeId"],"kinds":{}}}}}`),
        });
        const view = grid(kept, 'blotter');
        expect(view.columns.map(column => column.name)).toEqual(['desk', 'trader', 'pnl']);
        expect(view.hidden).toEqual(['lots', 'tradeId']);
        expect(kept.dropped).toEqual(['views.blotter.grid.hidden: the Board groups this grid by column \'desk\'.']);
        expect(screen(view).at(-1)).toBe('total: Total |  | 67.25');
    });
});
