// Work too long for one task, done a part at a time (ADR-0980): the browser paints, scrolls and hears an Escape between the
// parts, and the work goes on where it left off.

import { defined } from './must';

/** How long a part runs before the browser has its turn, in milliseconds: short of a frame at sixty a second. */
const sliceMs = 12;

/** Answers in a task of its own, behind what the browser already has to do. A message and no timer: a page in the background
 * has its timers held back to one a second, and a copy goes on while the user is already in the window they will paste into. */
export function nextTask(): Promise<void> {
    return new Promise(resolve => {
        const { port1, port2 } = new MessageChannel();
        port1.addEventListener('message', () => {
            port1.close();
            resolve();
        }, { once: true });
        port1.start();
        port2.postMessage(undefined);
    });
}

/** Runs `steps` to their end at once, and answers what they came to. */
export function atOnce<Answer>(steps: Generator<number, Answer>): Answer {
    for (;;) {
        const step = steps.next();
        if (step.done === true) return step.value;
    }
}

/**
 * Runs `steps` a part at a time, and answers what they came to. Each step answers how much is done, which `tell` hears before
 * the browser has its turn. The first part waits for its turn too, so what says that the work is under way is there before the
 * work is. Rejects with the signal's reason once it aborts, and runs no further.
 */
export async function inSlices<Answer>(
    steps: Generator<number, Answer>, signal: AbortSignal, tell?: (done: number) => void, turn: () => Promise<void> = nextTask,
): Promise<Answer> {
    for (;;) {
        await turn();
        signal.throwIfAborted();
        const until = performance.now() + sliceMs;
        let last: number | undefined;
        do {
            const step = steps.next();
            if (step.done === true) return step.value;
            last = step.value;
        } while (performance.now() < until);
        tell?.(defined(last, 'how much a part has done'));
    }
}

/** Work done in steps that may be asked for whole at any moment: what it reads is about to change, and the rest of it is done
 * first, so what it comes to is of what stood as it began. */
export class Finishable<Answer> {
    readonly #work: Generator<number, Answer>;
    #answer: { readonly value: Answer } | undefined;

    constructor(work: Generator<number, Answer>) {
        this.#work = work;
    }

    /** The work, a step at a time. */
    *steps(): Generator<number, Answer> {
        while (this.#answer === undefined) {
            const step = this.#work.next();
            if (step.done === true) this.#answer = { value: step.value };
            else yield step.value;
        }
        return this.#answer.value;
    }

    /** Does the rest of it now. */
    finish(): void {
        this.#answer ??= { value: atOnce(this.#work) };
    }
}
