// Runs the shared cases of a JSON file of rows (tests/cases/data/json-table-read.json, ADR-1007), which xUnit runs
// against ExGrid.Data as well: each case's file is read under its Schema, and the Snapshot it made, or how it was
// refused, is held to the answer ExGrid.Data wrote.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readJsonSnapshot, type JsonEpoch, type JsonTableColumn, type JsonTableLayout, type JsonTableSchema } from '../src/index';
import { fileOf, isObject, key, kindOf, list, text, type Json, type JsonObject } from './case-json';
import { answer, refusal } from './read-answers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/json-table-read.json');
const cases = list(key(JSON.parse(fs.readFileSync(root, 'utf8')) as Json, 'cases')).filter(isObject);

function layoutOf(value: Json): JsonTableLayout {
    if (value === 'rows' || value === 'lines' || value === 'columns') return value;
    throw new Error(`${JSON.stringify(value)} is not a layout the cases name.`);
}

function epochOf(value: Json): JsonEpoch {
    if (value === 'seconds' || value === 'milliseconds' || value === 'microseconds' || value === 'nanoseconds') return value;
    throw new Error(`${JSON.stringify(value)} is not an epoch the cases name.`);
}

function columnOf(value: Json): JsonTableColumn {
    if (!isObject(value)) throw new Error('A column is an object.');
    const { member, caption, dateFormats, epoch, optional } = value;
    return {
        name: text(key(value, 'name')),
        kind: kindOf(key(value, 'kind')),
        ...(member === undefined ? {} : { member: text(member) }),
        ...(caption === undefined ? {} : { caption: text(caption) }),
        ...(dateFormats === undefined ? {} : { dateFormats: list(dateFormats).map(text) }),
        ...(epoch === undefined ? {} : { epoch: epochOf(epoch) }),
        ...(optional === true ? { optional } : {}),
    };
}

function schemaOf(value: Json): JsonTableSchema {
    if (!isObject(value)) throw new Error('A Schema is an object.');
    const { layout, recordKey } = value;
    return {
        columns: list(key(value, 'columns')).map(columnOf),
        ...(layout === undefined ? {} : { layout: layoutOf(layout) }),
        ...(recordKey === undefined ? {} : { recordKey: text(recordKey) }),
    };
}

async function attempt(entry: JsonObject): Promise<Json> {
    const schema = schemaOf(key(entry, 'schema'));
    const file = fileOf(key(entry, 'file'));
    try {
        return answer(await readJsonSnapshot(schema, file, { sliceBudgetMs: 1_000_000 }));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the answer the case holds; refusal() rethrows anything else
        return refusal(error);
    }
}

describe('jsonTableRead', () => {
    for (const entry of cases) {
        it(text(key(entry, 'name')), async () => {
            expect.hasAssertions();
            expect(await attempt(entry)).toEqual(key(entry, 'expect'));
        });
    }
});
