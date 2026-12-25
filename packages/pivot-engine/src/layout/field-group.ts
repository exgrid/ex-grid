// A Field Group (ADR-0783): Excel's Group…, held in the Pivot Layout. A field of numbers in ranges, or a field of
// dates in one of its units, under a name the layout places as it places a field. This is the model and its checks;
// which group a value falls in, and what the group is called, is groups/grouping.ts. The C# engine's
// PivotFieldGroup.

import { dateParts, formatDate } from '../text/date-text';
import { invariantDates } from '../text/invariant';
import { ticksOfKeyText } from '../items/item-key';

/** A unit dates are grouped by (ADR-0783), Excel's seven. */
export type PivotDateUnit = 'year' | 'quarter' | 'month' | 'day' | 'hour' | 'minute' | 'second';

/** Every date unit, the largest first, in the C# engine's order: what Group… offers. */
export const pivotDateUnits: readonly PivotDateUnit[] = Object.freeze(['year', 'quarter', 'month', 'day', 'hour', 'minute', 'second']);

/** A field of numbers in ranges of one width: `0-9`, `10-19` (ADR-0783). */
export interface PivotRangeGroup {
    /** Ranges of numbers. */
    readonly kind: 'range';
    /** What the layout places the group by: the field's own name, which then has the ranges for Items, or another. */
    readonly name: string;
    /** The source's field whose numbers it groups. */
    readonly field: string;
    /** How wide a range is, above 0. */
    readonly width: number;
    /** Where the first range starts; a number below it is in `<start`. Absent for no start: the ranges stand at whole
     * numbers of widths. */
    readonly start?: number;
    /** Where the last range ends, itself in it; a number above it is in `>end`. Absent for no end. */
    readonly end?: number;
}

/** A field of dates in one of its units: its months, or its weeks (ADR-0783). */
export interface PivotDateGroup {
    /** A unit of dates. */
    readonly kind: 'date';
    /** What the layout places the group by: the field's own name, which then has the units for Items, or another. */
    readonly name: string;
    /** The source's field whose dates it groups. */
    readonly field: string;
    /** The unit. */
    readonly unit: PivotDateUnit;
    /** For the unit `day`, how many days a group holds, 2 or more: 7 for weeks, counted from the start, or from a
     * Monday where there is none. Absent for each day of the year. */
    readonly days?: number;
    /** The first date grouped, `2026-01-01` or `2026-01-01T09:00:00`; one before it is in `<1/1/2026`. Absent for no
     * start. */
    readonly start?: string;
    /** The last date grouped, the whole of its day where it names no time; one after it is in `>12/31/2026`. Absent for
     * no end. */
    readonly end?: string;
}

/** A field in groups, held in a layout (ADR-0783). */
export type PivotFieldGroup = PivotRangeGroup | PivotDateGroup;

/** A group's settings: its name is its field's when left out. */
export type PivotFieldGroupInput = (Omit<PivotRangeGroup, 'name'> | Omit<PivotDateGroup, 'name'>) & { readonly name?: string };

/** The most days a group of days holds, as Excel's. */
export const mostGroupDays = 32_767;
const mostRanges = 1e15;
const ticksPerDay = 864_000_000_000n;
const lastTick = 3_155_378_975_999_999_999n;

/** The ticks of a group's date: `yyyy-MM-dd`, or an Item key's date with a time; `undefined` where it is neither. */
export function ticksOfGroupDate(text: string): bigint | undefined {
    return ticksOfKeyText(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00` : text);
}

/** A group's date as it is written: the day alone at midnight. */
export function groupDateOf(ticks: bigint): string {
    return formatDate(ticks, ticks % ticksPerDay === 0n ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF", invariantDates);
}

/** Where a date's grouping ends, exclusive: the day after an end that names no time, the tick after one that does. */
export function endOfGroupDate(ticks: bigint): bigint {
    return ticks % ticksPerDay === 0n ? ticks + ticksPerDay : ticks + 1n;
}

function finite(value: number, what: string, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${what} of '${field}' is a finite number, not ${String(value)} (ADR-0783).`);
    return value === 0 ? 0 : value;
}

function dateText(value: unknown, what: string, field: string): string {
    const ticks = typeof value === 'string' ? ticksOfGroupDate(value) : undefined;
    if (ticks === undefined) throw new TypeError(`${what} of '${field}' is a date, 2026-01-31 or 2026-01-31T09:00:00, not '${String(value)}' (ADR-0783).`);
    return groupDateOf(ticks);
}

/** A group, checked and frozen: a width above 0, a number of days from 2 for the unit `day` alone (1 says each day, as
 * leaving it out does), and an end no earlier than the start. */
export function pivotFieldGroup(input: PivotFieldGroupInput): PivotFieldGroup {
    // A caller without types can hand any kind and any unit: they are checked as such.
    const { field, name = field } = input;
    const kind: unknown = input.kind;
    if (typeof field !== 'string' || field.length === 0) throw new TypeError('A Field Group names the field it groups (ADR-0783).');
    if (typeof name !== 'string' || name.length === 0) throw new TypeError(`The group of '${field}' has a name, or leaves it out for the field's own (ADR-0783).`);
    if (input.kind === 'range') {
        const width = finite(input.width, 'The width of the ranges', field);
        if (width <= 0) throw new RangeError(`The ranges of '${field}' are wider than 0, not ${width} (ADR-0783).`);
        const start = input.start === undefined ? undefined : finite(input.start, 'The start', field);
        const end = input.end === undefined ? undefined : finite(input.end, 'The end', field);
        if (start !== undefined && end !== undefined && end < start) throw new RangeError(`The ranges of '${field}' end at ${end}, before they start at ${start} (ADR-0783).`);
        const tooFar = [start, end].find(bound => bound !== undefined && tooManyRanges(bound, width));
        if (tooFar !== undefined) {
            throw new RangeError(`Ranges of ${width} are too narrow for '${field}' at ${tooFar}: a number that large does not tell one from the next (ADR-0783).`);
        }
        return Object.freeze({ kind: 'range', name, field, width, ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) });
    }
    if (kind !== 'date') throw new TypeError(`'${String(kind)}' is not a kind of Field Group (ADR-0783).`);
    if (!pivotDateUnits.includes(input.unit)) throw new RangeError(`'${input.unit}' is not a unit dates are grouped by (ADR-0783).`);
    const days = input.days === 1 ? undefined : input.days;
    if (days !== undefined) {
        if (input.unit !== 'day') throw new TypeError(`The ${input.unit} of '${field}' has no number of days; the unit day has (ADR-0783).`);
        if (!Number.isInteger(days) || days < 1 || days > mostGroupDays) throw new RangeError(`A group of days holds from 1 to ${mostGroupDays} of them, not ${days} (ADR-0783).`);
    }
    const start = input.start === undefined ? undefined : dateText(input.start, 'The start', field);
    const end = input.end === undefined ? undefined : dateText(input.end, 'The end', field);
    if (start !== undefined && end !== undefined && endsBeforeStart(start, end)) {
        throw new RangeError(`The groups of '${field}' end at ${end}, before they start at ${start} (ADR-0783).`);
    }
    if (days !== undefined && noRoomForDays(days, start, end)) {
        throw new RangeError(`The groups of ${days} days of '${field}' leave no room in the calendar before their start or after their end (ADR-0783).`);
    }
    return Object.freeze({
        kind: 'date', name, field, unit: input.unit, ...(days === undefined ? {} : { days }), ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }),
    });
}

/** Whether ranges of `width` are too many between 0 and `bound` for a number that large to tell one from the next. */
export function tooManyRanges(bound: number, width: number): boolean {
    return Math.abs(bound) / width > mostRanges;
}

/** Whether the calendar has no room for the day a step of `days` before `start`, or a step after `end`, which name what
 * lies outside ranges of days. */
export function noRoomForDays(days: number, start: string | undefined, end: string | undefined): boolean {
    return (start !== undefined && ticksIn(start) / ticksPerDay < BigInt(days))
        || (end !== undefined && ticksIn(end) / ticksPerDay + 2n * BigInt(days) > lastTick / ticksPerDay);
}

/** Whether a group's `end` is a date before its `start`. */
export function endsBeforeStart(start: string, end: string): boolean {
    return ticksIn(end) < ticksIn(start);
}

function ticksIn(date: string): bigint {
    const ticks = ticksOfGroupDate(date);
    if (ticks === undefined) throw new Error(`Internal: '${date}' was checked to be a date.`);
    return ticks;
}

/** A layout's groups, each checked, and the ones of one field checked together (ADR-0783): two of one name, a field in
 * two ranges, in ranges and units at once, in one unit twice, or in units with two starts or two ends, is refused by
 * name. */
export function pivotFieldGroups(input: readonly PivotFieldGroupInput[]): readonly PivotFieldGroup[] {
    const groups = input.map(pivotFieldGroup);
    const named = new Set<string>();
    const first = new Map<string, PivotFieldGroup>();
    const units = new Set<string>();
    for (const group of groups) {
        if (named.has(group.name)) throw new TypeError(`Two Field Groups are named '${group.name}'; a layout could not say which it places (ADR-0783).`);
        named.add(group.name);
        const held = first.get(group.field);
        if (held === undefined) first.set(group.field, group);
        else if (group.kind === 'range' || held.kind === 'range') throw new TypeError(`'${group.field}' is grouped into ranges, and once more; a field has one grouping (ADR-0783).`);
        else if (held.start !== group.start || held.end !== group.end) throw new TypeError(`The units of '${group.field}' share one start and one end (ADR-0783).`);
        if (group.kind !== 'date') continue;
        const unit = `${group.unit}\u0000${group.field}`;
        if (units.has(unit)) throw new TypeError(`'${group.field}' is grouped by ${group.unit} twice (ADR-0783).`);
        units.add(unit);
    }
    return Object.freeze(groups);
}

/** Whether two groups are one. */
export function fieldGroupsEqual(a: PivotFieldGroup, b: PivotFieldGroup): boolean {
    if (a === b) return true;
    if (a.name !== b.name || a.field !== b.field || a.start !== b.start || a.end !== b.end) return false;
    if (a.kind === 'range') return b.kind === 'range' && a.width === b.width;
    return b.kind === 'date' && a.unit === b.unit && a.days === b.days;
}

/** The day of the year a date falls on, counted as in a leap year, so that a date has one number in every year:
 * 1 March is 61 (ADR-0783). */
export function leapDayOf(ticks: bigint): number {
    const { month, day } = dateParts(ticks);
    return daysBefore(month) + day;
}

/** The month and the day of a day of the year counted as {@link leapDayOf} counts it. */
export function monthAndDayOf(leapDay: number): { readonly month: number; readonly day: number } {
    let month = 12;
    while (daysBefore(month) >= leapDay) month--;
    return { month, day: leapDay - daysBefore(month) };
}

const lengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysBefore(month: number): number {
    return lengths.slice(0, month - 1).reduce((days, length) => days + length, 0);
}

/** The group a layout or a question places under a name, or `undefined` where the name is a field's own. */
export function groupNamed(groups: readonly PivotFieldGroup[] | undefined, name: string): PivotFieldGroup | undefined {
    return groups?.find(group => group.name === name);
}

/** Whether two placed names stand for the same Items: neither a group, or one group (ADR-0783). */
export function sameGroupOf(name: string, one: readonly PivotFieldGroup[] | undefined, other: readonly PivotFieldGroup[] | undefined): boolean {
    const mine = groupNamed(one, name);
    const theirs = groupNamed(other, name);
    return mine === undefined || theirs === undefined ? mine === theirs : fieldGroupsEqual(mine, theirs);
}
