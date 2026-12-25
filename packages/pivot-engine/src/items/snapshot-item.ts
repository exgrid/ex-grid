// The Item a Snapshot's value belongs to (ADR-0060), for a Consumer that reads a Snapshot's rows beside the
// engine, such as ExBoard telling which rows stand under a pivot's selected cells (ADR-0340, Q5).

import type { SnapshotColumn } from '@ex-grid/data';
import { decimalToNumber } from '../aggregates/exact-decimal';
import { FieldGrouping } from '../groups/grouping';
import type { PivotFieldGroup } from '../layout/field-group';
import { unreachable } from '../must';
import type { PivotDetailValue } from '../source/pivot-source';
import { ItemKeys, toPublicKey, type ItemKey, type PivotItemKey } from './item-key';

/** The Item the value of `column` at `row` belongs to, as the engine groups a field over that column: a number
 * by its double, a Decimal by the double C# converts it to, a date by its clock value, and a Blank as Blank. Where the
 * layout places the column's field in one of its Field Groups, `group` is that group, and the Item is the value's group
 * (ADR-0783); a value of a kind the group does not take is refused with a TypeError, as the engine's report is. */
export function pivotItemKeyAt(column: SnapshotColumn, row: number, group?: PivotFieldGroup): PivotItemKey {
    const key = itemKeyOf(column, row);
    return toPublicKey(group === undefined ? key : groupedKeyOf(key, group));
}

/** The Item a value belongs to, as a record behind a cell carries it: the Item
 * {@link pivotItemKeyAt} answers for the same value in a Snapshot, its group's where one is given (ADR-0783). */
export function pivotItemKeyOf(value: PivotDetailValue, group?: PivotFieldGroup): PivotItemKey {
    const key = itemKeyOfDetail(value);
    return toPublicKey(group === undefined ? key : groupedKeyOf(key, group));
}

function itemKeyOfDetail(value: PivotDetailValue): ItemKey {
    if (value === null) return ItemKeys.blank;
    if (typeof value === 'string') return ItemKeys.text(value);
    if (typeof value === 'number') return ItemKeys.number(value);
    if (typeof value === 'bigint') return ItemKeys.date(value);
    if (typeof value === 'boolean') return ItemKeys.boolean(value);
    return ItemKeys.number(decimalToNumber(value));
}

/** The Item of a value's Item in a group: a Blank and `#NUM!` stay themselves. */
function groupedKeyOf(key: ItemKey, group: PivotFieldGroup): ItemKey {
    const grouping = FieldGrouping.of(group);
    if (key.kind === 'number' && grouping.takes('number')) return ItemKeys.number(grouping.itemOfNumber(key.number));
    if (key.kind === 'date' && grouping.takes('date')) {
        const item = grouping.itemOfDate(key.ticks);
        return typeof item === 'number' ? ItemKeys.number(item) : ItemKeys.date(item);
    }
    if (key.kind === 'blank' || key.kind === 'error') return key;
    throw new TypeError(`'${group.field}' holds a ${key.kind}, which is in no ${group.kind === 'range' ? 'range of numbers' : 'group of dates'} (ADR-0783).`);
}

function itemKeyOf(column: SnapshotColumn, row: number): ItemKey {
    switch (column.kind) {
        case 'text': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.text(value); }
        case 'decimal': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.number(decimalToNumber(value)); }
        case 'integer': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.number(Number(value)); }
        case 'double': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.number(value); }
        case 'date': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.date(value); }
        case 'boolean': { const value = column.valueAt(row); return value === null ? ItemKeys.blank : ItemKeys.boolean(value); }
        default: return unreachable(column);
    }
}
