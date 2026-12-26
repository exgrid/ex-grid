// Runs the shared cases of a Parquet file (tests/cases/parquet/parquet-read.json, ADR-1008), which xUnit runs against
// ExGrid.Data as well: each case's file is read, held in memory and as a Blob, and the Snapshot it made, or how it was
// refused, is held to the values the file was made from.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readParquetSnapshot, type ParquetReadOptions } from '../src/index';
import { isObject, key, list, text, type Json, type JsonObject } from './case-json';
import { answer, refusal } from './read-answers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/parquet');
const cases = list(key(JSON.parse(fs.readFileSync(path.join(root, 'parquet-read.json'), 'utf8')) as Json, 'cases')).filter(isObject);

function optionsOf(entry: JsonObject): ParquetReadOptions {
    const { columns, recordKey, maxUnpackedBytes } = entry;
    return {
        ...(columns === undefined ? {} : { columns: list(columns).map(text) }),
        ...(recordKey === undefined ? {} : { recordKey: text(recordKey) }),
        ...(typeof maxUnpackedBytes === 'number' ? { maxUnpackedBytes } : {}),
    };
}

async function answered(file: Uint8Array | Blob, entry: JsonObject): Promise<Json> {
    try {
        return answer(await readParquetSnapshot(file, optionsOf(entry)));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is a case's answer, and anything else is rethrown
        return refusal(error);
    }
}

describe('parquetRead', () => {
    for (const entry of cases) {
        it(text(key(entry, 'name')), async () => {
            // At an odd place in a larger buffer, as a file sent among others is.
            const bytes = fs.readFileSync(path.join(root, text(key(entry, 'file'))));
            const larger = new Uint8Array(bytes.byteLength + 6).fill(0xff);
            larger.set(bytes, 3);
            const held = await answered(larger.subarray(3, 3 + bytes.byteLength), entry);
            expect(held).toEqual(key(entry, 'expect'));
            expect(await answered(new Blob([bytes]), entry)).toEqual(held);
        });
    }
});
