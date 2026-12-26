// Runs the shared cases of an Export Table written as .xlsx (tests/cases/export; ADR-1004), which xUnit runs against
// ExGrid.Data.Xlsx as well: the styles, the texts and the sheet of each file, and its Table where it has one, or how the
// table was refused, are the answer ExGrid.Data.Xlsx wrote.
import { describe, expect, it } from 'vitest';
import { isObject, key, list, text, type Json, type JsonObject } from '../../data/test/case-json';
import { exportCases, given, known, refusalOf, tableOf } from '../../data/test/export-case-io';
import { exportXlsx, type ExportXlsxOptions } from '../src/index';
import { partsOf } from './xlsx-case-io';

// The parts of the file a case's answer holds: the others say nothing of the table.
const held = /^xl\/(?:styles|sharedStrings|worksheets\/sheet1|tables\/table1)\.xml$/;

function optionsOf(entry: JsonObject): ExportXlsxOptions {
    const options = entry['options'];
    if (options === undefined) return {};
    if (!isObject(options)) throw new Error('The options are an object.');
    known(options, 'sheetName', 'numberFormats', 'tableName');
    const formats = options['numberFormats'];
    if (formats !== undefined && !isObject(formats)) throw new Error('The number formats are an object.');
    return {
        ...given(options, 'sheetName', text), ...given(options, 'tableName', text),
        ...(formats === undefined ? {} : { numberFormats: new Map(Object.entries(formats).map(([name, code]) => [name, text(code)])) }),
    };
}

async function answerOf(entry: JsonObject): Promise<Json> {
    try {
        const file = await exportXlsx(tableOf(key(entry, 'table')), optionsOf(entry));
        return { parts: list(await partsOf(file)).filter(part => held.test(text(key({ name: list(part)[0] as Json }, 'name')))) };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the case's answer, and anything else is thrown again
        return refusalOf(error);
    }
}

for (const { file, entries } of exportCases('exportXlsx')) {
    describe(file, () => {
        for (const entry of entries) {
            it(text(key(entry, 'name')), async () => {
                expect(await answerOf(entry)).toStrictEqual(key(entry, 'expect'));
            });
        }
    });
}
