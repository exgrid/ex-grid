// Runs the shared cases of read_sheet (tests/cases/board/, kind boardSheetReading; ADR-0805), which xUnit runs against
// ExBoard's BoardSpec.ReadSheet as well: the cells of a sheet told with what they come from, and what draw_board says is
// worth checking in the same sheet, in the same words on both sides. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { answerBoardSpec, answerReadSheet, bindBoard, BoardDiff, boardInput, readBoard } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/board');

interface ReadingCase {
    readonly name: string;
    readonly board: string;
    readonly diff?: string;
    readonly call: string;
    readonly said: string;
    readonly accepted: boolean;
    readonly text: string;
}

it('ADR-0805: an input\'s column a selection on the Board narrows is told by the rows it lets through', () => {
    const board = readBoard(`{"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
      "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}]}},
                {"id": "plan", "sheet": {"data": ["trades"], "sheets": [{"name": "Plan", "cells": {"A1": "=SUM(trades[pnl])"}}]}}],
      "layout": [{"views": ["blotter", "plan"]}], "links": [{"from": "blotter", "to": ["plan"], "on": ["desk"]}]}`);
    const bound = bindBoard(board, { trades: defined(boardInput(board, 'trades')).fromJson('[{"desk": "Rates", "pnl": 100}, {"desk": "FX", "pnl": 20}, {"desk": "Rates", "pnl": 3}]') });
    const read = () => answerReadSheet('{"cells": "plan!A1"}', bound).text;
    expect(read()).toBe('plan!A1 and what it comes from:\n- A1 =SUM(trades[pnl]) is 123\n- trades[pnl] is 3 rows');

    bound.select('blotter', { ranges: [{ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }] });

    expect(read()).toBe('plan!A1 and what it comes from:\n- A1 =SUM(trades[pnl]) is 103\n- trades[pnl] is 2 rows, those a selection on the Board lets through');
});

function defined<T>(value: T | undefined): T {
    if (value === undefined) throw new Error('It is missing.');
    return value;
}

const files = fs.readdirSync(root).filter(file => file.endsWith('.json')).toSorted();
for (const file of files) {
    const document = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { kind?: string; cases: readonly ReadingCase[] };
    if (document.kind !== 'boardSheetReading') continue;
    describe(`${file} (boardSheetReading)`, () => {
        for (const entry of document.cases) {
            it(entry.name, () => {
                const drawn = answerBoardSpec(entry.board, () => undefined, entry.diff === undefined ? {} : { diff: BoardDiff.read(entry.diff) });
                expect(drawn.text).toBe(entry.said);
                if (!drawn.accepted) throw new Error(drawn.text);
                expect(answerReadSheet(entry.call, drawn.bound)).toEqual({ accepted: entry.accepted, text: entry.text });
            });
        }
    });
}
