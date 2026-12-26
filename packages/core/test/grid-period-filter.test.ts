// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Date column filtered by a period (ADR-0854). The bounds are clauses any source evaluates;
// the grid writes them as they are where the browser stands, and again as the day turns.
import { Temporal } from 'temporal-polyfill';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { periodCondition } from '../src/chrome/period-condition';
import { gridCulture } from '../src/chrome/grid-culture';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridFilter } from '../src/query/filter';
import { InMemoryGridSource } from '../src/source/in-memory-source';
import { mount, painted, q, unmountAll } from './grid-harness';

interface Trade { readonly day: Temporal.PlainDate }
const first = Temporal.PlainDate.from('2026-10-01');
const rows: readonly Trade[] = Array.from({ length: 120 }, (_, i) => ({ day: first.add({ days: i }) }));
const columns: readonly GridColumn<Trade>[] = [{ name: 'Day', type: 'date', dateType: 'dateOnly', value: trade => trade.day, width: 160 }];

function made(filter?: GridFilter): { root: HTMLElement; told: ReturnType<typeof mount>['told']; source: InMemoryGridSource<Trade> } {
    const source = InMemoryGridSource.from(rows);
    source.setColumns(columns);
    source.setFilter(filter);
    return { ...mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, showFilterRow: true, temporal: Temporal }), source };
}
const bounds = (source: InMemoryGridSource<Trade>): readonly string[] | undefined => source.snapshot().filter?.columns['Day']?.clauses.map(({ operator, value }) => `${operator} ${String(value)}`);
const saved = (from: string, before: string): GridFilter => ({
    columns: { Day: { period: 'thisMonth', clauses: [{ operator: 'greaterThanOrEqual', value: Temporal.PlainDate.from(from) }, { operator: 'lessThan', value: Temporal.PlainDate.from(before) }] } },
});

const of = (dateType: 'dateTime' | 'dateTimeOffset', locale: string): readonly string[] =>
    periodCondition('thisWeek', { dateType, culture: gridCulture(locale), temporal: Temporal }).clauses.map(({ value }) => String(value));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 23, 55) });
});
afterEach(() => {
    unmountAll();
    vi.useRealTimers();
});

describe('A period as a condition (ADR-0854)', () => {
    it('FL-32: the bounds in a filter set on another day are written again as they are today', async () => {
        const { root, source } = made(saved('2026-10-01', '2026-11-01'));
        await painted();
        expect([bounds(source), source.snapshot().totalCount]).toEqual([['greaterThanOrEqual 2026-12-01', 'lessThan 2027-01-01'], 31]);
        source.setFilter(saved('2026-11-01', '2026-12-01'));
        await painted();
        expect(bounds(source), 'and each time one is brought back').toEqual(['greaterThanOrEqual 2026-12-01', 'lessThan 2027-01-01']);
        source.setFilter(saved('2026-11-01', '2026-12-01'));
        await painted();
        expect(bounds(source)?.[0]).toBe('greaterThanOrEqual 2026-12-01');
        expect(root.hasAttribute('data-ex-settled')).toBe(true);
    });

    it('FL-33: the bounds follow the day as it turns, and a grid taken away looks no more', async () => {
        const { told, source } = made(saved('2026-12-01', '2027-01-01'));
        await painted();
        vi.setSystemTime(new Date(2027, 0, 1, 0, 0));
        told.clock.advance(5 * 60_000);
        await painted();
        expect([bounds(source), source.snapshot().totalCount]).toEqual([['greaterThanOrEqual 2027-01-01', 'lessThan 2027-02-01'], 28]);
        unmountAll();
        vi.setSystemTime(new Date(2027, 1, 1, 0, 0));
        told.clock.advance(60 * 60_000);
        expect(bounds(source)?.[0]).toBe('greaterThanOrEqual 2027-01-01');
    });

    it('FL-34: the panel offers the periods first, and one chosen is the whole condition', async () => {
        const { root, source } = made();
        await painted();
        const open = async (): Promise<HTMLSelectElement> => {
            (q(root, '.ex-menu-button')).click();
            await painted();
            return q(root, '.ex-popover-period') as HTMLSelectElement;
        };
        const choose = async (value: string): Promise<void> => {
            const period = q(root, '.ex-popover-period') as HTMLSelectElement;
            period.value = value;
            period.dispatchEvent(new Event('change', { bubbles: true }));
            await painted();
        };
        const period = await open();
        expect([period.options.length, period.options[0]?.textContent, root.querySelectorAll('.ex-popover-form select').length]).toEqual([23, 'Period: (none)', 3]);
        await choose('last7Days');
        expect([root.querySelectorAll('.ex-popover-form select, .ex-popover-form input').length, document.activeElement === q(root, '.ex-popover-period')]).toEqual([1, true]);
        (q(root, '.ex-popover-actions button')).click();
        await painted();
        expect(source.snapshot().filter?.columns['Day']?.period).toBe('last7Days');
        expect(bounds(source)).toEqual(['greaterThanOrEqual 2026-12-25', 'lessThan 2027-01-01']);
        expect((await open()).value, 'it opens again on the period').toBe('last7Days');
        await choose('');
        expect([...root.querySelectorAll<HTMLInputElement>('.ex-popover-form input:not([type=radio])')].map(each => each.value), 'and without it on the bounds').toEqual(['2026-12-25', '2027-01-01']);
    });

    it('FL-35: a period\'s name typed in the Filter Row is the period, and the field shows it', async () => {
        const { root, source } = made();
        await painted();
        const field = q(root, '.ex-filter-field') as HTMLInputElement;
        field.focus();
        field.value = 'last month';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await painted();
        expect([source.snapshot().filter?.columns['Day']?.period, source.snapshot().totalCount]).toEqual(['lastMonth', 30]);
        source.setFilter(saved('2026-12-01', '2027-01-01'));
        field.blur();
        await painted();
        expect([field.value, field.readOnly]).toEqual(['This month', false]);
    });

    it('FL-31: the bounds are the column\'s date type\'s, an instant\'s at the browser\'s offset, and the week the culture\'s', () => {
        expect(of('dateTime', 'en-US')).toEqual(['2026-12-27T00:00:00', '2027-01-03T00:00:00']);
        expect(of('dateTime', 'de-DE')).toEqual(['2026-12-28T00:00:00', '2027-01-04T00:00:00']);
        const minutes = -new Date(2026, 11, 28).getTimezoneOffset();
        expect(Temporal.ZonedDateTime.from(of('dateTimeOffset', 'de-DE')[0] as string).epochMilliseconds).toBe(Date.UTC(2026, 11, 28) - (minutes * 60_000));
    });

    it('FL-41: a period in a group is asked for again as the day turns', async () => {
        const source = InMemoryGridSource.from(rows);
        source.setColumns(columns);
        const today = Temporal.PlainDate.from('2026-12-31');
        source.setFilter({ columns: {}, where: { combinator: 'and', conditions: [{ column: 'Day', spec: {
            period: 'today', clauses: [{ operator: 'greaterThanOrEqual', value: today }, { operator: 'lessThan', value: today.add({ days: 1 }) }],
        } }] } });
        const { told } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, temporal: Temporal });
        await painted();
        expect(source.snapshot().window.map(row => String(row.day))).toEqual(['2026-12-31']);
        vi.setSystemTime(new Date(2027, 0, 1, 0, 0));
        told.clock.advance(5 * 60_000);
        await painted();
        expect(source.snapshot().window.map(row => String(row.day))).toEqual(['2027-01-01']);
    });
});
