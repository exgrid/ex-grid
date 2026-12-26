// How a Parquet page writes its values (github.com/apache/parquet-format, Encodings.md; ADR-1008): plainly, as runs and
// packed bits, as differences, or a byte of each value at a time. Each is read into plain values: bytes of one width,
// texts by where they start and how long they are, or codes into the column's dictionary. Every length the bytes say is
// checked before it is followed.

import { byteAt, int32At } from '../typed-reads';
import { BrokenParquet } from './thrift';

/** Values of one width, one after another, in the byte order the file has them in. */
export interface FixedValues {
    readonly kind: 'fixed';
    readonly bytes: Uint8Array;
    readonly view: DataView;
    readonly width: number;
    /** Whether each is an integer, whose lowest byte comes first, rather than bytes. */
    readonly integers: boolean;
    readonly count: number;
}

/** Values of any length, each somewhere in `bytes`. */
export interface TextValues {
    readonly kind: 'text';
    readonly bytes: Uint8Array;
    readonly starts: Int32Array;
    readonly lengths: Int32Array;
    readonly count: number;
}

/** True as 1 and false as 0. */
export interface FlagValues {
    readonly kind: 'flags';
    readonly flags: Uint8Array;
    readonly count: number;
}

/** Values written as entries of the column's dictionary. */
export interface CodedValues {
    readonly kind: 'codes';
    readonly codes: Int32Array;
    readonly count: number;
}

export type PlainValues = FixedValues | TextValues | FlagValues;

export function endsEarly(): BrokenParquet {
    return new BrokenParquet('it ends early');
}

export function viewOf(bytes: Uint8Array): DataView {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function fixedValues(bytes: Uint8Array, width: number, integers: boolean, count: number): FixedValues {
    if (width * count > bytes.length) throw endsEarly();
    return { kind: 'fixed', bytes, view: viewOf(bytes), width, integers, count };
}

/** An unsigned number of up to 32 bits, seven bits a byte, and where it ends. */
function varint(bytes: Uint8Array, start: number): { readonly value: number; readonly end: number } {
    let value = 0;
    for (let at = start, place = 1; at < bytes.length && at < start + 9; at++, place *= 0x80) {
        const byte = byteAt(bytes, at);
        value += (byte & 0x7f) * place;
        if (value > 0xffff_ffff) break;
        if (byte < 0x80) return { value, end: at + 1 };
    }
    throw at32(bytes, start);
}

function at32(bytes: Uint8Array, start: number): BrokenParquet {
    return bytes.length - start < 5 ? endsEarly() : new BrokenParquet('it holds a number longer than 32 bits');
}

/** Takes whole numbers of up to 32 bits out of packed bits, the lowest first. */
class PackedBits {
    readonly #bytes: Uint8Array;
    readonly #view: DataView;
    readonly #width: number;
    readonly #mask: number;

    constructor(bytes: Uint8Array, view: DataView, width: number) {
        this.#bytes = bytes;
        this.#view = view;
        this.#width = width;
        this.#mask = width === 32 ? 0xffff_ffff : 2 ** width - 1;
    }

    /** The number `index` places after the bits that begin at byte `start`. The caller has checked they are there. */
    at(start: number, index: number): number {
        const bit = index * this.#width;
        const byte = start + Math.floor(bit / 8);
        const shift = bit & 7;
        if (shift + this.#width <= 32 && byte + 4 <= this.#bytes.length) return (this.#view.getUint32(byte, true) >>> shift) & this.#mask;
        let value = 0;
        let filled = -shift;
        for (let at = byte; filled < this.#width; at++, filled += 8) {
            const part = byteAt(this.#bytes, at);
            value += filled < 0 ? part >>> -filled : part * 2 ** filled;
        }
        return (value % 2 ** this.#width) | 0;
    }
}

/** Reads `count` numbers of `width` bits each, written as runs of one number and as packed bits, from `start` of `bytes`
 * into `out`. */
export function readRuns(bytes: Uint8Array, start: number, width: number, count: number, out: Int32Array | Uint8Array): void {
    if (width > 32) throw new BrokenParquet(`its numbers are ${width} bits wide`);
    const packed = new PackedBits(bytes, viewOf(bytes), width);
    const whole = Math.ceil(width / 8);
    let at = start;
    let to = 0;
    while (to < count) {
        const { value: head, end } = varint(bytes, at);
        at = end;
        if ((head & 1) === 1) {
            // Groups of eight numbers. The last may hold more than there are values, and be cut to them.
            const values = Math.min(Math.floor(head / 2) * 8, count - to);
            if (Math.ceil((values * width) / 8) > bytes.length - at) throw endsEarly();
            for (let i = 0; i < values; i++) out[to + i] = packed.at(at, i);
            to += values;
            at += Math.floor(head / 2) * width;
            if (values === 0) throw new BrokenParquet('it holds a run of nothing');
            continue;
        }
        const length = Math.floor(head / 2);
        if (length === 0) throw new BrokenParquet('it holds a run of nothing');
        if (whole > bytes.length - at) throw endsEarly();
        let value = 0;
        for (let i = 0; i < whole; i++) value |= byteAt(bytes, at + i) << (8 * i);
        at += whole;
        if (width < 32 && value >>> width !== 0) throw new BrokenParquet(`it holds a run of a number that does not fit ${width} bits`);
        const until = Math.min(count, to + length);
        out.fill(value, to, until);
        to = until;
    }
}

/** Runs behind their length in bytes, four bytes of it; and where they end. */
export function readRunsWithLength(bytes: Uint8Array, width: number, count: number, out: Int32Array | Uint8Array): number {
    if (bytes.length < 4) throw endsEarly();
    const length = viewOf(bytes).getUint32(0, true);
    if (length > bytes.length - 4) throw endsEarly();
    readRuns(bytes.subarray(0, 4 + length), 4, width, count, out);
    return 4 + length;
}

/** Codes into the column's dictionary: how many bits each takes, in a byte, and the runs. */
export function readCodes(bytes: Uint8Array, count: number): CodedValues {
    const codes = new Int32Array(count);
    if (count > 0) {
        if (bytes.length === 0) throw endsEarly();
        readRuns(bytes, 1, byteAt(bytes, 0), count, codes);
    }
    return { kind: 'codes', codes, count };
}

/** `BOOLEAN` written plainly: a bit a value, the lowest first. */
export function plainFlags(bytes: Uint8Array, count: number): FlagValues {
    if (Math.ceil(count / 8) > bytes.length) throw endsEarly();
    const flags = new Uint8Array(count);
    for (let i = 0; i < count; i++) flags[i] = (byteAt(bytes, i >> 3) >>> (i & 7)) & 1;
    return { kind: 'flags', flags, count };
}

/** `BOOLEAN` written as runs. */
export function runFlags(bytes: Uint8Array, count: number): FlagValues {
    const flags = new Uint8Array(count);
    if (count > 0) readRunsWithLength(bytes, 1, count, flags);
    return { kind: 'flags', flags, count };
}

/** `BYTE_ARRAY` written plainly: each value behind its length. */
export function plainTexts(bytes: Uint8Array, count: number): TextValues {
    if (count * 4 > bytes.length) throw endsEarly();
    const view = viewOf(bytes);
    const starts = new Int32Array(count);
    const lengths = new Int32Array(count);
    let at = 0;
    for (let i = 0; i < count; i++) {
        if (at + 4 > bytes.length) throw endsEarly();
        const length = view.getUint32(at, true);
        at += 4;
        if (length > bytes.length - at) throw endsEarly();
        starts[i] = at;
        lengths[i] = length;
        at += length;
    }
    return { kind: 'text', bytes, starts, lengths, count };
}

/** A byte of each value at a time: first every value's lowest byte, then every value's next. */
export function splitBytes(bytes: Uint8Array, width: number, integers: boolean, count: number): FixedValues {
    if (width * count > bytes.length) throw endsEarly();
    const out = new Uint8Array(width * count);
    for (let k = 0; k < width; k++) {
        for (let i = 0, from = k * count, to = k; i < count; i++, to += width) out[to] = byteAt(bytes, from + i);
    }
    return fixedValues(out, width, integers, count);
}

const word = 0x1_0000_0000;

/** `DELTA_BINARY_PACKED`: each number as its difference from the one before, the differences of a block less the
 * smallest of them, in as few bits as each part of the block needs. Numbers wrap as 64-bit integers do; an `INT32` is
 * the lower half of one. */
export function readDeltas(bytes: Uint8Array, start: number, count: number, width: 4 | 8): { readonly values: FixedValues; readonly end: number } {
    const block = varint(bytes, start);
    const parts = varint(bytes, block.end);
    const total = varint(bytes, parts.end);
    const perPart = block.value / parts.value;
    if (block.value === 0 || block.value % 128 !== 0 || block.value > 1 << 20 || !Number.isInteger(perPart) || perPart % 32 !== 0) {
        throw new BrokenParquet('its differences are in blocks of a size the format does not have');
    }
    if (total.value !== count) throw new BrokenParquet(`it holds ${total.value} differences for ${count} values`);
    const view = viewOf(bytes);
    const out = new Uint8Array(count * width);
    const written = viewOf(out);
    const wide = new Wide();
    let at = wide.read(bytes, total.end);
    let low = wide.low;
    let high = wide.high;
    const put = (index: number): void => {
        written.setUint32(index * width, low, true);
        if (width === 8) written.setUint32(index * width + 4, high, true);
    };
    if (count > 0) put(0);
    for (let to = 1; to < count;) {
        at = wide.read(bytes, at);
        const leastLow = wide.low;
        const leastHigh = wide.high;
        const widths = at;
        at += parts.value;
        if (at > bytes.length) throw endsEarly();
        for (let part = 0; part < parts.value && to < count; part++) {
            const bits = byteAt(bytes, widths + part);
            if (bits > 64) throw new BrokenParquet(`its differences are ${bits} bits wide`);
            const values = Math.min(perPart, count - to);
            if (Math.ceil((values * bits) / 8) > bytes.length - at) throw endsEarly();
            for (let i = 0; i < values; i++) {
                bitsInto(bytes, view, at, i * bits, bits, wide);
                const lows = low + leastLow + wide.low;
                low = lows % word;
                high = (high + leastHigh + wide.high + Math.floor(lows / word)) % word;
                put(to++);
            }
            at += (perPart * bits) / 8;
        }
    }
    return { values: fixedValues(out, width, true, count), end: at };
}

/** A 64-bit number as its two halves, each unsigned. */
class Wide {
    low = 0;
    high = 0;

    /** Reads the number written seven bits a byte at `start`, its sign in its lowest bit, and says where it ends. */
    read(bytes: Uint8Array, start: number): number {
        let low = 0;
        let high = 0;
        for (let i = 0; i < 10; i++) {
            if (start + i >= bytes.length) throw endsEarly();
            const byte = byteAt(bytes, start + i);
            const part = byte & 0x7f;
            const shift = i * 7;
            if (shift < 32) low |= part << shift;
            if (shift + 7 > 32) high |= shift < 32 ? part >>> (32 - shift) : part << (shift - 32);
            if (byte < 0x80) {
                const sign = -(low & 1);
                this.low = (((low >>> 1) | (high << 31)) ^ sign) >>> 0;
                this.high = ((high >>> 1) ^ sign) >>> 0;
                return start + i + 1;
            }
        }
        throw new BrokenParquet('it holds a number longer than 64 bits');
    }
}

/** The number of `width` bits that begins `bit` bits after byte `start`, into `wide`. The caller has checked that they
 * are there. */
function bitsInto(bytes: Uint8Array, view: DataView, start: number, bit: number, width: number, wide: Wide): void {
    const byte = start + (bit >>> 3);
    const shift = bit & 7;
    wide.high = 0;
    if (shift + width <= 32 && byte + 4 <= bytes.length) {
        const mask = width === 32 ? 0xffff_ffff : 2 ** width - 1;
        wide.low = ((view.getUint32(byte, true) >>> shift) & mask) >>> 0;
        return;
    }
    let low = 0;
    let high = 0;
    for (let at = byte, filled = -shift; filled < width; at++, filled += 8) {
        // The last byte may hold bits of the next number.
        const part = filled + 8 > width ? byteAt(bytes, at) & (0xff >>> (filled + 8 - width)) : byteAt(bytes, at);
        if (filled < 0) low |= part >>> -filled;
        else if (filled < 32) {
            low |= part << filled;
            if (filled > 24) high |= part >>> (32 - filled);
        } else high |= part << (filled - 32);
    }
    wide.low = low >>> 0;
    wide.high = high >>> 0;
}

/** Lengths written as differences, each from 0. */
function readLengths(bytes: Uint8Array, start: number, count: number): { readonly lengths: Int32Array; readonly end: number } {
    const { values, end } = readDeltas(bytes, start, count, 4);
    const lengths = new Int32Array(count);
    for (let i = 0; i < count; i++) {
        const length = values.view.getInt32(i * 4, true);
        if (length < 0) throw new BrokenParquet('a value of it has a length below 0');
        lengths[i] = length;
    }
    return { lengths, end };
}

/** `DELTA_LENGTH_BYTE_ARRAY`: every value's length as differences, then every value's bytes. */
export function readLengthsThenTexts(bytes: Uint8Array, start: number, count: number): TextValues {
    const { lengths, end } = readLengths(bytes, start, count);
    const starts = new Int32Array(count);
    let at = end;
    for (let i = 0; i < count; i++) {
        starts[i] = at;
        at += int32At(lengths, i);
        if (at > bytes.length) throw endsEarly();
    }
    return { kind: 'text', bytes, starts, lengths, count };
}

/** `DELTA_BYTE_ARRAY`: each value as how much of the one before it begins with, and the rest. Written out whole, the
 * values may take far more than the page, so `most` bounds them. */
export function readFrontCoded(bytes: Uint8Array, count: number, most: number): TextValues {
    const { lengths: shared, end } = readLengths(bytes, 0, count);
    const rest = readLengthsThenTexts(bytes, end, count);
    const starts = new Int32Array(count);
    const lengths = new Int32Array(count);
    let total = 0;
    let before = 0;
    for (let i = 0; i < count; i++) {
        const prefix = int32At(shared, i);
        if (prefix > before) throw new BrokenParquet('a value of it begins with more than the one before it holds');
        before = prefix + int32At(rest.lengths, i);
        starts[i] = total;
        lengths[i] = before;
        total += before;
        if (total > most || total > 0x7fff_ffff) throw new TooLarge();
    }
    const out = new Uint8Array(total);
    for (let i = 0; i < count; i++) {
        const at = int32At(starts, i);
        const prefix = int32At(shared, i);
        if (prefix > 0) out.copyWithin(at, int32At(starts, i - 1), int32At(starts, i - 1) + prefix);
        const from = int32At(rest.starts, i);
        out.set(rest.bytes.subarray(from, from + int32At(rest.lengths, i)), at + prefix);
    }
    return { kind: 'text', bytes: out, starts, lengths, count };
}

/** Values that must each take `width` bytes, which `DELTA_BYTE_ARRAY` writes one after another. */
export function sameWidth(values: TextValues, width: number): FixedValues {
    for (let i = 0; i < values.count; i++) {
        if (int32At(values.lengths, i) !== width) throw new BrokenParquet(`a value of it does not take the ${width} bytes of its type`);
    }
    return fixedValues(values.bytes, width, false, values.count);
}

/** What a page unpacks to is more than the read allows. */
export class TooLarge extends Error {
    constructor() {
        super('A Parquet page unpacks to more than the read allows.');
        this.name = 'TooLarge';
    }
}
