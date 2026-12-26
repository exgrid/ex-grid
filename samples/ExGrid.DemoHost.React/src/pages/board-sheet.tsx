import { useState, type ReactElement } from 'react';
import { answerBoardSpec, BoardDiff, bindBoard, boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

const written = `{"version": 1, "title": "Budget",
 "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
 "views": [
   {"id": "byDesk", "title": "Trades", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "month"}, {"column": "pnl", "format": "#,##0.00", "tone": "sign"}]}},
   {"id": "plan", "title": "P&L against budget", "sheet": {"data": ["trades"], "sheets": [
     {"name": "Plan",
      "cells": {
        "A1": [["Desk", "P&L", "Budget", "Variance", "Reached"], ["Rates", null, 1200000], ["FX", null, 300000], ["Credit", null, 450000], ["Total"]],
        "B2:B4": "=SUMIFS(trades[pnl],trades[desk],$A2)",
        "B5:C5": "=SUM(B2:B4)",
        "D2:D5": "=B2-C2", "E2:E5": "=B2/C2",
        "A7": "Growth, year on year", "B7": 0.05, "A8": "Next year", "B8": "=B5*(1+B7)"},
      "formats": [
        {"range": "A1:E1", "bold": true, "fill": "#EEF2F7", "borders": {"bottom": "thin"}}, {"range": "B1:E1", "align": "right"},
        {"range": "B2:D8", "number": "#,##0;[Red]-#,##0"}, {"range": "E2:E5", "number": "0.0%"}, {"range": "B7", "number": "0.0%", "fill": "#FFF9DB"},
        {"range": "A5:E5", "bold": true, "borders": {"top": "thin"}}],
      "frozen": {"rows": 1}}]}}],
 "layout": [{"views": ["byDesk", "plan"], "widths": [5, 7], "height": 340}],
 "links": [{"from": "byDesk", "to": ["plan"], "on": ["month"]}]}`;
const board = readBoard(written);
// The Board the AI sends next: another budget for FX, and a row more, over whatever the user has typed since (ADR-0804).
const next = readBoard(written.replace('["FX", null, 300000]', '["FX", null, 350000]')
    .replace('"B8": "=B5*(1+B7)"', '"B8": "=B5*(1+B7)", "A9": "Next year, a month", "B9": "=B8/12"')
    .replace('"range": "B2:D8"', '"range": "B2:D9"'));
const trades = boardInput(board, 'trades');
if (trades === undefined) throw new Error('The Board declares no input \'trades\'.');
const data = Object.freeze({
    trades: trades.fromJson(`[{"desk": "Rates", "month": "Jul", "pnl": 512340.25}, {"desk": "FX", "month": "Jul", "pnl": -84120.5}, {"desk": "Credit", "month": "Jul", "pnl": 121900},
        {"desk": "Rates", "month": "Aug", "pnl": 738000.75}, {"desk": "FX", "month": "Aug", "pnl": -236000}, {"desk": "Credit", "month": "Aug", "pnl": 330450.1}]`),
});

// The same sheet as an AI that cannot see it might write it: its columns too narrow, its last rows under the edge, in a view its last columns
// do not fit (ADR-0892).
const narrow = answerBoardSpec(`{"board": ${written.replace('"frozen": {"rows": 1}', '"frozen": {"rows": 1}, "widths": {"A": 12, "B:C": 6}').replace('"height": 340', '"height": 240')},
 "data": {"trades": "trades"}}`, handle => (handle === 'trades' ? data.trades : undefined), { width: 700 });

/** A Board whose sheet an AI wrote (ADR-0800): Excel's Formulas over the Board's input, which the user works in. What the
 * user changes is written as its Board Diff, and "Draw again" binds the Board afresh with it laid over. "The AI changes the
 * sheet" lays its next Board over what the user typed, in the sheet where it stands (ADR-0804), and marks each cell it changes for the user to keep or put back (ADR-0890). */
export function BoardSheet(): ReactElement {
    // `?fit=1` stands the Board in an element as wide as what it holds, as a Wrapper's surface is.
    const [fit] = useState(() => new URLSearchParams(window.location.search).get('fit') === '1');
    // `?narrow=1` draws the narrow one, with what the answer tells of it.
    const [isNarrow] = useState(() => new URLSearchParams(window.location.search).get('narrow') === '1');
    const [raised, setRaised] = useState('');
    const [laid, setLaid] = useState<{ readonly diff: BoardDiff | undefined; readonly times: number }>({ diff: undefined, times: 0 });
    const [drawn, setDrawn] = useState(board);
    if (isNarrow) {
        if (!narrow.accepted) throw new Error(narrow.text);
        return (
            <>
                <DemoNav route="board-sheet" />
                <h1>A sheet on a Board, as it does not fit</h1>
                <div style={{ width: 700 }}><ExBoard board={narrow.board} data={data} width={700} /></div>
                <pre id="answer" style={{ whiteSpace: 'pre-wrap' }}>{narrow.text}</pre>
            </>
        );
    }
    return (
        <>
            <DemoNav route="board-sheet" />
            <h1>A sheet on a Board</h1>
            <div style={fit ? { width: 'fit-content' } : {}}>
                <ExBoard key={laid.times} board={drawn} data={data} width={1100} reviewChanges diff={laid.diff} onDiff={diff => { setRaised(diff.toJson()); }} />
            </div>
            <button type="button" id="again" onClick={() => { setLaid({ diff: raised === '' ? undefined : BoardDiff.read(raised), times: laid.times + 1 }); }}>
                Draw again with these changes
            </button>
            <button type="button" id="change" onClick={() => {
                const bound = bindBoard(next, data, { diff: raised === '' ? BoardDiff.empty : BoardDiff.read(raised), drawn });
                setDrawn(bound.board);
                setLaid({ diff: bound.diff, times: laid.times });
                setRaised(bound.diff.toJson());
            }}>
                The AI changes the sheet
            </button>
            <pre id="diff" role="log" style={{ whiteSpace: 'pre-wrap' }}>{raised}</pre>
        </>
    );
}
