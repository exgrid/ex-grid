// What typing is aimed at. A key is aimed at the Selection as it was painted: where the rows or the source took that Selection away
// since, the typing is thrown away and told, never opened on a cell the user has not seen (ADR-0142). Where the Focus's row is
// not in hand, scrolled out of the Window or still being read, the typing waits for it in the Input Order (ADR-0204's section of
// 2026-12-25).

import { typingNotTakenId } from '../chrome/refusal-words';
import type { HeldInput } from './pending-commit';
import { itemAt } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import type { GridHost } from './grid-host';
import type { DroppedAim, TypingAim } from './dropped-aim';

/** What following typing's aim asks of the grid. */
export type TypingAimsHost<Row> = Pick<GridHost<Row>,
    'inputOrder' | 'isEditableCell' | 'labelOf' | 'options' | 'reconcileSelection' | 'reveals' | 'rowInHand'
    | 'rowsAsked' | 'sayRefusal' | 'selection' | 'sequence'>;

/** What typing is aimed at: a Selection dropped since it was painted throws it away, and a row not in hand makes it wait. */
export class TypingAims<Row> {
    readonly #grid: TypingAimsHost<Row>;
    #dropped: DroppedAim | undefined;
    // Every Selection the rows or the source dropped, counted, and the last: a composition is aimed at what was
    // painted when it began, however many paints come before it ends (ADR-0142).
    #drops = 0;
    #last: DroppedAim | undefined;
    // Whether typing waits for its row: the view stays at its cell until it is taken (ADR-0204's section of 2026-12-25).
    #awaitsRow = false;
    #refused = false;

    constructor(grid: TypingAimsHost<Row>) {
        this.#grid = grid;
    }

    /** The Selection the rows or the source dropped since the last paint, which a key typed meanwhile was aimed at (ADR-0142), or
     * none: why it went is why a write aimed at it is refused (ADR-0011). */
    get dropped(): DroppedAim | undefined {
        return this.#dropped;
    }

    /** Whether typing that waited for its row was just refused: what was typed behind it goes with it, until another gesture says
     * where the next key is aimed, or everything held has been taken. */
    get refused(): boolean {
        return this.#refused;
    }

    /** Whether what is typed on a cell waits for its row (ADR-0204's section of 2026-12-25): its column is Editable, and the
     * row, scrolled away from or still being read, is not there to ask or to type into. */
    waitsFor(at: CellPosition): boolean {
        return this.#grid.options.onEdit !== undefined && at.column < this.#grid.options.columns.length && itemAt(this.#grid.options.columns, at.column).editable
            && this.#grid.rowInHand(at) === undefined;
    }

    /** Typing aimed at the Focus while its row is not in hand (ADR-0204's section of 2026-12-25): a wheel took it out of the
     * Window, or it is still being read. The cell is brought into view, as an edit opening brings it, which asks for its row,
     * and `take` is the input's turn once the row is there; the inputs made meanwhile are held behind it, as behind a Pending
     * Commit, so all of it lands as it would had the row been in hand. What it was aimed at is checked again then: a Selection
     * dropped since throws it away and is told (ADR-0142), and a row that did not come, or another cell that has the Focus by
     * now, takes none of it, which is said. */
    takeOnceRowHere(at: CellPosition, take: () => void): void {
        this.#grid.rowsAsked.askAnew();
        const [drops, sequence] = [this.#drops, this.#grid.sequence()];
        const turn: HeldInput = {
            kind: 'turn',
            take: () => {
                this.#grid.reconcileSelection();
                if (drops !== this.#drops) {
                    this.#dropped = this.#last;
                    this.discarded();
                    return;
                }
                const focus = this.#grid.selection.focus;
                if (focus === undefined || !sameCell(focus, at) || sequence !== this.#grid.sequence() || this.#grid.rowInHand(at) === undefined) {
                    this.#refused = true;
                    this.#grid.sayRefusal(this.#grid.labelOf(typingNotTakenId));
                    return;
                }
                take();
            },
        };
        this.#grid.inputOrder.retakenAs(turn, () => {
            this.#awaitsRow = true;
            this.#grid.reveals.showAndFollow(at, true);
            const pending = { controller: new AbortController(), edit: undefined, phase: 'work', cancelled: () => undefined } as const;
            this.#grid.inputOrder.pend(this.#grid.rowsAsked.focusRowAnswered(), pending, true, () => {
                this.#awaitsRow = false;
                return true;
            });
        });
    }

    /** The rows or the source took the Selection away (ADR-0011). */
    lost(aim: DroppedAim): void {
        this.#dropped = aim;
        this.#drops += 1;
        this.#last = aim;
    }

    /** A gesture's own Selection is what the next key is aimed at. */
    taken(): void {
        this.#dropped = undefined;
        this.#refused = false;
    }

    /** The Selection was painted as it stands, and is what the next key is aimed at. */
    painted(): void {
        this.#dropped = undefined;
    }

    /** Everything held has been taken: typing refused for want of its row refuses nothing more. */
    heldTaken(): void {
        this.#refused = false;
    }

    /** The view was scrolled. Typing that waits for its row keeps it at its cell: a wheel still turning would leave the row
     * unasked for, and the typing with nowhere to go (ADR-0204's section of 2026-12-25). */
    follow(): void {
        const { focus } = this.#grid.selection;
        if (this.#awaitsRow && focus !== undefined) this.#grid.reveals.showAndFollow(focus, true);
    }

    /** The aim typing begun earlier had, taken up now that its text is there: a Selection dropped since, or dropped before it and
     * not yet painted then, throws it away (ADR-0142). */
    takeUp(aim: TypingAim): void {
        this.#dropped = this.#drops !== aim.drops ? this.#last : aim.dropped;
    }

    /** Typing aimed at a Selection the rows or the source took away since it was painted is thrown away, never
     * opened on the first cell of an order the user has not seen; the Consumer hears it once (ADR-0142, decided
     * 2026-10-08). Whether there was such an aim. */
    discarded(): boolean {
        const dropped = this.#dropped;
        if (dropped === undefined) return false;
        if (!dropped.told && dropped.focus !== undefined && (this.#grid.isEditableCell(dropped.focus) || this.waitsFor(dropped.focus))) {
            dropped.told = true;
            this.#grid.options.onEditDiscarded?.(dropped.reason);
        }
        return true;
    }

    /** What typing begun now is aimed at: the Selections dropped so far, and the last that no paint has shown yet. */
    now(): TypingAim {
        return { drops: this.#drops, dropped: this.#dropped };
    }
}
