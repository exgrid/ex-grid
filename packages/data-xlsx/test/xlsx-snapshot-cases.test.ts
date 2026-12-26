// Runs the shared cases of a worksheet read into a Snapshot (tests/cases/xlsx-snapshot; ADR-1002), which xUnit runs against
// ExGrid.Data.Xlsx as well: a workbook, a Schema, and the Snapshot the read makes or how it was refused, held to the answer
// ExGrid.Data.Xlsx wrote. tests/cases/README.md says what a case holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decimalText, SnapshotError, ticksText, type Snapshot, type SnapshotColumn } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import { openXlsx, readXlsxSnapshot, XlsxError, type XlsxReadOptions, type XlsxSchema, type XlsxSchemaColumn } from '../src/index';
import { flag, key, known, list, number, object, optional, string, text, type Json, type JsonObject } from './case-json';
import { contentTypesWith, fileOf, rootRels, sheet, zipOf } from './files';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/xlsx-snapshot');
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships';

for (const name of fs.readdirSync(root).filter(each => each.endsWith('.json')).toSorted()) {
    const json = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as Json;
    if (key(json, 'kind') !== 'xlsxSnapshot') throw new Error(`${name} is of no kind this runner reads.`);
    describe(name, () => {
        for (const entry of list(key(json, 'cases')).map(object)) {
            it(string(key(entry, 'name')), async () => {
                expect.hasAssertions();
                known(entry, 'name', 'schema', 'workbook', 'file', 'options', 'expect');
                const file = entry['file'] === undefined ? await workbook(object(key(entry, 'workbook'))) : await fileOf(entry['file']);
                expect(await answer(entry, file)).toStrictEqual(key(entry, 'expect'));
            });
        }
    });
}

it('ADR-1002: a workbook already open is read, a worksheet after another, and is left open', async () => {
    expect.hasAssertions();
    const file = await workbook({ sheets: ['Trades', 'Rates'].map((name, i) => ({ name, data: `<row r="1"><c r="A1"><v>${i + 1}</v></c></row>` })) });
    const reader = await openXlsx(file);
    const read: (string | null)[] = [];
    for (const each of reader.sheets) {
        const snapshot = await readXlsxSnapshot({ sheet: each.name, hasHeader: false, columns: [{ name: 'N', kind: 'integer' }] }, reader);
        read.push(...valuesOf(snapshot, 0) as (string | null)[]);
    }
    expect(read).toStrictEqual(['1', '2']);
    // A refused read leaves no worksheet open behind it.
    await expect(readXlsxSnapshot({ sheet: 'Trades', columns: [{ name: 'N', kind: 'integer' }] }, reader)).rejects.toThrow(SnapshotError);
    await expect(readXlsxSnapshot({ sheet: 'Trades', hasHeader: false, columns: [{ name: 'N', kind: 'integer' }] }, reader)).resolves.toBeDefined();
});

it('ADR-1002: a cancelled read rejects with the signal’s reason', async () => {
    expect.hasAssertions();
    const file = await workbook({ sheets: [{ name: 'Trades', data: '<row r="1"><c r="A1"><v>1</v></c></row>' }] });
    const reason = new Error('stopped');
    await expect(readXlsxSnapshot({ hasHeader: false, columns: [{ name: 'N', kind: 'integer' }] }, file, { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
});

async function answer(entry: JsonObject, file: Uint8Array): Promise<Json> {
    const given = optional(entry, 'options', object, {});
    known(given, 'maxCells', 'password');
    const options: XlsxReadOptions = {
        ...(given['maxCells'] === undefined ? {} : { maxCells: number(given['maxCells']) }),
        ...(given['password'] === undefined ? {} : { password: string(given['password']) }),
    };
    const schema = schemaOf(object(key(entry, 'schema')));
    try {
        return snapshotAnswer(await readXlsxSnapshot(schema, file, options));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the answer the case holds; anything else is rethrown
        if (error instanceof SnapshotError) {
            return { refused: { message: error.message, row: error.row === undefined ? null : error.row, column: error.column === undefined ? null : error.column } };
        }
        if (error instanceof XlsxError) return { file: { reason: error.reason, message: error.message } };
        // A Schema refused says so in schemaPlan's words; a TypeError in other words is a defect of the reader.
        if (error instanceof TypeError && /^(A |The |Column |Columns |Only )/.test(error.message)) return { schema: error.message };
        throw error;
    }
}

function snapshotAnswer(snapshot: Snapshot): Json {
    return {
        rows: snapshot.rowCount,
        recordKey: snapshot.recordKey === undefined ? null : snapshot.recordKey,
        columns: snapshot.columns.map((column, c) => ({ name: column.name, caption: column.caption, kind: column.kind, values: valuesOf(snapshot, c) })),
    };
}

function valuesOf(snapshot: Snapshot, c: number): readonly Json[] {
    const column = snapshot.columns[c];
    if (column === undefined) throw new Error(`The Snapshot has no column ${c}.`);
    return Array.from({ length: snapshot.rowCount }, (_, row) => valueOf(column, row));
}

/** A value as a case writes it: a Decimal and an Integer as text, so that JSON keeps every digit, and a Date as ISO 8601. */
function valueOf(column: SnapshotColumn, row: number): Json {
    if (column.isBlank(row)) return null;
    switch (column.kind) {
        case 'text': return column.valueAt(row);
        case 'decimal': {
            const value = column.valueAt(row);
            return value === null ? null : decimalText(value);
        }
        case 'integer': return String(column.valueAt(row));
        case 'double': return column.valueAt(row);
        case 'boolean': return column.valueAt(row);
        case 'date': {
            const ticks = column.valueAt(row);
            return ticks === null ? null : ticksText(ticks).replace(/T00:00:00$/, '');
        }
        default: throw new Error(`${String(column satisfies never)} is not a column.`);
    }
}

function schemaOf(written: JsonObject): XlsxSchema {
    known(written, 'columns', 'sheet', 'table', 'range', 'hasHeader', 'blankText', 'recordKey');
    return {
        columns: list(key(written, 'columns')).map(each => {
            const column = object(each);
            known(column, 'name', 'kind', 'header', 'position', 'caption', 'blankText');
            return {
                name: string(key(column, 'name')),
                kind: string(key(column, 'kind')) as XlsxSchemaColumn['kind'],
                ...leftOut(column, 'header', string),
                ...leftOut(column, 'position', number),
                ...leftOut(column, 'caption', string),
                ...leftOut(column, 'blankText', texts),
            };
        }),
        ...leftOut(written, 'sheet', string),
        ...leftOut(written, 'table', string),
        ...leftOut(written, 'range', string),
        ...leftOut(written, 'hasHeader', flag),
        ...leftOut(written, 'blankText', texts),
        ...leftOut(written, 'recordKey', string),
    };
}

const texts = (value: Json): readonly string[] => list(value).map(string);

/** A key a case may leave out, left out then. */
function leftOut<T>(from: JsonObject, name: string, read: (value: Json) => T): { readonly [key: string]: T } {
    const value = from[name];
    return value === undefined ? {} : { [name]: read(value) };
}

/** The workbook a case writes sheet by sheet: its cell formats, a number format each, its worksheets and their tables. */
function workbook(written: JsonObject): Promise<Uint8Array> {
    known(written, 'sheets', 'formats', 'date1904');
    const parts: (readonly [string, string])[] = [];
    let sheets = '';
    let sheetRels = '';
    let tables = 0;
    let count = 0;
    for (const each of list(key(written, 'sheets')).map(object)) {
        known(each, 'name', 'data', 'state', 'tail', 'tables');
        count++;
        const state = each['state'] === undefined ? '' : ` state="${string(each['state'])}"`;
        sheets += `<sheet name="${string(key(each, 'name'))}" sheetId="${count}"${state} r:id="rId${count}"/>`;
        sheetRels += `<Relationship Id="rId${count}" Type="${rel}/worksheet" Target="worksheets/sheet${count}.xml"/>`;
        parts.push([`xl/worksheets/sheet${count}.xml`, sheet(text(key(each, 'data')), '', optional(each, 'tail', string, ''))]);
        if (each['tables'] === undefined) continue;
        let tableRels = '';
        for (const table of list(each['tables']).map(object)) {
            known(table, 'name', 'ref', 'columns', 'headers', 'totals');
            tables++;
            tableRels += `<Relationship Id="rId${tables}" Type="${rel}/table" Target="../tables/table${tables}.xml"/>`;
            const rows = (table['headers'] === false ? ' headerRowCount="0"' : '') + (table['totals'] === true ? ' totalsRowCount="1"' : '');
            const columns = list(key(table, 'columns')).map((column, i) => `<tableColumn id="${i + 1}" name="${string(column)}"/>`);
            const name = string(key(table, 'name'));
            parts.push([`xl/tables/table${tables}.xml`,
                `<table xmlns="${main}" id="${tables}" name="${name}" displayName="${name}" ref="${string(key(table, 'ref'))}"${rows}><tableColumns count="${columns.length}">${columns.join('')}</tableColumns></table>`]);
        }
        parts.push([`xl/worksheets/_rels/sheet${count}.xml.rels`, `<Relationships xmlns="${packageRels}">${tableRels}</Relationships>`]);
    }
    if (written['formats'] !== undefined) {
        // Each a built-in format's id, or a code of its own.
        const formats = list(written['formats']);
        const codes = formats.flatMap((format, i) => (typeof format === 'string' ? [`<numFmt numFmtId="${200 + i}" formatCode="${format}"/>`] : []));
        const cellFormats = formats.map((format, i) => `<xf numFmtId="${typeof format === 'string' ? 200 + i : number(format)}" fontId="0" fillId="0" borderId="0"/>`);
        parts.push(['xl/styles.xml', `<styleSheet xmlns="${main}"><numFmts count="${codes.length}">${codes.join('')}</numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellXfs count="${formats.length}">${cellFormats.join('')}</cellXfs></styleSheet>`]);
        sheetRels += `<Relationship Id="rIdStyles" Type="${rel}/styles" Target="styles.xml"/>`;
    }
    const types = Array.from({ length: Math.max(0, count - 1) }, (_, i) => `<Override PartName="/xl/worksheets/sheet${i + 2}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    return zipOf([
        ['[Content_Types].xml', contentTypesWith(types.join(''))],
        ['_rels/.rels', rootRels],
        ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${main}" xmlns:r="${rel}">${written['date1904'] === true ? '<workbookPr date1904="1"/>' : ''}<sheets>${sheets}</sheets></workbook>`],
        ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${packageRels}">${sheetRels}</Relationships>`],
        ...parts,
    ]);
}
