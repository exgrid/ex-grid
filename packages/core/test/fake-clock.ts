// A clock a test drives, as C#'s FakeTimeProvider is driven: time moves only when the test moves it. Advanced, it jumps, as it does for a page that was
// busy meanwhile: the timers due by then run in the order they are due, each seeing the time advanced to. Passed, each runs when it is due.
import type { GridClock } from '../src/source/grid-clock';

interface Timer {
    readonly at: number;
    readonly order: number;
    readonly callback: () => void;
    cancelled: boolean;
}

export class FakeClock implements GridClock {
    #now = 0;
    #order = 0;
    #timers: Timer[] = [];

    now(): number {
        return this.#now;
    }

    setTimer(callback: () => void, milliseconds: number): () => void {
        const timer: Timer = { at: this.#now + milliseconds, order: this.#order++, callback, cancelled: false };
        this.#timers.push(timer);
        return () => { timer.cancelled = true; };
    }

    /** How many timers are armed and not yet run or cancelled. */
    get pending(): number {
        return this.#timers.filter(timer => !timer.cancelled).length;
    }

    /** Lets the time pass on a page that is free: every timer due by then runs when it is due, a timer armed by one of them included. */
    pass(milliseconds: number): void {
        const until = this.#now + milliseconds;
        for (;;) {
            const next = Math.min(...this.#timers.filter(timer => !timer.cancelled).map(timer => timer.at));
            if (next > until) break;
            this.advance(Math.max(0, next - this.#now));
        }
        this.#now = until;
    }

    /** Moves the time on, then runs every timer due by then, a timer armed by one of them included. */
    advance(milliseconds: number): void {
        this.#now += milliseconds;
        for (;;) {
            this.#timers = this.#timers.filter(timer => !timer.cancelled);
            const [next] = this.#timers.filter(timer => timer.at <= this.#now).toSorted((a, b) => (a.at === b.at ? a.order - b.order : a.at - b.at));
            if (next === undefined) return;
            next.cancelled = true;
            next.callback();
        }
    }
}
