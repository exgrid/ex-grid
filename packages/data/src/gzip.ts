// A text file packed with gzip (RFC 1952), unpacked as it is read (ADR-1001), as ExGrid.Data's UnpackedStream does:
// a CSV or a JSON file that a system exported as `.csv.gz`. The platform's DecompressionStream unpacks it and holds
// it to its checksum. A file packed so begins with two bytes no text file begins with, so it is told by them and
// nothing is declared.

import { SnapshotError, grouped } from './snapshot-error';

/** The most bytes a packed file unpacks to when the read's options say nothing: 2 GiB. */
export const defaultMaxUnpackedBytes = 2 ** 31;

/** Whether a file that begins with `head` is packed with gzip. */
export function isGzip(head: Uint8Array): boolean {
    return head[0] === 0x1f && head[1] === 0x8b;
}

/** The most bytes a packed file may unpack to, as the options declare it, checked. */
export function maxUnpackedOf(declared: number | undefined): number {
    if (declared === undefined) return defaultMaxUnpackedBytes;
    if (typeof declared !== 'number' || !(declared >= 1)) throw new TypeError(`The most bytes a file may unpack to is a number from 1, not ${JSON.stringify(declared)}.`);
    return declared;
}

const damaged = 'The file is packed with gzip, and cannot be unpacked: it is cut short or damaged, or holds more than one packed file.';

/** The bytes a file packed with gzip unpacks to, a piece at a time. */
export async function* unpackedPieces(file: Uint8Array | Blob, max: number): AsyncGenerator<Uint8Array<ArrayBuffer>, void, undefined> {
    const stream = (file instanceof Blob ? file.stream() : bytesStream(file)).pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    let total = 0;
    try {
        for (;;) {
            const [next] = await Promise.allSettled([reader.read()]);
            // The platform says only that the bytes cannot be unpacked, in words of its own.
            if (next.status === 'rejected') throw new SnapshotError(damaged);
            if (next.value.done) {
                // Some platforms unpack every file in a file that holds several, and browsers the first alone, so
                // what was unpacked is held to the length the file ends with, which is its last one's.
                if ((await endingOf(file)) !== total % 2 ** 32) throw new SnapshotError(damaged);
                return;
            }
            total += next.value.value.length;
            if (total > max) throw new SnapshotError(tooLarge(max));
            yield next.value.value;
        }
    } finally {
        // A read stopped early lets go of the file; one that failed has already.
        await Promise.allSettled([reader.cancel()]);
    }
}

/** The length the file says it unpacks to, in its last four bytes, lowest first. */
async function endingOf(file: Uint8Array | Blob): Promise<number> {
    const last = file instanceof Blob ? new Uint8Array(await file.slice(-4).arrayBuffer()) : file.subarray(-4);
    return last.reduceRight((value, byte) => value * 0x100 + byte, 0);
}

/** The refusal of a packed file that unpacks to more than `max` bytes. */
function tooLarge(max: number): string {
    return `The file is packed with gzip, and unpacks to more than the ${grouped(max)} bytes the read allows.`;
}

/** Bytes held, as a stream of pieces a mebibyte long: a browser hands each to the unpacking off the page's thread. */
function bytesStream(bytes: Uint8Array): ReadableStream<Uint8Array<ArrayBuffer>> {
    const piece = 1 << 20;
    let at = 0;
    return new ReadableStream({
        pull(controller) {
            if (at >= bytes.length) {
                controller.close();
                return;
            }
            controller.enqueue(bytes.slice(at, at + piece));
            at += piece;
        },
    });
}

/** The pieces joined into one array. */
export function joined(pieces: readonly Uint8Array[], length: number): Uint8Array {
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const piece of pieces) {
        bytes.set(piece, at);
        at += piece.length;
    }
    return bytes;
}
