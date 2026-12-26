// Runs the shared cases of an Export Table written as CSV (tests/cases/export; ADR-1004), which xUnit runs against
// ExGrid.Data as well: the text of each file, or how the table was refused, is the answer ExGrid.Data wrote.
import { describe, expect, it } from 'vitest';
import { exportCsv, type ExportCsvOptions } from '../src/index';
import { isObject, key, text, type Json, type JsonObject } from './case-json';
import { exportCases, flag, given, known, refusalOf, tableOf } from './export-case-io';

function optionsOf(entry: JsonObject): ExportCsvOptions {
    const options = entry['options'];
    if (options === undefined) return {};
    if (!isObject(options)) throw new Error('The options are an object.');
    known(options, 'values', 'separator', 'headers', 'byteOrderMark', 'sanitizeFormulas');
    return {
        ...given(options, 'values', text), ...given(options, 'separator', text), ...given(options, 'headers', flag),
        ...given(options, 'byteOrderMark', flag), ...given(options, 'sanitizeFormulas', flag),
    };
}

async function answerOf(entry: JsonObject): Promise<Json> {
    try {
        const file = await exportCsv(tableOf(key(entry, 'table')), optionsOf(entry));
        // Decoded without losing the byte order mark, which Blob.text() keeps and a TextDecoder drops unless told.
        return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the case's answer, and anything else is thrown again
        return refusalOf(error);
    }
}

for (const { file, entries } of exportCases('exportCsv')) {
    describe(file, () => {
        for (const entry of entries) {
            it(text(key(entry, 'name')), async () => {
                expect(await answerOf(entry)).toStrictEqual(key(entry, 'expect'));
            });
        }
    });
}
