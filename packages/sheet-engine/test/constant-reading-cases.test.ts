// Runs the shared cases of a text file's field as a cell holds it (tests/cases/sheet/constant-reading.json; ADR-1003), which
// xUnit runs against ExSheet.Engine's ConstantReading as well. tests/cases/README.md says what a case holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readConstant } from '../src/constant-reading';
import { Culture } from '../src/culture';

interface Field {
    readonly field: string;
    readonly number?: number;
    readonly boolean?: boolean;
    readonly error?: string;
    readonly text?: string;
    readonly format?: string;
    readonly kept?: string;
}

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/sheet/constant-reading.json');
const { cases } = JSON.parse(fs.readFileSync(file, 'utf8')) as { readonly cases: readonly { readonly name: string; readonly culture: string; readonly fields: readonly Field[] }[] };

function answer(field: string, culture: Culture): Field {
    const { value, numberFormat, keptAsText } = readConstant(field, culture);
    const held = value.kind === 'number' ? { number: value.number + 0 } : value.kind === 'boolean' ? { boolean: value.boolean } : value.kind === 'error' ? { error: value.error } : { text: value.text };
    return { field, ...held, ...(numberFormat === undefined ? {} : { format: numberFormat.code }), ...(keptAsText === undefined ? {} : { kept: keptAsText }) };
}

describe('constant-reading.json', () => {
    for (const { name, culture, fields } of cases) {
        it(name, () => {
            expect(fields.map(({ field }) => answer(field, Culture.of(culture)))).toStrictEqual(fields);
        });
    }
});
