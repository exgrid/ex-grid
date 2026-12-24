// Runs the shared Computed Column cases of tests/cases/data/computed-column.json (ADR-0802), which xUnit runs against
// ExGrid.Data as well: a declaration's `computed` read and written, every refusal of a formula, what each row comes to
// and why one is Blank, and a ratio's total. tests/cases/README.md says what the file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BoardInput, BoardRefusedError, decimalText, readJsonText, type ComputedColumn, type ComputedSnapshot, type DataShapeColumn } from '../src/index';
import { cases, key, kindOf, list, text, valueOf, type Json, type JsonObject } from './case-json';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/data/computed-column.json');

const typed = (columns: readonly DataShapeColumn[]): Json => columns.map(({ name, kind }) => ({ name, type: kind }));

const said = (column: ComputedColumn): Json => ({
    name: column.name, formula: column.formula, type: column.kind, isRatio: column.isRatio, dividesBy: column.dividesBy,
    noRatioOfSums: column.noRatioOfSums ?? null, // oxlint-disable-line ex-grid/no-stand-in-default -- JSON writes a reason that is absent as null
});

function columnsOf(value: Json): DataShapeColumn[] {
    return list(value).map(column => ({ name: text(key(column, 'name')), kind: kindOf(key(column, 'type')) }));
}

/** The case's rows, bound: held by a source of the columns `holds` names where the case gives them, and otherwise of
 * those the input declares. */
function bound(entry: JsonObject): { readonly input: BoardInput; readonly computed: ComputedSnapshot } {
    const input = BoardInput.read('trades', readJsonText(text(key(entry, 'read'))), 'inputs.trades');
    const { holds } = entry;
    const source = new BoardInput('trades', holds === undefined ? input.columns : columnsOf(holds)).fromJson(text(key(entry, 'rows')));
    return { input, computed: input.withComputed(source) };
}

function position(value: Json): number {
    if (typeof value !== 'number') throw new Error(`Expected a row, not ${JSON.stringify(value)}.`);
    return value;
}

/** What the case says, as the package answers it. */
function answer(entry: JsonObject): Json {
    if (entry['rows'] === undefined) {
        const input = BoardInput.read('trades', readJsonText(text(key(entry, 'read'))), 'inputs.trades');
        expect(input.writeDeclaration()).toBe(BoardInput.read('trades', readJsonText(input.writeDeclaration()), 'inputs.trades').writeDeclaration());
        return { columns: typed(input.columns), shape: typed(input.shape.columns), computed: input.computed.map(said), written: input.writeDeclaration() };
    }
    const { input, computed } = bound(entry);
    const answers: { [key: string]: Json } = {
        computes: input.computed.map(({ name }) => {
            const column = computed.snapshot.column(name);
            return { name, kind: column.kind, values: Array.from({ length: computed.snapshot.rowCount }, (_, row) => valueOf(column, row)) };
        }),
        blanks: computed.blanks.map(({ missingValue, zeroDivisor, notFinite }) => ({ missingValue, zeroDivisor, notFinite })),
    };
    if (entry['ratioOfSums'] !== undefined) {
        answers['ratioOfSums'] = list(entry['ratioOfSums']).map(ask => {
            const column = input.computed.find(({ name }) => name === key(ask, 'column'));
            if (column === undefined) throw new Error('The case asks a column the input does not compute.');
            const total = column.ratioOfSums(computed.snapshot, list(key(ask, 'rows')).map(position));
            return { column: column.name, rows: key(ask, 'rows'), is: total === null || typeof total === 'number' ? total : decimalText(total) };
        });
    }
    return answers;
}

describe('tests/cases/data/computed-column.json', () => {
    for (const entry of cases(JSON.parse(fs.readFileSync(file, 'utf8')) as Json)) {
        it(text(key(entry, 'name')), () => {
            expect.hasAssertions();
            const { refused } = entry;
            if (refused !== undefined) {
                let error: unknown;
                try {
                    answer(entry);
                } catch (thrown) { // oxlint-disable-line ex-grid/no-catch -- the refusal is what the case holds, and anything else is rethrown
                    error = thrown;
                    if (!(thrown instanceof BoardRefusedError)) throw thrown;
                }
                expect(error).toMatchObject({ path: text(key(refused, 'path')), message: text(key(refused, 'message')) });
                return;
            }
            // What was declared and what is asked is no answer: every other key of the case is held.
            const asked = Object.keys(entry).filter(name => !['name', 'read', 'rows', 'holds'].includes(name));
            expect(asked).not.toEqual([]);
            const answers = answer(entry);
            for (const name of asked) expect(key(answers, name), name).toEqual(entry[name]);
        });
    }
});
