import { answerBoardSpec, boardInput, describeSnapshot, readBoard, type BoardDiff, type BoardReading, type BoardSpecAnswer } from '@ex-grid/board';
import type { Snapshot } from '@ex-grid/data';
import { deskBoardData, deskBoardJson } from './DeskBoard';

/** A draw_board call as a model makes it: the Board, and the Data Handle a capability returned for its input this conversation. */
export const toolCall = `{"board": ${deskBoardJson}, "data": {"trades": "h-7f3a"}}`;

// The table behind the handle; what the model is told of it is its description, never its rows.
const declared = boardInput(readBoard(deskBoardJson), 'trades');
if (declared === undefined) throw new Error('The desk board declares no input \'trades\'.');
const trades: Snapshot = declared.fromJson(deskBoardData);

/** What describe_data told the model of the table: its rows counted, and each column's type and range. */
export const told = describeSnapshot(trades);

/**
 * A call whose input is a small table the model worked out itself, written by value: each row an array of its values in
 * the order the input declares its columns.
 */
export const byValueCall = `{"board": {"version": 1, "title": "Daily P&L",
  "inputs": {"daily": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "table", "title": "By day", "grid": {"data": "daily",
      "columns": [{"column": "day", "header": "Day"}, {"column": "pnl", "header": "P&L", "format": "#,##0;(#,##0)", "tone": "sign"}]}},
    {"id": "line", "title": "P&L by day", "chart": {"version": 1, "axis": {"values": "dates"},
      "series": [{"id": "pnl", "name": "P&L", "kind": "observation", "data": "daily", "x": "day", "y": "pnl"}]}}],
  "layout": [{"views": ["table"], "height": 200}, {"views": ["line"], "height": 280}]},
 "data": {"daily": [["2026-10-14", "120500"], ["2026-10-15", "-42000"], ["2026-10-16", "88250"],
                    ["2026-10-19", null], ["2026-10-20", "61000"]]}}`;

/** What the tool answers the model, with the Board bound to draw when it is accepted. A call that sends the Board again
 * is handed `diff`, what the user changed on the Board `drawn`: it is kept where the call sets nothing anew, and the
 * answer says what was kept and dropped (ADR-0722). */
export function answer(call: string, again: { readonly diff: BoardDiff; readonly drawn: BoardReading } | undefined = undefined): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-7f3a' ? trades : undefined, again);
}

/** The model's next call, the same Board sent again whole with its views titled anew (ADR-0722). */
export const nextCall = byValueCall
    .replace('"title": "By day"', '"title": "By day, in USD"')
    .replace('"title": "P&L by day"', '"title": "P&L by day, in USD"');
