// Runs the shared decimal cases of tests/cases/data/decimal-arithmetic.json (ADR-0802, ADR-0060), whose answers xUnit
// wrote from C#'s own decimal and holds it to on every .NET: @ex-grid/data's transcription gives the same product,
// quotient and sum, and the same `undefined` where C# overflows.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    decimalAdd, decimalCanonical, decimalDivide, decimalFromText, decimalMultiply, decimalQuotient, decimalText, decimalZero, type SnapshotDecimal,
} from '../src/index';
import { cases, key, list, text, type Json } from './case-json';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/decimal-arithmetic.json');

function answer(operation: string, a: SnapshotDecimal, b: SnapshotDecimal): SnapshotDecimal | undefined {
    switch (operation) {
        case 'product': return decimalMultiply(a, b);
        case 'quotient': return decimalQuotient(a, b);
        case 'sum': return decimalAdd(a, b);
        default: throw new Error(`'${operation}' is no operation the cases name.`);
    }
}

describe('tests/cases/data/decimal-arithmetic.json', () => {
    for (const entry of cases(JSON.parse(fs.readFileSync(file, 'utf8')) as Json)) {
        it(text(key(entry, 'name')), () => {
            expect.hasAssertions();
            const operation = text(key(entry, 'operation'));
            const answers = list(key(entry, 'pairs')).map(pair => {
                const [a, b] = list(pair).map(value => decimalFromText(text(value)));
                if (a === undefined || b === undefined) throw new Error('A pair is two decimals.');
                const value = answer(operation, a, b);
                return value === undefined ? null : decimalText(decimalCanonical(value));
            });
            expect(answers).toEqual(key(entry, 'is'));
        });
    }

    it('ADR-0802: a quotient by 0 is refused, never given a value', () => {
        expect(() => decimalQuotient(decimalFromText('1'), decimalZero)).toThrow(RangeError);
        expect(() => decimalDivide(decimalFromText('1'), 0)).toThrow(RangeError);
    });
});
