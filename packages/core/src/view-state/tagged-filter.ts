// A source's filter, whose operands are the values its engine compares, made the View State's again: each operand
// carrying the type its column's declared type and date type hold (ADR-0207, ADR-0720 section 6). The inverse of
// engineFilterOf, so that the view on screen can be written, saved and asked about.

import { ticksOfTemporal, type SnapshotDecimal } from '@ex-grid/data';
import type { FilterClause, GridFilter } from '../query/filter';
import type { FilteredColumn } from './engine-values';
import { exactDecimalDigits, significantDigits } from './engine-values';
import { integerRanges } from './operand-text';
import type { ViewStateOperand } from './view-state';

const ticksPerMinute = 600_000_000n;
// 1970-01-01T00:00:00 in .NET's ticks, from which an Instant and a Date count.
const unixEpochTicks = 621_355_968_000_000_000n;

/**
 * `filter`, as a grid's source holds it, each operand made the {@link ViewStateOperand} its column compares with: a
 * text column's string a String, a boolean column's boolean a Boolean, a number column's number the Decimal its
 * shortest text names (a Double where that text holds more significant digits than a grid compares a Decimal at) and
 * its `bigint` an Int64 (a UInt64 or a Decimal past that), and a date column's Temporal value the operand of its
 * date type: a `PlainDateTime` an Unspecified DateTime, a `PlainDate` a DateOnly, and a `ZonedDateTime` a
 * DateTimeOffset at its offset, an `Instant` or a `Date` one at +00:00. An operand already typed is kept, and a Blank
 * among In's operands stays `null`. `columnOf` answers each filtered column (a {@link GridColumn} will do). A column it
 * does not answer, and an operand that is not of its column's type, are refused with a `TypeError` naming them: a
 * filter on screen is one the engine took, so either is a defect of whoever set it.
 */
export function taggedFilterOf(filter: GridFilter | undefined, columnOf: (column: string) => FilteredColumn | undefined): GridFilter | undefined {
    if (filter === undefined) return undefined;
    const specs = Object.entries(filter.columns).map(([name, spec]) => {
        const column = columnOf(name);
        if (column === undefined) throw new TypeError(`The filter is on column '${name}', which the grid does not have.`);
        const clauses = spec.clauses.map((clause): FilterClause => {
            const { value, values } = clause;
            return {
                ...clause,
                ...(value === undefined || value === null ? {} : { value: tagged(value, column, name) }),
                ...(values === undefined ? {} : { values: values.map(one => (one === null ? null : tagged(one, column, name))) }),
            };
        });
        return [name, { ...spec, clauses }] as const;
    });
    return { ...filter, columns: Object.fromEntries(specs) };
}

function tagged(value: unknown, column: FilteredColumn, name: string): ViewStateOperand {
    if (isTyped(value)) return value;
    const { type } = column;
    const dateType = type === 'date' ? column.dateType ?? 'dateTime' : undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- a Date column's dates are dateTime unless declared (QueryColumn.dateType)
    const refuse = (): never => {
        const shown = typeof value === 'object' && value !== null ? Object.prototype.toString.call(value) : `${typeof value} ${String(value)}`;
        throw new TypeError(`Column '${name}' is ${dateType ?? type}, and its filter holds ${shown}.`);
    };
    switch (type) {
        case 'text': return typeof value === 'string' ? { type: 'string', value } : refuse();
        case 'boolean': return typeof value === 'boolean' ? { type: 'boolean', value } : refuse();
        case 'number': {
            if (typeof value === 'bigint') return wholeOperand(value) ?? refuse();
            if (typeof value !== 'number' || !Number.isFinite(value)) return refuse();
            const decimal = decimalOfNumber(value);
            return decimal !== undefined && significantDigits(decimal) <= exactDecimalDigits ? { type: 'decimal', value: decimal } : { type: 'double', value };
        }
        case 'date': {
            if (typeof value !== 'object' || value === null) return refuse();
            const tag = Object.prototype.toString.call(value);
            switch (dateType) {
                case 'dateTime': return tag === '[object Temporal.PlainDateTime]' ? { type: 'dateTime', ticks: defined(ticksOfTemporal(value)), kind: 'unspecified' } : refuse();
                case 'dateOnly': return tag === '[object Temporal.PlainDate]' ? { type: 'dateOnly', ticks: defined(ticksOfTemporal(value)) } : refuse();
                case 'dateTimeOffset': return instantOperand(value, tag) ?? refuse();
                case undefined: throw new Error('Internal: a Date column has a date type.');
                default: throw new Error(`Internal: ${String(dateType satisfies never)} is not a date type.`);
            }
        }
        default: throw new Error(`Internal: ${String(type satisfies never)} is not a column type.`);
    }
}

/** A `bigint` as the first whole-number type that holds it, or a Decimal past them. */
function wholeOperand(value: bigint): ViewStateOperand | undefined {
    const [least, most] = integerRanges.int64;
    if (value >= least && value <= most) return { type: 'int64', value };
    if (value >= 0n && value <= integerRanges.uInt64[1]) return { type: 'uInt64', value };
    return (value < 0n ? -value : value) < 2n ** 96n ? { type: 'decimal', value: { mantissa: value, scale: 0 } } : undefined;
}

/** An instant as a DateTimeOffset: a `ZonedDateTime` at its own offset, an `Instant` or a `Date` at +00:00. */
function instantOperand(value: object, tag: string): ViewStateOperand | undefined {
    let epochNanoseconds: bigint;
    let offsetMinutes = 0;
    if (tag === '[object Temporal.ZonedDateTime]' || tag === '[object Temporal.Instant]') {
        const read: unknown = Reflect.get(value, 'epochNanoseconds');
        if (typeof read !== 'bigint') return undefined;
        epochNanoseconds = read;
        if (tag === '[object Temporal.ZonedDateTime]') {
            const offset: unknown = Reflect.get(value, 'offsetNanoseconds');
            if (typeof offset !== 'number' || offset % 60_000_000_000 !== 0) return undefined;
            offsetMinutes = offset / 60_000_000_000;
        }
    } else if (value instanceof Date) {
        const time = value.getTime();
        if (!Number.isFinite(time)) return undefined;
        epochNanoseconds = BigInt(time) * 1_000_000n;
    } else {
        return undefined;
    }
    if (epochNanoseconds % 100n !== 0n) throw new RangeError(`The instant's nanoseconds are finer than the 100 a date holds.`);
    const ticks = epochNanoseconds / 100n + unixEpochTicks + BigInt(offsetMinutes) * ticksPerMinute;
    return { type: 'dateTimeOffset', ticks, offsetMinutes };
}

/** A number as the Decimal its shortest text names, 12.5 as 12.5 and 1e-7 as 0.0000001, or `undefined` where a Decimal
 * holds no such number: more than 28 places, or more than 96 bits of digits. */
function decimalOfNumber(value: number): SnapshotDecimal | undefined {
    const [mantissa = '', exponent = ''] = value.toExponential().split('e');
    const digits = mantissa.replace('.', '').replace('-', '');
    const places = digits.length - 1 - Number(exponent);
    const whole = BigInt((value < 0 ? '-' : '') + digits);
    const decimal = places >= 0 ? { mantissa: whole, scale: places } : { mantissa: whole * 10n ** BigInt(-places), scale: 0 };
    return decimal.scale <= 28 && (decimal.mantissa < 0n ? -decimal.mantissa : decimal.mantissa) < 2n ** 96n ? decimal : undefined;
}

function defined(ticks: bigint | undefined): bigint {
    if (ticks === undefined) throw new Error('Internal: a Temporal value of a date tag gave no ticks.');
    return ticks;
}

// An operand already typed: an object whose `type` is a string, as the View State's reader writes them.
function isTyped(value: unknown): value is ViewStateOperand {
    return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'type') === 'string';
}
