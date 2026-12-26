// Pastes into a grid (ADR-0014, ADR-0035, ADR-0050 item 3): both flavours read, one block planned onto the Selection by the shape
// rules, and one intent raised for the Consumer to write.

import { pasteShape, planPaste, type PastePlan } from '../clipboard/clipboard-rules';
import { parseClipboardBlock, type ClipboardBlock } from '../clipboard/clipboard-parse';
import { GridPasteIntent } from '../clipboard/paste-intent';
import type { CopyFlavours } from '../clipboard/clipboard-data';
import { itemAt } from '../must';
import { cell as cellPosition } from '../selection/cell';
import { bottomRow, sameRange as sameSelectionRange } from '../selection/range';
import type { Selection } from '../selection/selection';
import { exceedsUtf8 } from './grid-paste';
import type { GridHost } from './grid-host';

/** What pasting asks of the grid. */
export type PastesHost<Row> = Pick<GridHost<Row>,
    'copies' | 'destroyed' | 'extent' | 'gate' | 'handedVersion' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'live'
    | 'options' | 'reports' | 'root' | 'sequence' | 'source' | 'writeKeys'>;

/** Reads a paste, plans it onto the Selection and raises its one intent. */
export class Pastes<Row> {
    readonly #grid: PastesHost<Row>;

    constructor(grid: PastesHost<Row>) {
        this.#grid = grid;
    }

    /** The Context Menu's Paste (ADR-0700 section 5): the clipboard read by the asynchronous route, started now, in the
     * tap or click that chose it, and pasted as Ctrl+V pastes it. Its answer takes the command's place in the Input
     * Order, so what is typed meanwhile is taken against what the paste left. A read the browser refuses is a paste
     * refused as unreadable. */
    command(): Promise<void> {
        const landing = this.#grid.copies.landing;
        if (landing !== undefined) {
            this.#once(landing);
            return Promise.resolve();
        }
        return this.#grid.reports.readClipboard(this.#grid.root).then(read => {
            if (this.#grid.destroyed) return;
            if (read === undefined) {
                this.#grid.live.refuse({ kind: 'paste', reason: 'unreadable' });
                return;
            }
            this.flavours(read.text, read.html);
        });
    }

    /** A paste the browser's command fired on the root (ADR-0014). The flavours are readable only inside the
     * event, so both are read here; past the byte cap the paste is refused whole, and a clipboard holding
     * nothing tabular is no paste at all. The default is prevented either way: pasting into an element that
     * is not editable does nothing, and must not start doing something later. */
    readonly onPaste = (event: ClipboardEvent): void => {
        // Only when the grid itself holds the keyboard, on its root or its Keyboard Field: a control inside the
        // grid, the Cell Editor among them, keeps its own clipboard (ADR-0080).
        if (!this.#grid.keyboard.isOn(event.target)) return;
        event.preventDefault();
        const data = event.clipboardData;
        if (data === null) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'unreadable' });
            return;
        }
        this.flavours(data.getData('text/plain'), data.getData('text/html'));
    };

    /** A paste's two flavours, read in its event, or kept from it while a commit was pending (ADR-0380). Made while a copy of
     * this grid's is still being written, they are what the clipboard held before that copy: the paste waits for the copy
     * and takes what it wrote (ADR-0980). */
    flavours(text: string, html: string): void {
        const landing = this.#grid.copies.landing;
        if (landing === undefined) this.#flavours(text, html);
        else this.#once(landing);
    }

    // A paste that waits for the copy it was made behind, pending as a write that waits for its rows is (ADR-0520): the inputs
    // made meanwhile are held, and an Escape cancels the copy and the paste with it. A copy that landed nothing leaves the
    // clipboard as it was, which is not what the user pasted: nothing is pasted, and that is said.
    #once(landing: Promise<CopyFlavours | undefined>): void {
        const cancelled = (): void => { this.#grid.live.refuse({ kind: 'paste', reason: 'cancelled' }); };
        this.#grid.inputOrder.pend(landing, {
            controller: new AbortController(), edit: undefined, phase: 'rows',
            cancelled: () => {
                this.#grid.copies.cancel();
                cancelled();
            },
        }, false, flavours => {
            if (flavours === undefined) {
                cancelled();
                return false;
            }
            this.#flavours(flavours.text, flavours.html);
            return true;
        });
    }

    #flavours(text: string, html: string): void {
        if (exceedsUtf8([text, html], this.#grid.options.pasteByteCap)) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'tooLarge' });
            return;
        }
        const block = parseClipboardBlock(html, text);
        if (block !== undefined) this.#paste(block);
    }

    // Plans a parsed block onto the Selection and raises its one intent (ADR-0014, ADR-0035, ADR-0050 item 3).
    #paste(block: ClipboardBlock): void {
        // The Selection the user aimed with, as last painted. Judged on the newest rows the source holds: one
        // that gathers live changes puts them out now (ADR-0142 D5, LV-16). An order that moved since takes
        // that Selection, and the paste is refused aloud rather than written over other rows (ADR-0011).
        const aimed = this.#grid.kept.held;
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        if (!aimed.selection.isEmpty && aimed.rowSequenceVersion !== this.#grid.sequence()) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        const target = this.#grid.kept.selection;
        const columns = this.#grid.options.columns;
        // A grid nobody hears a paste from writes no cell: every column is then one that cannot be edited.
        const heard = this.#grid.options.onPaste !== undefined;
        const decision = planPaste(
            target, pasteShape(block.values.length, itemAt(block.values, 0).length),
            column => heard && column >= 0 && column < columns.length && itemAt(columns, column).editable,
            { ...(this.#grid.options.pasteMaySpill ? { spillWithin: this.#grid.extent } : {}), plainTextOnly: !block.isFromTable },
        );
        if (decision.refused) {
            this.#grid.live.refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { plan } = decision;
        this.#grid.gate.askRows(plan.targets, undefined, () => { this.#planned(plan, block, target); });
    }

    // A paste's plan, its target judged (ADR-0520): its one intent raised.
    #planned(plan: PastePlan, block: ClipboardBlock, target: Selection): void {
        const hear = this.#grid.options.onPaste;
        // Nobody hears a paste any more: it has nowhere to go, and says so.
        if (hear === undefined) {
            this.#grid.live.refuse({ kind: 'paste', reason: 'cancelled' });
            return;
        }
        const version = this.#grid.sequence();
        this.#grid.writeKeys.supersede();
        const controller = new AbortController();
        const intent = new GridPasteIntent(plan, block.values, block.origins, this.#grid.handedVersion(), block.marks, controller.signal);
        // Answered once it returns, or once its promise settles: a refusal after that would be one the grid can no
        // longer honour. What the source gathered while the Consumer wrote is put out then (ADR-0142 D5).
        this.#grid.gate.raise(intent, controller, plan.targets, () => hear(intent), () => { this.#pasted(intent, target, version); });
    }

    // A paste the Consumer answered: written, the Selection collapses to it or takes the block it spilled.
    #pasted(intent: GridPasteIntent, target: Selection, version: number): void {
        const { plan } = intent;
        // A refused paste wrote nothing: the Selection stays where it was (ADR-0050, item 3).
        if (intent.refused) return;
        this.#grid.kept.reconcile();
        // Positions mean something only under the order they were written in: a handler that moved it, or
        // took the cells away, places nothing (ADR-0011).
        const extent = this.#grid.extent;
        const planned = itemAt(plan.targets, 0);
        const written = intent.stoodIn ?? planned;
        if (this.#grid.sequence() !== version || bottomRow(written) >= extent.rowCount
            || written.leftColumn + written.columnCount > extent.columnCount) {
            return;
        }
        // One value of plain text went into one cell of a larger Selection, which collapses to it (ADR-0014,
        // amended 2026-09-29); a spilled block becomes the Selection, with nothing scrolled (ADR-0050, item 3).
        const spilled = this.#grid.options.pasteMaySpill && plan.targets.length === 1 && target.ranges.length === 1
            && !sameSelectionRange(planned, itemAt(target.ranges, 0));
        if (!plan.collapsesSelection && !spilled) return;
        if (this.#grid.kept.apply(this.#grid.kept.selection.place(written, cellPosition(written.topRow, written.leftColumn), extent))) this.#grid.invalidate();
    }
}
