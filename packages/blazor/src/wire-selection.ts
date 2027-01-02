// What a grid raises of its Selection as .NET reads it back, one writing for every product that draws one.

import type { AggregateResult, GridSelection, GridSummaryRequest, GridSummaryResult, SelectionSummary } from '@ex-grid/core';
import { decimalText } from '@ex-grid/data';

/** A Selection as .NET reads it back (`GridSelection.Reported`): its ranges, its Focus, and which range holds the
 * Focus; no range and no Focus for none. */
export function wireSelection(selection: Pick<GridSelection, 'ranges' | 'focus' | 'focusRange'>): unknown {
    const { focus, focusRange } = selection;
    if (focus === undefined || focusRange === undefined) return { ranges: [], focus: null, focusRangeIndex: 0 };
    // By identity: the Focus range is one of the ranges, and a rectangle selected twice is two ranges alike.
    const focusRangeIndex = selection.ranges.indexOf(focusRange);
    if (focusRangeIndex < 0) throw new Error('Internal: a Selection\'s Focus range is not among its ranges.');
    return { ranges: selection.ranges, focus, focusRangeIndex };
}

/** A Selection Summary as ExPivot's and ExSheet's .NET read it back: its status, the question, which each product writes
 * with its own `wireRequest`, and the answer, an exact figure as its decimal's digits, which no JSON number holds. */
export function wireSummary(summary: SelectionSummary, wireRequest: (request: GridSummaryRequest) => unknown): unknown {
    return { status: summary.status, request: summary.request === undefined ? null : wireRequest(summary.request), result: summary.result === undefined ? null : wireResult(summary.result) };
}

function wireResult(result: GridSummaryResult): unknown {
    if (result.kind === 'declined') return { reason: result.reason };
    return {
        figures: Object.fromEntries(Object.entries(result.figures).map(([figure, answer]) => [figure, wireFigure(answer)])),
        texts: result.texts,
    };
}

function wireFigure(answer: AggregateResult): unknown {
    if (answer.kind !== 'number') return answer;
    return answer.exact === undefined ? { kind: 'number', number: answer.number } : { kind: 'number', exact: decimalText(answer.exact) };
}
