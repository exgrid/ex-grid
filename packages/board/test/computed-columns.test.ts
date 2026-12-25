// A Board whose inputs compute columns (ADR-0802), bound: what the shared cases of tests/cases/board/computed-*.json
// cannot reach, as ExBoard.Tests' ComputedColumnTests hold the C# BoundBoard to them.
import { describe, expect, it } from 'vitest';
import { FormatCode, gridNumberOf, significantDigits } from '@ex-grid/core';
import { thinChartData } from '@ex-grid/chart';
import { createSnapshot, decimalFromText, decimalText, type DataShape, type Snapshot } from '@ex-grid/data';
import { numberItemKey, SnapshotPivotSource } from '@ex-grid/pivot-engine';
import {
    bindBoard, bindBoardThrough, boardInput, narrowedPositions, narrowedSnapshot, readBoard, sayFigures, type BoardReading, type BoardSource, type BoundBoard,
    type SelectedRows,
} from '../src/index';
import { shownExactly } from '../src/shaped-grid';
import { computedChartValue, declaredChartData } from '../src/snapshot-values';

const trades = `"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"},
    {"name": "budget", "type": "decimal"}, {"name": "notional", "type": "decimal"}],
  "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}, {"name": "margin", "formula": "=[@pnl]/[@notional]"}]}`;
const blotter = `{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "variance", "format": "#,##0.00", "tone": "sign"},
    {"column": "margin", "format": "0.0%"}]}}`;
const other = '{"id": "other", "grid": {"data": "trades", "columns": [{"column": "variance", "format": "#,##0"}]}}';
const pivot = `{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "variance", "aggregation": "sum"}]}}}`;
const chart = '{"id": "days", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "variance", "name": "Variance", "kind": "level", "data": "trades", "x": "day", "y": "variance"}]}}';
const figure = '{"id": "total", "figure": {"data": "trades", "column": "variance", "aggregation": "sum", "format": "#,##0.00"}}';
const sheet = '{"id": "plan", "sheet": {"data": ["trades"], "sheets": [{"name": "Plan", "cells": {"A1": "=SUM(trades[variance])"}}]}}';

function board(views: readonly string[], more = '', inputs = trades): BoardReading {
    const ids = views.map(view => /^\{"id": ("[A-Za-z]+")/u.exec(view)?.[1]);
    return readBoard(`{"version": 1, "inputs": {${inputs}}, "views": [${views.join(', ')}], "layout": [{"views": [${ids.join(', ')}]}]${more}}`);
}

/** A Board of one chart whose points are `y`: a rate declared, or the same one computed again. */
function chartOf(y: 'rate' | 'again'): BoardReading {
    return board([`{"id": "c", "chart": {"version": 1, "axis": {"values": "numbers"}, "series": [
        {"id": "s", "name": "S", "kind": "observation", "data": "trades", "x": "n", "y": "${y}"}]}}`], '',
    '"trades": {"columns": [{"name": "n", "type": "integer"}, {"name": "rate", "type": "decimal"}], "computed": [{"name": "again", "formula": "=[@rate]*1"}]}');
}

function rows(reading: BoardReading): Snapshot {
    const input = boardInput(reading, 'trades');
    if (input === undefined) throw new Error("No input 'trades'.");
    return input.fromJson(`[{"desk": "Rates", "day": "2026-10-01", "pnl": 120, "budget": 100, "notional": 1000},
        {"desk": "FX", "day": "2026-10-02", "pnl": 50, "budget": 70, "notional": 3000},
        {"desk": "Rates", "day": "2026-10-03", "pnl": 90, "budget": null, "notional": 0},
        {"desk": "Credit", "day": "2026-10-04", "pnl": 30, "budget": 50, "notional": 90}]`);
}

function selected(...rowsShown: number[]): SelectedRows {
    return { ranges: rowsShown.map(topRow => ({ topRow, leftColumn: 0, rowCount: 1, columnCount: 1 })) };
}

function shown(bound: BoundBoard, id: string): number[] {
    const view = bound.view(id);
    if (view.kind !== 'grid') throw new Error(`'${id}' is not a grid.`);
    return view.source.snapshot().window.flatMap(row => (row.kind === 'detail' ? [row.at] : []));
}

function points(bound: BoundBoard, id = 'days'): number[] {
    const view = bound.view(id);
    if (view.kind !== 'chart') throw new Error(`'${id}' is not a chart.`);
    return view.reading.definition.series.flatMap(series => series.points.filter(point => point.y !== null).map(point => Number(point.y)));
}

function figureText(bound: BoundBoard, id = 'total'): string | undefined {
    const view = bound.view(id);
    if (view.kind !== 'figure') throw new Error(`'${id}' is not a figure.`);
    return view.shown?.text;
}

/** What the sheet's one Formula comes to, as the key figures tell it. */
function sheetSaid(bound: BoundBoard): string | undefined {
    return sayFigures(bound).split('\n').find(line => line.startsWith('- plan'));
}

/** The trades held on a server: its columns are the declared ones, and `answers` counts what it was asked. */
function served(held: Snapshot): { readonly source: BoardSource; readonly asked: () => number } {
    let asked = 0;
    const shape: DataShape = { columns: held.columns.map(({ name, kind }) => ({ name, kind })) };
    return {
        asked: () => asked,
        source: {
            shape: () => { asked++; return Promise.resolve(shape); },
            fetch: () => { asked++; return Promise.resolve({ rows: held, start: 0, totalCount: held.rowCount }); },
            pivot: narrowing => new SnapshotPivotSource(narrowedSnapshot(held, narrowedPositions(held, narrowing))),
            thin: query => {
                const input = boardInput(board([other]), 'trades');
                if (input === undefined) throw new Error('No input.');
                return Promise.resolve(thinChartData(declaredChartData(input.withComputed(held).snapshot, input, undefined), query.chart, held.version));
            },
        },
    };
}

describe('a Board whose inputs compute columns (ADR-0802)', () => {
    it("ADR-0802: the host's Snapshot stays the host's, and the views read one with the computed columns after its own", () => {
        const reading = board([blotter, pivot]);
        const data = rows(reading);
        const bound = bindBoard(reading, { trades: data });

        expect(bound.data.get('trades')).toBe(data);
        expect(data.columns.map(column => column.name)).toEqual(['desk', 'day', 'pnl', 'budget', 'notional']);
        const grid = bound.view('blotter');
        const report = bound.view('byDesk');
        if (grid.kind !== 'grid' || report.kind !== 'pivot') throw new Error('Other views.');
        expect(grid.snapshot?.columns.map(column => column.name)).toEqual(['desk', 'day', 'pnl', 'budget', 'notional', 'variance', 'margin']);
        // Computed once: every view reads the same columns.
        expect(report.snapshot).toBe(grid.snapshot);
        // The same Board binds the same data again, as a host that hands its own back does.
        expect(shown(bindBoard(reading, { trades: data }), 'blotter')).toEqual([0, 1, 2, 3]);
    });

    it('ADR-0802: an input that computes nothing is read as the host bound it, not from a copy', () => {
        const reading = board([other], '', '"trades": {"columns": [{"name": "variance", "type": "decimal"}]}');
        const data = createSnapshot({ columns: [{ name: 'variance', kind: 'decimal', values: [decimalFromText('1')] }] });
        const view = bindBoard(reading, { trades: data }).view('other');
        expect(view.kind === 'grid' && view.snapshot).toBe(data);
    });

    it("ADR-0802: an output's rows are the host's, at version 0 as well, which only that very Snapshot answers", () => {
        const reading = board([blotter], ', "outputs": {"picked": {"from": "blotter", "on": ["desk", "pnl"], "confirm": "Use"}}');
        const data = rows(reading);
        const bound = bindBoard(reading, { trades: data });
        bound.select('blotter', selected(1, 3));

        const taken = bound.confirm('picked')?.take(data);

        expect(taken?.rowCount).toBe(2);
        expect(taken?.columns.map(column => column.name)).toEqual(['desk', 'day', 'pnl', 'budget', 'notional']);
    });

    it('ADR-0802: a link on a computed column narrows every kind of view, and a drop restores them', () => {
        const reading = board([blotter, other, pivot, chart, figure, sheet], ', "links": [{"from": "blotter", "to": ["other", "byDesk", "days", "total", "plan"], "on": ["variance"]}]');
        const bound = bindBoard(reading, { trades: rows(reading) });
        const read = () => {
            const report = bound.view('byDesk');
            if (report.kind !== 'pivot' || !(report.source instanceof SnapshotPivotSource)) throw new Error('Another view.');
            return { other: shown(bound, 'other'), pivot: report.source.snapshot.rowCount, chart: points(bound), figure: figureText(bound), sheet: sheetSaid(bound) };
        };
        const whole = { other: [0, 1, 2, 3], pivot: 4, chart: [20, -20, -20], figure: '-20.00', sheet: '- plan: A1 -20.' };
        expect(read()).toEqual(whole);

        // FX's variance is Credit's too.
        bound.select('blotter', selected(1));
        expect(read()).toEqual({ other: [1, 3], pivot: 2, chart: [-20, -20], figure: '-40.00', sheet: '- plan: A1 -40.' });

        // A Blank is a value a link compares, as any column's is.
        bound.select('blotter', selected(2));
        expect(read()).toEqual({ other: [2], pivot: 1, chart: [], figure: 'No value', sheet: '- plan: A1 0.' });

        bound.select('blotter', { ranges: [] });
        expect(read()).toEqual(whole);
    });

    it("ADR-0802: a pivot's cells stand for the rows whose computed values are theirs", () => {
        const byVariance = pivot.replace('"rows": [{"field": "desk"}]', '"rows": [{"field": "variance"}]').replace('"variance", "aggregation": "sum"', '"pnl", "aggregation": "sum"');
        const reading = board([byVariance, other], ', "links": [{"from": "byDesk", "to": ["other"], "on": ["variance"]}]');
        const bound = bindBoard(reading, { trades: rows(reading) });

        bound.selectCells('byDesk', [{ row: [{ field: 'variance', item: numberItemKey(-20) }], column: [] }]);

        expect(shown(bound, 'other')).toEqual([1, 3]);
    });

    it('ADR-0802: an input held on a server computes none, and is refused by its name before any source is asked', async () => {
        const reading = board([other]);
        const server = served(rows(reading));
        await expect(bindBoardThrough(reading, {}, { trades: server.source })).rejects.toMatchObject({
            name: 'BoardRefusedError', path: 'trades',
            message: "Input 'trades' is held on a server, which computes no column for a Board; have the source answer 'variance' and 'margin', and declare them in columns.",
        });
        expect(server.asked()).toBe(0);

        const alone = board([other], '', trades.replace(/, \{"name": "margin", "formula": "[^"]*"\}/u, ''));
        await expect(bindBoardThrough(alone, {}, { trades: server.source })).rejects.toMatchObject({
            path: 'trades', message: "Input 'trades' is held on a server, which computes no column for a Board; have the source answer 'variance', and declare it in columns.",
        });
    });

    it('ADR-0802: a chart and a figure over a server input and a computed one read both', async () => {
        const plain = '"served": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}';
        const both = chart.replace('"series": [', '"series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "served", "x": "day", "y": "pnl"}, ');
        const compared = '{"id": "total", "figure": {"data": "served", "column": "pnl", "format": "#,##0.00", "compare": {"label": "Variance", "data": "trades", "column": "variance"}}}';
        const reading = board([other, both, compared], ', "links": [{"from": "other", "to": ["days"], "on": ["day"]}]', `${trades}, ${plain}`);
        const data = rows(reading);
        const bound = await bindBoardThrough(reading, { trades: data }, { served: served(data).source });

        expect(points(bound)).toEqual([120, 50, 90, 30, 20, -20, -20]);
        const total = bound.view('total');
        expect(total.kind === 'figure' && total.shown?.compared.map(one => one.text)).toEqual(['-20.00']);
        expect(bound.data.get('trades')).toBe(data);
        bound.dispose();
    });

    it('ADR-0802: a source that already holds a computed column is refused, with the way to show it', () => {
        const reading = board([other]);
        const computed = boardInput(reading, 'trades')?.withComputed(rows(reading)).snapshot;
        if (computed === undefined) throw new Error('No Snapshot.');
        expect(() => bindBoard(reading, { trades: computed })).toThrow(expect.objectContaining({
            path: 'trades', message: "Input 'trades' computes column 'variance', which its source already holds; declare it in columns to show the source's.",
        }));
    });

    it('ADR-0802: a grid shows a quotient of twenty-eight digits, and refuses a computed value its format would show as another', () => {
        const reading = board([blotter]);
        const grid = bindBoard(reading, { trades: rows(reading) }).view('blotter');
        if (grid.kind !== 'grid') throw new Error('Another view.');
        const margin = grid.columns.find(column => column.name === 'margin');
        const written = grid.source.snapshot().window.map(row => {
            const value = margin?.value(row);
            return value === null || value === undefined ? value : margin?.format?.(value);
        });
        expect(written).toEqual(['12.0%', '1.7%', null, '33.3%']);

        const amounts = (format: string) => board([`{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "amount", "format": "${format}"}]}}`], '',
            '"trades": {"columns": [{"name": "qty", "type": "decimal"}, {"name": "price", "type": "decimal"}], "computed": [{"name": "amount", "formula": "=[@qty]*[@price]"}]}');
        const wide = createSnapshot({ columns: [
            { name: 'qty', kind: 'decimal', values: ['1', '12345678901234.5'].map(decimalFromText) }, { name: 'price', kind: 'decimal', values: ['2', '10.01'].map(decimalFromText) },
        ] });
        // 123580245801357.345: a grid's number holds 123580245801357.
        expect(() => bindBoard(amounts('#,##0.00'), { trades: wide })).toThrow(expect.objectContaining({
            path: 'amount', message: "Column 'amount' holds a value of 18 significant digits, and a grid shows a number to 15; it would be shown rounded.",
        }));
        const whole = bindBoard(amounts('#,##0'), { trades: wide }).view('blotter');
        const column = whole.kind === 'grid' ? whole.columns[0] : undefined;
        expect(column?.format?.(gridNumberOf(decimalFromText('123580245801357.345')))).toBe('123,580,245,801,357');
    });

    it('ADR-0802: what arithmetic says of the text of a value of more than fifteen digits, writing it both ways says too', () => {
        const beside = ['0', '1', '49', '50', '12345', '99999', '1234567890'].flatMap(whole => ['5', '05', '005', '0005', '25', '45', '995'].flatMap(half => [
            `${whole}.${half}${'0'.repeat(14 - half.length)}1`, `${whole}.${half.slice(0, -1)}4${'9'.repeat(16 - half.length)}`, `${whole}.${half}${'3'.repeat(10)}7`,
            // What a third and a seventh leave, as a quotient does.
            `${whole}.${half}${'3'.repeat(14)}`, `${whole}.${half}142857142857`,
        ]));
        const values = beside.flatMap(text => [decimalFromText(text), decimalFromText(`-${text}`)]).filter(value => significantDigits(value) > 15);
        const parted: string[] = [];
        for (const code of ['0', '#,##0', '0.0', '0.00', '#,##0.000;(#,##0.000)', '0%', '0.0%', '0.00%', '#,##0,', '#,##0.0,,"m"', '0.00E+00', '0.0000000000']) {
            const reading = FormatCode.tryParse(code);
            if ('reason' in reading) throw new Error(`${code} ${reading.reason}`);
            const { format } = reading;
            const isShown = shownExactly(format);
            for (const value of values) {
                const same = format.format(value, 'invariant') === format.format(gridNumberOf(value), 'invariant');
                expect(`${code} ${decimalText(value)} ${isShown(value)}`).toBe(`${code} ${decimalText(value)} ${same}`);
                if (!same) parted.push(code);
            }
        }
        // The values are beside the halves the codes round at, so that there is something to tell.
        expect(new Set(parted).size).toBeGreaterThan(5);
    });

    it('ADR-0802: a quotient just under a half is not shown as the half a grid\'s number rounds it to', () => {
        const reading = board(['{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "q", "format": "0"}]}}'], '',
            '"trades": {"columns": [{"name": "a", "type": "decimal"}, {"name": "b", "type": "decimal"}], "computed": [{"name": "q", "formula": "=[@a]/[@b]"}]}');
        // 0.49999999999999999995 is 0 to no places, and 0.5, which a double holds it as, is 1.
        const near = createSnapshot({ columns: [
            { name: 'a', kind: 'decimal', values: [decimalFromText('9999999999999999999')] }, { name: 'b', kind: 'decimal', values: [decimalFromText('20000000000000000000')] },
        ] });
        const reads = FormatCode.tryParse('0');
        if ('reason' in reads) throw new Error(reads.reason);
        expect(reads.format.format(decimalFromText('0.49999999999999999995'), 'invariant')).toBe('0');
        expect(() => bindBoard(reading, { trades: near })).toThrow(expect.objectContaining({ path: 'q' }));
    });

    it('ADR-0802: a chart holds a computed decimal to fifteen significant digits, half to even, and never rounded before its point', () => {
        const held = [
            ['0.3333333333333333333333333333', '0.333333333333333'],
            ['-0.6666666666666666666666666667', '-0.666666666666667'],
            ['0.0000346175844594594594594595', '0.0000346175844594595'],
            ['184243850.8337375', '184243850.833738'],
            ['184243850.833737', '184243850.833737'],
            ['1.000000000000005', '1'],
            ['1.000000000000015', '1.00000000000002'],
            ['-1.000000000000025', '-1.00000000000002'],
            ['0.9999999999999999', '1'],
            ['12345678901234567.89', '12345678901234568'],
            ['123456789012345678901234', '123456789012345678901234'],
            ['1500000000000000000', '1500000000000000000'],
        ] as const;
        for (const [exact, written] of held) expect(decimalText(computedChartValue(decimalFromText(exact)))).toBe(written);
    });

    it('ADR-0802: a declared column is still drawn with every digit it holds, or not at all', () => {
        const one = createSnapshot({ columns: [
            { name: 'n', kind: 'integer', values: [1n] }, { name: 'rate', kind: 'decimal', values: [decimalFromText('0.1234567890123456789')] },
        ] });
        expect(() => bindBoard(chartOf('rate'), { trades: one })).toThrow('holds 0.1234567890123456789, which a chart value cannot hold digit for digit');
        const view = bindBoard(chartOf('again'), { trades: one }).view('c');
        if (view.kind !== 'chart') throw new Error('Another view.');
        expect(view.reading.definition.series[0]?.points.map(point => point.y)).toEqual([0.123456789012346]);
    });
});
