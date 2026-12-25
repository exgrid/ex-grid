// Layer 1: a column's condition as one line of text (ADR-0853), read and written.
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { gridCulture } from '../src/chrome/grid-culture';
import { filterSummaryOf, filterTextOf, readFilterText, type FilterTextColumn } from '../src/chrome/filter-text';
import type { FilterSpec } from '../src/query/filter';

const column = (type: FilterTextColumn['type'], locale = 'en-US', dateType?: FilterTextColumn['dateType']): FilterTextColumn =>
    ({ type, dateType, culture: gridCulture(locale), temporal: Temporal });

function read(text: string, of: FilterTextColumn): FilterSpec | string | undefined {
    const reading = readFilterText(text, of);
    return 'spec' in reading ? reading.spec : `refused ${reading.refused.refusal} ${reading.operand}`;
}
const words = (id: string): string => id;
const textOf = (value: unknown): string => `«${String(value)}»`;
const one = (operator: string, value?: unknown): object => ({ clauses: [value === undefined ? { operator } : { operator, value }] });
const at = (text: string): Temporal.PlainDateTime => Temporal.PlainDateTime.from(text);

describe('A condition as text (ADR-0853)', () => {
    it.each([
        ['', undefined], ['  ', undefined], ['Rates', one('contains', 'Rates')], [' new york ', one('contains', 'new york')],
        ['=Rates', one('equals', 'Rates')], ['<> Rates', one('notEquals', 'Rates')], ['=', one('isBlank')], ['<>', one('isNotBlank')],
        ['UST*', one('startsWith', 'UST')], ['*10Y', one('endsWith', '10Y')], ['*T 1*', one('contains', 'T 1')], ['<>*UST*', one('doesNotContain', 'UST')],
        ['>5', one('contains', '>5')], ['*', one('contains', '*')], ['=UST*', one('equals', 'UST*')],
    ])('FL-23: text %j', (text, condition) => { expect(read(text, column('text'))).toEqual(condition); });

    it.each([
        ['1,500', one('equals', 1500)], ['>= 1500', one('greaterThanOrEqual', 1500)], ['<>-3', one('notEquals', -3)], ['<0.5', one('lessThan', 0.5)],
        ['>', 'refused notReadable >'], ['>x', 'refused notReadable x'],
    ])('FL-23: number %j', (text, condition) => { expect(read(text, column('number'))).toEqual(condition); });

    it('FL-23: a number is the culture\'s, and one that reads two ways is refused', () => {
        expect(read('>1.500,5', column('number', 'de-DE'))).toEqual(one('greaterThan', 1500.5));
        expect(filterTextOf({ clauses: [{ operator: 'greaterThan', value: 1500.5 }] }, column('number', 'de-DE'))).toBe('>1500,5');
    });

    it('FL-24: a day on a column of days is that day, and on one of dates and times the whole of it', () => {
        const day = Temporal.PlainDate.from('2026-12-24');
        expect(read('>2026-12-24', column('date', 'en-US', 'dateOnly'))).toEqual(one('greaterThan', day));
        const times = column('date', 'en-GB');
        const [start, end] = [at('2026-12-24T00:00'), at('2026-12-25T00:00')];
        expect(read('24/12/2026', times)).toEqual({ clauses: [{ operator: 'greaterThanOrEqual', value: start }, { operator: 'lessThan', value: end }] });
        expect(read('<>2026-12-24', times)).toEqual({ clauses: [{ operator: 'lessThan', value: start }, { operator: 'greaterThanOrEqual', value: end }], combinator: 'or' });
        expect([read('>2026-12-24', times), read('>=2026-12-24', times), read('<2026-12-24', times), read('<=2026-12-24', times)])
            .toEqual([one('greaterThanOrEqual', end), one('greaterThanOrEqual', start), one('lessThan', start), one('lessThan', end)]);
        expect(read('=2026-12-24 00:00', times)).toEqual(one('equals', start));
        expect(read('9999-12-31', times)).toEqual(one('equals', at('9999-12-31T00:00')));
    });

    it('FL-25: writes the text that reads back as the condition, and nothing where none does', () => {
        const text = column('text');
        for (const typed of ['Rates', '=Rates', '<>Rates', '=', '<>', 'UST*', '*10Y', '<>*UST*']) {
            expect(filterTextOf(read(typed, text) as FilterSpec, text)).toBe(typed);
        }
        const times = column('date');
        for (const typed of ['2026-12-24', '<>2026-12-24', '>=2026-12-24', '<2026-12-24', '>2026-12-24 09:30:00']) {
            expect(filterTextOf(read(typed, times) as FilterSpec, times)).toBe(typed);
        }
        expect(filterTextOf(undefined, text)).toBe('');
        expect(filterTextOf({ clauses: [{ operator: 'contains', value: '=x' }] }, text)).toBeUndefined();
        expect(filterTextOf({ clauses: [{ operator: 'contains', value: 'UST*' }] }, text)).toBeUndefined();
        expect(filterTextOf({ clauses: [{ operator: 'in', values: ['Rates'] }] }, text)).toBeUndefined();
        expect(filterTextOf({ clauses: [{ operator: 'equals', value: at('2026-12-24T00:00') }] }, times)).toBe('2026-12-24 00:00:00');
    });

    it('FL-25: says a condition no text can', () => {
        expect(filterSummaryOf({ clauses: [{ operator: 'in', values: ['Rates', null] }] }, column('text'), words, textOf)).toBe('«Rates», filter-blanks');
        expect(filterSummaryOf({ clauses: [{ operator: 'greaterThan', value: 5 }, { operator: 'isBlank' }], combinator: 'or' }, column('number'), words, textOf)).toBe('>5 filter-or =');
        expect(filterSummaryOf({ clauses: [{ operator: 'contains', value: '=x' }] }, column('text'), words, textOf)).toBe('filter-operator-contains =x');
    });
});
