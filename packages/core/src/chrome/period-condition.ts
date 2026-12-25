// A period as a column's condition (ADR-0854): its bounds as they are today, where the browser stands.

import type { DateType } from '../query/columns';
import type { IsoDay } from '../query/dates';
import type { FilterSpec } from '../query/filter';
import { filterPeriodDays, filterPeriods, type FilterPeriod } from '../query/filter-periods';
import { calendarCulture, dayText } from '../dom/day-calendar';
import type { GridCulture } from './grid-culture';
import { periodLabelId } from './filter-panel-words';
import { readOperand, type TemporalLike } from './operand-reading';

/** What a period's bounds are written for: the column's date type, the culture whose week it is, and what makes dates. */
export interface PeriodColumn {
    readonly dateType: DateType | undefined;
    readonly culture: GridCulture;
    readonly temporal: TemporalLike | undefined;
}

/** The day it is where the browser stands (ADR-0851). */
export function browserDay(): IsoDay {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/** `period` as a condition on the column, its bounds as they are today. */
export function periodCondition(period: FilterPeriod, { dateType, culture, temporal }: PeriodColumn): FilterSpec {
    const days = filterPeriodDays(period, browserDay(), calendarCulture(culture.name).weekStart);
    if (days === undefined) throw new RangeError(`The period '${period}' runs past the days a calendar has (ADR-0854).`);
    const bound = (day: IsoDay): unknown => {
        const { value } = readOperand('date', dateType === 'dateTimeOffset' ? `${dayText(day)}T00:00:00${offsetAt(day)}` : dayText(day), culture, dateType, temporal);
        if (value === undefined) throw new Error(`Internal: the day ${dayText(day)} did not read as a ${String(dateType)}.`);
        return value;
    };
    return Object.freeze({
        clauses: Object.freeze([{ operator: 'greaterThanOrEqual', value: bound(days.from) }, { operator: 'lessThan', value: bound(days.before) }] as const), period,
    });
}

/** The period a text names in the grid's words, whatever its case. */
export function periodNamed(text: string, words: (id: string) => string): FilterPeriod | undefined {
    const typed = text.trim().toLowerCase();
    return filterPeriods.find(period => words(periodLabelId(period)).toLowerCase() === typed);
}

// The offset the browser's clock has as the day begins, which daylight saving makes the day's own.
function offsetAt({ year, month, day }: IsoDay): string {
    const at = new Date(0);
    at.setFullYear(year, month - 1, day);
    at.setHours(0, 0, 0, 0);
    const minutes = -at.getTimezoneOffset();
    const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
    return `${minutes < 0 ? '-' : '+'}${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
