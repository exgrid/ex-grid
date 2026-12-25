// A Field Group as a Pivot Layout's JSON and a Pivot Source's documents write it (ADR-0783), the C# engine's
// PivotFieldGroupJson: `{"name":"Age","field":"Age","kind":"range","width":10,"start":0}`, or
// `{"name":"Years (Date)","field":"Date","kind":"date","unit":"year"}`.

import { PivotFormatError } from '../errors';
import { isObject, jsonDouble, JsonNumber, jsonObject, jsonString, member, type Json } from '../json/json-text';
import { pivotDateUnits, pivotFieldGroup, type PivotFieldGroup } from './field-group';

/** A group as JSON, its members in the C# writer's order. */
export function fieldGroupJson(group: PivotFieldGroup): string {
    const members: [string, string][] = [['name', jsonString(group.name)], ['field', jsonString(group.field)], ['kind', jsonString(group.kind)]];
    if (group.kind === 'range') {
        members.push(['width', jsonDouble(group.width)]);
        if (group.start !== undefined) members.push(['start', jsonDouble(group.start)]);
        if (group.end !== undefined) members.push(['end', jsonDouble(group.end)]);
        return jsonObject(members);
    }
    members.push(['unit', jsonString(group.unit)]);
    if (group.days !== undefined) members.push(['days', String(group.days)]);
    if (group.start !== undefined) members.push(['start', jsonString(group.start)]);
    if (group.end !== undefined) members.push(['end', jsonString(group.end)]);
    return jsonObject(members);
}

// A setting where the document gives it.
function given<K extends string, V>(name: K, value: V | undefined): Partial<Record<K, V>> {
    const one: Partial<Record<K, V>> = {};
    if (value !== undefined) one[name] = value;
    return one;
}

/** A group read back from {@link fieldGroupJson}'s JSON; one that cannot be is refused with a PivotFormatError. */
export function readFieldGroup(json: Json): PivotFieldGroup {
    if (!isObject(json)) throw new PivotFormatError('A Field Group is an object.');
    const text = (name: string): string => {
        const value = member(json, name);
        if (typeof value !== 'string') throw new PivotFormatError(`A Field Group's '${name}' is a string, and is required.`);
        return value;
    };
    const number = (name: string): number | undefined => {
        const value = member(json, name);
        if (value === undefined) return undefined;
        if (!(value instanceof JsonNumber)) throw new PivotFormatError(`A Field Group's '${name}' is a number.`);
        return Number(value.raw);
    };
    const kind = text('kind');
    if (kind !== 'range' && kind !== 'date') throw new PivotFormatError(`'${kind}' is not a kind of Field Group this reader knows.`);
    try {
        if (kind === 'range') {
            const width = number('width');
            if (width === undefined) throw new PivotFormatError("A Field Group of ranges has a 'width'.");
            return pivotFieldGroup({ kind, name: text('name'), field: text('field'), width, ...given('start', number('start')), ...given('end', number('end')) });
        }
        const named = text('unit');
        const unit = pivotDateUnits.find(candidate => candidate === named);
        if (unit === undefined) throw new PivotFormatError(`'${named}' is not a unit of dates this reader knows.`);
        return pivotFieldGroup({
            kind, name: text('name'), field: text('field'), unit, ...given('days', number('days')),
            ...given('start', member(json, 'start') === undefined ? undefined : text('start')), ...given('end', member(json, 'end') === undefined ? undefined : text('end')),
        });
    } catch (error) {
        if (error instanceof PivotFormatError) throw error;
        throw new PivotFormatError(`A Field Group that cannot be: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
}
