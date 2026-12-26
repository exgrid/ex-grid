// A Snapshot's values handed to the views a Board draws, each in the form that view reads: a Date's ticks as a
// Temporal PlainDateTime, which the core and ExChart recognise by its tag (C#'s DateTime, which the C# views are
// handed), a table a chart reads, of the columns an input declares, a value folded into a figure, and a value that names a
// group in the form a grid's cell holds it, there and back.

import type { ChartData } from '@ex-grid/chart';
import { gridNumberOf, plainDateTimeOf } from '@ex-grid/core';
import {
    decimalOfWhole, ticksOfTemporal, toFifteenDigits, type AggregateAccumulator, type BoardInput, type Snapshot, type SnapshotColumn, type SnapshotDecimal,
    type SnapshotKind,
} from '@ex-grid/data';
import type { BoardValue } from './link-condition';
import { decimalOfNumber } from './tagged-filter';

/** Folds a value of a column of `kind` into `sum`: a Blank is in no figure, and what is no number is counted alone. */
export function foldSnapshotValue(sum: AggregateAccumulator, value: ReturnType<SnapshotColumn['valueAt']>, kind: SnapshotKind): void {
    if (value === null) return;
    if (typeof value === 'object') sum.addExact(value);
    else if (typeof value === 'number') sum.addDouble(value);
    // A date is a whole number of ticks and never a number (ADR-0060).
    else if (typeof value === 'bigint' && kind === 'integer') sum.addExact(decimalOfWhole(value));
    else sum.addOther();
}

/** The value of `column` at `row` in the form a chart reads: a Date as a `PlainDateTime`, every other value as the
 * Snapshot hands it out. */
export function chartValueAt(column: SnapshotColumn, row: number): unknown {
    if (column.kind !== 'date') return column.valueAt(row);
    const ticks = column.valueAt(row);
    return ticks === null ? null : plainDateTimeOf(ticks);
}

/** A value a chart read from a column of `kind`, in the form a Snapshot hands it out (ADR-0936): {@link chartValueAt} read back. A source of
 * the host's own may answer a decimal or an integer as a number, which is then the one its text says; a value of another kind is
 * refused with a `TypeError`, since it would match no row, quietly. */
export function valueOfChart(value: unknown, kind: SnapshotKind, column: string): BoardValue {
    if (value === null) return null;
    switch (kind) {
        case 'text': if (typeof value === 'string') return value; break;
        case 'boolean': if (typeof value === 'boolean') return value; break;
        case 'date': {
            const ticks = typeof value === 'object' ? ticksOfTemporal(value) : undefined;
            if (ticks !== undefined) return ticks;
            break;
        }
        case 'double':
            if (typeof value === 'number') return value;
            if (typeof value === 'bigint') return Number(value);
            break;
        case 'integer':
            if (typeof value === 'bigint') return value;
            if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
            break;
        case 'decimal':
            if (isDecimal(value)) return value;
            if (typeof value === 'bigint') return { mantissa: value, scale: 0 };
            if (typeof value === 'number' && Number.isFinite(value)) {
                const decimal = decimalOfNumber(value);
                if (decimal !== undefined) return decimal;
            }
            break;
        default: throw new Error(`Internal: ${String(kind satisfies never)} is not a kind.`);
    }
    throw new TypeError(`The chart's column '${column}' is declared a ${kind}, and its source answered a ${typeof value} there.`);
}

const isDecimal = (value: unknown): value is SnapshotDecimal => typeof value === 'object' && value !== null && 'mantissa' in value && 'scale' in value;

/** @internal A Decimal the Board computed as a chart holds it, and C#'s ComputedChartValue (ADR-0802): of more than fifteen
 * significant digits it is rounded to fifteen, half to even, and never before its point. A chart writes every digit it is
 * handed and takes no format, and a quotient's digits do not end. */
export function computedChartValue(value: SnapshotDecimal): SnapshotDecimal {
    return toFifteenDigits(value);
}

/** A chart's table over `snapshot`, showing only the columns `input` declares and computes, and, given `rows`, only the rows at
 * those positions: C#'s DeclaredChartData over SnapshotChartData. */
export function declaredChartData(snapshot: Snapshot, input: BoardInput, rows: readonly number[] | undefined): ChartData {
    const columns = Object.freeze(input.shape.columns.map(column => column.name));
    const held = new Map(columns.map(name => [name, snapshot.column(name)]));
    const computed = new Set(input.computed.map(column => column.name));
    return Object.freeze({
        columns,
        rowCount: rows === undefined ? snapshot.rowCount : rows.length,
        value(name: string, row: number): unknown {
            const column = held.get(name);
            if (column === undefined) throw new RangeError(`Input '${input.name}' does not declare column '${name}'.`);
            const at = rows === undefined ? row : rows[row];
            if (at === undefined) throw new RangeError(`Row ${row} is not one of the ${rows?.length} the chart reads.`);
            if (column.kind === 'decimal' && computed.has(name)) {
                const value = column.valueAt(at);
                return value === null ? null : computedChartValue(value);
            }
            return chartValueAt(column, at);
        },
    });
}

/** `value` as a grid's cell of a column of `kind` holds it: a Decimal as the number a grid reads it as, a Date as a
 * `PlainDateTime`, every other as the Snapshot hands it out. */
export function gridValueOf(value: BoardValue, kind: SnapshotKind): unknown {
    if (typeof value === 'bigint' && kind === 'date') return plainDateTimeOf(value);
    return typeof value === 'object' && value !== null ? gridNumberOf(value) : value;
}

/** What {@link gridValueOf} was handed for `held`. A Decimal comes back whole: a grid shows none it would round. */
export function boardValueOf(held: unknown, kind: SnapshotKind): BoardValue {
    if (held === null || typeof held === 'string' || typeof held === 'boolean' || typeof held === 'bigint') return held;
    if (typeof held === 'number') {
        const value = kind === 'decimal' ? decimalOfNumber(held) : held;
        if (value !== undefined) return value;
    } else if (typeof held === 'object') {
        const ticks = ticksOfTemporal(held);
        if (ticks !== undefined) return ticks;
    }
    throw new Error(`Internal: a grid holds a ${typeof held} for a value of kind ${kind}.`);
}
