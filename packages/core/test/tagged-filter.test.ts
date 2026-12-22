// Layer 1: a source's filter made the View State's again (ADR-0207, ADR-0720 section 6), the inverse of
// engineFilterOf, so that a view filtered in the grid can be written. The C# core has no counterpart: its source
// holds a filter's operands as the typed values the View State's JSON writes.
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import type { GridFilter } from '../src/query/filter';
import { GridSource } from '../src/source/grid-source';
import { engineFilterOf, type FilteredColumn } from '../src/view-state/engine-values';
import { taggedFilterOf } from '../src/view-state/tagged-filter';
import { GridViewState } from '../src/view-state/view-state';
import { GridViewStateJson } from '../src/view-state/view-state-json';

const types: Readonly<Record<string, FilteredColumn>> = {
    desk: { type: 'text' }, pnl: { type: 'number' }, day: { type: 'date' }, live: { type: 'boolean' },
    settled: { type: 'date', dateType: 'dateOnly' }, at: { type: 'date', dateType: 'dateTimeOffset' },
};
const columnOf = (name: string): FilteredColumn | undefined => types[name];

function one(column: string, operand: unknown): unknown {
    const filter: GridFilter = { columns: { [column]: { clauses: [{ operator: 'equals', value: operand }] } } };
    return taggedFilterOf(filter, columnOf)?.columns[column]?.clauses[0]?.value;
}

describe('a source\'s filter made the View State\'s (ADR-0720 section 6)', () => {
    it('types each operand by its column, and engineFilterOf takes it back to the value it was', () => {
        const filter: GridFilter = {
            columns: {
                desk: { clauses: [{ operator: 'in', values: ['Rates', null] }], combinator: 'or' },
                pnl: { clauses: [{ operator: 'greaterThan', value: 1_000_000.5 }, { operator: 'lessThan', value: 3n }] },
                day: { clauses: [{ operator: 'equals', value: Temporal.PlainDateTime.from('2026-12-01T09:30:00.25') }] },
                live: { clauses: [{ operator: 'equals', value: true }] },
                settled: { clauses: [{ operator: 'greaterThanOrEqual', value: Temporal.PlainDate.from('2026-12-01') }] },
                at: { clauses: [{ operator: 'lessThan', value: Temporal.ZonedDateTime.from('2026-12-01T09:30:00+09:00[+09:00]') }] },
            },
        };
        const tagged = taggedFilterOf(filter, columnOf);
        const written = GridViewStateJson.write(new GridViewState({ columns: [], sorts: [], ...(tagged === undefined ? {} : { filter: tagged }) }));
        expect(written).toContain('{"operator":"In","values":[{"type":"String","value":"Rates"},null]}');
        expect(written).toContain('{"type":"Decimal","value":"1000000.5"}');
        expect(written).toContain('{"type":"Int64","value":"3"}');
        expect(written).toContain('{"type":"DateTime","value":"2026-12-01T09:30:00.2500000","kind":"Unspecified"}');
        expect(written).toContain('{"type":"Boolean","value":"true"}');
        expect(written).toContain('{"type":"DateOnly","value":"2026-12-01"}');
        expect(written).toContain('{"type":"DateTimeOffset","value":"2026-12-01T09:30:00.0000000\\u002B09:00"}');
        const back = engineFilterOf(tagged, columnOf);
        expect(back?.columns['pnl']?.clauses.map(c => c.value)).toEqual([1_000_000.5, 3n]);
        expect(String(back?.columns['day']?.clauses[0]?.value)).toBe('2026-12-01T09:30:00.25');
        expect(String(back?.columns['settled']?.clauses[0]?.value)).toBe('2026-12-01');
        expect(back?.columns['at']?.clauses[0]?.value).toMatchObject({
            epochNanoseconds: Temporal.Instant.from('2026-12-01T00:30:00Z').epochNanoseconds,
        });
    });

    it('writes a number of more digits than a grid compares a Decimal at as the Double it is', () => {
        expect(one('pnl', 0.1 + 0.2)).toEqual({ type: 'double', value: 0.1 + 0.2 });
        expect(one('pnl', 0.1)).toEqual({ type: 'decimal', value: { mantissa: 1n, scale: 1 } });
        expect(one('pnl', 2n ** 70n)).toEqual({ type: 'decimal', value: { mantissa: 2n ** 70n, scale: 0 } });
    });

    it('writes an Instant and a Date at +00:00', () => {
        expect(one('at', Temporal.Instant.from('2026-12-01T00:00:00Z'))).toMatchObject({ type: 'dateTimeOffset', offsetMinutes: 0 });
        expect(one('at', new Date(Date.UTC(2026, 11, 1)))).toMatchObject({ type: 'dateTimeOffset', offsetMinutes: 0 });
    });

    it('keeps an operand already typed', () => {
        const typed = { type: 'string', value: 'Rates' } as const;
        expect(one('desk', typed)).toBe(typed);
    });

    it('refuses an operand not of its column\'s type, and a column it is not told, naming them', () => {
        expect(() => one('pnl', '12')).toThrow(new TypeError("Column 'pnl' is number, and its filter holds string 12."));
        expect(() => one('settled', Temporal.PlainDateTime.from('2026-12-01T00:00'))).toThrow(
            new TypeError("Column 'settled' is dateOnly, and its filter holds [object Temporal.PlainDateTime]."));
        expect(() => one('pnl', Number.NaN)).toThrow("Column 'pnl' is number, and its filter holds number NaN.");
        expect(() => one('gone', 1)).toThrow(new TypeError("The filter is on column 'gone', which the grid does not have."));
    });

    it('ADR-0207: a view filtered in a grid is written and read back, where it threw before', () => {
        const source = GridSource.from([{ pnl: 5 }, { pnl: -5 }]);
        const columns = [{ name: 'pnl', type: 'number' as const, value: (row: { pnl: number }) => row.pnl }];
        source.setColumns(columns);
        source.setFilter({ columns: { pnl: { clauses: [{ operator: 'greaterThan', value: 0 }] } } });
        const { sorts, filter } = source.snapshot();
        expect(() => GridViewStateJson.write(GridViewState.of(columns, 0, sorts, filter))).toThrow('an operand of type number has no JSON form');
        const shown = GridViewState.of(columns, 0, sorts, taggedFilterOf(filter, name => columns.find(c => c.name === name)));
        const read = GridViewStateJson.read(GridViewStateJson.write(shown), columns);
        expect(read.equals(shown)).toBe(true);
        source.setFilter(engineFilterOf(read.filter, name => columns.find(c => c.name === name)));
        expect(source.snapshot().totalCount).toBe(1);
    });
});
