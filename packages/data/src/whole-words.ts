// 64-bit integers written as the two 32-bit words each is held in. A read of a million rows makes a bigint of none of
// them, which is most of what it would otherwise collect.

/** Where a 64-bit integer's low word lies among its two: first on every platform a browser runs on. */
const lowWord = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1 ? 0 : 1;

const word = 0x1_0000_0000;

/** Room for the 64-bit integers of a batch. */
export class WholeWords {
    readonly values: BigInt64Array;
    readonly #words: Uint32Array;

    constructor(length: number) {
        this.values = new BigInt64Array(length);
        this.#words = new Uint32Array(this.values.buffer);
    }

    /** Sets `value`, an integer a double holds exactly. */
    setSafe(at: number, value: number): void {
        const high = Math.floor(value / word);
        // A negative high word is kept modulo 2^32, which is its two's complement.
        this.#words[at * 2 + lowWord] = value - high * word;
        this.#words[at * 2 + 1 - lowWord] = high;
    }

    /** Sets the integer whose two's complement `low` and `high` are the halves of. */
    setWords(at: number, low: number, high: number): void {
        this.#words[at * 2 + lowWord] = low;
        this.#words[at * 2 + 1 - lowWord] = high;
    }

    /** Sets `seconds` × 10,000,000 + `fraction`: a date's ticks, from its whole seconds, below 2^39, and the ticks
     * past them. A double does not hold the product exactly, so the seconds are multiplied sixteen bits apart. */
    setTicks(at: number, seconds: number, fraction: number): void {
        const upper = Math.floor(seconds / 0x1_0000) * 10_000_000;
        const lower = (seconds % 0x1_0000) * 10_000_000 + fraction;
        const upperHigh = Math.floor(upper / 0x1_0000);
        const sum = (upper - upperHigh * 0x1_0000) * 0x1_0000 + lower;
        const carried = Math.floor(sum / word);
        this.#words[at * 2 + lowWord] = sum - carried * word;
        this.#words[at * 2 + 1 - lowWord] = upperHigh + carried;
    }
}
