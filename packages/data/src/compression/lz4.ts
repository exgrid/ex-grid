// LZ4, unpacked (ADR-1000): the block (github.com/lz4/lz4, doc/lz4_Block_format.md) and the frame around blocks
// (doc/lz4_Frame_format.md), which is what Arrow's LZ4_FRAME is. Every length and offset the bytes say is checked
// before it is followed, and a checksum the frame carries is held to.

import { byteAt } from '../typed-reads';
import { BrokenCompression, endsEarly, otherLength } from './broken-compression';
import { copyMatch } from './copy-match';
import { xxh32 } from './xxhash';

/** The bytes one byte unpacks to at most, so a length the bytes cannot hold is refused before it is allocated. */
const most = 255;

const frameMagic = 0x184d2204;

/** The magics of a frame that holds something else, which a reader passes over: 0x184D2A50 to 0x184D2A5F. */
const skippableMagic = 0x184d2a50;

/** Unpacks the block `input` into `output` from `start`, and returns where it ends. A match may reach back to `floor`. */
export function unpackLz4Block(input: Uint8Array, output: Uint8Array, start: number, floor: number): number {
    const end = input.byteLength;
    let at = 0;
    let to = start;
    for (;;) {
        if (at >= end) throw endsEarly();
        const token = byteAt(input, at++);
        let literals = token >>> 4;
        if (literals === 15) {
            for (let more = 255; more === 255;) {
                if (at >= end) throw endsEarly();
                more = byteAt(input, at++);
                literals += more;
            }
        }
        if (literals > end - at) throw endsEarly();
        if (literals > output.byteLength - to) throw new BrokenCompression('it holds more than it is said to');
        if (literals > 16) output.set(input.subarray(at, at + literals), to);
        else for (let i = 0; i < literals; i++) output[to + i] = byteAt(input, at + i);
        at += literals;
        to += literals;
        // The last sequence ends with its literals.
        if (at === end) return to;
        if (at + 2 > end) throw endsEarly();
        const offset = byteAt(input, at) | (byteAt(input, at + 1) << 8);
        at += 2;
        let length = (token & 15) + 4;
        if (length === 19) {
            for (let more = 255; more === 255;) {
                if (at >= end) throw endsEarly();
                more = byteAt(input, at++);
                length += more;
            }
        }
        if (offset === 0 || offset > to - floor) throw new BrokenCompression('it repeats bytes from before its beginning');
        if (length > output.byteLength - to) throw new BrokenCompression('it holds more than it is said to');
        copyMatch(output, to, offset, length);
        to += length;
    }
}

/** Unpacks one block with no frame around it, which Parquet calls LZ4_RAW (ADR-1008), that holds exactly `size` bytes. */
export function unpackLz4Raw(input: Uint8Array, size: number): Uint8Array {
    if (size > input.byteLength * most) throw otherLength(size);
    const output = new Uint8Array(size);
    if (unpackLz4Block(input, output, 0, 0) !== size) throw otherLength(size);
    return output;
}

/** Unpacks LZ4 frames that hold exactly `size` bytes. */
export function unpackLz4Frame(input: Uint8Array, size: number): Uint8Array {
    const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    const end = input.byteLength;
    if (size > end * most) throw otherLength(size);
    const output = new Uint8Array(size);
    let at = 0;
    let to = 0;
    const word = (): number => {
        if (at + 4 > end) throw endsEarly();
        at += 4;
        return view.getUint32(at - 4, true);
    };
    while (at < end) {
        const magic = word();
        if (magic >>> 4 === skippableMagic >>> 4) {
            const skipped = word();
            if (skipped > end - at) throw endsEarly();
            at += skipped;
            continue;
        }
        if (magic !== frameMagic) throw new BrokenCompression('it does not begin as an LZ4 frame does');
        if (at + 3 > end) throw endsEarly();
        const descriptor = at;
        const flags = byteAt(input, at);
        const blockSize = (byteAt(input, at + 1) >>> 4) & 7;
        if (flags >>> 6 !== 1 || (flags & 2) !== 0 || blockSize < 4) throw new BrokenCompression('its LZ4 frame is of a version not known');
        if ((flags & 1) !== 0) throw new BrokenCompression('its LZ4 frame needs a dictionary it does not carry');
        const linked = (flags & 0x20) === 0;
        const blockSums = (flags & 0x10) !== 0;
        const holdsSize = (flags & 8) !== 0;
        const contentSum = (flags & 4) !== 0;
        const maxBlock = 1 << (8 + 2 * blockSize);
        at += holdsSize ? 10 : 2;
        if (at >= end) throw endsEarly();
        if (byteAt(input, at) !== ((xxh32(input.subarray(descriptor, at)) >>> 8) & 0xff)) throw new BrokenCompression('its LZ4 frame\'s header does not match its checksum');
        const contentSize = holdsSize ? view.getBigUint64(descriptor + 2, true) : undefined;
        at++;
        const frame = to;
        for (;;) {
            const head = word();
            if (head === 0) break;
            const length = head & 0x7fffffff;
            if (length > maxBlock) throw new BrokenCompression('a block of it is larger than its frame allows');
            if (length > end - at) throw endsEarly();
            const block = input.subarray(at, at + length);
            at += length;
            if (blockSums && word() !== xxh32(block)) throw new BrokenCompression('a block of it does not match its checksum');
            const start = to;
            if (head >>> 31 === 0) {
                to = unpackLz4Block(block, output, start, linked ? frame : start);
                if (to - start > maxBlock) throw new BrokenCompression('a block of it is larger than its frame allows');
            } else {
                if (length > size - to) throw new BrokenCompression('it holds more than it is said to');
                output.set(block, to);
                to += length;
            }
        }
        if (contentSize !== undefined && contentSize !== BigInt(to - frame)) throw new BrokenCompression('it does not hold what its frame says');
        if (contentSum && word() !== xxh32(output.subarray(frame, to))) throw new BrokenCompression('what it holds does not match its checksum');
    }
    if (to !== size) throw otherLength(size);
    return output;
}
