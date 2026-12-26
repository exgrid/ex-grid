// Snappy, unpacked (ADR-1008): the raw format (github.com/google/snappy, format_description.txt), which is what a
// Parquet page is packed with, and not the framing format. Every length and offset the bytes say is checked before it
// is followed.

import { byteAt } from '../typed-reads';
import { BrokenCompression, endsEarly, otherLength } from './broken-compression';
import { copyMatch } from './copy-match';

/** The most bytes a byte unpacks to, rounded up: a copy takes three bytes and writes 64. */
const most = 22;

/** Unpacks Snappy's bytes that hold exactly `size` bytes. */
export function unpackSnappy(input: Uint8Array, size: number): Uint8Array {
    const end = input.byteLength;
    let at = 0;
    const next = (): number => {
        if (at >= end) throw endsEarly();
        return byteAt(input, at++);
    };
    let length = 0;
    for (let place = 1; ; place *= 0x80) {
        const byte = next();
        length += (byte & 0x7f) * place;
        if (byte < 0x80) break;
        if (place >= 2 ** 28) throw new BrokenCompression('its length is not one Snappy writes');
    }
    if (length !== size || size > end * most) throw otherLength(size);
    const output = new Uint8Array(size);
    let to = 0;
    while (at < end) {
        const tag = byteAt(input, at++);
        if ((tag & 3) === 0) {
            let literals = tag >>> 2;
            if (literals >= 60) {
                const bytes = literals - 59;
                literals = 0;
                for (let i = 0, place = 1; i < bytes; i++, place *= 0x100) literals += next() * place;
            }
            literals++;
            if (literals > end - at) throw endsEarly();
            if (literals > size - to) throw new BrokenCompression('it holds more than it is said to');
            if (literals > 16) output.set(input.subarray(at, at + literals), to);
            else for (let i = 0; i < literals; i++) output[to + i] = byteAt(input, at + i);
            at += literals;
            to += literals;
            continue;
        }
        let copied: number;
        let offset: number;
        if ((tag & 3) === 1) {
            copied = ((tag >>> 2) & 7) + 4;
            offset = ((tag >>> 5) << 8) | next();
        } else {
            copied = (tag >>> 2) + 1;
            offset = next() + next() * 0x100;
            if ((tag & 3) === 3) offset += next() * 0x1_0000 + next() * 0x100_0000;
        }
        if (offset === 0 || offset > to) throw new BrokenCompression('it repeats bytes from before its beginning');
        if (copied > size - to) throw new BrokenCompression('it holds more than it is said to');
        copyMatch(output, to, offset, copied);
        to += copied;
    }
    if (to !== size) throw otherLength(size);
    return output;
}
