// Runs the shared CSV read cases of tests/cases/data/ (ADR-0064, ADR-0370 section 3), which xUnit runs against
// ExGrid.Data as well: each case's file is read under its Schema, and the Snapshot it made, or how it was
// refused, is held to the answer ExGrid.Data wrote. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readCsvSnapshot, type CsvColumn, type CsvEncoding, type CsvQuote, type CsvSchema } from '../src/index';
import { fileOf, isObject, key, kindOf, list, text, type Json, type JsonObject } from './case-json';
import { answer, refusal } from './read-answers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data');

const files = fs.readdirSync(root)
    .filter(name => name.endsWith('.json'))
    .toSorted()
    .map(name => ({ name, json: JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as Json }))
    .filter(({ json }) => key(json, 'kind') === 'csvRead');

function texts(value: Json): readonly string[] {
    return list(value).map(text);
}

/** A key of the case's Schema, which the case may leave out, as the TypeScript `CsvSchema` leaves it out. */
function optional<T>(object: JsonObject, name: string, read: (value: Json) => T): { readonly [key: string]: T } {
    const value = object[name];
    return value === undefined ? {} : { [name]: read(value) };
}

function wholeNumber(value: Json): number {
    if (typeof value !== 'number') throw new Error(`Expected a number, not ${JSON.stringify(value)}.`);
    return value;
}

function flag(value: Json): boolean {
    if (typeof value !== 'boolean') throw new Error(`Expected a boolean, not ${JSON.stringify(value)}.`);
    return value;
}

function columnOf(value: Json): CsvColumn {
    if (!isObject(value)) throw new Error('A column is an object.');
    return {
        name: text(key(value, 'name')),
        kind: kindOf(key(value, 'kind')),
        ...optional(value, 'header', text),
        ...optional(value, 'position', wholeNumber),
        ...optional(value, 'caption', text),
        ...optional(value, 'culture', text),
        ...optional(value, 'decimalPoint', text),
        ...optional(value, 'thousandsSeparator', text),
        ...optional(value, 'dateFormats', texts),
        ...optional(value, 'trueText', texts),
        ...optional(value, 'falseText', texts),
        ...optional(value, 'blankText', texts),
    };
}

function separatorOf(value: Json): 'comma' | 'tab' | 'semicolon' | 'pipe' {
    if (value === 'comma' || value === 'tab' || value === 'semicolon' || value === 'pipe') return value;
    throw new Error(`${JSON.stringify(value)} is not a separator the cases name.`);
}

function encodingOf(value: Json): CsvEncoding {
    if (value === 'utf-8' || value === 'shift-jis' || value === 'utf-16le' || value === 'utf-16be' || value === 'windows-1252') return value;
    throw new Error(`${JSON.stringify(value)} is not an encoding the cases name.`);
}

function quoteOf(value: Json): CsvQuote {
    if (value === 'double' || value === 'single' || value === 'none') return value;
    throw new Error(`${JSON.stringify(value)} is not a quote the cases name.`);
}

function schemaOf(value: Json): CsvSchema {
    if (!isObject(value)) throw new Error('A Schema is an object.');
    return {
        columns: list(key(value, 'columns')).map(columnOf),
        ...optional(value, 'separator', separatorOf),
        ...optional(value, 'hasHeader', flag),
        ...optional(value, 'encoding', encodingOf),
        ...optional(value, 'quote', quoteOf),
        ...optional(value, 'skipLines', wholeNumber),
        ...optional(value, 'comment', text),
        ...optional(value, 'skipEmptyLines', flag),
        ...optional(value, 'blankText', texts),
        ...optional(value, 'recordKey', text),
    };
}

async function attempt(entry: JsonObject): Promise<Json> {
    const schema = schemaOf(key(entry, 'schema'));
    const file = fileOf(key(entry, 'file'));
    try {
        return answer(await readCsvSnapshot(schema, file, { sliceBudgetMs: 1_000_000 }));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the answer the case holds; refusal() rethrows anything else
        return refusal(error);
    }
}

describe('csvRead', () => {
    for (const { name: file, json } of files) {
        describe(file, () => {
            for (const entry of list(key(json, 'cases')).filter(isObject)) {
                it(text(key(entry, 'name')), async () => {
                    expect.hasAssertions();
                    expect(await attempt(entry)).toEqual(key(entry, 'expect'));
                });
            }
        });
    }
});

