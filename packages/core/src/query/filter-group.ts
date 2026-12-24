// The conditions of a Filter that reach across columns (ADR-0855): groups of conditions, each on a column, joined by And
// or Or, and groups within them.

import type { FilterCombinator, FilterSpec, GridFilter } from './filter';

/** A condition on one column, inside a {@link FilterGroup}. */
export interface ColumnCondition {
    /** The column's name. */
    readonly column: string;
    /** What its cell is held to, as a column's own condition in {@link GridFilter.columns} is. */
    readonly spec: FilterSpec;
}

/** One condition of a {@link FilterGroup}: on a column, or a group of its own. */
export type FilterCondition = ColumnCondition | FilterGroup;

/** Conditions on any columns, joined by one combinator (ADR-0855): a row stays where all of them hold, or any of them. A
 * group holds groups, to {@link filterGroupDepth} deep, so "A, and either B or C" is one group in another. */
export interface FilterGroup {
    /** How the conditions combine. */
    readonly combinator: FilterCombinator;
    /** The conditions, at least one. */
    readonly conditions: readonly FilterCondition[];
}

/** How deep groups stand in one another at the most, the Filter's own counted (ADR-0855). */
export const filterGroupDepth = 8;

/** Whether a condition is a group. */
export function isFilterGroup(condition: FilterCondition): condition is FilterGroup {
    return 'conditions' in condition;
}

/** A Filter with every condition on a column replaced by what `map` makes of it: the columns' own, and those in its
 * groups (ADR-0855). Everything else is kept, so an operand is written another way in one place. */
export function mapFilterSpecs(filter: GridFilter, map: (column: string, spec: FilterSpec) => FilterSpec): GridFilter {
    // Built from entries, never by assigning a key: a column named `__proto__` is a column like any other.
    const columns = Object.fromEntries(Object.entries(filter.columns).map(([name, spec]) => [name, map(name, spec)]));
    const { where } = filter;
    return where === undefined ? { ...filter, columns } : { ...filter, columns, where: mapGroup(where, map) };
}

function mapGroup(group: FilterGroup, map: (column: string, spec: FilterSpec) => FilterSpec): FilterGroup {
    return {
        ...group,
        conditions: group.conditions.map(condition => (isFilterGroup(condition) ? mapGroup(condition, map) : { ...condition, spec: map(condition.column, condition.spec) })),
    };
}

/** Every condition on a column a group holds, in its order, those of its groups included. */
export function conditionsOf(group: FilterGroup): readonly ColumnCondition[] {
    return group.conditions.flatMap(condition => (isFilterGroup(condition) ? conditionsOf(condition) : [condition]));
}
