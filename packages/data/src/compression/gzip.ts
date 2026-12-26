// GZIP (RFC 1952), unpacked for a part of a file that says how long it is (ADR-1008), such as a Parquet page. The
// platform's DecompressionStream unpacks it and holds it to its checksum. A whole file packed so is `gzip.ts`'s, a
// directory up, which reads it a piece at a time.

import { byteAt } from '../typed-reads';
import { BrokenCompression, otherLength } from './broken-compression';

/** The bytes a byte unpacks to at most, rounded up: DEFLATE's limit. */
const most = 1032;

/** Unpacks one GZIP member that holds exactly `size` bytes. */
export async function unpackGzip(input: Uint8Array, size: number): Promise<Uint8Array> {
    if (size > input.byteLength * most) throw otherLength(size);
    // Platforms differ on several members one after another: some unpack each and browsers refuse the second, so the
    // length the last one ends with is held to the whole, and several are refused everywhere.
    const last = input.byteLength - 4;
    const ending = last < 0 ? -1 : (byteAt(input, last) | (byteAt(input, last + 1) << 8) | (byteAt(input, last + 2) << 16) | (byteAt(input, last + 3) << 24)) >>> 0;
    if (ending !== size % 2 ** 32) throw otherLength(size);
    const packed = new Blob([input.slice()]).stream();
    const reader = packed.pipeThrough(new DecompressionStream('gzip')).getReader();
    const output = new Uint8Array(size);
    let to = 0;
    for (;;) {
        const [next] = await Promise.allSettled([reader.read()]);
        // The platform says only that the bytes cannot be unpacked, in words of its own.
        if (next.status === 'rejected') throw damaged();
        if (next.value.done) break;
        if (next.value.value.length > size - to) {
            await Promise.allSettled([reader.cancel()]);
            throw damaged();
        }
        output.set(next.value.value, to);
        to += next.value.value.length;
    }
    if (to !== size) throw damaged();
    return output;
}

function damaged(): BrokenCompression {
    return new BrokenCompression('it is cut short or damaged');
}
