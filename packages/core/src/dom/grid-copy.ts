// The grid's half of a copy (ADR-0005): which rows an approved plan reads, and the values the two flavours
// are assembled from. The rules that approve or refuse a copy are clipboard-rules.ts's, and the assembly
// clipboard-data.ts's; what is here is where the rows come from. Rows the source's Window holds are read
// from it, in the copy event itself; the rest are asked of the source, and a run that comes back short
// refuses the whole copy, because a fraction of the selection on the clipboard is the quietly smaller total
// ADR-0005 exists to prevent.

import type { CopyPlan } from '../clipboard/clipboard-rules';
import type { CopyValues } from '../clipboard/clipboard-data';
import { rawText, textFor } from '../cells/display-text';
import { defined, itemAt } from '../must';
import { bottomRow } from '../selection/range';
import type { GridSource, GridSourceState } from '../source/grid-source';
import type { ResolvedColumn } from './grid-column';

/** Whether every row the plan reads is in the Window: the test that chooses the copy event's own route
 * over the asynchronous one (ADR-0005). */
export function windowCovers(plan: CopyPlan, state: GridSourceState<unknown>): boolean {
    const end = state.windowStart + state.window.length;
    return plan.segments.every(segment => segment.topRow >= state.windowStart && bottomRow(segment) < end);
}

/** The values of a copy, read from the rows by their position in the result: the text each cell displays
 * before the overflow decision, so `####` never reaches the clipboard (ADR-0016), and the raw value's
 * locale-free text (ADR-0005). */
export function copyValues<Row>(columns: readonly ResolvedColumn<Row>[], rowAt: (row: number) => Row): CopyValues {
    return {
        displayAt: (row, column) => {
            const { column: declared } = itemAt(columns, column);
            return textFor(declared, declared.value(rowAt(row)));
        },
        rawAt: (row, column) => rawText(itemAt(columns, column).column.value(rowAt(row))),
    };
}

/** The Window's row at a position the plan reads, which {@link windowCovers} has answered for. */
export function windowRowAt<Row>(state: GridSourceState<Row>): (row: number) => Row {
    return row => itemAt(state.window, row - state.windowStart);
}

/**
 * The rows the plan reads, by their position in the result: from the Window where it holds a run whole,
 * otherwise asked of the source, every run at once, for the columns the copy carries. Side-by-side segments share their
 * rows, which are asked for once. `undefined` when a run came back short, or `moved` says the order or the columns changed
 * while rows were asked for: either refuses the copy whole. Rows in hand are the ones the user copied, whatever moves
 * later (ADR-0980). `tell` hears the share of the rows that have come, from 0 to 1, where the source tells of any.
 */
export async function gatherRows<Row>(
    plan: CopyPlan, state: GridSourceState<Row>, columns: readonly ResolvedColumn<Row>[], source: GridSource<Row>, signal: AbortSignal,
    moved: () => boolean, tell: (share: number) => void,
): Promise<((row: number) => Row) | undefined> {
    if (windowCovers(plan, state)) return windowRowAt(state);
    const runs = plan.orientation === 'horizontal' ? plan.segments.slice(0, 1) : plan.segments;
    const names = copiedColumns(plan, columns);
    const heard = new Map<object, number>();
    let toCome = 0;
    const answers = await Promise.all(runs.map(async run => {
        const { topRow: start, rowCount: count } = run;
        if (start >= state.windowStart && start + count <= state.windowStart + state.window.length) {
            return { start, rows: state.window.slice(start - state.windowStart, start - state.windowStart + count), count };
        }
        toCome += count;
        const rows = await source.rows({ start, count }, signal, {
            columns: names,
            onProgress: come => {
                heard.set(run, come);
                tell(Math.min(1, [...heard.values()].reduce((sum, each) => sum + each, 0) / toCome));
            },
        });
        return { start, rows, count };
    }));
    if (moved()) return undefined;
    if (answers.some(({ rows, count }) => rows.length < count)) return undefined;
    const [only] = answers;
    if (only !== undefined && answers.length === 1) return row => itemAt(only.rows, row - only.start);
    const rows = new Map<number, Row>();
    for (const { start, count, rows: answered } of answers) {
        for (let i = 0; i < count; i++) rows.set(start + i, itemAt(answered, i));
    }
    return row => defined(rows.get(row), 'a gathered row');
}

// The names of the columns the plan reads, each once.
function copiedColumns<Row>(plan: CopyPlan, columns: readonly ResolvedColumn<Row>[]): readonly string[] {
    const spans = plan.orientation === 'vertical' ? plan.segments.slice(0, 1) : plan.segments;
    return Object.freeze(spans.flatMap(({ leftColumn, columnCount }) => columns.slice(leftColumn, leftColumn + columnCount).map(({ column }) => column.name)));
}
