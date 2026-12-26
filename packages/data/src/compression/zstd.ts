// ZSTD, unpacked (ADR-1000), after RFC 8878, whose sections the comments name. No browser undoes it by itself in the
// versions this library supports, so the package carries this. Every length, offset and code the bytes say is checked
// before it is followed, and a checksum the frame carries is held to. Dictionaries are refused: a file of data is
// unpacked by whoever holds it, and none names one.

import { byteAt, uint16At, uint32At } from '../typed-reads';
import { BrokenCompression, endsEarly, otherLength } from './broken-compression';
import { copyMatch } from './copy-match';
import { xxh64Low } from './xxhash';

const frameMagic = 0xfd2fb528;
const skippableMagic = 0x184d2a50;
const maxBlock = 128 << 10;

function broken(what: string): BrokenCompression {
    return new BrokenCompression(what);
}

/** The place of the highest bit set in `value`, which is not 0. */
function highBit(value: number): number {
    return 31 - Math.clz32(value);
}

/** Bits read from the end of `bytes` to their beginning (section 4.1), which is how ZSTD writes its codes. */
class BackwardBits {
    readonly #view: DataView;
    /** The bits not read yet. */
    left: number;

    constructor(bytes: Uint8Array) {
        const last = bytes.byteLength === 0 ? 0 : byteAt(bytes, bytes.byteLength - 1);
        // The last byte's highest bit says where the bits begin.
        if (last === 0) throw broken('a stream of its bits has no end mark');
        this.left = 8 * (bytes.byteLength - 1) + highBit(last);
        // Four bytes are read at once, so there are always four to read.
        if (bytes.byteLength >= 4) {
            this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        } else {
            const padded = new Uint8Array(4);
            padded.set(bytes);
            this.#view = new DataView(padded.buffer);
        }
    }

    /** The `count` bits, 24 at most, that end `before` bits ahead of the reading place; those before the first are 0. */
    peek(count: number, before = 0): number {
        const end = this.left - before;
        const start = end - count;
        if (start < 0) return end <= 0 ? 0 : (this.#word(0) & ((1 << end) - 1)) << -start;
        return this.#word(start) & ((1 << count) - 1);
    }

    /** The bits from `start`, at least 25 of them where there are as many. */
    #word(start: number): number {
        const at = Math.min(start >>> 3, this.#view.byteLength - 4);
        return this.#view.getUint32(at, true) >>> (start - 8 * at);
    }

    read(count: number): number {
        if (count > 24) {
            const high = this.read(count - 16);
            return high * 65536 + this.read(16);
        }
        const value = this.peek(count);
        this.left -= count;
        return value;
    }
}

/** A finite state entropy table (section 4.1.1): for each state, its symbol, and how the next state is read. */
interface FseTable {
    readonly log: number;
    readonly symbols: Uint8Array;
    readonly bits: Uint8Array;
    readonly bases: Uint16Array;
}

/** Builds a table from the normalised counts of its symbols; -1 is a symbol less likely than one in the table. */
function fseTable(counts: readonly number[], log: number): FseTable {
    const size = 1 << log;
    const symbols = new Uint8Array(size);
    const next = new Uint16Array(counts.length);
    let high = size - 1;
    counts.forEach((count, symbol) => {
        if (count === -1) {
            symbols[high--] = symbol;
            next[symbol] = 1;
        } else {
            next[symbol] = count;
        }
    });
    const step = (size >>> 1) + (size >>> 3) + 3;
    let place = 0;
    counts.forEach((count, symbol) => {
        for (let i = 0; i < count; i++) {
            symbols[place] = symbol;
            do place = (place + step) & (size - 1); while (place > high);
        }
    });
    if (place !== 0) throw broken('a table of its codes does not add up');
    const bits = new Uint8Array(size);
    const bases = new Uint16Array(size);
    for (let state = 0; state < size; state++) {
        const symbol = byteAt(symbols, state);
        const count = uint16At(next, symbol);
        next[symbol] = count + 1;
        const needed = log - highBit(count);
        bits[state] = needed;
        bases[state] = (count << needed) - size;
    }
    return { log, symbols, bits, bases };
}

/** A table that always says one symbol, as an RLE table does. */
function oneSymbol(symbol: number): FseTable {
    return { log: 0, symbols: Uint8Array.of(symbol), bits: new Uint8Array(1), bases: new Uint16Array(1) };
}

/** Reads a table's description (section 4.1.1), and where it ends. */
function readFseTable(bytes: Uint8Array, start: number, maxLog: number, maxSymbol: number): { table: FseTable; end: number } {
    let at = 8 * start;
    const end = 8 * bytes.byteLength;
    const bitsAt = (count: number): number => {
        let value = 0;
        for (let i = 0; i < count; i += 8) {
            const byte = (at + i) >>> 3;
            // Bits past the end read as 0; what was read of them is refused below.
            const pair = (byte < bytes.byteLength ? byteAt(bytes, byte) : 0) | ((byte + 1 < bytes.byteLength ? byteAt(bytes, byte + 1) : 0) << 8);
            value |= ((pair >>> ((at + i) & 7)) & 0xff) << i;
        }
        return value & ((1 << count) - 1);
    };
    const log = bitsAt(4) + 5;
    at += 4;
    if (log > maxLog) throw broken('a table of its codes is larger than the format allows');
    const counts: number[] = [];
    let remaining = 1 << log;
    while (remaining > 0) {
        if (counts.length > maxSymbol) throw broken('a table of its codes names a code there is not');
        const width = highBit(remaining + 1) + 1;
        const below = (1 << width) - 2 - remaining;
        const half = 1 << (width - 1);
        let value = bitsAt(width);
        if ((value & (half - 1)) < below) {
            value &= half - 1;
            at += width - 1;
        } else {
            if (value >= half) value -= below;
            at += width;
        }
        const count = value - 1;
        remaining -= Math.abs(count);
        counts.push(count);
        if (count === 0) {
            for (let zeros = 3; zeros === 3;) {
                zeros = bitsAt(2);
                at += 2;
                for (let i = 0; i < zeros; i++) counts.push(0);
                if (at > end) throw endsEarly();
            }
        }
    }
    if (at > end) throw endsEarly();
    if (remaining !== 0 || counts.length > maxSymbol + 1) throw broken('a table of its codes does not add up');
    return { table: fseTable(counts, log), end: (at + 7) >>> 3 };
}

/** A Huffman table (section 4.2): for the next `log` bits, the literal, and how many of the bits are its code. */
interface HuffmanTable {
    readonly log: number;
    /** The literal in the low byte, and its code's length above it. */
    readonly codes: Uint16Array;
}

function readHuffmanTable(bytes: Uint8Array): { table: HuffmanTable; end: number } {
    if (bytes.byteLength === 0) throw endsEarly();
    const head = byteAt(bytes, 0);
    const weights: number[] = [];
    let end: number;
    if (head >= 128) {
        const count = head - 127;
        end = 1 + ((count + 1) >>> 1);
        if (end > bytes.byteLength) throw endsEarly();
        for (let i = 0; i < count; i++) {
            const pair = byteAt(bytes, 1 + (i >>> 1));
            weights.push((i & 1) === 0 ? pair >>> 4 : pair & 15);
        }
    } else {
        end = 1 + head;
        if (end > bytes.byteLength) throw endsEarly();
        const packed = bytes.subarray(1, end);
        const { table, end: from } = readFseTable(packed, 0, 6, 255);
        const bits = new BackwardBits(packed.subarray(from));
        // Two states take turns until the bits run out, and the one that waits says its symbol last.
        let state = bits.read(table.log);
        let waiting = bits.read(table.log);
        if (bits.left < 0) throw endsEarly();
        for (;;) {
            if (weights.length > 253) throw broken('its literals\' codes are more than there are literals');
            weights.push(byteAt(table.symbols, state));
            const next = uint16At(table.bases, state) + bits.read(byteAt(table.bits, state));
            if (bits.left < 0) {
                weights.push(byteAt(table.symbols, waiting));
                break;
            }
            state = waiting;
            waiting = next;
        }
    }
    let total = 0;
    for (const weight of weights) {
        if (weight > 11) throw broken('a code of its literals is longer than the format allows');
        if (weight > 0) total += 1 << (weight - 1);
    }
    if (total === 0) throw broken('its literals have no codes');
    // The last literal's weight is what is left to the next power of two.
    const log = highBit(total) + 1;
    const left = (1 << log) - total;
    if (log > 11 || (left & (left - 1)) !== 0) throw broken('its literals\' codes do not add up');
    weights.push(highBit(left) + 1);
    const codes = new Uint16Array(1 << log);
    let place = 0;
    for (let weight = 1; weight <= log; weight++) {
        weights.forEach((each, literal) => {
            if (each !== weight) return;
            const span = 1 << (weight - 1);
            codes.fill(literal | ((log + 1 - weight) << 8), place, place + span);
            place += span;
        });
    }
    return { table: { log, codes }, end };
}

/** Reads `output` whole from one Huffman stream (section 4.2.2). */
function readHuffman(table: HuffmanTable, bytes: Uint8Array, output: Uint8Array): void {
    const bits = new BackwardBits(bytes);
    const { log, codes } = table;
    const mask = (1 << log) - 1;
    const pairs = output.byteLength - 1;
    let i = 0;
    // Two literals a read, while there are the bits of two.
    while (i < pairs && bits.left >= 2 * log) {
        const both = bits.peek(2 * log);
        const first = uint16At(codes, both >>> log);
        const second = uint16At(codes, (both >>> (log - (first >>> 8))) & mask);
        output[i] = first;
        output[i + 1] = second;
        bits.left -= (first >>> 8) + (second >>> 8);
        i += 2;
    }
    for (; i < output.byteLength; i++) {
        const code = uint16At(codes, bits.peek(log));
        output[i] = code;
        bits.left -= code >>> 8;
    }
    if (bits.left !== 0) throw broken('its literals do not end where their bits do');
}

/** What a code of a literals' or a match's length says: its base, and how many bits are added to it (3.1.1.3.2.1.1). */
interface LengthCodes {
    readonly bases: Uint32Array;
    readonly bits: Uint8Array;
}

function lengthCodes(first: number, plain: number, bits: readonly number[]): LengthCodes {
    const bases = new Uint32Array(plain + bits.length);
    const all = new Uint8Array(plain + bits.length);
    let base = first;
    for (let code = 0; code < plain; code++) bases[code] = base++;
    bits.forEach((count, i) => {
        // Each code's lengths begin where those of the one before end.
        bases[plain + i] = base;
        all[plain + i] = count;
        base += 2 ** count;
    });
    return { bases, bits: all };
}

const literalLengths = lengthCodes(0, 16, [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
const matchLengths = lengthCodes(3, 32, [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

/** The tables a frame begins with, where a block says it takes the predefined ones (section 3.1.1.3.2.2). */
const predefinedLiterals = fseTable([
    4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1,
], 6);
const predefinedMatches = fseTable([
    1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1,
], 6);
const predefinedOffsets = fseTable([
    1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1,
], 5);

/** What one block leaves to the next: the tables it may ask for again, and the last three offsets. */
interface Carried {
    huffman: HuffmanTable | undefined;
    literals: FseTable | undefined;
    offsets: FseTable | undefined;
    matches: FseTable | undefined;
    readonly repeats: [number, number, number];
}

/** A block's literals (section 3.1.1.3.1), and where its sequences begin. */
function readLiterals(block: Uint8Array, carried: Carried): { literals: Uint8Array; end: number } {
    if (block.byteLength < 5) {
        const padded = new Uint8Array(5);
        padded.set(block);
        const read = literalsOf(padded, block.byteLength, carried);
        if (read.end > block.byteLength) throw endsEarly();
        return read;
    }
    return literalsOf(block, block.byteLength, carried);
}

function literalsOf(block: Uint8Array, length: number, carried: Carried): { literals: Uint8Array; end: number } {
    const head = byteAt(block, 0);
    const kind = head & 3;
    const form = (head >>> 2) & 3;
    const word = (byteAt(block, 0) | (byteAt(block, 1) << 8) | (byteAt(block, 2) << 16) | (byteAt(block, 3) << 24)) >>> 0;
    if (kind <= 1) {
        const at = (form & 1) === 0 ? 1 : form === 1 ? 2 : 3;
        const size = at === 1 ? head >>> 3 : at === 2 ? (word & 0xffff) >>> 4 : (word & 0xffffff) >>> 4;
        if (size > maxBlock) throw broken('a block of it is larger than the format allows');
        if (kind === 1) {
            if (at + 1 > length) throw endsEarly();
            return { literals: new Uint8Array(size).fill(byteAt(block, at)), end: at + 1 };
        }
        if (at + size > length) throw endsEarly();
        return { literals: block.subarray(at, at + size), end: at + size };
    }
    const width = form <= 1 ? 10 : form === 2 ? 14 : 18;
    const mask = (1 << width) - 1;
    let at = form <= 1 ? 3 : form === 2 ? 4 : 5;
    const size = (word >>> 4) & mask;
    const packed = (width === 18 ? (word >>> 22) | (byteAt(block, 4) << 10) : word >>> (4 + width)) & mask;
    if (size > maxBlock) throw broken('a block of it is larger than the format allows');
    if (at + packed > length) throw endsEarly();
    const end = at + packed;
    if (kind === 2) {
        const read = readHuffmanTable(block.subarray(at, end));
        carried.huffman = read.table;
        at += read.end;
    }
    const table = carried.huffman;
    if (table === undefined) throw broken('a block of it asks for the codes of one before it, and there is none');
    const literals = new Uint8Array(size);
    if (form === 0) {
        readHuffman(table, block.subarray(at, end), literals);
        return { literals, end };
    }
    // Four streams, each a quarter of the literals; the first three say how long they are.
    if (at + 6 > end) throw endsEarly();
    const quarter = (size + 3) >>> 2;
    if (3 * quarter > size) throw broken('its literals are fewer than their four streams');
    let from = at + 6;
    for (let i = 0; i < 4; i++) {
        const to = i === 3 ? end : from + (byteAt(block, at + 2 * i) | (byteAt(block, at + 2 * i + 1) << 8));
        if (to > end) throw endsEarly();
        readHuffman(table, block.subarray(from, to), literals.subarray(i * quarter, i === 3 ? size : (i + 1) * quarter));
        from = to;
    }
    return { literals, end };
}

/** Unpacks a compressed block (section 3.1.1.3) into `output` from `start`, and returns where it ends. */
function unpackBlock(block: Uint8Array, output: Uint8Array, start: number, floor: number, carried: Carried): number {
    if (block.byteLength === 0) throw endsEarly();
    const { literals, end: from } = readLiterals(block, carried);
    let at = from;
    const next = (): number => {
        if (at >= block.byteLength) throw endsEarly();
        return byteAt(block, at++);
    };
    let count = next();
    if (count === 255) count = next() + (next() << 8) + 0x7f00;
    else if (count >= 128) count = ((count - 128) << 8) + next();
    let to = start;
    let literal = 0;
    if (count > 0) {
        const modes = next();
        if ((modes & 3) !== 0) throw broken('a block of it is written in a way not known');
        const table = (mode: number, predefined: FseTable, repeated: FseTable | undefined, maxLog: number, maxSymbol: number): FseTable => {
            if (mode === 0) return predefined;
            if (mode === 1) {
                const symbol = next();
                if (symbol > maxSymbol) throw broken('a table of its codes names a code there is not');
                return oneSymbol(symbol);
            }
            if (mode === 2) {
                const read = readFseTable(block, at, maxLog, maxSymbol);
                at = read.end;
                return read.table;
            }
            if (repeated === undefined) throw broken('a block of it asks for the codes of one before it, and there is none');
            return repeated;
        };
        const literalCodes = table(modes >>> 6, predefinedLiterals, carried.literals, 9, 35);
        const offsetCodes = table((modes >>> 4) & 3, predefinedOffsets, carried.offsets, 8, 31);
        const matchCodes = table((modes >>> 2) & 3, predefinedMatches, carried.matches, 9, 52);
        carried.literals = literalCodes;
        carried.offsets = offsetCodes;
        carried.matches = matchCodes;
        const bits = new BackwardBits(block.subarray(at));
        const { repeats } = carried;
        let literalState = bits.read(literalCodes.log);
        let offsetState = bits.read(offsetCodes.log);
        let matchState = bits.read(matchCodes.log);
        for (let sequence = 0; sequence < count; sequence++) {
            const offsetCode = byteAt(offsetCodes.symbols, offsetState);
            const matchCode = byteAt(matchCodes.symbols, matchState);
            const literalCode = byteAt(literalCodes.symbols, literalState);
            const offsetValue = 2 ** offsetCode + bits.read(offsetCode);
            const length = uint32At(matchLengths.bases, matchCode) + bits.read(byteAt(matchLengths.bits, matchCode));
            const run = uint32At(literalLengths.bases, literalCode) + bits.read(byteAt(literalLengths.bits, literalCode));
            // The three offsets last used may be asked for again (section 3.1.1.5).
            let offset: number;
            if (offsetValue > 3) {
                offset = offsetValue - 3;
                repeats[2] = repeats[1];
                repeats[1] = repeats[0];
                repeats[0] = offset;
            } else {
                const which = offsetValue - (run === 0 ? 0 : 1);
                if (which === 0) {
                    offset = repeats[0];
                } else {
                    offset = which === 1 ? repeats[1] : which === 2 ? repeats[2] : repeats[0] - 1;
                    if (which !== 1) repeats[2] = repeats[1];
                    repeats[1] = repeats[0];
                    repeats[0] = offset;
                }
            }
            if (sequence < count - 1) {
                literalState = uint16At(literalCodes.bases, literalState) + bits.read(byteAt(literalCodes.bits, literalState));
                matchState = uint16At(matchCodes.bases, matchState) + bits.read(byteAt(matchCodes.bits, matchState));
                offsetState = uint16At(offsetCodes.bases, offsetState) + bits.read(byteAt(offsetCodes.bits, offsetState));
            }
            if (bits.left < 0) throw endsEarly();
            if (run > literals.byteLength - literal) throw broken('a block of it asks for more literals than it holds');
            if (run + length > output.byteLength - to) throw broken('it holds more than it is said to');
            if (run > 16) output.set(literals.subarray(literal, literal + run), to);
            else for (let i = 0; i < run; i++) output[to + i] = byteAt(literals, literal + i);
            literal += run;
            to += run;
            if (offset <= 0 || offset > to - floor) throw broken('it repeats bytes from before its beginning');
            copyMatch(output, to, offset, length);
            to += length;
        }
        if (bits.left !== 0) throw broken('a block of it does not end where its bits do');
    } else if (at !== block.byteLength) {
        throw broken('a block of it does not end where its bits do');
    }
    const last = literals.byteLength - literal;
    if (last > output.byteLength - to) throw broken('it holds more than it is said to');
    output.set(literals.subarray(literal), to);
    return to + last;
}

/** A frame's header (section 3.1.1.1): what follows it, and where. */
interface FrameHeader {
    readonly end: number;
    readonly contentSize: number | undefined;
    readonly checksum: boolean;
    readonly largestBlock: number;
}

function readFrameHeader(input: Uint8Array, start: number): FrameHeader {
    let at = start;
    const next = (): number => {
        if (at >= input.byteLength) throw endsEarly();
        return byteAt(input, at++);
    };
    const flags = next();
    if ((flags & 8) !== 0) throw broken('its ZSTD frame is of a version not known');
    const single = (flags & 0x20) !== 0;
    let window = Infinity;
    if (!single) {
        const descriptor = next();
        const base = 2 ** (10 + (descriptor >>> 3));
        window = base + (base / 8) * (descriptor & 7);
    }
    let dictionary = 0;
    for (let i = 0; i < ((1 << (flags & 3)) >>> 1); i++) dictionary |= next();
    if (dictionary !== 0) throw broken('its ZSTD frame needs a dictionary it does not carry');
    const form = flags >>> 6;
    const width = form === 0 ? (single ? 1 : 0) : 1 << form;
    let contentSize = 0;
    for (let i = 0; i < width; i++) contentSize += next() * 2 ** (8 * i);
    if (width === 2) contentSize += 256;
    return {
        end: at,
        contentSize: width === 0 ? undefined : contentSize,
        checksum: (flags & 4) !== 0,
        largestBlock: Math.min(maxBlock, single ? contentSize : window),
    };
}

/** The most the frames of `input` can unpack to, from their blocks' own headers, so that a length they cannot hold is
 * refused before it is allocated. */
function most(input: Uint8Array): number {
    let total = 0;
    walk(input, {
        block: (kind, size) => {
            total += kind === 2 ? maxBlock : size;
        },
    });
    return total;
}

interface FrameVisitor {
    /** Told a frame begins. */
    frame?(header: FrameHeader): void;
    /** Told a block: its kind (0 raw, 1 one byte repeated, 2 compressed), the size its header says, and its bytes. */
    block(kind: number, size: number, bytes: Uint8Array, header: FrameHeader): void;
    /** Told a frame ends, and the checksum it carries. */
    end?(header: FrameHeader, checksum: number): void;
}

/** Walks the frames of `input` (section 3.1), and refuses bytes that are not frames from end to end. */
function walk(input: Uint8Array, visitor: FrameVisitor): void {
    const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    let at = 0;
    const word = (): number => {
        if (at + 4 > input.byteLength) throw endsEarly();
        at += 4;
        return view.getUint32(at - 4, true);
    };
    while (at < input.byteLength) {
        const magic = word();
        if (magic >>> 4 === skippableMagic >>> 4) {
            const skipped = word();
            if (skipped > input.byteLength - at) throw endsEarly();
            at += skipped;
            continue;
        }
        if (magic !== frameMagic) throw broken('it does not begin as a ZSTD frame does');
        const header = readFrameHeader(input, at);
        at = header.end;
        visitor.frame?.(header);
        for (let last = false; !last;) {
            if (at + 3 > input.byteLength) throw endsEarly();
            const head = byteAt(input, at) | (byteAt(input, at + 1) << 8) | (byteAt(input, at + 2) << 16);
            at += 3;
            last = (head & 1) === 1;
            const kind = (head >>> 1) & 3;
            const size = head >>> 3;
            if (kind === 3) throw broken('a block of it is of a kind there is not');
            if (size > header.largestBlock) throw broken('a block of it is larger than its frame allows');
            const length = kind === 1 ? 1 : size;
            if (length > input.byteLength - at) throw endsEarly();
            visitor.block(kind, size, input.subarray(at, at + length), header);
            at += length;
        }
        const checksum = header.checksum ? word() : 0;
        visitor.end?.(header, checksum);
    }
}

/** Unpacks ZSTD frames that hold exactly `size` bytes. */
export function unpackZstd(input: Uint8Array, size: number): Uint8Array {
    if (size > most(input)) throw otherLength(size);
    const output = new Uint8Array(size);
    let to = 0;
    let frame = 0;
    let carried: Carried = fresh();
    walk(input, {
        frame: () => {
            frame = to;
            carried = fresh();
        },
        block: (kind, length, bytes, header) => {
            if (kind === 2) {
                const start = to;
                to = unpackBlock(bytes, output, start, frame, carried);
                if (to - start > header.largestBlock) throw broken('a block of it is larger than its frame allows');
                return;
            }
            if (length > size - to) throw broken('it holds more than it is said to');
            if (kind === 0) output.set(bytes, to);
            else output.fill(byteAt(bytes, 0), to, to + length);
            to += length;
        },
        end: (header, checksum) => {
            if (header.contentSize !== undefined && header.contentSize !== to - frame) throw broken('it does not hold what its frame says');
            if (header.checksum && checksum !== xxh64Low(output.subarray(frame, to))) throw broken('what it holds does not match its checksum');
        },
    });
    if (to !== size) throw otherLength(size);
    return output;
}

function fresh(): Carried {
    return { huffman: undefined, literals: undefined, offsets: undefined, matches: undefined, repeats: [1, 4, 8] };
}
