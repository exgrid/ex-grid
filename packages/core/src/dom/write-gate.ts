// What a write goes through on its way to the Consumer, whichever gesture raised it: the Selection it is aimed at, judged on the
// newest rows (ADR-0142); the cells it would write, asked of their rows (ADR-0520); the Consumer's handler, heard as one step of
// its history (ADR-0790); and the handler's answer, now or later (ADR-0380).

import { firstCellNotEditable, targetRowsToAsk } from '../clipboard/cell-editable';
import { pasteAlreadyLandedId, pasteUnderWayId } from '../chrome/refusal-words';
import type { GridPasteIntent } from '../clipboard/paste-intent';
import { itemAt } from '../must';
import { isThenable } from '../thenable';
import type { SelectionRange } from '../selection/range';
import type { GridFillIntent } from '../selection/fill-intent';
import type { Selection } from '../selection/selection';
import type { RowRange } from '../viewport/row-range';
import type { GridHost } from './grid-host';
import type { UserWrite } from './user-writes';
import type { OpenEdit } from './open-edit';

/** What a write's way to the Consumer asks of the grid. */
export type WriteGateHost<Row> = Pick<GridHost<Row>,
    'aims' | 'apply' | 'extent' | 'firstVisibleCell' | 'inputOrder' | 'labelOf' | 'live' | 'options'
    | 'reconcileSelection' | 'selection' | 'sequence' | 'source' | 'state' | 'userWrites'>;

/** What every write the grid raises goes through, whichever gesture raised it. */
export class WriteGate<Row> {
    readonly #grid: WriteGateHost<Row>;

    constructor(grid: WriteGateHost<Row>) {
        this.#grid = grid;
    }

    // Everything `write` writes is one step of the history, where it has a way to say so. What a Consumer's own history
    // does with it is its own; that the handler ran is not.
    asOneStep<T>(write: () => T): T {
        const history = this.#grid.options.history;
        if (history?.asOneStep === undefined) return write();
        let ran: { readonly answer: T } | undefined;
        history.asOneStep(() => {
            if (ran !== undefined) throw new Error('The grid\'s history ran a write twice: asOneStep runs it once (ADR-0790).');
            const answer = write();
            ran = { answer };
            return answer;
        });
        // Read back through a function: the assignment above is inside one, which the type does not follow.
        const read = (): { readonly answer: T } | undefined => ran;
        const written = read();
        if (written === undefined) throw new Error('The grid\'s history did not run a write it was handed: asOneStep runs it before it answers (ADR-0790).');
        return written.answer;
    }

    // Raises a paste's or a fill's intent, which `hear` hands to the Consumer: a write of the user's own over `targets` from
    // here on (ADR-0142, D1). `landed` runs once the Consumer has answered, now or later, refused or not.
    raise(intent: GridPasteIntent | GridFillIntent, controller: AbortController, targets: readonly SelectionRange[], hear: () => unknown, landed: () => void): void {
        const written = this.#grid.userWrites.note(targets);
        const answer = this.hear(hear, failed => { this.answered(intent, written, failed); });
        if (answer === undefined) landed();
        else this.pend(answer, intent, controller, written, landed);
    }

    // A Consumer's handler heard (ADR-0142, ADR-0380 section 2): answered now, `answered` ends the time to refuse in
    // at once, told whether the handler threw; answered with a promise, that is handed back, and the caller ends it
    // once the promise settles.
    hear(hear: () => unknown, answered: (failed: boolean) => void): PromiseLike<unknown> | undefined {
        let answer: unknown;
        let returned = false;
        try {
            answer = this.asOneStep(hear);
            returned = true;
        } finally {
            if (!returned || !isThenable(answer)) answered(!returned);
        }
        return isThenable(answer) ? answer : undefined;
    }

    // The Consumer has answered an Edit Intent, a paste intent or a fill intent: the time to refuse in ends, what the source gathered
    // while it wrote is put out (D5), and the user's write is taken back where it was refused, cancelled or its handler
    // failed.
    answered(intent: { seal(): void; readonly refused: boolean }, written: UserWrite, failed: boolean): void {
        intent.seal();
        this.#grid.source.publishGathered?.();
        this.#grid.userWrites.answered(written, failed || intent.refused);
    }

    // A paste's or a fill's intent answered later (ADR-0380 section 2): it is pending with no editor, and an Escape
    // cancels it aloud. `landed` runs once the Consumer has answered, refused or not.
    pend(
        answer: PromiseLike<unknown>, intent: GridPasteIntent | GridFillIntent, controller: AbortController, written: UserWrite, landed: () => void,
    ): void {
        this.#grid.inputOrder.pend(answer, {
            controller, edit: undefined, phase: 'intent', underWay: true,
            cancelled: () => {
                this.answered(intent, written, true);
                this.#grid.live.refuse({ kind: 'paste', reason: 'cancelled' });
            },
            answersCancel: () => intent.answeringCancel,
            answeredBeforeCancel: () => { if (!intent.refused) this.#grid.live.sayRefusal(this.#grid.labelOf(pasteAlreadyLandedId)); },
        }, false, () => {
            this.answered(intent, written, false);
            landed();
            return true;
        }, () => { this.answered(intent, written, true); });
        // Said once, as it starts: the root says it for as long as it lasts (ADR-0240 section 12).
        if (this.#grid.inputOrder.underWay) this.#grid.live.say(this.#grid.labelOf(pasteUnderWayId));
    }

    // Whether a write key is the grid's: someone hears the write, and some column takes one.
    hasTaker(heard: ((intent: never) => unknown) | undefined): boolean {
        return heard !== undefined && this.#grid.options.columns.some(({ editable }) => editable);
    }

    // Whether a write heard by `heard` may land in a column: declared Editable, and heard (ADR-0035).
    columnTakes(column: number, heard: unknown): boolean {
        const columns = this.#grid.options.columns;
        return heard !== undefined && column >= 0 && column < columns.length && itemAt(columns, column).editable;
    }

    // The Selection a write key is aimed at, judged on the newest rows the source holds (ADR-0142 D5). One the
    // rows or the source took away since it was painted refuses the write aloud, never writing over rows the
    // user did not select (ADR-0011); with nothing selected the key only places the Focus, as any first key
    // does (ADR-0012). `undefined` once answered.
    target(): Selection | undefined {
        this.#grid.source.publishGathered?.();
        this.#grid.reconcileSelection();
        const dropped = this.#grid.aims.dropped?.reason;
        if (dropped !== undefined) {
            this.#grid.live.refuse({ kind: 'paste', reason: dropped === 'sourceChanged' ? 'sourceChanged' : 'orderMoved' });
            return undefined;
        }
        const selection = this.#grid.selection;
        if (!selection.isEmpty) return selection;
        const start = this.#grid.firstVisibleCell();
        if (start !== undefined) this.#grid.apply(selection.click(start, this.#grid.extent));
        return undefined;
    }

    // The last test of a write's gate (ADR-0520 sections 3 and 4): the cells of its planned target in the columns
    // whose `editable` asks the row. `then` raises the write, and runs at once where no column of the target asks, or
    // where the Window holds every row to ask and each answers yes. Rows beyond the Window are read from the source
    // first, as a copy reads them (ADR-0005), and the write is pending meanwhile (ADR-0380 section 3): the inputs made
    // behind it wait, and an Escape cancels it, said by `cancelled`. A cell whose row answers no refuses the write
    // whole and is named; so do more cells to ask than a copy carries, and rows that could not all be had. `then`
    // does not run for a write refused here.
    askRows(targets: readonly SelectionRange[], edit: OpenEdit<Row> | undefined, then: () => void, cancelled?: () => void): void {
        const columns = this.#grid.options.columns;
        const ask = targetRowsToAsk(targets, column => itemAt(columns, column).editableOf !== undefined);
        if (ask.runs.length === 0) {
            then();
            return;
        }
        if (ask.cellCount > this.#grid.options.copyCellCap) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'tooLarge' });
            return;
        }
        const judged = (rowAt: (row: number) => Row): boolean => {
            const cell = firstCellNotEditable(targets, column => itemAt(columns, column).editableOf, rowAt);
            if (cell === undefined) return true;
            this.#grid.live.refuse({ kind: 'paste', reason: 'targetCellNotEditable' }, cell.column, cell.row);
            return false;
        };
        const { window, windowStart } = this.#grid.state;
        const holds = ({ start, count }: RowRange): boolean => start >= windowStart && start + count <= windowStart + window.length;
        if (ask.runs.every(holds)) {
            if (judged(row => itemAt(window, row - windowStart))) then();
            return;
        }
        const source = this.#grid.source;
        const version = this.#grid.sequence();
        const controller = new AbortController();
        const reading = Promise.all(ask.runs.map(async run => (holds(run)
            ? window.slice(run.start - windowStart, run.start - windowStart + run.count)
            : source.rows(run, controller.signal))));
        this.#grid.inputOrder.pend(reading, {
            controller, edit, phase: 'rows',
            cancelled: cancelled ?? ((): void => { this.#grid.live.refuse({ kind: 'paste', reason: 'cancelled' }); }),
        }, false, answers => {
            // Judged on the newest rows the source holds, as the gesture was (ADR-0142 D5): what moved while the rows
            // were out makes them, and the positions they were asked at, someone else's (ADR-0011).
            this.#grid.source.publishGathered?.();
            if (source !== this.#grid.source) {
                this.#grid.live.refuse({ kind: 'paste', reason: 'sourceChanged' });
                return false;
            }
            if (version !== this.#grid.sequence()) {
                this.#grid.live.refuse({ kind: 'paste', reason: 'orderMoved' });
                return false;
            }
            const rows = new Map<number, Row>();
            let short = columns !== this.#grid.options.columns;
            ask.runs.forEach((run, index) => {
                const answered = itemAt(answers, index);
                if (answered.length < run.count) short = true;
                else for (let offset = 0; offset < run.count; offset++) rows.set(run.start + offset, itemAt(answered, offset));
            });
            // A run that came back short is not the whole target, and a row not asked is never read as a yes.
            if (short) {
                this.#grid.live.refuse({ kind: 'paste', reason: 'targetRowsUnavailable' });
                return false;
            }
            if (!judged(row => this.#askedRow(rows, row))) return false;
            then();
            return true;
        }, () => {
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#grid.live.refuse({ kind: 'paste', reason: 'targetRowsUnavailable' });
        });
    }

    // A row read for a write's gate, by its position. A Consumer's row may be any value, `undefined` among them, so
    // the position is what is checked.
    #askedRow(rows: ReadonlyMap<number, Row>, row: number): Row {
        if (!rows.has(row)) throw new Error(`Internal: row ${row} was not read for the write's gate.`);
        return rows.get(row) as Row; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the position was checked above
    }
}
