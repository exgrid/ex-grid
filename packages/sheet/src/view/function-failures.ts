// What the Consumer's Custom Functions threw (ADR-0843), told once whatever was under way has ended.

import { messageOf } from '../must';
import type { SheetHost } from './sheet-host';

/** What the telling of a failure asks of the Sheet. */
export type FunctionFailuresHost = Pick<SheetHost,
    'destroyed' | 'options' | 'workbook'>;

/** Tells the Consumer what its Custom Functions threw. */
export class FunctionFailures {
    readonly #sheet: FunctionFailuresHost;
    // Whether what the Custom Functions threw is about to be told (ADR-0843).
    #telling = false;

    constructor(sheet: FunctionFailuresHost) {
        this.#sheet = sheet;
    }

    /** What the Custom Functions threw as the change recalculated, told once whatever is under way has ended, so a
     * handler that acts on the Sheet, or a Framework Adapter still making it, finds it whole (ADR-0843). */
    tell(): void {
        const workbook = this.#sheet.workbook;
        if (this.#telling || workbook.customFunctions.length === 0) return;
        this.#telling = true;
        queueMicrotask(() => {
            this.#telling = false;
            if (this.#sheet.destroyed) return;
            for (const failure of this.#sheet.workbook.takeFunctionFailures()) {
                const { onFunctionFailed } = this.#sheet.options;
                if (onFunctionFailed === undefined) reportError(new Error(`ExSheet: ${failure.name} failed in ${failure.sheet}!${failure.cell.toString()}: ${messageOf(failure.error)}`, { cause: failure.error }));
                else onFunctionFailed(failure);
            }
        });
    }
}
