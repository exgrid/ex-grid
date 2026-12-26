// Work of the Consumer's in the Input Order (ADR-0240 sections 6 and 12, ADR-0330 section 10). A command of the Consumer's that no
// input of the grid's made (a file opened from a button outside it, a save) takes one place in the order: after every input made
// so far, before any made after it, which are held while its promise is out as they are behind a Pending Commit and taken once it
// ends, against what it left. Cancellable work is named by the stamp from the moment it is placed until it ends, and an Escape
// whose keydown sees it cancels it: the input that acts ahead of its turn, decided by what the keydown sees and never by when the
// work ends. The work decides when it lands; an Escape that came too late is answered in its own turn.

import { typedField, type PendingCommit, type GridTurn } from './pending-commit';
import { itemAt } from '../must';
import { isThenable } from '../thenable';
import type { GridHost } from './grid-host';

/** What the work placed in the Input Order asks of the grid. */
export type PlacedWorksHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'heldInputs' | 'inputOrder' | 'invalidate'>;

/** Work in the Input Order (ADR-0240 sections 6 and 12, ADR-0330 section 10), from the place it took until it ends. */
interface PlacedWork {
    /** The number the stamp names cancellable work by (`data-ex-work-placed`, `data-ex-work`). */
    readonly id: number;
    /** Handed to the work as its signal, and aborted by the Escape that cancels it. */
    readonly controller: AbortController;
    /** Says that an Escape came after the work had landed (true) or found nothing to cancel (false); none for work
     * an Escape does not cancel. */
    readonly tooLate: ((landed: boolean) => void) | undefined;
    /** Answers the caller with nothing run, for work still waiting as the grid goes. */
    readonly neverRan: () => void;
    started: boolean;
    ended: 'landed' | 'cancelled' | 'failed' | undefined;
}

/** The Consumer's work in the Input Order, from the place it took until it ends. */
export class PlacedWorks<Row> {
    readonly #grid: PlacedWorksHost<Row>;
    // The work placed and not ended, in the order it was placed, and the count that numbers each.
    #placed: PlacedWork[] = [];
    #count = 0;
    #underWay: PlacedWork | undefined;
    // Whether cancellable work's handling is being called.
    #starting = false;
    // How many pendings of work started inside a turn stand at the head of that turn's held inputs.
    readonly #heldInsideTurn = new WeakMap<PendingCommit<Row>, number>();

    constructor(grid: PlacedWorksHost<Row>) {
        this.#grid = grid;
    }

    /** The cancellable work whose turn is under way (ADR-0240 section 12), or none. */
    get underWay(): PlacedWork | undefined {
        return this.#underWay;
    }

    /** The grid's `inOrder` and a turn's, the turn's placed `within` the work it was handed to. */
    inOrder(handling: (turn: GridTurn) => void | PromiseLike<void>, within?: () => PlacedWork): Promise<void> {
        if (typeof handling !== 'function') throw new TypeError('inOrder takes the work as a function (ADR-0240).');
        return this.#put((_signal, work) => handling(this.#turnOf(work)), undefined, within?.()).then(() => undefined);
    }

    /** The grid's `cancellableInOrder` and a turn's, the turn's placed `within` the work it was handed to. */
    cancellableInOrder(
        handling: (signal: AbortSignal) => void | PromiseLike<void>, cancelledTooLate: (landed: boolean) => void, within?: () => PlacedWork,
    ): Promise<boolean> {
        if (typeof handling !== 'function' || typeof cancelledTooLate !== 'function') {
            throw new TypeError('cancellableInOrder takes the work and what says a cancel came too late, as functions (ADR-0240).');
        }
        const outer = within?.();
        if (this.#starting) {
            throw new Error('Cancellable work cannot be placed while cancellable work starts: one Escape could not say which it cancels. Place it once the work under way has ended (ADR-0240).');
        }
        return this.#put(handling, cancelledTooLate, outer);
    }

    // The turn handed to `work`: what is placed through it starts at once, inside the work's turn, while that work has
    // not ended (ADR-0240 section 6).
    #turnOf(work: PlacedWork): GridTurn {
        const within = (): PlacedWork => {
            if (work.ended !== undefined) throw new Error('This turn has ended: place the work with the grid\'s own inOrder (ADR-0240 section 6).');
            return work;
        };
        return {
            inOrder: handling => this.inOrder(handling, within),
            cancellableInOrder: (handling, cancelledTooLate) => this.cancellableInOrder(handling, cancelledTooLate, within),
        };
    }

    /** The cancellable work placed last and not ended, which the stamp names (ADR-0240 section 12), or none. */
    get cancellable(): PlacedWork | undefined {
        return this.#placed.findLast(work => work.tooLate !== undefined);
    }

    /** Work of the grid's own in its place in the order: at once where nothing is pending, else after the inputs held so far.
     * Nobody waits for its end. */
    place(work: () => void | PromiseLike<void>): void {
        void this.#put(work, undefined, undefined);
    }

    // Work in its place in the order: at once when nothing is pending or when it is placed inside a turn under way
    // (`within`), else after the inputs held so far. Placed inside a turn, it is pending, if at all, once that turn's
    // own work has ended: the inputs held meanwhile wait behind both.
    #put(handling: (signal: AbortSignal, work: PlacedWork) => void | PromiseLike<void>, tooLate: ((landed: boolean) => void) | undefined, within: PlacedWork | undefined): Promise<boolean> {
        if (this.#grid.destroyed) return Promise.resolve(false);
        return new Promise<boolean>((resolve, reject) => {
            const work: PlacedWork = {
                id: ++this.#count, controller: new AbortController(), tooLate, neverRan: () => { resolve(false); }, started: false, ended: undefined,
            };
            this.#placed.push(work);
            // The stamp names it, and stops saying an Escape leaves, from here on.
            if (tooLate !== undefined) this.#grid.invalidate();
            const start = (): void => { this.#start(work, handling, resolve, reject, within !== undefined); };
            const pending = this.#grid.inputOrder.pending;
            if (pending === undefined || within !== undefined) start();
            else pending.held.push({ kind: 'turn', take: start });
        });
    }

    // The work's turn: called with its signal, and pending while what it answers is out.
    #start(
        work: PlacedWork, handling: (signal: AbortSignal, work: PlacedWork) => void | PromiseLike<void>, resolve: (ran: boolean) => void, reject: (error: unknown) => void,
        inside: boolean,
    ): void {
        if (this.#grid.destroyed) {
            resolve(false);
            return;
        }
        work.started = true;
        const cancellable = work.tooLate !== undefined;
        if (cancellable) this.#underWay = work;
        const end = (error: unknown, failed: boolean): void => {
            const { signal } = work.controller;
            const ended = !failed ? 'landed' : signal.aborted && error === signal.reason ? 'cancelled' : 'failed';
            this.#end(work, ended);
            if (ended === 'failed') reject(error);
            else resolve(ended === 'landed');
        };
        let answer: void | PromiseLike<void>;
        const starting = this.#starting;
        this.#starting = starting || cancellable;
        try {
            answer = handling(work.controller.signal, work);
        // oxlint-disable-next-line ex-grid/no-catch -- the work's own failure is its caller's, answered through the promise
        } catch (error) {
            end(error, true);
            return;
        } finally {
            this.#starting = starting;
        }
        if (!isThenable(answer)) {
            end(undefined, false);
            return;
        }
        // Pending from here, the keyboard's field taking no input of its own meanwhile, so no IME starts in it. What the
        // handling itself left pending — work it placed, a commit it made — is taken first, and this work is pending
        // after it, if it has not ended by then.
        let out: PendingCommit<Row> | undefined;
        const pend = (): void => {
            if (work.ended !== undefined || this.#grid.destroyed) return;
            out = this.#grid.inputOrder.stand({
                controller: work.controller, edit: undefined, phase: 'work', trigger: undefined, cancelled: () => undefined, stilled: typedField(this.#grid.heldInputs.keyboardHolder()),
            });
        };
        const before = this.#grid.inputOrder.pending;
        if (before === undefined) pend();
        else if (inside) {
            // Inside a turn, it is pending as the turn ends, ahead of the inputs held while the turn was out, which wait
            // behind both (ADR-0240 section 6), and behind the work started inside it before it.
            const ahead = this.#heldInsideTurn.get(before) ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- none started inside this turn yet
            before.held.splice(ahead, 0, { kind: 'turn', take: pend });
            this.#heldInsideTurn.set(before, ahead + 1);
        } else before.held.push({ kind: 'turn', take: pend });
        const settled = (error: unknown, failed: boolean): void => {
            const pending = out;
            const unpended = pending !== undefined && this.#grid.inputOrder.unpend(pending);
            end(error, failed);
            if (unpended) this.#grid.inputOrder.afterAnswer(pending, false);
        };
        // oxlint-disable-next-line ex-grid/no-catch -- the work's failure is its caller's, rejected through the promise `#put` answers
        answer.then(() => { settled(undefined, false); }, (error: unknown) => { settled(error, true); });
    }

    /** The grid goes: work of the Consumer's is cancelled, and work still waiting never runs (ADR-0240 section 12). */
    giveUp(): void {
        const works = this.#placed;
        this.#placed = [];
        this.#underWay = undefined;
        for (const work of works) {
            work.controller.abort();
            if (!work.started) work.neverRan();
        }
    }

    // The work has ended: it leaves the stamp, and the root is no longer busy.
    #end(work: PlacedWork, ended: 'landed' | 'cancelled' | 'failed'): void {
        work.ended = ended;
        this.#placed = this.#placed.filter(placed => placed !== work);
        if (this.#underWay === work) this.#underWay = undefined;
        if (!this.#grid.destroyed) this.#grid.invalidate();
    }

    /** A plain Escape whose keydown saw cancellable work placed (ADR-0240 section 12): the work under way, else the first
     * such work not cancelled yet, is cancelled; where every one is, the Escape is answered as the first ends. Work placed
     * inside a turn starts ahead of work placed before it and still held, so the one under way is not always the first. Either
     * way it is answered in its own turn, after the work: too late where the work landed, nothing to cancel where it ended
     * otherwise than by this cancel. It does nothing else. */
    cancel(pending: PendingCommit<Row>): void {
        const placed = this.#placed.filter(work => work.tooLate !== undefined);
        const underWay = this.#underWay;
        const target = underWay !== undefined && !underWay.controller.signal.aborted ? underWay : placed.find(work => !work.controller.signal.aborted);
        const named = target ?? itemAt(placed, 0);
        target?.controller.abort();
        const tooLate = named.tooLate;
        if (tooLate === undefined) throw new Error('Internal: work an Escape names is cancellable.');
        pending.held.push({
            kind: 'turn',
            take: () => {
                const { ended } = named;
                if (ended === undefined) throw new Error('Internal: an Escape is answered after the work it named.');
                if (named === target && ended === 'cancelled') return;
                try {
                    tooLate(ended === 'landed');
                // oxlint-disable-next-line ex-grid/no-catch -- rethrown outside the order: the inputs held behind the Escape are still taken in it
                } catch (error) {
                    queueMicrotask(() => { throw error; });
                }
            },
        });
        this.#grid.invalidate();
    }
}
