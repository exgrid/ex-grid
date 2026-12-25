// Layer 1, DA-18: ExPivot answers through @ex-grid/data's one definition of the Aggregations. The shared Aggregation
// cases (tests/cases/data/aggregation.json), which ExGrid.Data's and @ex-grid/data's accumulators answer, are folded
// into one cell of the engine's columns, kept with every part, and each of the eleven Aggregations is read there as
// a pivot cell is: an error as ExPivot writes it. A pivot's values carry no error value, so a case that folds one
// in is the Selection Summary's alone (packages/core/test/summary-aggregation.test.ts).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggregations, decimalFromText, decimalText } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import { allParts, divideByZeroText, PartColumns, type AggregateValue } from '../src/aggregates/parts';
import { pivotErrorText } from '../src/items/item-key';

type Value = 'other' | 'error' | { readonly exact: string } | { readonly double: number | string };
type Answer = 'empty' | { readonly error: string } | { readonly exact: string } | { readonly double: number };

interface AggregationCase {
    readonly name: string;
    readonly values: readonly Value[];
    readonly is: Readonly<Record<string, Answer>>;
}

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/aggregation.json');
const cases = (JSON.parse(fs.readFileSync(file, 'utf8')) as { readonly cases: readonly AggregationCase[] }).cases;

const errors: Readonly<Record<string, string>> = { [divideByZeroText]: 'divideByZero', [pivotErrorText]: 'notANumber' };

function written(value: AggregateValue): Answer {
    if (value.kind === 'empty') return 'empty';
    if (value.kind === 'error') {
        const error = errors[value.error];
        if (error === undefined) throw new Error(`'${value.error}' is no error an Aggregation answers.`);
        return { error };
    }
    return value.exact === undefined ? { double: value.number } : { exact: decimalText(value.exact) };
}

describe('data/aggregation.json, through ExPivot\'s columns', () => {
    for (const c of cases.filter(each => !each.values.includes('error'))) {
        it(`${c.name} (a pivot cell)`, () => {
            const columns = new PartColumns(allParts);
            const cell = columns.addCell();
            for (const value of c.values) {
                if (value === 'other') columns.addOther(cell);
                else if (value === 'error') throw new Error('Internal: filtered out above.');
                else if ('exact' in value) columns.addExact(cell, decimalFromText(value.exact));
                else columns.addDouble(cell, Number(value.double));
            }
            columns.finish();
            columns.canonicalize();
            for (const aggregation of aggregations) expect(written(columns.read(cell, aggregation)), aggregation).toEqual(c.is[aggregation]);
        });
    }
});
