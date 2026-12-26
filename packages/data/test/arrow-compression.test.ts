// What a packed Arrow file that is damaged says, and how a read of one paces itself (ADR-1000). The shared cases read
// whole ones; ExGrid.Data.Arrow's codecs are another library's, whose words are its own, so these are this package's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SnapshotError, readArrowSnapshot } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/arrow/producers');
const feather = (): Uint8Array => new Uint8Array(fs.readFileSync(path.join(root, 'pandas-feather.arrow')));

/** Where the LZ4 frames of `bytes` begin: each buffer's length, an int64, stands before its frame. */
function frames(bytes: Uint8Array): number[] {
    const places: number[] = [];
    for (let at = 0; at + 4 <= bytes.byteLength; at++) {
        if (bytes[at] === 0x04 && bytes[at + 1] === 0x22 && bytes[at + 2] === 0x4d && bytes[at + 3] === 0x18) places.push(at);
    }
    return places;
}

function firstFrame(bytes: Uint8Array): number {
    const [first] = frames(bytes);
    if (first === undefined) throw new Error('The file holds no LZ4 frame.');
    return first;
}

describe('a packed Arrow file', () => {
    it('ADR-1000: a buffer that cannot be unpacked is refused whole, naming its column, its codec and why', async () => {
        const bytes = feather();
        bytes[firstFrame(bytes)] = 0;
        await expect(readArrowSnapshot(bytes)).rejects.toMatchObject({
            name: 'SnapshotError',
            column: 'desk',
            message: "Column 'desk': the Arrow stream is malformed: a buffer of this column, compressed with LZ4 frame (LZ4_FRAME), "
                + 'cannot be unpacked: it does not begin as an LZ4 frame does.',
        });
    });

    it('ADR-1000: a length its bytes cannot hold is refused before it is given any memory', async () => {
        const bytes = feather();
        new DataView(bytes.buffer).setBigInt64(firstFrame(bytes) - 8, 2_000_000_000n, true);
        await expect(readArrowSnapshot(bytes)).rejects.toThrow('cannot be unpacked: it does not hold the 2000000000 bytes it is said to.');
        new DataView(bytes.buffer).setBigInt64(firstFrame(bytes) - 8, -2n, true);
        await expect(readArrowSnapshot(bytes)).rejects.toThrow('cannot be unpacked: it is said to hold -2 bytes.');
    });

    it('ADR-1000: the read yields between the buffers it unpacks, and is cancelled there', async () => {
        const bytes = feather();
        const control = new AbortController();
        let turns = 0;
        const reading = readArrowSnapshot(bytes, {
            sliceBudgetMs: 0,
            signal: control.signal,
            yield: () => {
                turns++;
                if (turns === 3) control.abort(new Error('Left.'));
                return Promise.resolve();
            },
            onProgress: progress => { expect(progress.rows).toBe(0); },
        });
        await expect(reading).rejects.toThrow('Left.');
        // The rows are one chunk, read after every buffer is unpacked: a third turn is one between two buffers.
        expect(turns).toBe(3);
    });

    it('ADR-1000: a codec Arrow does not name is refused rather than read as if the buffers were plain', async () => {
        // The one byte that says ZSTD in this stream's BodyCompression, found by reading it as another codec.
        const zstd = new Uint8Array(fs.readFileSync(path.join(root, 'pyarrow-zstd-deltas.arrows')));
        const refusals: string[] = [];
        for (let at = 0; at < zstd.byteLength; at++) {
            if (zstd[at] !== 1) continue;
            const changed = zstd.slice();
            changed[at] = 2;
            const [read] = await Promise.allSettled([readArrowSnapshot(changed)]);
            if (read.status === 'fulfilled') continue;
            expect(read.reason).toBeInstanceOf(SnapshotError);
            refusals.push(String(read.reason));
        }
        expect(refusals).toContain('SnapshotError: The Arrow stream\'s buffers are compressed in a way this reader does not know (codec 2); '
            + 'write it with LZ4 frame, with ZSTD or uncompressed.');
    });
});
