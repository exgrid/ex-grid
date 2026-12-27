// A wait that ends once the user has done nothing for a while: a wheel come to rest, a finger held, typing paused. What the user does ends such a wait
// early, and a page that was busy hears of it late: a timer that ran out meanwhile is called first, and a wheel's turn is heard up to three frames after it.
// Judged by a plain timer, the user has rested while what they did is still on its way, so what comes of it depends on how busy the page was (spine rule 6;
// ADR-0451, "A rest the page was too busy to disturb").

/** What a wait is timed by. */
export interface RestClock {
    /** Now, in milliseconds, on a clock that only moves forward. */
    now(): number;
    /** Calls `callback` once, `milliseconds` from now; the answer cancels the call if it has not run. */
    setTimer(callback: () => void, milliseconds: number): () => void;
}

/** How long the page listens at a time, in milliseconds. */
const listenMs = 20;

/** How late it may be called again and still have been free to listen, in milliseconds: a frame. */
const lateMs = 16;

/** How many times in a row it has listened undisturbed when the wait is over: for five frames in all, and three bring what was done while it was busy. */
const undisturbed = 4;

/** How many times it listens at most, so that the wait ends on a page that is never free. */
const atMost = 12;

/**
 * Calls `run` once `milliseconds` have passed, 80 at the least, and the page was free to hear the user for the last 80 of them. Where it was busy it
 * listens again first; on a page that is free the wait is `milliseconds` and no longer. The answer cancels it: called as the user does something.
 */
export function onceRested(clock: RestClock, milliseconds: number, run: () => void): () => void {
    let heard = 0;
    let left = atMost;
    // oxlint-disable-next-line ex-grid/no-timer-for-rest -- what onceRested is made of
    let cancel = clock.setTimer(listen, milliseconds - (undisturbed * listenMs));
    function listen(): void {
        const from = clock.now();
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- what onceRested is made of
        cancel = clock.setTimer(() => {
            left -= 1;
            heard = clock.now() - from > listenMs + lateMs ? 0 : heard + 1;
            if (heard === undisturbed || left === 0) run();
            else listen();
        }, listenMs);
    }
    return () => { cancel(); };
}
