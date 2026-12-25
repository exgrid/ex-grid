// Which group a value falls in, and what a group is called (ADR-0783). A group's Item is a number or a date under any
// culture: a range's start, a unit's number, the first of a range of days; what lies outside is a step before the
// first group and a step after the last. The bounds of ranges are computed in decimal, on the numbers as they are
// written, so 0.3 by 0.1 is in the range that starts at 0.3. The C# engine's FieldGrouping.

import type { Culture } from '../culture/culture-data';
import { ItemKeys, type ItemKey } from '../items/item-key';
import { endOfGroupDate, leapDayOf, monthAndDayOf, ticksOfGroupDate, type PivotDateGroup, type PivotFieldGroup, type PivotRangeGroup } from '../layout/field-group';
import { unreachable } from '../must';
import { dateParts, formatDate } from '../text/date-text';
import { formatDouble } from '../text/number-text';
import { datePartLabel, dayLabel, hourLabel, pivotWordIds, sixtiethLabel, type PivotLabel } from '../words/pivot-words';

const ticksPerDay = 864_000_000_000n;

// A number as it is written: a whole number of 10^-scale.
interface Written {
    readonly digits: bigint;
    readonly scale: number;
}

function writtenOf(value: number): Written {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value));
    if (match === null) throw new Error(`Internal: ${value} is not written as a number.`);
    const [, sign = '', whole = '', fraction = '', exponent = '0'] = match;
    const digits = BigInt(`${sign}${whole}${fraction}`);
    const scale = fraction.length - Number(exponent);
    return scale < 0 ? { digits: digits * 10n ** BigInt(-scale), scale: 0 } : { digits, scale };
}

function at(value: Written, scale: number): bigint {
    return value.digits * 10n ** BigInt(scale - value.scale);
}

function floorDivide(a: bigint, b: bigint): bigint {
    const quotient = a / b;
    return a % b !== 0n && a < 0n ? quotient - 1n : quotient;
}

// Up to here a double counts ranges one by one, and tells each range's start from the next.
const countable = 2 ** 51;
const wholeLimit = 1e15;

/** The numbers of a field in ranges: range `index` starts `index` widths from the start, at the double nearest the
 * decimal that is. */
class Ranges {
    readonly #from: number;
    readonly #start: number | undefined;
    readonly #end: number | undefined;
    readonly #width: number;
    readonly #exactFrom: Written;
    readonly #exactWidth: Written;
    readonly #scale: number;
    // Whether every start is a whole number a double computes exactly.
    readonly #whole: boolean;
    readonly #starts = new Map<number, number>();
    // The range the end stands in, which is the last one.
    readonly #last: number | undefined;

    constructor(group: PivotRangeGroup) {
        const { start, end, width } = group;
        const from = start ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0783: with no start the ranges stand at whole numbers of widths, from 0
        this.#from = from;
        this.#start = start;
        this.#end = end;
        this.#width = width;
        this.#exactFrom = writtenOf(from);
        this.#exactWidth = writtenOf(width);
        this.#scale = Math.max(this.#exactFrom.scale, this.#exactWidth.scale);
        this.#whole = Number.isInteger(width) && Number.isInteger(from) && width < wholeLimit && Math.abs(from) < wholeLimit;
        if (end !== undefined) {
            const index = this.#indexOf(end);
            // An end that would start a range of its own is in the one before it, unless it is the start too.
            this.#last = this.#startOf(index) === end && !(start !== undefined && index === 0) ? index - 1 : index;
        }
    }

    // Where a range starts.
    #startOf(index: number): number {
        let start = this.#starts.get(index);
        if (start === undefined) {
            start = Number(`${at(this.#exactFrom, this.#scale) + BigInt(index) * at(this.#exactWidth, this.#scale)}e-${this.#scale}`);
            this.#starts.set(index, start);
        }
        return start;
    }

    // The range a number is in: the last one that starts at it or below it.
    #indexOf(value: number): number {
        const guess = Math.floor((value - this.#from) / this.#width);
        if (Math.abs(guess) >= countable) {
            const number = writtenOf(value);
            const scale = Math.max(number.scale, this.#scale);
            return Number(floorDivide(at(number, scale) - at(this.#exactFrom, scale), at(this.#exactWidth, scale)));
        }
        let index = guess;
        while (this.#startOf(index) > value) index--;
        while (this.#startOf(index + 1) <= value) index++;
        return index;
    }

    /** The range a number is in, by its start. */
    itemOf(value: number): number {
        if (this.#start !== undefined && value < this.#start) return this.#startOf(-1);
        const last = this.#last;
        if (last !== undefined && this.#end !== undefined && value > this.#end) return this.#startOf(last + 1);
        if (this.#whole && Math.abs(value) < wholeLimit) {
            const index = Math.floor((value - this.#from) / this.#width);
            return this.#from + (last !== undefined && index > last ? last : index) * this.#width;
        }
        const index = this.#indexOf(value);
        return this.#startOf(last !== undefined && index > last ? last : index);
    }

    /** Every range from the start, or the first of `items`, to the end, or the last of them, by its start (ADR-0885);
     * `undefined` past `limit`. What is outside the start and the end makes none. */
    between(items: readonly number[], limit: number): readonly number[] | undefined {
        const last = this.#last;
        const inside = items.filter(item => (this.#start === undefined || item >= this.#start) && (last === undefined || item <= this.#startOf(last))).map(item => this.#indexOf(item));
        const from = this.#start === undefined ? leastOf(inside) : 0;
        const to = last ?? greatestOf(inside);
        if (from === undefined || to === undefined) return [];
        if (to - from >= limit) return undefined;
        return Array.from({ length: to - from + 1 }, (_, i) => this.#startOf(from + i));
    }

    /** `0-9`, `<0`, `>100`, by the range's start; `0-10` where a number of the field is not whole. */
    labelOf(item: number, wholeNumbers: boolean, text: (value: number) => string): string {
        if (this.#start !== undefined && item < this.#start) return `<${text(this.#start)}`;
        if (this.#end !== undefined && this.#last !== undefined && item === this.#startOf(this.#last + 1)) return `>${text(this.#end)}`;
        const index = this.#indexOf(item);
        // Not where a range starts, which no grouping answers: shown as the number it is.
        if (this.#startOf(index) !== item) return text(item);
        const next = this.#startOf(index + 1);
        const high = this.#end !== undefined && next >= this.#end ? this.#end
            : wholeNumbers && Number.isInteger(this.#width) && Number.isInteger(this.#from) ? next - 1 : next;
        return high <= item ? text(item) : `${text(item)}-${text(high)}`;
    }
}

// A loop, not `Math.min(...)`: a field may have more Items than a call takes arguments.
function leastOf(values: readonly number[]): number | undefined {
    return values.length === 0 ? undefined : values.reduce((a, b) => Math.min(a, b));
}

function greatestOf(values: readonly number[]): number | undefined {
    return values.length === 0 ? undefined : values.reduce((a, b) => Math.max(a, b));
}

// What a unit's numbers lie between: one below the first and one past the last name what is outside.
const limits: Readonly<Record<PivotDateGroup['unit'], readonly [number, number]>> = Object.freeze({
    year: [0, 10_000], quarter: [0, 5], month: [0, 13], day: [0, 367], hour: [-1, 24], minute: [-1, 60], second: [-1, 60],
});

/** The dates of a field in one of their units, or in ranges of days. */
class Dates {
    readonly #group: PivotDateGroup;
    readonly #start: bigint | undefined;
    readonly #end: bigint | undefined;
    // The first day of the first range of days: the start's, or Monday 1 January 1.
    readonly #from: bigint;

    constructor(group: PivotDateGroup) {
        this.#group = group;
        this.#start = group.start === undefined ? undefined : ticksOfGroupDate(group.start);
        this.#end = group.end === undefined ? undefined : ticksOfGroupDate(group.end);
        this.#from = this.#start === undefined ? 0n : this.#start / ticksPerDay;
    }

    /** The unit a date is in, by its number, or the first of its range of days, by its ticks. */
    itemOf(ticks: bigint): number | bigint {
        const before = this.#start !== undefined && ticks < this.#start;
        const after = this.#end !== undefined && ticks >= endOfGroupDate(this.#end);
        const { unit, days } = this.#group;
        if (days !== undefined) {
            if (before) return (this.#from - BigInt(days)) * ticksPerDay;
            if (after) return this.#after(days) * ticksPerDay;
            return (this.#from + floorDivide(ticks / ticksPerDay - this.#from, BigInt(days)) * BigInt(days)) * ticksPerDay;
        }
        const [below, above] = limits[unit];
        return before ? below : after ? above : numberIn(unit, ticks);
    }

    // The first day past the range of days the end stands in.
    #after(days: number): bigint {
        if (this.#end === undefined) throw new Error('Internal: a date is after an end that is not there.');
        return this.#from + (floorDivide(this.#end / ticksPerDay - this.#from, BigInt(days)) + 1n) * BigInt(days);
    }

    /** Every group of the unit, or, for years and ranges of days, every one from the start, or the first of `keys`, to the
     * end, or the last of them (ADR-0885); `undefined` past `limit`. */
    between(keys: readonly ItemKey[], limit: number): readonly ItemKey[] | undefined {
        const { unit, days } = this.#group;
        const [below, above] = limits[unit];
        if (days === undefined && unit !== 'year') return numbersFrom(below + 1, above - 1);
        const end = this.#end;
        if (days === undefined) {
            const years = keys.filter(key => key.kind === 'number' && key.number > below && key.number < above).map(key => key.number);
            const from = this.#start === undefined ? leastOf(years) : dateParts(this.#start).year;
            const to = end === undefined ? greatestOf(years) : dateParts(end).year;
            return from === undefined || to === undefined ? [] : numbersFrom(from, to);
        }
        // By the place of each range, which is a whole number small enough for a double.
        const placeOf = (day: bigint): number => Number(floorDivide(day - this.#from, BigInt(days)));
        const places = keys.filter(key => key.kind === 'date').map(key => placeOf(key.ticks / ticksPerDay));
        const lastPlace = end === undefined ? undefined : placeOf(end / ticksPerDay);
        const inside = places.filter(place => (this.#start === undefined || place >= 0) && (lastPlace === undefined || place <= lastPlace));
        const from = this.#start === undefined ? leastOf(inside) : 0;
        const to = lastPlace ?? greatestOf(inside);
        if (from === undefined || to === undefined) return [];
        if (to - from >= limit) return undefined;
        return Array.from({ length: to - from + 1 }, (_, i) => ItemKeys.date((this.#from + BigInt(from + i) * BigInt(days)) * ticksPerDay));
    }

    /** Whether its Items are dates, each the first of a range of days. */
    get areDays(): boolean {
        return this.#group.days !== undefined;
    }

    labelOf(key: ItemKey, culture: Culture, label: PivotLabel | undefined): string | undefined {
        const day = (ticks: bigint): string => formatDate(ticks, ticks % ticksPerDay === 0n ? 'd' : 'G', culture.data.date);
        const { unit, days } = this.#group;
        if (days !== undefined) {
            if (this.#start !== undefined && key.ticks < this.#from * ticksPerDay) return `<${day(this.#start)}`;
            if (this.#end !== undefined && key.ticks === this.#after(days) * ticksPerDay) return `>${day(this.#end)}`;
            const last = key.ticks + BigInt(days - 1) * ticksPerDay;
            const end = this.#end === undefined ? undefined : this.#end / ticksPerDay * ticksPerDay;
            const high = end !== undefined && last > end ? end : last;
            return high === key.ticks ? day(key.ticks) : `${day(key.ticks)} - ${day(high)}`;
        }
        const [below, above] = limits[unit];
        if (this.#start !== undefined && key.number === below) return `<${day(this.#start)}`;
        if (this.#end !== undefined && key.number === above) return `>${day(this.#end)}`;
        // A number the unit has none of, which no grouping answers, is shown as it is.
        if (!Number.isInteger(key.number) || key.number <= below || key.number >= above) return undefined;
        switch (unit) {
            case 'year':
            case 'quarter':
            case 'month': return datePartLabel(unit, key.number, label);
            case 'day': {
                const { month, day: of } = monthAndDayOf(key.number);
                return dayLabel(month, of, label);
            }
            case 'hour': return hourLabel(key.number, label);
            case 'minute': return sixtiethLabel(pivotWordIds.dateMinute, key.number, label);
            case 'second': return sixtiethLabel(pivotWordIds.dateSecond, key.number, label);
            default: return unreachable(unit);
        }
    }
}

function numbersFrom(first: number, last: number): readonly ItemKey[] {
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => ItemKeys.number(first + i));
}

function numberIn(unit: PivotDateGroup['unit'], ticks: bigint): number {
    const parts = dateParts(ticks);
    switch (unit) {
        case 'year': return parts.year;
        case 'quarter': return Math.floor((parts.month - 1) / 3) + 1;
        case 'month': return parts.month;
        case 'day': return leapDayOf(ticks);
        case 'hour': return parts.hour;
        case 'minute': return parts.minute;
        case 'second': return parts.second;
        default: return unreachable(unit);
    }
}

/** A group at work: the Item each value of its field belongs to, and the Items' labels. */
export class FieldGrouping {
    /** The group. */
    readonly group: PivotFieldGroup;
    readonly #ranges: Ranges | undefined;
    readonly #dates: Dates | undefined;

    private constructor(group: PivotFieldGroup) {
        this.group = group;
        if (group.kind === 'range') this.#ranges = new Ranges(group);
        else this.#dates = new Dates(group);
    }

    static readonly #made = new WeakMap<PivotFieldGroup, FieldGrouping>();

    /** The grouping of a group, made once. */
    static of(group: PivotFieldGroup): FieldGrouping {
        let grouping = FieldGrouping.#made.get(group);
        if (grouping === undefined) {
            grouping = new FieldGrouping(group);
            FieldGrouping.#made.set(group, grouping);
        }
        return grouping;
    }

    /** Whether it groups values of a kind: a range numbers, a unit dates. A Blank and a number no one can hold are of no
     * kind, and stay the Items they are. */
    takes(kind: 'number' | 'date' | 'text' | 'boolean'): boolean {
        return kind === (this.#ranges === undefined ? 'date' : 'number');
    }

    /** The Item of a finite number: its range's start. */
    itemOfNumber(value: number): number {
        if (this.#ranges === undefined) throw new Error(`Internal: '${this.group.field}' is grouped by a unit of dates, and holds the number ${value}.`);
        return this.#ranges.itemOf(value);
    }

    /** The Item of a date: a unit's number, or the ticks of the first of a range of days. */
    itemOfDate(ticks: bigint): number | bigint {
        if (this.#dates === undefined) throw new Error(`Internal: '${this.group.field}' is grouped into ranges, and holds a date.`);
        return this.#dates.itemOf(ticks);
    }

    /** Every group the field has, whether or not a record is in it, from the Items its data carries (ADR-0885): each of a
     * unit's; each range, year and range of days from the start to the end, or from the first to the last of `keys` where
     * the group names none. `undefined` past `limit`. */
    groupsBetween(keys: readonly ItemKey[], limit: number): readonly ItemKey[] | undefined {
        if (this.#dates !== undefined) return this.#dates.between(keys, limit);
        if (this.#ranges === undefined) throw new Error('Internal: a group has neither ranges nor dates.');
        return this.#ranges.between(keys.filter(key => key.kind === 'number').map(key => key.number), limit)?.map(start => ItemKeys.number(start));
    }

    /** The label of one of the group's Items, or `undefined` for one it does not make: a Blank, `#NUM!`, text. */
    labelOf(key: ItemKey, wholeNumbers: boolean, culture: Culture, label: PivotLabel | undefined): string | undefined {
        if (this.#ranges !== undefined) {
            // A bound is written with every digit it has: General would round two ranges past 10^11 to one label.
            return key.kind === 'number' ? this.#ranges.labelOf(key.number, wholeNumbers, value => formatDouble(value, undefined, culture.data.number)) : undefined;
        }
        if (this.#dates === undefined || key.kind !== (this.#dates.areDays ? 'date' : 'number')) return undefined;
        return this.#dates.labelOf(key, culture, label);
    }
}
