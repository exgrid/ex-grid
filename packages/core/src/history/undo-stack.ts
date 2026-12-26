// The undo stack ADR-0007 promised to bundle, built by ADR-0790. The Consumer makes it and owns it: it is one stack for
// whatever the Consumer hands it to, so a row added by a dialog and a cell edited in the grid are undone in the order
// they happened.

import { isThenable } from '../thenable';
import { itemAt } from '../must';
import type { GridHistory, GridStepDirection, GridStepOutcome, GridStepRefusal } from './grid-history';

/** How a {@link GridUndoStack} is made. */
export interface GridUndoStackOptions {
    /** The most steps it holds, the oldest dropped past it. Every step unless given, as ExSheet holds them. */
    readonly limit?: number;
}

/**
 * A step of the Consumer's own (ADR-0790 section 5): something done outside the grid's source, a row added by a dialog, or
 * an edit a server holds. Each half may answer a promise, and is waited for, and may answer a refusal: then nothing of
 * the step is done, and it is dropped.
 */
export interface GridUndoStep {
    /** Takes it back. */
    undo(): GridStepRefusal | void | PromiseLike<GridStepRefusal | void>;
    /** Does it again. */
    redo(): GridStepRefusal | void | PromiseLike<GridStepRefusal | void>;
}

/** What taking a part answers: why it was not taken, or what is to run once the stack has moved.
 * @internal */
export type PartTaken = GridStepRefusal | (() => void) | undefined;

/** A part of a step, as the stack holds it.
 * @internal */
export interface StepPart {
    /** Asked of every part before any is taken, where the part can say without doing it. */
    check?(direction: GridStepDirection): GridStepRefusal | undefined;
    /** Takes it. `puttingBack` where the step it was taken in was refused or failed, and it goes back to where it was. */
    take(direction: GridStepDirection, puttingBack: boolean): PartTaken | PromiseLike<PartTaken>;
    /** The step it is part of has been made: nothing is added to it any more. */
    sealed?(): void;
}

const nothing: GridStepOutcome = Object.freeze({ kind: 'nothing' });
const done: GridStepOutcome = Object.freeze({ kind: 'done' });

/**
 * The bundled undo stack (ADR-0790). Hand the same object to `GridSource.from(rows, { history })`, which records the
 * user's writes in it, and to the grid's `history`, which asks it on Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z:
 *
 * ```ts
 * const history = new GridUndoStack();
 * const source = GridSource.from(rows, { rowKey: row => row.id, history });
 * ```
 *
 * A step is one gesture, however many rows it wrote. A new step empties what could be redone. Live data is no step.
 */
export class GridUndoStack implements GridHistory {
    readonly #limit: number;
    readonly #undo: (readonly StepPart[])[] = [];
    readonly #redo: (readonly StepPart[])[] = [];
    readonly #listeners = new Set<() => void>();
    // The step being recorded, and how many `asOneStep` it is inside.
    #open: StepPart[] | undefined;
    #depth = 0;
    // True while a part is being taken, up to what it answers: what it writes meanwhile is no step.
    #stepping = false;
    // The step whose answer is out, settled once it is in; and how many times the stack was written to or emptied.
    #underWay: Promise<void> | undefined;
    #written = 0;
    #cleared = 0;
    // What the listeners were last told can be undone and redone.
    #said = 'false false';

    constructor({ limit = Number.POSITIVE_INFINITY }: GridUndoStackOptions = {}) {
        if (limit !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(limit) || limit < 1)) {
            throw new RangeError(`An undo stack holds a whole number of steps, at least 1, not ${String(limit)} (ADR-0790).`);
        }
        this.#limit = limit;
    }

    /** Whether there is a step to undo. False while a step is still being made. */
    get canUndo(): boolean {
        return this.#undo.length > 0 && this.#depth === 0;
    }

    /** Whether there is a step to redo. False while a step is still being made. */
    get canRedo(): boolean {
        return this.#redo.length > 0 && this.#depth === 0;
    }

    /**
     * Undoes the last step: everything it wrote, or nothing of it. One that cannot be taken back, a row it wrote having
     * been changed since, is refused by the row and the column that stopped it, and dropped, so the next undo reaches
     * the step before. One that fails leaves the stack, and what it had taken back, as they were.
     *
     * Answers at once where every part of the step does, and a promise where one of them has to be waited for. Asked
     * again meanwhile, it takes the step before once that one is done, so two presses undo two steps however fast.
     */
    undo(): GridStepOutcome | Promise<GridStepOutcome> {
        return this.#take('undo');
    }

    /** Does again the step last undone, under the same rules. */
    redo(): GridStepOutcome | Promise<GridStepOutcome> {
        return this.#take('redo');
    }

    /** Records a step of the Consumer's own, already done. Inside `asOneStep` it joins the step being made. What a step
     * writes as it is undone or redone is not recorded; one that waits for a server hands what comes back to the
     * source as `by: 'undo'`, which is never recorded, or has a source that fetches read it (`readRestored`). */
    record(step: GridUndoStep): void {
        this.recordPart({ take: direction => whenSettled(direction === 'undo' ? step.undo() : step.redo(), refusalIn) });
    }

    /**
     * Runs `write` and answers what it answers; everything recorded meanwhile is one step, until it settles where it
     * answers a promise. Inside another, it is part of that one. One that fails leaves what was written as a step, since
     * those rows were written; one that writes nothing makes no step.
     */
    asOneStep<T>(write: () => T): T {
        if (this.#stepping) return write();
        this.#depth += 1;
        let answer: T;
        try {
            answer = write();
        } catch (error) {
            this.#close();
            throw error;
        }
        if (!isThenable(answer)) {
            this.#close();
            return answer;
        }
        // Told only of a step still being made: a button that went disabled and back within one call would drop the
        // keyboard that is on it.
        this.#tellMoved();
        // oxlint-disable-next-line ex-grid/no-catch -- the failure is the caller's, who holds the promise; the step closes either way
        void answer.then(() => { this.#close(); }, () => { this.#close(); });
        return answer;
    }

    /** Forgets every step, for a page that shows other data. */
    clear(): void {
        if (this.#undo.length === 0 && this.#redo.length === 0 && this.#open === undefined) return;
        this.#cleared += 1;
        this.#undo.length = 0;
        this.#redo.length = 0;
        if (this.#open !== undefined) this.#open = [];
        this.#notify();
    }

    /** Hears every change to what can be undone and redone; the answer stops hearing. Bound to the stack, so a component
     * hands it on as it is: `useSyncExternalStore(history.subscribe, () => history.canUndo)`. */
    readonly subscribe = (listener: () => void): (() => void) => {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    };

    /** Whether what is written now is a step of the user's, and not one being undone or redone.
     * @internal */
    get records(): boolean {
        return !this.#stepping;
    }

    /** The parts of the step being made, for a source that adds to its own.
     * @internal */
    get openParts(): readonly StepPart[] {
        return this.#open === undefined ? noParts : this.#open;
    }

    /** Records a part of a step: of the one being made, or a step by itself.
     * @internal */
    recordPart(part: StepPart): void {
        if (this.#stepping) return;
        if (this.#depth > 0) {
            if (this.#open === undefined) this.#open = [part];
            else this.#open.push(part);
            return;
        }
        this.#push([part]);
    }

    #push(step: readonly StepPart[]): void {
        for (const part of step) part.sealed?.();
        this.#undo.push(step);
        this.#written += 1;
        if (this.#undo.length > this.#limit) this.#undo.shift();
        this.#redo.length = 0;
        this.#notify();
    }

    #close(): void {
        this.#depth -= 1;
        if (this.#depth === 0) {
            const made = this.#open;
            this.#open = undefined;
            if (made !== undefined && made.length > 0) {
                this.#push(made);
                return;
            }
        }
        this.#tellMoved();
    }

    #could(): string {
        return `${String(this.canUndo)} ${String(this.canRedo)}`;
    }

    // Told only where the answer moved since the listeners were last told: a step of no write is not heard.
    #tellMoved(): void {
        if (this.#could() !== this.#said) this.#notify();
    }

    #take(direction: GridStepDirection): GridStepOutcome | Promise<GridStepOutcome> {
        if (this.#stepping) throw new Error('A step is being undone or redone, and takes no other inside it (ADR-0790).');
        const underWay = this.#underWay;
        if (underWay !== undefined) return underWay.then(() => this.#take(direction));
        const [from, to] = direction === 'undo' ? [this.#undo, this.#redo] : [this.#redo, this.#undo];
        const step = from.at(-1);
        if (step === undefined || this.#depth > 0) return nothing;
        const parts = direction === 'undo' ? step.toReversed() : step;
        const refused = this.#checked(parts, direction);
        // Out of the stack while it is taken, so what is written meanwhile stands above where it was.
        from.pop();
        const place = from.length;
        const written = this.#written;
        const cleared = this.#cleared;
        const after: (() => void)[] = [];
        const settled = (refusal: GridStepRefusal | undefined): GridStepOutcome => {
            // A write made while the step was out came after it, and empties what could be redone, as any write does.
            if (refusal === undefined && this.#cleared === cleared) {
                if (direction === 'redo') {
                    to.splice(Math.max(0, to.length - (this.#written - written)), 0, step);
                    if (to.length > this.#limit) to.shift();
                } else if (this.#written === written) to.push(step);
            }
            this.#notify();
            if (refusal !== undefined) return refusal;
            for (const told of after) told();
            return done;
        };
        const failed = (): void => {
            // As it was: the step back in its place, unless what was written meanwhile emptied what could be redone.
            if (this.#cleared === cleared && (direction === 'undo' || this.#written === written)) from.splice(Math.min(place, from.length), 0, step);
            this.#notify();
        };
        if (refused !== undefined) return settled(refused);
        let answer: GridStepRefusal | undefined | PromiseLike<GridStepRefusal | undefined>;
        try {
            answer = this.#takeFrom(0, parts, direction, after);
        } catch (error) {
            failed();
            throw error;
        }
        if (!isThenable(answer)) return settled(answer);
        const answered = async (): Promise<GridStepOutcome> => {
            let refusal: GridStepRefusal | undefined;
            try {
                refusal = await answer;
            } catch (error) {
                this.#underWay = undefined;
                failed();
                throw error;
            }
            this.#underWay = undefined;
            return settled(refusal);
        };
        const outcome = answered();
        // oxlint-disable-next-line ex-grid/no-catch -- the one who asked for the step hears its failure; the next step waits for its end alone
        this.#underWay = outcome.then(() => undefined, () => undefined);
        this.#notify();
        return outcome;
    }

    // Every part that can say so before anything is done is asked first: most refusals then write nothing at all.
    #checked(parts: readonly StepPart[], direction: GridStepDirection): GridStepRefusal | undefined {
        for (const part of parts) {
            const refusal = this.#within(() => part.check?.(direction));
            if (refusal !== undefined) return refusal;
        }
        return undefined;
    }

    // The parts from `start` on, in turn, waiting for one that answers later. One that refuses or fails has those before it
    // put back, last first: a step is taken whole or not at all.
    #takeFrom(start: number, parts: readonly StepPart[], direction: GridStepDirection, after: (() => void)[]): GridStepRefusal | undefined | PromiseLike<GridStepRefusal | undefined> {
        for (let at = start; at < parts.length; at += 1) {
            const part = itemAt(parts, at);
            const back = (): void | PromiseLike<void> => this.#putBack(at - 1, parts, direction === 'undo' ? 'redo' : 'undo');
            const taken = (said: PartTaken): GridStepRefusal | undefined | PromiseLike<GridStepRefusal | undefined> => {
                if (typeof said === 'function') after.push(said);
                else if (said !== undefined) return whenSettled(back(), () => said);
                return undefined;
            };
            let said: PartTaken | PromiseLike<PartTaken>;
            try {
                said = this.#within(() => part.take(direction, false));
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- thrown again on both ways out, once the parts taken before it are put back
                const put = back();
                if (isThenable(put)) return put.then(() => { throw error; });
                throw error;
            }
            if (isThenable(said)) return this.#takeLater(said, taken, back, () => this.#takeFrom(at + 1, parts, direction, after));
            const refusal = taken(said);
            if (refusal !== undefined) return refusal;
        }
        return undefined;
    }

    async #takeLater(
        said: PromiseLike<PartTaken>, taken: (said: PartTaken) => GridStepRefusal | undefined | PromiseLike<GridStepRefusal | undefined>,
        back: () => void | PromiseLike<void>, rest: () => GridStepRefusal | undefined | PromiseLike<GridStepRefusal | undefined>,
    ): Promise<GridStepRefusal | undefined> {
        let answered: PartTaken;
        try {
            answered = await said;
        } catch (error) {
            await back();
            throw error;
        }
        const refusal = await taken(answered);
        return refusal === undefined ? rest() : refusal;
    }

    // The parts up to `last` put back, last first. One that cannot be leaves the step half taken, which is said.
    #putBack(last: number, parts: readonly StepPart[], direction: GridStepDirection): void | PromiseLike<void> {
        for (let at = last; at >= 0; at -= 1) {
            const said = this.#within(() => itemAt(parts, at).take(direction, true));
            if (isThenable(said)) return said.then(answered => {
                refusedBack(answered);
                return this.#putBack(at - 1, parts, direction);
            });
            refusedBack(said);
        }
        return undefined;
    }

    #within<T>(run: () => T): T {
        this.#stepping = true;
        try {
            return run();
        } finally {
            this.#stepping = false;
        }
    }

    #notify(): void {
        this.#said = this.#could();
        for (const listener of Array.from(this.#listeners)) listener();
    }
}

const noParts: readonly never[] = Object.freeze([]);

function refusedBack(said: PartTaken): void {
    if (said === undefined || typeof said === 'function') return;
    throw new Error('A step was refused or failed part of the way, and what it had already done could not be put back (ADR-0790).');
}

/** `next` with what `answer` settles to, at once where it is no promise. */
function whenSettled<T, R>(answer: T | PromiseLike<T>, next: (value: T) => R): R | PromiseLike<R> {
    return isThenable(answer) ? answer.then(next) : next(answer);
}

/** The refusal in what a step of the Consumer's own answered; anything else it answers says nothing. */
function refusalIn(answer: GridStepRefusal | void): GridStepRefusal | undefined {
    return typeof answer === 'object' ? answer : undefined;
}
