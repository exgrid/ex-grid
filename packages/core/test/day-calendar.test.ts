import { describe, expect, it } from 'vitest';
import { calendarCulture, dayByKey, dayNamed, dayText, dayWithin } from '../src/dom/day-calendar';
import { dayAfter, monthAfter, weekdayOf } from '../src/query/iso-days';
import { defined } from '../src/must';

const day = (text: string): ReturnType<typeof dayWithin> => defined(dayNamed(text), text);
const said = (found: ReturnType<typeof dayAfter>): string | undefined => (found === undefined ? undefined : dayText(found));

describe('The days of a calendar (ADR-0851)', () => {
    it('names a day only where the calendar has it', () => {
        expect(['2024-02-29', '2026-02-29', '1900-02-29', '2000-02-29', '2026-13-01', '0000-01-01', '2026-1-1'].map(text => said(dayNamed(text))))
            .toEqual(['2024-02-29', undefined, undefined, '2000-02-29', undefined, undefined, undefined]);
    });

    it('steps over months, years and the two ends of what a date holds', () => {
        expect([said(dayAfter(day('2026-12-31'), 1)), said(dayAfter(day('0099-12-31'), 1)), said(dayAfter(day('0001-01-01'), -1)), said(dayAfter(day('9999-12-31'), 1))])
            .toEqual(['2027-01-01', '0100-01-01', undefined, undefined]);
        expect([monthAfter({ year: 2026, month: 1 }, -1), monthAfter({ year: 9999, month: 12 }, 1)]).toEqual([{ year: 2025, month: 12 }, undefined]);
        expect(weekdayOf(day('2026-12-24'))).toBe(4);
    });

    it.each([
        ['ArrowLeft', '2026-01-30'], ['ArrowRight', '2026-02-01'], ['ArrowUp', '2026-01-24'], ['ArrowDown', '2026-02-07'],
        ['Home', '2026-01-26'], ['End', '2026-02-01'], ['PageUp', '2025-12-31'], ['PageDown', '2026-02-28'],
        ['Shift+PageUp', '2025-01-31'], ['Shift+PageDown', '2027-01-31'], ['Tab', undefined],
    ])('ED-73: %s from a Saturday the 31st, in a week that starts on Monday, is %s', (key, to) => {
        expect(said(dayByKey(key, day('2026-01-31'), 1, {}))).toBe(to);
    });

    it('ED-74: a key never leaves the bounds', () => {
        expect(said(dayByKey('PageDown', day('2026-01-31'), 0, { max: '2026-02-10' }))).toBe('2026-02-10');
        expect(said(dayWithin(day('2020-01-01'), { min: '2026-01-05' }))).toBe('2026-01-05');
    });

    it.each([
        ['invariant', 0, 'Sun', '2026 December'], ['en-US', 0, 'Sun', 'December 2026'], ['en-GB', 1, 'Mon', 'December 2026'], ['ja-JP', 0, '日', '2026年12月'],
        ['de-DE', 1, 'Mo', 'Dezember 2026'], ['es-ES', 1, 'lun', 'diciembre de 2026'], ['ar-EG', 6, undefined, undefined],
    ])('ED-72: %s starts its week and names its month as the culture does', (locale, weekStart, first, title) => {
        const culture = calendarCulture(locale);
        expect(culture.weekStart).toBe(weekStart);
        if (first === undefined) return;
        expect([culture.shortDays[weekStart], culture.monthTitle({ year: 2026, month: 12 })]).toEqual([first, title]);
    });
});
