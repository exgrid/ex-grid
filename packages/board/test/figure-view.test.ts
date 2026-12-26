// A Figure View bound (ADR-0760) and the figures told to the AI (ADR-0761), where the shared cases, which bind every
// input by value and select nothing, do not reach: links, servers and the host's own choice. ExBoard.Tests'
// FigureViewTests hold C#'s to them.
import { describe, expect, it } from 'vitest';
import { thinChartData } from '@ex-grid/chart';
import { createSnapshot, decimalFromText, ticksFromText, type Snapshot } from '@ex-grid/data';
import { PivotAnswer, PivotAnswerBuilder, pivotItemKey, PivotRefusals, SnapshotPivotSource, type PivotSource } from '@ex-grid/pivot-engine';
import {
    answerBoardSpec, bindBoard, bindBoardThrough, BoardRange, narrowedPositions, narrowedSnapshot, readBoard, sayBoard, sayFigures, type BoardReading, type BoardSource,
    type BoundBoard, type BoundFigureView, type LinkCondition,
} from '../src/index';
import { declaredChartData } from '../src/snapshot-values';

const trades = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: ['Rates', 'FX', 'Rates', 'Credit'] },
        { name: 'day', kind: 'date', values: ['2026-09-30', '2026-10-01', '2026-12-31T18:00:00', '2027-01-01'].map(ticksFromText) },
        { name: 'pnl', kind: 'decimal', values: ['0.1', '0.2', '300', '-400'].map(decimalFromText) },
        { name: 'budget', kind: 'decimal', values: ['100', '100', '100', '100'].map(decimalFromText) },
        { name: 'lot', kind: 'integer', values: [1n, 2n, 3n, 4n] },
    ],
});
const inputs = '"inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}, {"name": "budget", "type": "decimal"}, {"name": "lot", "type": "integer"}]}}';
const blotter = '{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "0.0"}]}}';
const total = (more = '') => `{"id": "total", "figure": {"data": "trades", "column": "pnl", "format": "#,##0.0"${more}}}`;
const link = '"links": [{"from": "blotter", "to": ["total"], "on": ["desk"]}]';

function board(views: readonly string[], more = ''): BoardReading {
    const ids = views.map(view => /"id": ("\w+")/u.exec(view)?.[1]);
    return readBoard(`{"version": 1, ${inputs}, "views": [${views.join(', ')}], "layout": [{"views": [${ids.join(', ')}]}]${more === '' ? '' : `, ${more}`}}`);
}

function figure(bound: BoundBoard): BoundFigureView {
    const view = bound.view('total');
    if (view.kind !== 'figure') throw new Error('The total is not a figure.');
    return view;
}

const rows = (...shown: number[]) => ({ ranges: shown.map(topRow => ({ topRow, leftColumn: 0, rowCount: 1, columnCount: 1 })) });

describe('a Figure View bound (ADR-0760)', () => {
    it('sums money exactly, and keeps the whole of a range\'s last day', () => {
        const all = figure(bindBoard(board([total()]), { trades }));
        const quarter = figure(bindBoard(board([total(', "where": {"day": {"from": "2026-10-01", "to": "2026-12-31"}}')]), { trades }));

        // 0.1 + 0.2 + 300 - 400, which a double makes -99.70000000000005.
        expect(all.shown).toMatchObject({ text: '-99.7', isNumber: true });
        expect(all.shown?.rowCount).toBe(4);
        expect(quarter.shown?.text).toBe('300.2');
        expect(quarter.shown?.rowCount).toBe(2);
    });

    it('is computed again over the rows a link lets through, its comparison with it, and lets go when the selection is dropped', () => {
        const bound = bindBoard(board([blotter, total(', "tone": "sign", "compare": {"label": "Budget", "column": "budget", "tone": "sign"}')], link), { trades });
        const view = figure(bound);
        const before = view.shown;

        bound.select('blotter', rows(0));
        expect(view.shown).toMatchObject({ text: '300.1', tone: 'positive', compared: [{ label: 'Budget', text: '200.0', difference: '+100.1 (+50.1%)', tone: 'positive' }] });
        expect(sayFigures(bound)).toContain('- total: 300.1, over 2 rows; Budget 200.0, over 2 rows, difference +100.1 (+50.1%).');
        bound.select('blotter', rows(3));
        expect(view.shown).toMatchObject({ text: '-400.0', tone: 'negative', compared: [{ difference: '-500.0 (-500.0%)', tone: 'negative' }] });
        bound.select('blotter', rows());
        expect(view.shown).toEqual(before);
        bound.dispose();
    });

    it('is divided by another figure once each is aggregated, and its comparison is divided as it is', () => {
        const share = figure(bindBoard(readBoard(`{"version": 1, ${inputs}, "views": [{"id": "total", "figure": {"data": "trades", "column": "budget", "format": "0.0%",
            "where": {"desk": ["Rates"]}, "per": {"where": {"desk": null}},
            "compare": [{"label": "FX", "where": {"desk": ["FX"]}}, {"label": "Budget", "column": "budget", "aggregation": "max"}]}}], "layout": [{"views": ["total"]}]}`), { trades }));

        expect(share.shown).toMatchObject({ text: '50.0%', rowCount: 2, compared: [{ text: '25.0%', difference: '+25.0 pt' }, { label: 'Budget', text: '10000.0%', difference: '-9950.0 pt' }] });
    });

    it('draws its history by the month a date lies in, over the rows a link lets through', () => {
        const bound = bindBoard(board([blotter, total(', "where": {"day": {"from": "2026-12-01"}}, "trend": {"by": "day", "every": "month", "where": {"day": null}}')], link), { trades });
        const view = figure(bound);

        expect(view.shown?.trend?.points.map(({ at, text }) => [at, text])).toEqual([['2026-09', '0.1'], ['2026-10', '0.2'], ['2026-12', '300.0'], ['2027-01', '-400.0']]);
        expect(view.shown?.trend?.scale).toBe('2026-09 to 2027-01, least -400.0, greatest 300.0');
        bound.select('blotter', rows(0));
        expect(view.shown?.trend?.points.map(point => point.at)).toEqual(['2026-09', '2026-12']);
        bound.dispose();
    });

    it('draws no line past two thousand positions, and says so rather than a part of it (spine rule 1)', () => {
        const days = createSnapshot({ columns: [
            { name: 'desk', kind: 'text', values: Array.from({ length: 2_001 }, () => 'Rates') },
            { name: 'day', kind: 'date', values: Array.from({ length: 2_001 }, (_, i) => ticksFromText('2020-01-01') + BigInt(i) * 864_000_000_000n) },
            { name: 'pnl', kind: 'decimal', values: Array.from({ length: 2_001 }, () => decimalFromText('1')) },
            { name: 'budget', kind: 'decimal', values: Array.from({ length: 2_001 }, () => decimalFromText('1')) },
            { name: 'lot', kind: 'integer', values: Array.from({ length: 2_001 }, () => 1n) },
        ] });
        const by = (every: string) => figure(bindBoard(board([total(`, "trend": {"by": "day"${every}}`)]), { trades: days })).shown?.trend;

        expect(by('')).toEqual({ points: [], scale: "Column 'day' has more than 2,000 values, too many for a small line: group them with 'every'." });
        expect(by(', "every": "year"')?.points.map(point => point.at)).toEqual(['2020', '2021', '2022', '2023', '2024', '2025']);
    });

    it('is written in the Board\'s locale on the screen and in the invariant culture to the AI (ADR-0761)', () => {
        const bound = bindBoard(board([total(', "where": {"desk": ["Credit"]}')]), { trades }, { locale: 'de-DE' });

        expect(figure(bound).shown?.text).toBe('-400,0');
        expect(sayFigures(bound)).toBe('Figures, as the views show them:\n- total: -400.0, over 1 row.');
    });
});

/** `source`, its reports answered by `aggregate`. */
function asked(source: PivotSource, aggregate: PivotSource['aggregate']): PivotSource {
    return { fields: source.fields, features: source.features, items: source.items.bind(source), details: source.details.bind(source), aggregate };
}

/** `source`, refusing every question by a column's values as one of too many. */
function tooMany(source: PivotSource): PivotSource {
    return asked(source, (query, signal) => query.rows.length === 0 ? source.aggregate(query, signal)
        : Promise.resolve(PivotAnswer.refused(PivotRefusals.tooManyLeaves(query.maxLeaves))));
}

function kept(narrowing: readonly LinkCondition[]): Snapshot {
    return narrowedSnapshot(trades, narrowedPositions(trades, narrowing));
}

/** A server holding the trades, whose pivot source a test may gate or fail. */
class Server {
    readonly narrowings: (readonly LinkCondition[])[] = [];
    through: (source: PivotSource) => PivotSource = source => source;

    readonly ranges: (readonly BoardRange[])[] = [];
    readonly questions: string[][] = [];

    source(pivots = true, within = false): BoardSource {
        const over = (narrowing: readonly LinkCondition[], held: Snapshot): PivotSource => {
            this.narrowings.push(narrowing);
            const source = this.through(new SnapshotPivotSource(held));
            return asked(source, (query, signal) => {
                this.questions.push(query.rows.map(field => field.field));
                return source.aggregate(query, signal);
            });
        };
        return {
            shape: () => Promise.resolve({ columns: trades.columns.map(({ name, kind }) => ({ name, kind })) }),
            fetch: query => {
                const held = kept(query.narrowing);
                return Promise.resolve({ rows: held, start: 0, totalCount: held.rowCount });
            },
            thin: (query, signal) => {
                signal.throwIfAborted();
                const input = board([total()]).inputs[0];
                if (input === undefined) throw new Error('No input.');
                return Promise.resolve(thinChartData(declaredChartData(trades, input, narrowedPositions(trades, query.narrowing)), query.chart, trades.version));
            },
            ...(pivots ? {
                pivot: narrowing => over(narrowing, kept(narrowing)),
            } : {}),
            ...(within ? {
                pivotWithin: (narrowing, ranges) => {
                    this.ranges.push(ranges);
                    const held = kept(narrowing);
                    const lying = Array.from({ length: held.rowCount }, (_, row) => row).filter(row => ranges.every(range => range.keeps(held.column(range.column).valueAt(row))));
                    return over(narrowing, narrowedSnapshot(held, lying));
                },
            } : {}),
        };
    }
}

describe('a Figure View over a source held on a server (ADR-0760, section 10)', () => {
    const compared = ', "where": {"desk": ["Rates", "FX"]}, "compare": {"label": "Budget", "column": "budget"}';

    it('is asked of the source\'s pivot source, its lists handed on as a narrowing, and answered before the Board is handed back', async () => {
        const server = new Server();
        const bound = await bindBoardThrough(board([total(compared)]), {}, { trades: server.source() });

        expect(figure(bound).shown).toMatchObject({ text: '300.3', compared: [{ text: '300.0', difference: '+0.3 (+0.1%)' }] });
        expect(figure(bound).shown?.rowCount).toBe(3);
        expect(server.narrowings.map(narrowing => narrowing.map(condition => [condition.on, condition.values]))).toEqual([
            [[['desk'], [['Rates'], ['FX']]]], [[['desk'], [['Rates'], ['FX']]]],
        ]);
        expect(sayFigures(bound)).toContain('- total: 300.3, over 3 rows; Budget 300.0, over 3 rows, difference +0.3 (+0.1%).');
        bound.dispose();
    });

    it('is asked again as a link narrows it, shows no number of other rows meanwhile, and draws the newest answer alone (spine rule 6)', async () => {
        const server = new Server();
        const bound = await bindBoardThrough(board([blotter, total()], link), {}, { trades: server.source() });
        const view = figure(bound);
        const grid = bound.view('blotter');
        if (grid.kind !== 'grid') throw new Error('The blotter is a grid.');
        await expect.poll(() => grid.source.snapshot().window.length).toBe(4);
        const waiting: (() => void)[] = [];
        server.through = source => asked(source, async (query, signal) => {
            await new Promise<void>(resolve => { waiting.push(resolve); });
            return source.aggregate(query, signal);
        });

        bound.select('blotter', rows(1));
        expect(view.shown).toBeUndefined();
        expect(sayFigures(bound)).toContain('- total: its source has not answered yet.');
        bound.select('blotter', rows(3));
        expect(waiting).toHaveLength(2);
        for (const release of waiting.toReversed()) release();
        await expect.poll(() => view.shown?.text).toBe('-400.0');
        await Promise.resolve();
        expect(view.shown?.text).toBe('-400.0');
        bound.dispose();
    });

    it('says why in its place where the source fails, on the screen and to the AI', async () => {
        const server = new Server();
        server.through = source => asked(source, () => Promise.reject(new Error('the server is down')));
        const bound = await bindBoardThrough(board([total()]), {}, { trades: server.source() });

        expect(figure(bound).failure).toBe('The source did not answer the figure: the server is down');
        expect(sayFigures(bound)).toContain('- total: no figure. The source did not answer the figure: the server is down');
        bound.dispose();
    });

    // What a figure says over a server is what it says over the rows themselves (ADR-0762): each of these is asked both ways,
    // of a source that is asked by the column's values and of one that executes the range.
    it.each([
        ['a range of days', ', "where": {"day": {"from": "2026-10-01", "to": "2026-12-31"}}'],
        ['a range to a time', ', "where": {"day": {"to": "2026-12-31T17:59:59"}}'],
        ['a range of the column itself', ', "where": {"pnl": {"from": 0.1, "to": 0.2}}'],
        ['two ranges and a list', ', "where": {"desk": ["Rates", "Credit"], "day": {"from": "2026-10-01"}, "lot": {"to": 3}}'],
        ['a range no row lies in', ', "where": {"day": {"from": "2030-01-01"}}, "trend": {"by": "day", "every": "day"}'],
        ['an average of a range', ', "aggregation": "average", "where": {"lot": {"from": 2}}'],
        ['a sample\'s deviation of a range', ', "aggregation": "stdDev", "where": {"lot": {"from": 2}}'],
        ['a count of a range no row lies in', ', "aggregation": "count", "where": {"lot": {"from": 9}}'],
        ['a ratio, a comparison and its difference', ', "where": {"day": {"from": "2026-10-01"}}, "per": {"column": "budget"}, "compare": {"label": "Q3", "where": {"day": {"to": "2026-09-30"}}}'],
        ['a line by month', ', "trend": {"by": "day"}'],
        ['a line by quarter over a range', ', "where": {"lot": {"to": 3}}, "trend": {"by": "day", "every": "quarter"}'],
        ['a line of a ratio along a number', ', "per": {"column": "budget"}, "trend": {"by": "lot"}'],
        ['a line along a decimal', ', "trend": {"by": "pnl"}'],
    ])('says over a server what it says over the rows: %s', async (_, more) => {
        const spec = board([total(more)]);
        const held = figure(bindBoard(spec, { trades }));

        for (const within of [false, true]) {
            const bound = await bindBoardThrough(spec, {}, { trades: new Server().source(true, within) });
            expect(figure(bound).failure).toBeUndefined();
            expect(figure(bound).shown).toEqual(held.shown);
            expect(figure(bound).said).toEqual(held.said);
            bound.dispose();
        }
    });

    it('asks a figure, the one it is compared with and its line one question where they read the same leaves (ADR-0762, section 5)', async () => {
        const server = new Server();
        const quarters = ', "where": {"day": {"from": "2026-10-01", "to": "2026-12-31"}}, "compare": {"label": "Q3", "where": {"day": {"from": "2026-07-01", "to": "2026-09-30"}}}, "trend": {"by": "day"}';
        const bound = await bindBoardThrough(board([total(quarters)]), {}, { trades: server.source() });

        expect(figure(bound).shown).toMatchObject({ text: '300.2', rowCount: 2, compared: [{ label: 'Q3', text: '0.1', rowCount: 1 }] });
        expect(server.questions).toEqual([['day']]);
        bound.dispose();
    });

    it('hands a source that executes ranges each range, a day written alone up to the next one\'s midnight, and asks it by no column', async () => {
        const server = new Server();
        const bound = await bindBoardThrough(board([total(', "where": {"desk": ["Rates"], "day": {"from": "2026-10-01", "to": "2026-12-31"}, "lot": {"to": 3}}')]), {}, { trades: server.source(true, true) });

        expect(figure(bound).shown).toMatchObject({ text: '300.0', rowCount: 1 });
        expect(server.ranges).toEqual([[
            new BoardRange('day', { from: ticksFromText('2026-10-01'), before: ticksFromText('2027-01-01') }), new BoardRange('lot', { to: 3n }),
        ]]);
        expect(server.questions).toEqual([[]]);
        expect(server.narrowings.map(narrowing => narrowing.map(condition => condition.on))).toEqual([[['desk']]]);
        bound.dispose();
    });

    it('says which column has too many values to read a range from, and draws the figure a line cannot stand under', async () => {
        const words = 'Column \'day\' has more than 200,000 values in the rows asked for, too many to read a range or a line from: use a column with fewer, such as the day of a time.';
        const [ranged, lined] = [new Server(), new Server()];
        [ranged.through, lined.through] = [tooMany, tooMany];

        const range = await bindBoardThrough(board([total(', "where": {"day": {"from": "2026-10-01"}}')]), {}, { trades: ranged.source() });
        expect(figure(range).failure).toBe(`The source did not answer the figure: ${words}`);
        const line = await bindBoardThrough(board([total(', "trend": {"by": "day"}')]), {}, { trades: lined.source() });
        expect(figure(line).shown).toMatchObject({ text: '-99.7', trend: { points: [], scale: `The source did not answer the line: ${words}` } });
        expect(sayFigures(line)).toContain(`trend along day by day: The source did not answer the line: ${words}`);
        range.dispose();
        line.dispose();
    });

    it('refuses an answer whose Items are not the column\'s values, such as the months of a date', async () => {
        const server = new Server();
        server.through = source => asked(source, async query => {
            const builder = new PivotAnswerBuilder(query, '1');
            builder.addLeaf([pivotItemKey('number', '10')], 1);
            return Promise.resolve(builder.build());
        });
        const bound = await bindBoardThrough(board([total(', "aggregation": "count", "where": {"day": {"from": "2026-10-01"}}')]), {}, { trades: server.source() });

        expect(figure(bound).failure).toBe('The source did not answer the figure: The source answers field \'day\' with number Items, and the Board declares column \'day\' date.');
        bound.dispose();
    });

    it('refuses by path a source that makes no pivot source, and a line along a text, whose order no source answers', async () => {
        await expect(bindBoardThrough(board([total()]), {}, { trades: new Server().source(false) })).rejects.toMatchObject({
            path: 'views[0].figure',
            message: 'Input \'trades\' is held on a server, and its source makes no pivot source (BoardSource.pivot), which a figure is asked of.',
        });
        await expect(bindBoardThrough(board([total(', "trend": {"by": "desk"}')]), {}, { trades: new Server().source() })).rejects.toMatchObject({
            path: 'views[0].figure.trend.by',
            message: 'Input \'trades\' is held on a server, which answers the values of text column \'desk\' in no order of its own: draw the line along a date or a number, or the values as a chart.',
        });
    });

    it('tells the AI that a grid\'s, a pivot\'s and a chart\'s figures are computed on the server and are not told (ADR-0761, section 3)', async () => {
        const pivot = '{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}';
        const chart = '{"id": "line", "chart": {"version": 1, "axis": {"values": "numbers"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "lot", "y": "pnl"}]}}';
        const bound = await bindBoardThrough(board([blotter, pivot, chart]), {}, { trades: new Server().source() });

        const untold = 'computed where its data is held, on a server, so its figures are not told here.';
        expect(sayFigures(bound)).toBe(`Figures, as the views show them:\n- blotter: ${untold}\n- byDesk: ${untold}\n- line: ${untold}`);
        bound.dispose();
    });
});

describe('the figures in draw_board\'s answer (ADR-0761)', () => {
    const call = `{"board": {"version": 1, ${inputs}, "views": [${total()}], "layout": [{"views": ["total"]}]}, "data": {"trades": "h-1"}}`;

    it('are left out for a host that says so, and sayBoard never has them', () => {
        const told = answerBoardSpec(call, () => trades);
        const without = answerBoardSpec(call, () => trades, { figures: false });

        if (!told.accepted || !without.accepted) throw new Error('Refused.');
        expect(told.text).toBe(`${without.text}\n${sayFigures(told.bound)}`);
        expect(without.text).not.toContain('-99.7');
        expect(sayBoard(told.bound)).toBe(without.text);
    });
});
