// The Input Order (ADR-0240, ADR-0380 section 3). A verdict, or the Consumer's answer to an intent, may be a promise. While it is out
// the commit is pending: the root carries a stamp, set in the handler of the gesture that committed, so the next input's handler
// sees it however fast it follows; the editor stands read-only with its text and the keyboard; and every input made meanwhile is
// held, in the order it was made, and taken once the answer has come, against what it left. Typed fast or slow, the same inputs
// end with the same cells (spine rule 6). An Escape whose keydown sees the stamp cancels instead: an input that acts ahead of its
// turn (ADR-0240 section 12). Work placed in the order, and a step whose answer is out, hold the inputs the same way.

import { isA } from './any-window';
import { heldInputLostId } from '../chrome/refusal-words';
import {
    cancelsPending, heldEvent, heldEventTypes, heldInputOf, isClipboardKey, typedField, type HeldInput, type PendingCommit,
    type PendingDetails,
} from './pending-commit';
import { itemAt } from '../must';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';
import { inInputRoot, inProductSurface, joinedTo } from './input-root';

/** What the Input Order asks of the grid. */
export type InputOrderHost<Row> = Pick<GridHost<Row>,
    'aims' | 'copies' | 'destroyed' | 'editText' | 'heldCommands' | 'heldInputs' | 'inputRoot' | 'invalidate' | 'keyField'
    | 'labelOf' | 'live' | 'root' | 'rootKeys' | 'settled' | 'typing' | 'works'>;

// A commit's gesture that will not be taken again, as its commit did not land: a held row command it was stops being
// followed (ADR-0240's note of 2026-10-19).
function dropTrigger(trigger: HeldInput | undefined): void {
    if (trigger?.kind === 'turn') trigger.dropped?.();
}

/** The Input Order: the answer that is out, and every input made meanwhile, held in its turn. */
export class InputOrder<Row> {
    readonly #grid: InputOrderHost<Row>;
    #pending: PendingCommit<Row> | undefined;
    // The stamps given so far.
    #stamps = 0;
    // The last input the root heard ahead of everything in it: while its dispatch is under way, it is the gesture a commit made
    // in its handler waits with.
    #input: Event | undefined;
    // The gesture a commit waits with, carried from a verdict answered to the intent it raises.
    #retaking: HeldInput | undefined;
    // The inputs answered so far, and the one a Chrome slot's callback last counted (ADR-0220).
    #answered = 0;
    #inputAnswered: Event | undefined;
    // An Escape cancelled a commit, and its repeats are its own.
    #escapeCancelled = false;

    constructor(grid: InputOrderHost<Row>) {
        this.#grid = grid;
    }

    /** The commit, the step or the work whose answer is out, or none. */
    get pending(): PendingCommit<Row> | undefined {
        return this.#pending;
    }

    /** A commit's answer is out (ADR-0380 section 3). `answered` takes it, against the rows as they stand then, and says whether
     * the commit landed: the gesture that made it is then taken again, where `retake` allows, and the held inputs after it.
     * `failed` takes back what an answer that failed leaves, and the failure is rethrown once they are taken. */
    pend<T>(answer: PromiseLike<T>, pending: PendingDetails<Row>, retake: boolean, answered: (value: T) => boolean, failed?: () => void): void {
        const input = this.#input;
        const trigger: HeldInput | undefined = !retake ? undefined
            : this.#retaking ?? (input !== undefined && input.eventPhase !== Event.NONE ? heldEvent(input) : undefined);
        // The field that holds the keyboard takes no input of its own either, so no IME starts in it meanwhile.
        const holder = typedField(this.#grid.heldInputs.keyboardHolder());
        const stilled = holder === undefined || (pending.edit !== undefined && this.#grid.editText.holds(pending.edit, holder)) ? undefined : holder;
        const out = this.stand({ ...pending, trigger, stilled }, true);
        // oxlint-disable-next-line ex-grid/no-catch -- a failed answer holds nothing: the inputs are taken, and the failure rethrown
        void Promise.resolve(answer).then(value => {
            if (!this.unpend(out)) return;
            if (out.cancelling === true) {
                // The cancel came after the handler had answered (ED-34): its answer is taken, the gesture that made the
                // commit keeps no meaning, as the Escape's turn closes nothing, and which happened is said.
                let landed = false;
                try {
                    landed = answered(value);
                    out.answeredBeforeCancel?.(landed);
                } finally {
                    this.afterAnswer(out, false);
                }
                return;
            }
            this.#retaking = out.trigger;
            let landed = false;
            try {
                landed = answered(value);
            } finally {
                this.#retaking = undefined;
                this.afterAnswer(out, landed);
            }
        }, (error: unknown) => {
            if (!this.unpend(out)) return;
            if (out.cancelling === true && error === out.controller.signal.reason) {
                // The cancel came in time: nothing was written, and it is said as a cancel is (ED-34).
                try {
                    out.cancelled();
                } finally {
                    this.afterAnswer(out, false);
                }
                return;
            }
            try {
                failed?.();
            } finally {
                this.afterAnswer(out, false);
            }
            throw error;
        });
    }

    /** An answer is out from now on, and every input made until it has come is held behind it. A commit's is named by the root's
     * stamp (ADR-0380 section 3). */
    stand(answer: Omit<PendingCommit<Row>, 'stamp' | 'held'>, isCommit = false): PendingCommit<Row> {
        this.#stamps += 1;
        const out: PendingCommit<Row> = { ...answer, stamp: this.#stamps, held: [] };
        this.#pending = out;
        if (isCommit) this.#grid.root.setAttribute('data-ex-pending-commit', String(out.stamp));
        this.#mark(out, true);
        this.#grid.settled.show(false);
        this.#grid.invalidate();
        return out;
    }

    /** The answer is in, or the commit cancelled: the stamp goes, and the editor takes input again. False where the
     * commit was no longer pending: cancelled already, its editor taken away, or the grid destroyed. */
    unpend(out: PendingCommit<Row>): boolean {
        if (this.#pending !== out || this.#grid.destroyed) return false;
        this.#pending = undefined;
        this.#grid.root.removeAttribute('data-ex-pending-commit');
        this.#mark(out, false);
        this.#grid.invalidate();
        return true;
    }

    // The editor of a Pending Commit, and the field that holds the keyboard, take no input of their own, and the
    // editor says it is busy (ADR-0380 section 3).
    #mark(out: PendingCommit<Row>, pending: boolean): void {
        // The Keyboard Field goes back to what its cell takes, which the row that came meanwhile may have settled.
        if (out.stilled !== undefined) out.stilled.readOnly = pending || (out.stilled === this.#grid.keyField && !this.#grid.typing.takesText());
        const edit = out.edit;
        if (edit === undefined) return;
        const field = this.#grid.editText.field(edit);
        if (field !== undefined) field.readOnly = pending;
        if (pending) edit.element.setAttribute('aria-busy', 'true');
        else edit.element.removeAttribute('aria-busy');
        edit.slot?.review();
    }

    /** What an answer leaves to take: the gesture, where the commit landed, and the inputs held behind it. A commit
     * that goes on pending, its intent now out, keeps them waiting. */
    afterAnswer(out: PendingCommit<Row>, landed: boolean): void {
        const next = this.#pending;
        if (next !== undefined) {
            next.held.push(...out.held);
            if (next.trigger !== out.trigger) dropTrigger(out.trigger);
            return;
        }
        if (!landed) dropTrigger(out.trigger);
        this.#takeAgain(landed && out.trigger !== undefined ? [out.trigger, ...out.held] : out.held);
    }

    /** Runs what a held turn asks, the turn being what an answer it has to wait for takes again. */
    retakenAs<Answer>(turn: HeldInput, run: () => Answer): Answer {
        const retaking = this.#retaking;
        this.#retaking = turn;
        try {
            return run();
        } finally {
            this.#retaking = retaking;
        }
    }

    /** Whether the answer out takes this turn again once it lands. */
    pendingOn(turn: HeldInput): boolean {
        return this.#pending?.trigger === turn;
    }

    // The held inputs taken in their order. One that makes another commit pending holds the rest behind it. Those that
    // could not be taken are said, once.
    #takeAgain(inputs: readonly HeldInput[]): void {
        let lost = false;
        for (let i = 0; i < inputs.length && !this.#grid.destroyed; i++) {
            const next = this.#pending;
            if (next !== undefined) {
                next.held.push(...inputs.slice(i));
                break;
            }
            if (!this.#grid.heldInputs.take(itemAt(inputs, i))) lost = true;
        }
        this.#grid.aims.heldTaken();
        if (this.#grid.destroyed) return;
        if (lost) this.#grid.live.sayRefusal(this.#grid.labelOf(heldInputLostId));
        this.#grid.settled.look();
    }

    /** Hears every input ahead of the grid's own listeners, on the Input Root and on the surfaces that joined it from elsewhere
     * on the page (ADR-0784), now and while the grid stands: a Pending Commit holds it first (ADR-0380 section 3), and what is
     * made on the product's surfaces around the grid too (ADR-0240). */
    hear(): void {
        const { surfaces, heardBy } = joinedTo(this.#grid.inputRoot);
        for (const around of [this.#grid.inputRoot, ...surfaces]) this.#hearOn(around, true);
        heardBy.add(this.#hearOn);
    }

    /** The grid goes, and hears no input any more. */
    stopHearing(): void {
        const { surfaces, heardBy } = joinedTo(this.#grid.inputRoot);
        heardBy.delete(this.#hearOn);
        for (const around of [this.#grid.inputRoot, ...surfaces]) this.#hearOn(around, false);
    }

    readonly #hearOn = (around: HTMLElement, hear: boolean): void => {
        if (hear) {
            for (const type of heldEventTypes) around.addEventListener(type, this.#onInput, true);
            around.addEventListener('focusin', this.#grid.heldInputs.onPressFocused, true);
            around.addEventListener('dragstart', this.#grid.heldInputs.onDragStarted, true);
            return;
        }
        for (const type of heldEventTypes) around.removeEventListener(type, this.#onInput, true);
        around.removeEventListener('focusin', this.#grid.heldInputs.onPressFocused, true);
        around.removeEventListener('dragstart', this.#grid.heldInputs.onDragStarted, true);
    };

    // Every input on the Input Root, heard ahead of everything in it; one not in this grid's order passes. With no
    // commit pending an input in the grid is noted as the input under way, and one on a surface around it is that
    // surface's; while one is, it is held in its turn, nothing inside hearing it and the browser's own meaning
    // prevented, and an Escape cancels the commit instead. A move with no button down is the hover's, and passes. A clipboard
    // key keeps its default, which is the copy, cut or paste event held in its turn after it.
    readonly #onInput = (event: Event): void => {
        const pending = this.#pending;
        if (!this.#holds(event)) return;
        if (pending === undefined) {
            if (isA(event.target, 'Node') && this.#grid.root.contains(event.target)) this.#input = event;
            // The repeats of an Escape that cancelled are that Escape's, and close nothing (ADR-0012).
            if (isA(event, 'KeyboardEvent') && event.type === 'keydown') {
                if (event.repeat && event.key === 'Escape' && this.#escapeCancelled) {
                    event.stopImmediatePropagation();
                    event.preventDefault();
                    return;
                }
                if (!event.repeat) this.#escapeCancelled = false;
            }
            return;
        }
        if (isA(event, 'MouseEvent') && event.type === 'mousemove' && event.buttons === 0) return;
        event.stopImmediatePropagation();
        // The release of a press let through for its drag: the focus its default made is the product's again to hear.
        if (event.type === 'mouseup') this.#grid.heldInputs.pressReleased();
        // Cancellable work placed is what the stamp names, so an Escape cancels it first, behind a commit too (ADR-0240
        // section 12); with none, a commit's Escape cancels the commit, and work no Escape cancels holds it as a key.
        const workPlaced = this.#grid.works.cancellable !== undefined;
        if (cancelsPending(event) && (workPlaced || pending.phase !== 'work')) {
            event.preventDefault();
            // The repeats of an Escape that cancelled such work do nothing at all.
            if (workPlaced && isA(event, 'KeyboardEvent') && event.repeat) return;
            this.#escapeCancelled = true;
            this.#grid.rootKeys.answerEscape();
            if (workPlaced) this.#grid.works.cancel(pending);
            else this.#cancel(pending);
            return;
        }
        if (!this.#grid.heldInputs.letThrough(event) && event.cancelable && !isClipboardKey(event)) event.preventDefault();
        if (isA(event, 'MouseEvent') && this.#grid.heldCommands.hold(event, pending)) return;
        pending.held.push(heldInputOf(event));
    };

    // Whether an input is in this grid's order (ADR-0240 ticket 04): any made in the grid; on the product's surfaces
    // around it, in its Input Root and not inside another grid's or another Input Root, a key, typed text or a
    // clipboard command, and a press only on a control that claims it (`data-ex-claims`), as the C# script holds
    // them. A press on any other control there keeps its own default, which a press taken again could not bring about.
    #holds(event: Event): boolean {
        const { target } = event;
        if (!isA(target, 'Node')) return false;
        // The button that cancels a copy is pressed while what waits for the copy holds every other input (ADR-0980).
        if (this.#grid.copies.notice.holds(target)) return false;
        if (this.#grid.root.contains(target)) return true;
        if (!inProductSurface(this.#grid.root, this.#grid.inputRoot, target)) return false;
        if (!isA(event, 'MouseEvent')) return true;
        const element = isA(target, 'Element') ? target : target.parentElement;
        const claimant = element?.closest('[data-ex-claims]');
        return claimant !== null && claimant !== undefined && inInputRoot(this.#grid.inputRoot, claimant);
    }

    /** The grid goes: a commit pending is cancelled, nothing is to be written, and its held inputs go with it. */
    giveUp(): void {
        this.#pending?.controller.abort();
        this.#pending = undefined;
    }

    /** An editor taken away under its verdict's answer, its rows or columns gone (ADR-0011): nothing is to be written, the answer
     * is not taken, and the inputs held behind it are taken once the end has been told, the gesture with them, as a discard at
     * once lets it keep its meaning. */
    editTakenAway(edit: OpenEdit<Row>): void {
        const pending = this.#pending;
        if (pending?.edit !== edit || !this.unpend(pending)) return;
        pending.controller.abort();
        queueMicrotask(() => {
            if (!this.#grid.destroyed) this.afterAnswer(pending, true);
        });
    }

    // Escape on a Pending Commit (ADR-0380 section 3). Its keydown saw the stamp, so the answer has not been taken:
    // the signal is aborted, nothing is written, and the cancel is said. The editor stays with the text, the inputs
    // held before the Escape are taken in it, and the Escape's own turn closes nothing, its repeats included.
    #cancel(pending: PendingCommit<Row>): void {
        // A handler that answers a cancel says whether it came in time (ED-34): the signal is aborted and the commit
        // stays pending, holding the inputs after the Escape, until it settles. A second Escape meanwhile adds nothing.
        if (pending.phase === 'intent' && pending.answersCancel?.() === true) {
            if (pending.cancelling === true) return;
            pending.cancelling = true;
            pending.controller.abort();
            return;
        }
        if (!this.unpend(pending)) return;
        pending.controller.abort();
        pending.cancelled();
        dropTrigger(pending.trigger);
        this.#takeAgain(pending.held);
    }

    /** Whether an answer is out, the inputs made meanwhile held behind it (ADR-0380 section 3). */
    get answerOut(): boolean {
        return this.#pending !== undefined;
    }

    /** Whether what is pending is painted and said as under way: a paste or a fill the Consumer still writes. */
    get underWay(): boolean {
        return this.#pending?.underWay === true;
    }

    /** How many inputs the grid has answered (ADR-0220). */
    get answered(): number {
        return this.#answered;
    }

    /** An input was answered (ADR-0220). */
    count(): void {
        this.#answered += 1;
    }

    /** An input was answered, and what it changed is owed a pass. */
    readonly answer = (): void => {
        this.count();
        this.#grid.invalidate();
    };

    /** An input was answered by a Chrome slot's contents, which may call back twice for one input: a key resolved, then the
     * command it runs invoked. The input the root heard is counted once (ADR-0220). */
    readonly answerInput = (): void => {
        const input = this.#input;
        if (input !== undefined && input === this.#inputAnswered) return;
        this.#inputAnswered = input;
        this.answer();
    };

    /** An input that reaches the grid as a call while an answer is out — a step a Chrome slot's contents asked for, or
     * one of their changes, which no held event carried: taken in its place, behind the inputs held so far (ADR-0240
     * section 3). True when it was placed there; false when nothing is out, and the caller takes it now. */
    stepInTurn(step: () => void): boolean {
        const pending = this.#pending;
        if (pending === undefined) return false;
        pending.held.push({ kind: 'turn', take: step });
        return true;
    }

    /** A Find or error step's answer is out (ADR-0240 section 3, ADR-0451): every input made meanwhile is held, in its
     * order, and taken once the answer has landed, so a step taken straight after another starts from where the first
     * landed, and a tick or a typed letter after a step leaves the step as it was asked, however long the answer takes
     * (spine rule 6). It is no commit: the root carries no Pending Commit stamp, only no Settled Mark. An Escape whose
     * keydown sees it cancels the step, which moves nothing and closes nothing (ADR-0240 section 12). A step given up
     * otherwise, by the panel closing or the grid going, holds nothing from that moment on. */
    pendStep(landed: PromiseLike<void>, stepping: AbortController, cancelled: () => void): void {
        if (stepping.signal.aborted || this.#grid.destroyed) return;
        const stilled = typedField(this.#grid.heldInputs.keyboardHolder());
        const out = this.stand({ controller: stepping, edit: undefined, phase: 'step', trigger: undefined, cancelled, stilled });
        const release = (): void => {
            if (this.unpend(out)) this.afterAnswer(out, false);
        };
        // Given up where the panel closes or another answer lands: the inputs held behind it are taken once what gave
        // it up has run, not inside it.
        stepping.signal.addEventListener('abort', () => { queueMicrotask(release); }, { once: true });
        // oxlint-disable-next-line ex-grid/no-catch -- a failed step holds nothing: the inputs are taken, and the failure rethrown
        void Promise.resolve(landed).then(release, (error: unknown) => {
            release();
            throw error;
        });
    }
}
