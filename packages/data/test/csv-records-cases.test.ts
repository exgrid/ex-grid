// Runs the shared cases of a CSV's records as texts (tests/cases/data/csv-records.json; ADR-1003), which xUnit runs against
// ExGrid.Data's CsvRecordReader as well. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openCsvRecords, SnapshotError, type CsvRecordOptions, type SnapshotProgress } from '../src/index';
import { fileOf, key, list, text, type Json } from './case-json';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/csv-records.json');
const cases = list(key(JSON.parse(fs.readFileSync(file, 'utf8')) as Json, 'cases'));

async function answer(bytes: Uint8Array | Blob, options: CsvRecordOptions, counts: boolean): Promise<Json> {
    try {
        const reader = await openCsvRecords(bytes, options);
        const records: (readonly string[])[] = [];
        for (let batch = await reader.read(); batch !== undefined; batch = await reader.read()) records.push(...batch);
        const { separator, encoding } = reader;
        return counts ? { separator, encoding, count: records.length } : { separator, encoding, records: records.map(each => [...each]) };
    } catch (e) { // oxlint-disable-line ex-grid/no-catch -- how the file was refused is the case's answer; anything else is rethrown
        if (e instanceof SnapshotError) return { refused: e.message };
        if (e instanceof TypeError) return { refused: 'argument' };
        throw e;
    }
}

describe('csv-records.json', () => {
    for (const entry of cases) {
        it(text(key(entry, 'name')), async () => {
            const { options = {} } = entry as { readonly options?: CsvRecordOptions };
            const expected = key(entry, 'expect');
            const counts = Object.hasOwn(expected as object, 'count');
            const bytes = fileOf(key(entry, 'file'));
            expect(await answer(bytes, options, counts)).toStrictEqual(expected);
            expect(await answer(new Blob([new Uint8Array(bytes)]), options, counts)).toStrictEqual(expected);
        });
    }
});

describe('a read of records', () => {
    it('ADR-1003: hands over at most 1,024 records at a time, says how far it has come, and is cancelled between batches', async () => {
        const bytes = new TextEncoder().encode('1,2\n'.repeat(3000));
        const told: SnapshotProgress[] = [];
        const reader = await openCsvRecords(bytes, { sliceBudgetMs: 0, yield: () => Promise.resolve(), onProgress: progress => { told.push(progress); } });
        const sizes: (number | undefined)[] = [];
        for (let i = 0; i < 4; i++) sizes.push((await reader.read())?.length);
        expect(sizes).toStrictEqual([1024, 1024, 952, undefined]);
        expect(told).toStrictEqual([
            { rows: 1024, totalRows: undefined, bytes: 4096, totalBytes: 12000 },
            { rows: 2048, totalRows: undefined, bytes: 8192, totalBytes: 12000 },
            { rows: 3000, totalRows: 3000, bytes: 12000, totalBytes: 12000 },
        ]);

        const cancel = new AbortController();
        const cancelled = await openCsvRecords(bytes, { signal: cancel.signal });
        await cancelled.read();
        cancel.abort(new Error('called off'));
        await expect(cancelled.read()).rejects.toThrow('called off');
    });
});
