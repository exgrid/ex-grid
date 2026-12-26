import { describe, expect, it } from 'vitest';
import cases from '../../../tests/cases/query/filter-periods.json' with { type: 'json' };
import { filterPeriodDays, filterPeriods } from '../src/query/filter-periods';
import { dayNamed, dayText } from '../src/dom/day-calendar';

describe('filter periods', () => {
    for (const { name, today, weekStart, days } of cases.cases) {
        it(name, () => {
            const on = dayNamed(today);
            if (on === undefined) throw new Error(`${today} is not a day.`);
            const wanted: Readonly<Record<string, readonly string[] | null | undefined>> = days;
            const named = filterPeriods.filter(period => wanted[period] !== undefined);
            expect(named.toSorted(), 'every period the case names is one').toEqual(Object.keys(days).toSorted());
            expect(Object.fromEntries(named.map(period => {
                const run = filterPeriodDays(period, on, weekStart);
                return [period, run === undefined ? null : [dayText(run.from), dayText(run.before)]];
            }))).toEqual(days);
        });
    }

    it('ADR-0854: a period nobody declared is refused', () => {
        expect(() => filterPeriodDays('someday' as never, { year: 2026, month: 12, day: 24 }, 1)).toThrow(RangeError);
    });
});
