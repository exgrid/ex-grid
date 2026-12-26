import { byteAt } from '../typed-reads';

/** Copies `length` bytes of `output` from `offset` back to `to`: what LZ4, ZSTD and Snappy call a match. One longer than
 * its offset repeats what it has just written. The caller has checked that both ends lie inside `output`. */
export function copyMatch(output: Uint8Array, to: number, offset: number, length: number): void {
    const from = to - offset;
    if (length <= 16) {
        for (let i = 0; i < length; i++) output[to + i] = byteAt(output, from + i);
        return;
    }
    // Each copy doubles what there is to copy from, so a long run of one byte takes few of them.
    let copied = Math.min(offset, length);
    output.copyWithin(to, from, from + copied);
    while (copied < length) {
        const more = Math.min(copied, length - copied);
        output.copyWithin(to + copied, to, to + more);
        copied += more;
    }
}
