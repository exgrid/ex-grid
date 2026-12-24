// What the shared cases do not reach of Computed Columns (ADR-0802): the Snapshot they are added to as @ex-grid/data
// holds one, and what a caller in TypeScript can hand over.
import { describe, expect, it } from 'vitest';
import {
    applyChangeBatch, BoardInput, createChangeBatch, createSnapshot, decimalFromText, decimalText, type ComputedColumn, type DataShapeColumn, type Snapshot,
} from '../src/index';

const declared: readonly DataShapeColumn[] = [{ name: 'id', kind: 'integer' }, { name: 'pnl', kind: 'decimal' }, { name: 'notional', kind: 'decimal' }];

const money = (text: string | null) => (text === null ? null : decimalFromText(text));

function trades(rows: readonly (readonly [number, string | null, string | null])[]): Snapshot {
    return createSnapshot({
        version: 7,
        recordKey: 'id',
        columns: [
            { name: 'id', kind: 'integer', values: rows.map(([id]) => id) },
            { name: 'desk', kind: 'text', values: rows.map(() => 'EMEA') },
            { name: 'pnl', kind: 'decimal', values: rows.map(([, pnl]) => money(pnl)) },
            { name: 'notional', kind: 'decimal', values: rows.map(([, , notional]) => money(notional)) },
        ],
    });
}

function decimals(snapshot: Snapshot, name: string): (string | null)[] {
    const column = snapshot.column(name);
    if (column.kind !== 'decimal') throw new Error(`${name} is ${column.kind}.`);
    return Array.from({ length: snapshot.rowCount }, (_, row) => {
        const value = column.valueAt(row);
        return value === null ? null : decimalText(value);
    });
}

function only(input: BoardInput): ComputedColumn {
    const [column] = input.computed;
    if (column === undefined) throw new Error('The input computes nothing.');
    return column;
}

describe('a Snapshot with an input\'s Computed Columns', () => {
    const margin = new BoardInput('trades', declared, [{ name: 'margin', formula: '=[@pnl]/[@notional]' }]);

    it('ADR-0802: gains the columns and shares the rest: version, Record Key and the columns themselves', () => {
        const snapshot = trades([[1, '10', '100'], [2, null, '50'], [3, '5', '0']]);
        const { snapshot: computed, blanks } = margin.withComputed(snapshot);
        expect(computed.version).toBe(7n);
        expect(computed.recordKey).toBe('id');
        expect(computed.rowCount).toBe(3);
        expect(computed.columns.map(column => column.name)).toEqual(['id', 'desk', 'pnl', 'notional', 'margin']);
        snapshot.columns.forEach((column, i) => expect(computed.columns[i]).toBe(column));
        expect(snapshot.columns).toHaveLength(4);
        expect(decimals(computed, 'margin')).toEqual(['0.1', null, null]);
        expect(computed.column('margin').isBlank(1)).toBe(true);
        expect(blanks).toEqual([{ column: 'margin', count: 2, missingValue: 1, zeroDivisor: 1, notFinite: 0 }]);
    });

    it('ADR-0802: is computed anew from the next version of the host\'s', () => {
        const snapshot = trades([[1, '10', '100'], [2, '5', '50']]);
        const next = applyChangeBatch(snapshot, createChangeBatch({ changed: trades([[1, '30', '100']]), removedKeys: [2n], added: trades([[3, '1', '8']]) })).after;
        expect(decimals(margin.withComputed(next).snapshot, 'margin')).toEqual(['0.3', '0.125']);
    });

    it('ADR-0802: is computed over a Snapshot this package made, never a look-alike', () => {
        const snapshot = trades([[1, '10', '100']]);
        const { version, recordKey, rowCount, columns } = snapshot;
        const likeOne: Snapshot = { version, recordKey, rowCount, columns, column: name => snapshot.column(name) };
        expect(() => margin.withComputed(likeOne)).toThrow(TypeError);
        expect(() => only(margin).ratioOfSums(likeOne, [0])).toThrow(TypeError);
    });

    it('ADR-0802: an input\'s shape says what computes a column, and its declared columns do not', () => {
        expect(margin.shape.columns.map(column => column.computed?.name)).toEqual([undefined, undefined, undefined, 'margin']);
        expect(margin.column('margin')?.computed).toBe(only(margin));
        expect(margin.columns).toHaveLength(3);
    });
});

describe('a Computed Column', () => {
    it('ADR-0802: an input made in code refuses a formula as a declaration does', () => {
        expect(() => new BoardInput('trades', declared, [{ name: 'x', formula: '=[@pn]' }]))
            .toThrow(new TypeError('Column \'x\' reads column \'pn\', which input \'trades\' does not declare.'));
        expect(() => new BoardInput('trades', declared, [{ name: '', formula: '=[@pnl]' }])).toThrow(TypeError);
    });

    it('ADR-0802: a column with no ratio of sums says why rather than answer with one', () => {
        const input = new BoardInput('trades', declared, [{ name: 'twice', formula: '=[@pnl]*2' }]);
        const { snapshot } = input.withComputed(trades([[1, '10', '100']]));
        expect(() => only(input).ratioOfSums(snapshot, [0])).toThrow('Column \'twice\' divides by no column, so it has no ratio of sums.');
    });

    it('ADR-0802: a ratio of sums refuses a row the Snapshot does not hold', () => {
        const input = new BoardInput('trades', declared, [{ name: 'margin', formula: '=[@pnl]/[@notional]' }]);
        const { snapshot } = input.withComputed(trades([[1, '10', '100']]));
        expect(() => only(input).ratioOfSums(snapshot, [1])).toThrow(RangeError);
        expect(() => only(input).ratioOfSums(snapshot, [-1])).toThrow(RangeError);
    });

    it('ADR-0802: a sum of thousands of terms is read and computed without a call for each', () => {
        const input = new BoardInput('trades', declared, [{ name: 'long', formula: `=${Array.from({ length: 50_000 }, () => '[@id]').join('+')}` }]);
        expect(decimals(input.withComputed(trades([[1, null, null], [2, null, null]])).snapshot, 'long')).toEqual(['50000', '100000']);
    });
});
