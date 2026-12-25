// The fields a layout can place (ADR-0783): the source's, each Field Group of the layout standing in its field's place
// where it has its name, and beside it where it has one of its own. The C# engine's GroupedFields.

import { FieldGrouping } from '../groups/grouping';
import type { PivotFieldGroup } from '../layout/field-group';
import type { PivotCalculatedField } from '../layout/calculated-field';
import type { FieldMeta, PivotField } from './pivot-field';

/** A field as one of its groups makes it: named and captioned as the group is, under the field's own caption where the
 * group has its name. The format, the declared order and the Order Key are of the field's own Items, and stay behind. */
export function groupedField(field: PivotField, group: PivotFieldGroup): PivotField {
    return Object.freeze({
        name: group.name,
        caption: group.name === field.name ? field.caption : group.name,
        type: field.type,
        itemOrder: Object.freeze([]),
        ...(field.column === undefined ? {} : { column: field.column }),
        group,
    });
}

/**
 * The fields a layout with these groups can place: `fields` in their order, a grouped one in its groups, and each group
 * with a name of its own after the field it groups. What the Field List lists. A group of a field that is not among them
 * makes none. The layout's calculated fields come last, in their order (ADR-0914).
 */
export function pivotFieldsUnder(fields: readonly PivotField[], groups: readonly PivotFieldGroup[] | undefined, calculated?: readonly PivotCalculatedField[]): readonly PivotField[] {
    const sources = groupedUnder(fields, groups);
    if (calculated === undefined || calculated.length === 0) return sources;
    return Object.freeze([...sources, ...calculated.map(field => Object.freeze({
        name: field.name, caption: field.name, type: 'number' as const, itemOrder: Object.freeze([]), calculated: field,
    }))]);
}

function groupedUnder(fields: readonly PivotField[], groups: readonly PivotFieldGroup[] | undefined): readonly PivotField[] {
    if (groups === undefined || groups.length === 0) return fields;
    return Object.freeze(fields.flatMap(field => {
        const its = groups.filter(group => group.field === field.name);
        const inPlace = its.find(group => group.name === field.name);
        return [inPlace === undefined ? field : groupedField(field, inPlace), ...its.filter(group => group !== inPlace).map(group => groupedField(field, group))];
    }));
}

/** The metas of the fields a layout with these groups places, by name: a grouped field's, with whether the source found
 * its numbers all whole, which its labels say. */
export function metasUnder(metas: ReadonlyMap<string, FieldMeta>, groups: readonly PivotFieldGroup[] | undefined, wholeNumbers: ReadonlySet<string>): ReadonlyMap<string, FieldMeta> {
    if (groups === undefined || groups.length === 0) return metas;
    const under = new Map(metas);
    for (const group of groups) {
        const base = metas.get(group.field);
        if (base !== undefined) under.set(group.name, groupedMeta(groupedField(base.field, group), group, wholeNumbers.has(group.name)));
    }
    return under;
}

/** The meta of a field in groups. */
export function groupedMeta(field: PivotField, group: PivotFieldGroup, wholeNumbers: boolean): FieldMeta {
    return Object.freeze({ field, declaredOrder: new Map<string, number>(), grouping: FieldGrouping.of(group), wholeNumbers });
}
