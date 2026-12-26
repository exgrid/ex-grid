// A CSV out of a file packed with gzip, or in UTF-16 or Windows-1252 (ADR-1001): what a read tells of its progress,
// how far it lets a packed file go, and that a Blob and its bytes read alike. What such a file reads as is in the
// shared cases (tests/cases/data/csv-read.json).
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readCsvSnapshot, suggestCsvSchema, type CsvSchema, type SnapshotProgress } from '../src/index';
import { Transcoder } from '../src/csv/transcode';

const schema: CsvSchema = { columns: [{ name: 'A', kind: 'text' }, { name: 'B', kind: 'integer' }] };
const text = `A,B\n${Array.from({ length: 5000 }, (_, i) => `é${i % 7},${i}\n`).join('')}`;
const utf8 = new TextEncoder().encode(text);

function utf16(value: string): Uint8Array<ArrayBuffer> {
    const units = Uint16Array.from({ length: value.length + 1 }, (_, i) => (i === 0 ? 0xfeff : value.charCodeAt(i - 1)));
    return new Uint8Array(units.buffer);
}

const forms: readonly (readonly [string, CsvSchema, Uint8Array<ArrayBuffer>])[] = [
    ['UTF-8', schema, utf8],
    ['gzip', schema, new Uint8Array(gzipSync(utf8))],
    ['UTF-16', schema, utf16(text)],
    ['Windows-1252', { ...schema, encoding: 'windows-1252' }, Uint8Array.from(text, character => character.charCodeAt(0))],
];

describe('a file read as it is', () => {
    it.each(forms)('ADR-1001: progress is told in the bytes of the file, in %s', async (_, read, file) => {
        const told: SnapshotProgress[] = [];
        const snapshot = await readCsvSnapshot(read, new Blob([file]), { sliceBudgetMs: 0, onProgress: progress => told.push(progress), yield: () => Promise.resolve() });
        expect(snapshot.rowCount).toBe(5000);
        expect(told.length).toBeGreaterThan(2);
        expect(told.every(each => each.totalBytes === file.length)).toBe(true);
        const bytes = told.map(each => Number(each.bytes));
        expect(bytes).toEqual(bytes.toSorted((a, b) => a - b));
        expect(bytes[bytes.length - 1]).toBe(file.length);
    });

    it.each(forms)('ADR-1001: a Blob and its bytes are suggested one Schema, in %s', async (_, read, file) => {
        const options = read.encoding === undefined ? {} : { encoding: read.encoding };
        const suggestion = await suggestCsvSchema(new Blob([file]), options);
        expect(suggestion).toEqual(await suggestCsvSchema(file, options));
        expect(suggestion.schema.columns).toEqual(schema.columns);
        expect(suggestion.sampledRows).toBe(1000);
    });

    it('ADR-1001: a packed file that unpacks to more than the options allow is refused, and one that unpacks to as much is not', async () => {
        const file = new Uint8Array(gzipSync(utf8));
        await expect(readCsvSnapshot(schema, file, { maxUnpackedBytes: utf8.length })).resolves.toMatchObject({ rowCount: 5000 });
        await expect(readCsvSnapshot(schema, file, { maxUnpackedBytes: 40_000 }))
            .rejects.toThrow('The file is packed with gzip, and unpacks to more than the 40,000 bytes the read allows.');
        await expect(readCsvSnapshot(schema, file, { maxUnpackedBytes: 0 })).rejects.toThrow(TypeError);
    });

    it('ADR-1001: text cut into pieces anywhere is rewritten as it is whole', () => {
        const file = utf16('Aé日😀\uD83DxZ\uDE00').subarray(2);
        const whole = new Transcoder('utf-16le').push(file, true);
        for (const length of [1, 2, 3, 5, 7]) {
            const transcoder = new Transcoder('utf-16le');
            const pieces: number[] = [];
            for (let at = 0; at < file.length; at += length) pieces.push(...transcoder.push(file.subarray(at, at + length), at + length >= file.length));
            expect(pieces).toEqual([...whole]);
        }
    });

    it('ADR-1001: Windows-1252 is read as the platform reads it, but for the five bytes it writes nothing with', () => {
        const every = Uint8Array.from({ length: 256 }, (_, i) => i).filter(byte => ![0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(byte));
        const read = new TextDecoder('utf-8', { fatal: true }).decode(new Transcoder('windows-1252').push(every, true));
        expect(read).toBe(new TextDecoder('windows-1252').decode(every));
        expect([...new Transcoder('windows-1252').push(Uint8Array.of(0x81, 0x8d, 0x8f, 0x90, 0x9d), true)]).toEqual([255, 255, 255, 255, 255]);
    });
});
