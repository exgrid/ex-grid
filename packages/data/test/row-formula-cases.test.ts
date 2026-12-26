// Runs the shared cases of tests/cases/data/row-formula.json (ADR-0894), which xUnit runs against ExGrid.Data as well.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decimalFromText, decimalText, RowFormula, type RowFormulaColumn } from '../src/index';
import { cases, key, list, text, type Json } from './case-json';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/row-formula.json');

const columnOf = (name: string): RowFormulaColumn => ['revenue', 'cost', 'p&l [net]'].includes(name) ? 'number' : name === 'desk' ? 'other' : undefined;

describe('tests/cases/data/row-formula.json', () => {
    for (const entry of cases(JSON.parse(fs.readFileSync(file, 'utf8')) as Json)) {
        it(text(key(entry, 'name')), () => {
            expect.hasAssertions();
            if (entry['rename'] !== undefined) {
                const names = new Map(Object.entries(key(entry, 'names') as Record<string, string>));
                expect(RowFormula.renamed(text(entry['rename']), name => {
                    const other = names.get(name);
                    return other === undefined ? name : other;
                })).toBe(key(entry, 'renamed'));
                return;
            }
            const reading = RowFormula.read(text(key(entry, 'text')), columnOf);
            if (!('formula' in reading)) {
                expect({ says: reading.says, refusal: reading.refusal }).toEqual({ says: entry['says'], refusal: entry['refusal'] });
                return;
            }
            expect(reading.formula.reads).toEqual(entry['reads']);
            for (const row of list(key(entry, 'rows'))) {
                const [values, answer] = list(row);
                const is = reading.formula.over(name => {
                    const value = (values as Record<string, string | null>)[name];
                    return typeof value === 'string' ? decimalFromText(value) : null;
                });
                expect(is === null ? null : decimalText(is)).toBe(answer);
            }
        });
    }
});
