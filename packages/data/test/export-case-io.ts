// What the cases of tests/cases/export/ (ADR-1004) give a writer: an Export Table made from a case's JSON, as
// tests/cases/README.md says a case writes one, and a refusal as a case expects it. @ex-grid/data-xlsx's runner reads its
// cases with this file too, so the CSV and the .xlsx of one table are written from one reading of it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Temporal } from 'temporal-polyfill';
import { ExportError, decimalFromText, type ExportTable } from '../src/index';
import { cases, isObject, key, list, text, textValue, type Json, type JsonObject } from './case-json';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/export');

/** Every case of the files of `kind`, under the file's name. */
export function exportCases(kind: 'exportCsv' | 'exportXlsx'): readonly { readonly file: string; readonly entries: readonly JsonObject[] }[] {
    return fs.readdirSync(root)
        .filter(name => name.endsWith('.json'))
        .toSorted()
        .map(name => ({ file: name, json: JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as Json }))
        .filter(({ json }) => key(json, 'kind') === kind)
        .map(({ file, json }) => ({ file, entries: cases(json) }));
}

/** Fails a case whose object names a key the cases do not. */
export function known(value: JsonObject, ...keys: string[]): void {
    const unknown = Object.keys(value).find(name => !keys.includes(name));
    if (unknown !== undefined) throw new Error(`'${unknown}' is not a key the cases name here.`);
}

/** A key's value read, or nothing where the case leaves the key out and the writer's own default stands. */
export function given<T>(object: JsonObject, name: string, read: (value: Json) => T): { readonly [key: string]: T } {
    const value = object[name];
    return value === undefined ? {} : { [name]: read(value) };
}

export function flag(value: Json): boolean {
    if (typeof value !== 'boolean') throw new Error(`Expected a boolean, not ${JSON.stringify(value)}.`);
    return value;
}

function count(value: Json): number {
    if (typeof value !== 'number') throw new Error(`Expected a number, not ${JSON.stringify(value)}.`);
    return value;
}

interface CaseRow {
    readonly number: number;
    readonly values: readonly unknown[];
}

/** The table a case writes. */
export function tableOf(written: Json): ExportTable<unknown> {
    if (!isObject(written)) throw new Error('A table is an object.');
    known(written, 'columns', 'rows', 'headerTiers', 'emphasised');
    const rows = list(key(written, 'rows')).map((row, index): CaseRow => ({ number: index + 1, values: list(row).map(valueOf) }));
    const columns = list(key(written, 'columns')).map((column, at) => {
        if (!isObject(column)) throw new Error('A column is an object.');
        known(column, 'name', 'header', 'shown');
        const shown = column['shown'];
        return {
            name: text(key(column, 'name')),
            ...given(column, 'header', textValue),
            value: (row: unknown) => {
                const { values, number } = row as CaseRow;
                if (values.length <= at) throw new Error(`Row ${String(number)} of the case has no value ${String(at)}.`);
                return values[at];
            },
            ...(shown === undefined ? {} : { text: (row: unknown) => textValue(list(shown)[(row as CaseRow).number - 1] ?? null) }), // oxlint-disable-line ex-grid/no-stand-in-default -- textValue() refuses a missing text
        };
    });
    const { headerTiers, emphasised } = written;
    return {
        columns, rows,
        ...(headerTiers === undefined ? {} : {
            headerTiers: list(headerTiers).map(tier => list(tier).map(header => {
                const [label, firstColumn, columnCount] = list(header);
                if (label === undefined || firstColumn === undefined || columnCount === undefined) throw new Error('A header is its label, its first column and how many.');
                return { label: textValue(label), firstColumn: count(firstColumn), columnCount: count(columnCount) };
            })),
        }),
        ...(emphasised === undefined ? {} : { emphasised: (row: unknown) => list(emphasised).includes((row as CaseRow).number) }),
    };
}

/** A row's value as a case writes it. */
function valueOf(value: Json): unknown {
    if (!isObject(value)) return value;
    const [[kind, written], ...others] = Object.entries(value) as [[string, Json], ...[string, Json][]];
    if (kind === 'repeat') return text(written).repeat(count(key(value, 'times')));
    if (others.length > 0) throw new Error(`${JSON.stringify(value)} names more than one value.`);
    switch (kind) {
        case 'decimal': return decimalFromText(text(written));
        case 'integer': return BigInt(text(written));
        case 'double': return Number(text(written));
        case 'date': return Temporal.PlainDate.from(text(written));
        case 'dateTime': return Temporal.PlainDateTime.from(text(written));
        case 'offset': return Temporal.Instant.from(text(written)).toZonedDateTimeISO(text(written).slice(-6));
        case 'time': return Temporal.PlainTime.from(text(written));
        case 'utf16': return textValue(value);
        default: throw new Error(`'${kind}' is not a value the cases name.`);
    }
}

/** A refusal as a case expects it, and any other error thrown again. */
export function refusalOf(error: unknown): Json {
    if (error instanceof ExportError) {
        const { refusal, row, column, message } = error;
        return { refused: { refusal, row: row === undefined ? null : row, column: column === undefined ? null : column, message } };
    }
    if (error instanceof TypeError || error instanceof RangeError) return { refused: 'argument' };
    throw error;
}
