// A Board Input's Entered Columns (ADR-0806), bound and filled in: what the shared cases of tests/cases/board/entered-*.json
// cannot reach, as ExBoard.Tests' EnteredColumnTests hold the C# BoundBoard to what it has of them.
import { describe, expect, it } from 'vitest';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';
import {
    bindBoard, BoardDiff, boardInput, readBoard, type BoardEntry, type BoardReading, type BoardValue, type BoundBoard, type BoundGridView, type BoundPivotView,
} from '../src/index';

const breaks = `"breaks": {"columns": [{"name": "id", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "amount", "type": "decimal"}],
    "key": ["id"], "entered": [{"name": "decision", "type": "text", "choices": ["Approve", "Reject"]},
        {"name": "agreed", "type": "decimal", "startsAs": "amount"}, {"name": "due", "type": "date"}, {"name": "ok", "type": "boolean"}],
    "computed": [{"name": "change", "formula": "=[@agreed]-[@amount]"}]}`;
const blotter = `{"id": "blotter", "grid": {"data": "breaks", "columns": [{"column": "id"}, {"column": "decision"}, {"column": "agreed", "format": "#,##0.00"},
    {"column": "change", "format": "#,##0.00"}, {"column": "due"}, {"column": "ok"}]}}`;
const report = '{"id": "report", "pivot": {"data": "breaks", "layout": {"version": 1, "rows": [{"field": "decision"}], "values": [{"field": "amount"}]}}}';
const total = '{"id": "total", "figure": {"data": "breaks", "column": "agreed", "format": "#,##0.00"}}';
const plan = '{"id": "plan", "sheet": {"data": ["breaks"], "sheets": [{"name": "Plan", "cells": {"A1": "=SUM(breaks[agreed])"}}]}}';
const board = readBoard(`{"version": 1, "inputs": {${breaks}}, "views": [${[blotter, report, total, plan].join(', ')}],
    "layout": [{"views": ["blotter", "report", "total", "plan"]}], "outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send"}}}`);

function rows(reading: BoardReading, ids: readonly string[] = ['B-1', 'B-2', 'B-3']): Snapshot {
    const input = boardInput(reading, 'breaks');
    if (input === undefined) throw new Error("No input 'breaks'.");
    return input.fromJson(JSON.stringify(ids.map((id, i) => ({ id, desk: i === 0 ? 'Rates' : 'FX', amount: 100 * (i + 1) }))));
}

function bind(data = rows(board), diff?: BoardDiff): BoundBoard {
    return bindBoard(board, { breaks: data }, diff === undefined ? {} : { diff });
}

function grid(bound: BoundBoard): BoundGridView {
    const view = bound.view('blotter');
    if (view.kind !== 'grid') throw new Error('The blotter is no grid.');
    return view;
}

function pivot(bound: BoundBoard): BoundPivotView {
    const view = bound.view('report');
    if (view.kind !== 'pivot') throw new Error('The report is no pivot.');
    return view;
}

function shown(bound: BoundBoard, column: string): BoardValue[] {
    const { snapshot } = grid(bound);
    if (snapshot === undefined) throw new Error('The blotter holds no Snapshot.');
    const held = snapshot.column(column);
    return Array.from({ length: snapshot.rowCount }, (_, row) => held.valueAt(row));
}

function figure(bound: BoundBoard): string | undefined {
    const view = bound.view('total');
    if (view.kind !== 'figure') throw new Error('The total is no figure.');
    return view.shown?.text;
}

function wrote(row: number, column: string, value: BoardEntry['value']): BoardEntry {
    return { row, column, value };
}

const amount = decimalFromText;

function typed(column: string, text: string): unknown {
    return grid(bind()).readTyped(column, text, undefined);
}

describe('what the user fills in', () => {
    it('ADR-0806: starts as the data says, and every view follows an entry at once', () => {
        const bound = bind();
        expect(shown(bound, 'agreed')).toEqual([amount('100'), amount('200'), amount('300')]);
        expect(figure(bound)).toBe('600.00');

        expect(bound.enter('breaks', [wrote(1, 'agreed', amount('150.5'))])).toBeUndefined();

        expect(shown(bound, 'agreed')).toEqual([amount('100'), amount('150.5'), amount('300')]);
        expect(shown(bound, 'change')[1]).toEqual(amount('-49.5'));
        expect(figure(bound)).toBe('550.50');
        expect(bound.isEntered('breaks', 1, 'agreed')).toBe(true);
        expect(bound.isEntered('breaks', 0, 'agreed')).toBe(false);
    });

    it("ADR-0806: clearing brings the data's value back, and leaves no row filled in", () => {
        const bound = bind();
        bound.enter('breaks', [wrote(1, 'agreed', amount('1')), wrote(1, 'decision', 'Reject')]);
        expect(bound.enteredRows('breaks')).toEqual([1]);

        bound.enter('breaks', [wrote(1, 'agreed', undefined), wrote(1, 'decision', undefined)]);

        expect(shown(bound, 'agreed')[1]).toEqual(amount('200'));
        expect(shown(bound, 'decision')[1]).toBeNull();
        expect(bound.enteredRows('breaks')).toEqual([]);
        expect(bound.diff.inputs.size).toBe(0);
    });

    it('ADR-0806: a pivot that places nothing of what was typed keeps its report, and one that does is drawn again', () => {
        const bound = bind();
        const { source } = pivot(bound);

        bound.enter('breaks', [wrote(0, 'agreed', amount('1'))]);
        expect(pivot(bound).source).toBe(source);

        bound.enter('breaks', [wrote(0, 'decision', 'Approve')]);
        expect(pivot(bound).source).not.toBe(source);
    });

    it.each([['what is selected in it', false], ['what was opened, with what is selected under it', true]])('ADR-0806: a chart that draws what was typed keeps %s, and goes on narrowing by it (ADR-0936, ADR-0937)', (_, opens) => {
        const bars = '{"id": "bars", "chart": {"version": 1, "axis": {"values": "labels", "drill": ["id"]}, "series": [{"id": "agreed", "name": "Agreed", "kind": "amount", "data": "breaks", "x": "desk", "y": "agreed"}]}}';
        const limits = '"limits": {"columns": [{"name": "desk", "type": "text"}]}';
        const other = '{"id": "other", "grid": {"data": "limits", "columns": [{"column": "desk"}]}}';
        const reading = readBoard(`{"version": 1, "inputs": {${breaks}, ${limits}}, "views": [${blotter}, ${bars}, ${other}],
            "layout": [{"views": ["blotter", "bars", "other"]}], "links": [{"from": "bars", "to": ["other"], "on": ["desk"]}]}`);
        const desks = boardInput(reading, 'limits')?.fromJson('[{"desk": "Rates"}, {"desk": "FX"}, {"desk": "Credit"}]');
        if (desks === undefined) throw new Error("No input 'limits'.");
        const bound = bindBoard(reading, { breaks: rows(reading), limits: desks });
        const chart = bound.view('bars');
        const left = bound.view('other');
        if (chart.kind !== 'chart' || left.kind !== 'grid') throw new Error('The views are not a chart and a grid.');
        if (opens) bound.openChart('bars', ['FX']);
        const selected = [{ seriesId: 'agreed', position: 1 }];
        bound.selectPoints('bars', selected);
        expect(left.source.snapshot().window).toHaveLength(1);

        // Row 2 is B-3 of FX: the second bar, by desk as under FX.
        expect(bound.enter('breaks', [wrote(2, 'agreed', amount('150.5'))])).toBeUndefined();

        expect(chart.opened).toEqual(opens ? ['FX'] : []);
        expect(chart.selected).toEqual(selected);
        expect(chart.reading.definition.series[0]?.points.map(p => Number(p.y))).toEqual(opens ? [200, 150.5] : [100, 350.5]);
        expect(left.source.snapshot().window).toHaveLength(1);
    });

    it('ADR-0806: entries that name a choice there is not write none of them', () => {
        const bound = bind();
        expect(bound.enter('breaks', [wrote(0, 'agreed', amount('1')), wrote(0, 'decision', 'Maybe')]))
            .toBe("'Maybe' is not a choice of 'decision': write one of Approve and Reject.");
        expect(bound.enteredRows('breaks')).toEqual([]);
        expect(figure(bound)).toBe('600.00');
    });

    it("ADR-0806: what the data does not have is refused by a RangeError, a column of the data's own among it", () => {
        const bound = bind();
        expect(() => bound.enter('trades', [])).toThrow(RangeError);
        expect(() => bound.enter('breaks', [wrote(0, 'amount', amount('1'))])).toThrow(RangeError);
        expect(() => bound.enter('breaks', [wrote(9, 'agreed', amount('1'))])).toThrow(RangeError);
    });

    it("ADR-0806: what was typed is kept by the row's key, wherever other data puts it, and dropped with a row that is gone", () => {
        const bound = bind();
        bound.enter('breaks', [wrote(0, 'decision', 'Approve'), wrote(2, 'decision', 'Reject')]);

        const again = bind(rows(board, ['B-9', 'b-3', 'B-2']), BoardDiff.read(bound.diff.toJson()));

        expect(shown(again, 'decision')).toEqual([null, 'Reject', null]);
        expect(again.dropped).toEqual(['inputs.breaks: 1 row the user filled in is no longer in the data.']);
    });
});

describe('an output of what the user filled in', () => {
    it("ADR-0806: hands on every row filled in, in the data's order, and gives a workflow its own rows with the columns after them", () => {
        const data = rows(board), bound = bind(data);
        expect(bound.canConfirm('decisions')).toBe(false);
        expect(bound.confirm('decisions')).toBeUndefined();
        bound.enter('breaks', [wrote(2, 'decision', 'Reject'), wrote(0, 'agreed', amount('90'))]);

        expect(bound.canConfirm('decisions')).toBe(true);
        const output = bound.confirm('decisions');
        if (output === undefined) throw new Error('Nothing was handed on.');
        expect(output.toJson()).toBe('{"output":"decisions","input":"breaks","version":0,"on":["id","decision","agreed","due","ok"],'
            + '"entered":["decision","agreed","due","ok"],"values":[["B-1",null,90,null,null],["B-3","Reject",300,null,null]]}');

        const taken = output.take(data);
        expect(taken.columns.map(column => column.name)).toEqual(['id', 'desk', 'amount', 'decision', 'agreed', 'due', 'ok']);
        expect([0, 1].map(row => taken.column('desk').valueAt(row))).toEqual(['Rates', 'FX']);
        expect([0, 1].map(row => taken.column('decision').valueAt(row))).toEqual([null, 'Reject']);
    });
});

describe('what is typed', () => {
    it('ADR-0806: is read by the kind of its column, exactly', () => {
        expect(typed('agreed', '1,234.50')).toEqual({ refusal: undefined, value: amount('1234.5') });
        expect(typed('agreed', '12.5%')).toEqual({ refusal: undefined, value: amount('0.125') });
        expect(typed('decision', ' approve ')).toEqual({ refusal: undefined, value: 'Approve' });
        expect(typed('ok', 'yes')).toEqual({ refusal: undefined, value: true });
        expect(typed('ok', '')).toEqual({ refusal: undefined, value: undefined });
    });

    it.each([
        ['decision', 'maybe', "'maybe' is not a choice of 'decision': write one of Approve and Reject."],
        ['agreed', '1234567890123456', "'1234567890123456' has more digits than a grid shows, 15."],
        ['ok', 'perhaps', "'perhaps' is neither TRUE nor FALSE."],
    ])('ADR-0806: is refused with why where it is none, %s: %s', (column, text, why) => {
        expect(typed(column, text)).toEqual({ refusal: why });
    });

    it('ADR-0806: the choices that go on from what is typed are offered', () => {
        expect(grid(bind()).choicesFor('decision', 're')).toEqual(['Reject']);
    });
});

it('ADR-0806: a source that already holds a column the user fills in is refused', () => {
    const data = createSnapshot({ columns: [{ name: 'id', kind: 'text', values: ['B-1'] }, { name: 'desk', kind: 'text', values: ['FX'] },
        { name: 'amount', kind: 'decimal', values: [{ mantissa: 1n, scale: 0 }] }, { name: 'decision', kind: 'text', values: ['Approve'] }] });
    expect(() => bind(data)).toThrow("The user fills in column 'decision' of input 'breaks', which its source already holds; give it a name of its own.");
});
