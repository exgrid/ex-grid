// What a column has read before, by the exact bytes of the field, as ExGrid.Data's ByteTextCache keeps it: a field
// seen before costs a hash of its bytes, and no text is made of it. The bytes are not copied, since the file is held
// whole while it is read: an entry says where in the file they first stood.

import { byteAt, doubleAt, int32At } from '../typed-reads';

/** The entries a cache holds before it asks whether it is worth keeping. */
const giveUpAt = 1 << 16;

/** The words an entry takes: its key's two, its length and its code. */
const entryWords = 4;

/** What {@link ByteTextCache.find} answers for bytes not kept. */
export const notKept = -2;

/**
 * A code for each run of bytes a column has read. A column whose values rarely repeat gains nothing from it, so once
 * it holds many entries and most lookups miss, it gives up and lets go of what it holds; unless it is made to keep
 * every entry, because it is what tells the column's texts apart: UTF-8 decodes two different runs of bytes into two
 * different texts, so in UTF-8 bytes not kept are a text not seen before.
 */
export class ByteTextCache {
    readonly #data: Uint8Array;
    /** The file four bytes at a time, from any place in it. */
    readonly #view: DataView;
    readonly #keepAll: boolean;
    /** The entry at each slot, from one; 0 is an empty slot. */
    #table = new Int32Array(256);
    /** Each entry's key, two words, its length and its code, one after another. The key of up to eight bytes is every
     * one of them; that of more is a hash of them and the last four, and the bytes are compared as well. */
    #entries = new Int32Array(128 * entryWords);
    /** Where in the file each entry's bytes first stood. */
    #starts = new Float64Array(128);
    #count = 0;
    #lookups = 0;
    #hits = 0;
    /** Where the last miss of `find` ended, and the key it made, for the `add` that follows it. */
    #missSlot = 0;
    #missFirst = 0;
    #missSecond = 0;

    /** Whether the cache still keeps codes. */
    enabled = true;

    constructor(data: Uint8Array, keepAll: boolean) {
        this.#data = data;
        this.#view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        this.#keepAll = keepAll;
    }

    /** The code kept for the `length` bytes at `start` of the file, or {@link notKept}. */
    find(start: number, length: number): number {
        const view = this.#view;
        this.#lookups++;
        let first = 0;
        let second = 0;
        if (length >= 4) {
            second = view.getInt32(start + length - 4, true);
            if (length <= 8) {
                first = view.getInt32(start, true);
            } else {
                for (let i = start, end = start + length - 4; i < end; i += 4) {
                    first = Math.imul(first ^ view.getInt32(i, true), 0x9e3779b1);
                    first ^= first >>> 15;
                }
            }
        } else {
            for (let i = 0; i < length; i++) first |= byteAt(this.#data, start + i) << (8 * i);
        }
        const table = this.#table;
        const entries = this.#entries;
        const mask = table.length - 1;
        for (let slot = slotOf(first, second, length) & mask; ; slot = (slot + 1) & mask) {
            const entry = int32At(table, slot) - 1;
            if (entry < 0) {
                this.#missSlot = slot;
                this.#missFirst = first;
                this.#missSecond = second;
                return notKept;
            }
            const at = entry * entryWords;
            if (entries[at] === first && entries[at + 1] === second && entries[at + 2] === length
                && (length <= 8 || sameBytes(view, doubleAt(this.#starts, entry), start, length))) {
                this.#hits++;
                return int32At(entries, at + 3);
            }
        }
    }

    /** Keeps `code` for the bytes `find` has just not found. */
    add(start: number, length: number, code: number): void {
        const entry = this.#count;
        if (!this.#keepAll && entry >= giveUpAt && this.#hits * 2 < this.#lookups) {
            this.enabled = false;
            this.#table = new Int32Array(0);
            this.#entries = new Int32Array(0);
            this.#starts = new Float64Array(0);
            return;
        }
        if (entry === this.#starts.length) {
            const entries = new Int32Array(this.#entries.length * 2);
            entries.set(this.#entries);
            this.#entries = entries;
            const starts = new Float64Array(this.#starts.length * 2);
            starts.set(this.#starts);
            this.#starts = starts;
        }
        const at = entry * entryWords;
        this.#entries[at] = this.#missFirst;
        this.#entries[at + 1] = this.#missSecond;
        this.#entries[at + 2] = length;
        this.#entries[at + 3] = code;
        this.#starts[entry] = start;
        this.#table[this.#missSlot] = entry + 1;
        this.#count = entry + 1;
        if (this.#count * 2 > this.#table.length) this.#rehash();
    }

    #rehash(): void {
        const table = new Int32Array(this.#table.length * 4);
        const entries = this.#entries;
        const mask = table.length - 1;
        for (let entry = 0; entry < this.#count; entry++) {
            const at = entry * entryWords;
            let slot = slotOf(int32At(entries, at), int32At(entries, at + 1), int32At(entries, at + 2)) & mask;
            while (table[slot] !== 0) slot = (slot + 1) & mask;
            table[slot] = entry + 1;
        }
        this.#table = table;
    }
}

/** Where in the table a key is looked for first, before it is cut to the table's length. */
function slotOf(first: number, second: number, length: number): number {
    let hash = Math.imul(first ^ length, 0x9e3779b1);
    hash = Math.imul(hash ^ (hash >>> 15) ^ second, 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return hash ^ (hash >>> 16);
}

/** Whether the `length` bytes at `a` are those at `b`: more than eight, compared four at a time, the last four again. */
function sameBytes(view: DataView, a: number, b: number, length: number): boolean {
    const last = length - 4;
    for (let i = 0; i < last; i += 4) {
        if (view.getInt32(a + i, true) !== view.getInt32(b + i, true)) return false;
    }
    return view.getInt32(a + last, true) === view.getInt32(b + last, true);
}
