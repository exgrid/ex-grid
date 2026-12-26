// How a write paces itself, as a read does (ADR-0064): in slices of 30 ms, letting a browser paint between them, and
// seeing a cancellation at each.

/** Paces a write in slices sized by time. */
export class Slices {
    readonly #signal: AbortSignal | undefined;
    readonly #onSlice: () => void;
    #start = performance.now();

    /** `onSlice` is told at the end of every slice. */
    constructor(signal: AbortSignal | undefined, onSlice: () => void) {
        this.#signal = signal;
        this.#onSlice = onSlice;
        signal?.throwIfAborted();
    }

    /** A point between batches of rows: when the slice has spent its time, tells `onSlice` and gives the page a turn. */
    async turn(): Promise<void> {
        this.#signal?.throwIfAborted();
        if (performance.now() < this.#start + 30) return;
        this.#onSlice();
        await new Promise<void>(resolve => {
            setTimeout(resolve, 0);
        });
        this.#signal?.throwIfAborted();
        this.#start = performance.now();
    }
}
