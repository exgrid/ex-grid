// The step to the next cell in error, or the one before (ADR-0381 section 3): the Consumer answers where it is, and the grid
// moves the Focus there.

import { isA } from './any-window';
import { errorStepMovedId, errorStepNoneId } from '../chrome/refusal-words';
import type { GridFindResult } from '../finding/find';
import { frozenList } from '../frozen-list';
import { defined } from '../must';
import type { GridErrorStepRequest } from '../cells/grid-ruleset';
import { cell as cellPosition } from '../selection/cell';
import type { GridSource } from '../source/grid-source';
import type { GridHost } from './grid-host';

/** What the error step asks of the grid. */
export type ErrorStepHost<Row> = Pick<GridHost<Row>,
    'apply' | 'destroyed' | 'extent' | 'inputOrder' | 'invalidate' | 'labelOf' | 'live' | 'options'
    | 'reconcileSelection' | 'reveals' | 'selection' | 'source' | 'state' | 'totalRows'>;

/** The step to the next cell in error, asked of the Consumer. */
export class ErrorStep<Row> {
    readonly #grid: ErrorStepHost<Row>;
    // The error step's question while it is out (ADR-0381 section 3).
    #stepping: AbortController | undefined;

    constructor(grid: ErrorStepHost<Row>) {
        this.#grid = grid;
    }

    // Whether a step's answer is out, which the grid is not settled without (ADR-0220).
    get out(): boolean {
        return this.#stepping !== undefined;
    }

    // A step still out is nobody's any more.
    giveUp(): void {
        this.#stepping?.abort();
        this.#stepping = undefined;
    }

    /**
     * The error step (ADR-0381 section 3): asked of the Consumer from the Focus, in the columns' current order and
     * the source's version, as a Find step is. A found cell becomes the Focus and is revealed, wherever it stands in
     * the result. An answer under another version or source, or naming a column that has left, moves nothing and is
     * said, and so is none found. The inputs made while its answer is out wait for it, and an Escape cancels it
     * (ADR-0451 section 3).
     */
    take(backward: boolean): void {
        if (this.#grid.inputOrder.stepInTurn(() => { this.take(backward); })) return;
        const ask = defined(this.#grid.options.findError, 'the error step\'s findError');
        this.giveUp();
        this.#grid.reconcileSelection();
        const source = this.#grid.source;
        const selection = this.#grid.selection;
        const request: GridErrorStepRequest = Object.freeze({
            backward, from: selection.focus, columns: frozenList(this.#grid.options.columns.map(({ column }) => column.name)),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
        const stepping = new AbortController();
        this.#stepping = stepping;
        this.#grid.invalidate();
        // oxlint-disable-next-line ex-grid/no-catch -- a step given up by whoever answers moves nothing; any other failure is rethrown
        const landed = Promise.resolve().then(() => ask(request, stepping.signal)).then(answer => {
            if (this.#grid.destroyed || this.#stepping !== stepping) return;
            this.#stepping = undefined;
            this.#grid.invalidate();
            this.#answered(request, answer, source);
        }, (error: unknown) => {
            if (this.#grid.destroyed || this.#stepping !== stepping) return;
            this.#stepping = undefined;
            this.#grid.invalidate();
            // Given up by whoever answers, who says why itself: nothing moves, and no "no error" is claimed for cells
            // nobody read (ADR-0055's rule for a Find step).
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        });
        this.#grid.inputOrder.pendStep(landed, stepping, () => {
            if (this.#stepping !== stepping) return;
            this.#stepping = undefined;
            this.#grid.invalidate();
        });
    }

    // An error step's answer, judged against what it was asked under (ADR-0381, ADR-0011, ADR-0142).
    #answered(request: GridErrorStepRequest, answer: GridFindResult, source: GridSource<Row>): void {
        // The shape first: a Consumer's defect is the same defect whether or not the rows moved meanwhile.
        const given: unknown = answer;
        if (typeof given !== 'object' || given === null || typeof (given as { readonly found?: unknown }).found !== 'boolean') {
            throw new TypeError('findError answered something other than a Find result: { found: true, row, column } or { found: false } (ADR-0381).');
        }
        if (source !== this.#grid.source || request.rowSequenceVersion !== this.#grid.state.rowSequenceVersion) {
            this.#grid.live.sayRefusal(this.#grid.labelOf(errorStepMovedId));
            return;
        }
        const total = this.#grid.totalRows;
        if (answer.found && (!request.columns.includes(answer.column) || !Number.isInteger(answer.row) || answer.row < 0 || answer.row >= total)) {
            throw new RangeError(`The error step's answer (row ${answer.row}, column '${answer.column}') is outside the request: it asked about `
                + `the columns [${request.columns.join(', ')}] of a result of ${total} rows (ADR-0381).`);
        }
        if (!answer.found) {
            this.#grid.live.sayRefusal(this.#grid.labelOf(errorStepNoneId));
            return;
        }
        const column = this.#grid.options.columns.findIndex(({ column: declared }) => declared.name === answer.column);
        if (column < 0) {
            this.#grid.live.sayRefusal(this.#grid.labelOf(errorStepMovedId));
            return;
        }
        this.#grid.reconcileSelection();
        const found = cellPosition(answer.row, column);
        this.#grid.apply(this.#grid.selection.click(found, this.#grid.extent));
        this.#grid.reveals.showAndFollow(found);
        this.#grid.invalidate();
    }
}
