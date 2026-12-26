// A click on a row's button or checkbox, held behind earlier input (ADR-0240's note of 2026-10-19). Its row is noted at the click
// and followed while it waits, never looked for again in the DOM, where another row's button may stand by its turn.

import { isA } from './any-window';
import type { HeldInput, PendingCommit } from './pending-commit';
import type { GridHost } from './grid-host';
import type { PressedRow } from './pressed-row';

/** What a click held on a row's button or checkbox asks of the grid. */
export type HeldRowCommandsHost<Row> = Pick<GridHost<Row>,
    'buttons' | 'commits' | 'inputOrder' | 'markPresses' | 'pressedRows'>;

/** A row Action or row Mark click held behind earlier input (ADR-0240's note of 2026-10-19): the row it was made
 * on, whether that row has left the Window while it waited, and what it does at its turn. */
interface HeldRowCommand<Row> {
    readonly pressed: PressedRow<Row>;
    left: boolean;
    readonly act: (pressed: PressedRow<Row>, left: boolean) => void;
}

/** Holds a click on a row's button or checkbox for its turn in the Input Order, on the row it was made on. */
export class HeldRowCommands<Row> {
    readonly #grid: HeldRowCommandsHost<Row>;
    // Row Action and row Mark clicks held behind earlier input, each with the row it was made on, noted at the click,
    // and whether that row has left the Window since: one that left is refused at its turn, though it came back
    // (ADR-0240's note of 2026-10-19).
    readonly #held = new Set<HeldRowCommand<Row>>();

    constructor(grid: HeldRowCommandsHost<Row>) {
        this.#grid = grid;
    }

    /** A row Action or row Mark click held behind earlier input (ADR-0240's note of 2026-10-19): its row is noted now,
     * at the click, with a Mark's painted state, as is the row of its press, and followed while it waits; at its turn it
     * acts on that row, or is refused where the row left the Window meanwhile. Never looked for again in the DOM,
     * where another row's button may stand by then. Its press and release are held as any are, and mean nothing more
     * at their turn. True where the click was one of these, and is taken care of. */
    hold(event: MouseEvent, pending: PendingCommit<Row>): boolean {
        const target = event.target;
        if (!isA(target, 'Element')) return false;
        if (event.type === 'mousedown') {
            this.#grid.buttons.onPress(event);
            this.#grid.markPresses.onPress(event);
            return false;
        }
        const click = event.type === 'click' ? this.#grid.buttons.clicked(target) ?? this.#grid.markPresses.clicked(target) : undefined;
        if (click === undefined) return false;
        this.#grid.buttons.dropPress();
        this.#grid.markPresses.dropPress();
        const pressed = click.pressed ?? this.#grid.pressedRows.of(target);
        if (pressed === undefined) return true;
        // A row the Window no longer holds at the click is lost already, though its button is still painted.
        const command: HeldRowCommand<Row> = { pressed, left: this.#grid.pressedRows.hasLeft(pressed), act: click.act };
        this.#held.add(command);
        pending.held.push(this.#turn(command));
        return true;
    }

    // A held row command's turn. An open edit is committed first, as for a click made now: a commit whose answer is out
    // keeps the command, followed still, as the gesture it takes again once it lands.
    #turn(command: HeldRowCommand<Row>): HeldInput {
        const turn: HeldInput = {
            kind: 'turn',
            take: () => {
                const committed = this.#grid.inputOrder.retakenAs(turn, () => this.#grid.commits.forRowCommand());
                // A commit whose answer is out takes this turn again once it lands; one held by a Reject or a refusal
                // ends the command, which keeps no meaning of its own.
                if (!committed && this.#grid.inputOrder.pendingOn(turn)) return;
                this.#held.delete(command);
                if (!committed) return;
                command.act(command.pressed, command.left);
            },
            dropped: () => { this.#held.delete(command); },
        };
        return turn;
    }

    /** The grid goes, and what waited with it. */
    forget(): void {
        this.#held.clear();
    }

    /** A new Window: a held row command whose row it no longer holds has lost it for good (ADR-0240's note of
     * 2026-10-19). One made on what a replaced source painted is refused as that at its turn. */
    noteRowsLeft(): void {
        for (const command of this.#held) {
            if (!command.left && this.#grid.pressedRows.hasLeft(command.pressed)) command.left = true;
        }
    }
}
