// What the shared cases do not hold of a Parquet file (ADR-1008): what is read of a Blob, slices and progress, a
// cancelled read, bytes changed on the way, and options an untyped caller may pass.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { elementAt } from '../src/must';
import { SnapshotError, readParquetSnapshot, type SnapshotProgress } from '../src/index';

const files = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/parquet/files');
const fileOf = (name: string): Uint8Array<ArrayBuffer> => new Uint8Array(fs.readFileSync(path.join(files, name)));

/** A Blob that keeps count of the bytes taken of it. */
class CountedBlob extends Blob {
    taken = 0;

    override slice(start = 0, end = this.size): Blob {
        const part = super.slice(start, end);
        this.taken += part.size;
        return part;
    }

    override arrayBuffer(): Promise<ArrayBuffer> {
        throw new Error('The file is taken into memory whole.');
    }
}

describe('a Parquet file (ADR-1008)', () => {
    it('ADR-1008: of a Blob only the footer and the pages of the columns named are read', async () => {
        // A mebibyte of nothing before the footer, as other columns' pages would lie there.
        const bytes = fileOf('kinds.parquet');
        const footer = bytes.length - 8 - new DataView(bytes.buffer).getUint32(bytes.length - 8, true);
        const file = new CountedBlob([bytes.slice(0, footer), new Uint8Array(1 << 20), bytes.slice(footer)]);
        const snapshot = await readParquetSnapshot(file, { columns: ['int8', 'text'] });
        expect(snapshot.columns.map(column => column.valueAt(0))).toEqual([-128n, 'Rates']);
        // The end of the file is read at once, up to 64 KiB of it, where most files' footers are whole.
        expect(file.taken).toBeGreaterThan(1 << 16);
        expect(file.taken).toBeLessThan((1 << 16) + 1000);
    });

    it('ADR-1008: a read yields between slices, tells how far it has come and ends at every row', async () => {
        const told: SnapshotProgress[] = [];
        let yields = 0;
        const snapshot = await readParquetSnapshot(fileOf('trades-snappy-v1.parquet'), {
            sliceBudgetMs: 0,
            yield: () => {
                yields++;
                return Promise.resolve();
            },
            onProgress: progress => told.push(progress),
        });
        // Three row groups of six columns, several pages each.
        expect(yields).toBeGreaterThan(40);
        const last = elementAt(told, told.length - 1);
        expect(last).toEqual({ rows: snapshot.rowCount, totalRows: snapshot.rowCount, bytes: last.totalBytes, totalBytes: last.totalBytes });
        expect(told.map(progress => progress.rows)).toEqual(told.map(progress => progress.rows).toSorted((a, b) => a - b));
        expect(told.map(progress => progress.bytes)).toEqual(told.map(progress => Number(progress.bytes)).toSorted((a, b) => a - b));
        expect(told.every(progress => progress.totalRows === snapshot.rowCount && progress.totalBytes === last.totalBytes)).toBe(true);
    });

    it('ADR-1008: a cancelled read rejects with the reason and yields nothing', async () => {
        const stop = new AbortController();
        const reading = readParquetSnapshot(fileOf('trades-snappy-v1.parquet'), {
            signal: stop.signal, sliceBudgetMs: 0, yield: () => Promise.resolve(), onProgress: () => stop.abort(new Error('left the page')),
        });
        await expect(reading).rejects.toThrow('left the page');
    });

    it('ADR-1008: bytes changed on the way are refused by name or read, and never crash the reader', async () => {
        // The same changes every run: a small generator with a seed, not the machine's own.
        let state = 1;
        const below = (limit: number): number => {
            state = (Math.imul(state, 1103515245) + 12345) >>> 0;
            return Math.floor((state / 4294967296) * limit);
        };
        const names = fs.readdirSync(files).filter(name => fs.statSync(path.join(files, name)).size > 60);
        const verdicts = { read: 0, refused: 0 };
        for (const name of names) {
            const whole = fileOf(name);
            for (let i = 0; i < 40; i++) {
                const changed = whole.slice();
                for (let c = i % 3; c >= 0; c--) changed[4 + below(changed.length - 8)] = below(256);
                const [read] = await Promise.allSettled([readParquetSnapshot(changed, { maxUnpackedBytes: 1e6 })]);
                if (read.status === 'rejected' && !(read.reason instanceof SnapshotError)) throw read.reason;
                verdicts[read.status === 'rejected' ? 'refused' : 'read']++;
            }
        }
        expect(verdicts.read).toBeGreaterThan(100);
        expect(verdicts.refused).toBeGreaterThan(names.length * 20);
    });

    it('ADR-1008: what is no file, and options of other types, are refused before a byte is read', async () => {
        // @ts-expect-error -- what an untyped caller may pass
        await expect(readParquetSnapshot('trades.parquet')).rejects.toThrow('A Parquet file is read from a Uint8Array, an ArrayBuffer or a Blob.');
        // @ts-expect-error -- what an untyped caller may pass
        await expect(readParquetSnapshot(fileOf('required.parquet'), { columns: 'n' })).rejects.toThrow('The columns to read are a list of their names.');
        // @ts-expect-error -- what an untyped caller may pass
        await expect(readParquetSnapshot(fileOf('required.parquet'), { recordKey: 3 })).rejects.toThrow('The Record Key is the name of a column.');
        await expect(readParquetSnapshot(fileOf('required.parquet'), { maxUnpackedBytes: 0 })).rejects.toThrow('The most bytes a file may unpack to is a number from 1, not 0.');
    });
});
