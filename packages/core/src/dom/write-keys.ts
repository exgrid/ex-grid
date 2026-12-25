// Delete, Ctrl+D and Ctrl+R (ADR-0054, ADR-0035): the writes a key raises over the whole Selection, each as one intent.

import { pasteShape, planFill, planPaste, type FillPlan } from '../clipboard/clipboard-rules';
import { GridClearIntent } from '../clipboard/clear-intent';
import { GridPasteIntent } from '../clipboard/paste-intent';
import { rawText } from '../cells/display-text';
import { itemAt } from '../must';
import type { GridHost } from './grid-host';

/** What Delete and the fill keys asks of the grid. */
export type WriteKeysHost<Row> = Pick<GridHost<Row>,
    'askTargetRows' | 'asOneStep' | 'columnTakes' | 'handedVersion' | 'invalidate' | 'noteUserWrite' | 'options'
    | 'raiseWrite' | 'refuse' | 'sequence' | 'source' | 'state' | 'userWriteAnswered' | 'writeTarget'>;

/** Delete, and the fill down and right. */
export class WriteKeys<Row> {
    readonly #grid: WriteKeysHost<Row>;
    // A fill key's rows asked of the source, while they are: a newer fill, or the grid destroyed, stops it.
    #reading: AbortController | undefined;

    constructor(grid: WriteKeysHost<Row>) {
        this.#grid = grid;
    }

    // A fill whose rows are still asked for goes with the grid.
    abandon(): void {
        this.#reading?.abort();
    }

    // A write raised while a fill's rows are still asked for comes after the fill in the user's order, so the
    // fill, which would land later over it, is given up and said to be (the spine's sixth rule): the newer
    // write stands whatever the source's round trip took.
    supersede(): void {
        const fill = this.#reading;
        if (fill === undefined) return;
        fill.abort();
        this.#reading = undefined;
        this.#grid.refuse({ kind: 'paste', reason: 'cancelled' });
    }

    // Delete (ADR-0054): one Clear Intent over the whole Selection, judged by the paste's gate as a 1×1 block,
    // so only the empty Selection and the Editable declaration can refuse it, in ADR-0035's order. No verdict
    // runs: there is no value to judge.
    clear(): void {
        const target = this.#grid.writeTarget();
        const heard = this.#grid.options.onClear;
        if (target === undefined || heard === undefined) return;
        const decision = planPaste(target, pasteShape(1, 1), column => this.#grid.columnTakes(column, heard));
        if (decision.refused) {
            this.#grid.refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { targets } = decision.plan;
        this.#grid.askTargetRows(targets, undefined, () => {
            // Asked again once the rows are in: a Consumer that stopped hearing a clear meanwhile takes none.
            const hears = this.#grid.options.onClear;
            if (hears === undefined) {
                this.#grid.refuse({ kind: 'paste', reason: 'cancelled' });
                return;
            }
            this.supersede();
            const written = this.#grid.noteUserWrite(targets);
            let returned = false;
            try {
                this.#grid.asOneStep(() => { hears(new GridClearIntent(targets, this.#grid.handedVersion())); });
                returned = true;
            } finally {
                // What the source gathered while the Consumer wrote is put out as its handler returns (D5).
                this.#grid.source.publishGathered?.();
                this.#grid.userWriteAnswered(written, !returned);
            }
        });
    }

    // Ctrl+D and Ctrl+R (ADR-0035): the source row or column read in its raw, locale-free form, never the
    // displayed text, which may be rounded or ####, and raised as one paste intent. Rows the Window holds are
    // read from it at once; the rest are asked of the source, and anything short of the whole source refuses
    // the fill rather than filling from a guess.
    fill(direction: 'down' | 'right'): void {
        const target = this.#grid.writeTarget();
        const heard = this.#grid.options.onPaste;
        if (target === undefined || heard === undefined) return;
        const decision = planFill(target, direction, column => this.#grid.columnTakes(column, heard), { cellCap: this.#grid.options.copyCellCap });
        if (decision.refused) {
            this.#grid.refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { plan } = decision;
        // The cells written are asked, never the cells read: the source may hold ones that take no write (ADR-0520).
        this.#grid.askTargetRows(plan.paste.targets, undefined, () => { this.#planned(plan); });
    }

    // A fill key's plan, its target judged: the source read, from the Window or the source, and the intent raised.
    #planned(plan: FillPlan): void {
        const heard = this.#grid.options.onPaste;
        // Nobody hears a paste any more: the fill has nowhere to go, and says so.
        if (heard === undefined) {
            this.#grid.refuse({ kind: 'paste', reason: 'cancelled' });
            return;
        }
        const { topRow, rowCount } = plan.source;
        const { window, windowStart } = this.#grid.state;
        this.supersede();
        if (topRow >= windowStart && topRow + rowCount <= windowStart + window.length) {
            this.#raiseFill(plan, window.slice(topRow - windowStart, topRow - windowStart + rowCount), heard);
            return;
        }
        const fill = new AbortController();
        this.#reading = fill;
        const source = this.#grid.source;
        const columns = this.#grid.options.columns;
        const version = this.#grid.sequence();
        // oxlint-disable-next-line ex-grid/no-catch -- an aborted fill's own rejection is expected and refuses nothing; any other failure is said and rethrown
        void source.rows({ start: topRow, count: rowCount }, fill.signal).then(rows => {
            if (fill.signal.aborted) return;
            this.#reading = undefined;
            // A source replaced while the rows were asked for: they were read from the source the key was aimed
            // at, and its positions are another source's rows now (ADR-0142).
            if (source !== this.#grid.source) {
                this.#grid.refuse({ kind: 'paste', reason: 'sourceChanged' });
                return;
            }
            // An order or columns that moved while the rows were asked for make both the rows and the positions
            // someone else's (ADR-0011); a run that came back short is not the whole source.
            if (rows.length < rowCount || version !== this.#grid.sequence() || columns !== this.#grid.options.columns) {
                this.#grid.refuse({ kind: 'paste', reason: 'sourceUnavailable' });
                return;
            }
            // Nobody hears a paste any more: the fill has nowhere to go, and says so.
            const now = this.#grid.options.onPaste;
            if (now === undefined) this.#grid.refuse({ kind: 'paste', reason: 'cancelled' });
            else this.#raiseFill(plan, rows, now);
        }, (error: unknown) => {
            if (fill.signal.aborted) return;
            this.#reading = undefined;
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#grid.refuse({ kind: 'paste', reason: 'sourceUnavailable' });
            throw error;
        });
    }

    // The fill's one paste intent, its block read from the source's rows as each cell's raw value.
    #raiseFill(plan: FillPlan, rows: readonly Row[], heard: (intent: GridPasteIntent) => void | PromiseLike<void>): void {
        const { source } = plan;
        const columns = this.#grid.options.columns;
        const values = rows.map(row => Array.from({ length: source.columnCount },
            (_, offset) => rawText(itemAt(columns, source.leftColumn + offset).column.value(row))));
        // Raw values are written in the invariant notation, and read so (ADR-0050, item 10): never shown text,
        // which a Consumer reads under its own culture, `1234.5` becoming 12345 under de-DE.
        const controller = new AbortController();
        const intent = new GridPasteIntent(plan.paste, values, values.map(row => row.map(() => 'invariant' as const)),
            this.#grid.handedVersion(), undefined, controller.signal, undefined, source);
        this.#grid.raiseWrite(intent, controller, plan.paste.targets, () => heard(intent), () => undefined);
        this.#grid.invalidate();
    }
}
