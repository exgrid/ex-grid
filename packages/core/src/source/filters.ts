// A Filter as a Grid Source keeps it (ADR-0023): copied when it is applied, so the Consumer's own objects
// behind it can change without reaching the source, compared by value, so the same Filter applied again
// is no change, and without one column's own condition, for that column's value list (ADR-0009). A member
// written as `null`, as a Query that came through JSON writes an absent one, is absent here as it is to
// the engine.

import { dateIdentity } from '../query/dates';
import type { FilterClause, FilterSpec, GridFilter, GridSearch } from '../query/filter';
import { isFilterGroup, type FilterCondition, type FilterGroup } from '../query/filter-group';
import { isBlank } from '../query/query-engine';

/** A frozen copy of the Filter, down to its value lists, with no member written as `null`. */
export function snapshotFilter(filter: GridFilter | undefined): GridFilter | undefined {
    if (filter === undefined) return undefined;
    const columns = Object.fromEntries(Object.entries(filter.columns).map(([name, spec]) => [name, snapshotSpec(spec)]));
    const { search, where, ...rest } = filter;
    const conditions = isBlank(where) ? {} : { where: snapshotGroup(where) };
    const copied = isBlank(search) ? {} : { search: Object.freeze({ text: search.text, columns: Object.freeze([...search.columns]) }) };
    return Object.freeze({ ...rest, columns: Object.freeze(columns), ...copied, ...conditions });
}

// A group whose conditions are missing is kept as it is, for the engine to refuse.
function snapshotGroup(group: FilterGroup): FilterGroup {
    const { combinator, conditions } = group;
    if (!Array.isArray(conditions)) return group;
    return Object.freeze({ combinator, conditions: Object.freeze(conditions.map(snapshotCondition)) });
}

function snapshotCondition(condition: FilterCondition): FilterCondition {
    if (isBlank(condition)) return condition;
    if (isFilterGroup(condition)) return snapshotGroup(condition);
    return isBlank(condition.spec) ? condition : Object.freeze({ column: condition.column, spec: snapshotSpec(condition.spec) });
}

function snapshotSpec(spec: FilterSpec): FilterSpec {
    const { combinator, clauses, period } = spec;
    return Object.freeze({
        clauses: Object.freeze(clauses.map(snapshotClause)), ...(isBlank(combinator) ? {} : { combinator }), ...(isBlank(period) ? {} : { period }),
    });
}

function snapshotClause(clause: FilterClause): FilterClause {
    const { values, ...rest } = clause;
    return Object.freeze(isBlank(values) ? rest : { ...rest, values: Object.freeze([...values]) });
}

/** Whether two Filters say the same: the same columns, combinators, operators and operands, and Opaque
 * Filters that hold the same data. */
export function filtersEqual(a: GridFilter | undefined, b: GridFilter | undefined): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined) return false;
    if (!sameData(a.opaque, b.opaque) || !searchesEqual(a.search, b.search) || !groupsEqual(a.where, b.where, specsEqual)) return false;
    const names = Object.keys(a.columns);
    if (names.length !== Object.keys(b.columns).length) return false;
    return names.every(name => {
        const x = a.columns[name];
        const y = b.columns[name];
        return x !== undefined && y !== undefined && specsEqual(x, y);
    });
}

/** Whether two Searches look for the same text in the same columns, in whatever order those are named: the order
 * changes no answer, so columns reordered on screen are no new Query (ADR-0852). */
export function searchesEqual(a: GridSearch | null | undefined, b: GridSearch | null | undefined): boolean {
    if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
    if (a.text !== b.text) return false;
    const named = new Set(a.columns);
    const other = new Set(b.columns);
    return named.size === other.size && [...other].every(name => named.has(name));
}

/** Whether two groups of conditions are the same: the same conditions in the same order, combined alike, each column's
 * compared by `same`. */
export function groupsEqual(a: FilterGroup | null | undefined, b: FilterGroup | null | undefined, same: (x: FilterSpec, y: FilterSpec) => boolean): boolean {
    if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
    if (a === b) return true;
    // A group the engine refuses is never the one in force, so it is a change, and the engine says why.
    if (isBlank(a.conditions) || isBlank(b.conditions)) return false;
    const others = b.conditions;
    return a.combinator === b.combinator && a.conditions.length === others.length && a.conditions.every((one, index) => {
        const other = others[index];
        if (isBlank(one) || isBlank(other)) return false;
        if (isFilterGroup(one) || isFilterGroup(other)) return isFilterGroup(one) && isFilterGroup(other) && groupsEqual(one, other, same);
        return one.column === other.column && same(one.spec, other.spec);
    });
}

/** Whether two columns' conditions are the same: their clauses in order, how they combine, and the period
 * they are the bounds of. */
export function specsEqual(x: FilterSpec, y: FilterSpec): boolean {
    // A spec the engine refuses is never the one in force, so it is a change, and the engine says why.
    if (isBlank(x.clauses) || isBlank(y.clauses)) return false;
    const other = y.clauses;
    return combinatorOf(x) === combinatorOf(y) && operandOf(x.period) === operandOf(y.period) && x.clauses.length === other.length
        && x.clauses.every((clause, index) => {
            const that = other[index];
            return that !== undefined && clausesEqual(clause, that);
        });
}

function combinatorOf(spec: FilterSpec): string {
    return isBlank(spec.combinator) ? 'and' : spec.combinator;
}

function clausesEqual(x: FilterClause, y: FilterClause): boolean {
    if (x.operator !== y.operator || !sameValue(operandOf(x.value), operandOf(y.value))) return false;
    const { values: left } = x;
    const { values: right } = y;
    if (isBlank(left) || isBlank(right)) return isBlank(left) && isBlank(right);
    return left.length === right.length && left.every((value, index) => sameValue(value, right[index]));
}

/** An operand, `null` and `undefined` being the same absence, as they are to C#'s `null`. */
function operandOf(value: unknown): unknown {
    return isBlank(value) ? undefined : value;
}

/** One column's own condition in the Filter; `undefined` where it has none. */
export function filterOf(filter: GridFilter | undefined, column: string): FilterSpec | undefined {
    return filter !== undefined && Object.hasOwn(filter.columns, column) ? filter.columns[column] : undefined;
}

/** The Filter without one column's own condition; `undefined` when nothing is left. */
export function filterWithout(filter: GridFilter | undefined, column: string): GridFilter | undefined {
    return filterWith(filter, column, undefined);
}

/** The Filter with one column's condition replaced, or taken out for `undefined`, every other part kept; `undefined`
 * when nothing is left. Built from entries, never by assigning a key: a column named `__proto__` is a column like any
 * other. */
export function filterWith(filter: GridFilter | undefined, column: string, spec: FilterSpec | undefined): GridFilter | undefined {
    const others = filter === undefined ? [] : Object.entries(filter.columns).filter(([name]) => name !== column);
    return whole({ ...filter, columns: Object.fromEntries(spec === undefined ? others : [...others, [column, spec]]) });
}

/** The Filter with its Search replaced, or taken out for `undefined`, every other part kept; `undefined` when nothing
 * is left. */
export function filterSearching(filter: GridFilter | undefined, search: GridSearch | undefined): GridFilter | undefined {
    const { search: _, ...rest } = filter ?? { columns: {} };
    return whole(search === undefined ? rest : { ...rest, search });
}

/** The Filter with its conditions across columns replaced, or taken out for `undefined`, every other part kept; `undefined`
 * when nothing is left. */
export function filterWhere(filter: GridFilter | undefined, where: FilterGroup | undefined): GridFilter | undefined {
    const { where: _, ...rest } = filter ?? { columns: {} };
    return whole(where === undefined ? rest : { ...rest, where });
}

// A Filter, or none where it says nothing.
function whole(filter: GridFilter): GridFilter | undefined {
    const { columns, search, where, opaque } = filter;
    return Object.keys(columns).length === 0 && isBlank(search) && isBlank(where) && opaque === undefined ? undefined : Object.freeze({ ...filter, columns: Object.freeze(columns) });
}

/** Two operands that are the same value: equal primitives, the same object, or dates C# holds equal. */
export function sameValue(a: unknown, b: unknown): boolean {
    if (Object.is(a, b) || (a === 0 && b === 0)) return true;
    const x = dateIdentity(a);
    return x !== undefined && x === dateIdentity(b);
}

/**
 * Two Opaque Filters that hold the same data: the same values, and arrays and plain objects whose members
 * hold the same data, as C# compares two records. An adapter that builds its Opaque Filter afresh on every
 * render therefore pushes no change, and does not render again for it (ADR-0023). Any other object is
 * itself only.
 */
function sameData(a: unknown, b: unknown): boolean {
    if (sameValue(a, b)) return true;
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length
            && a.every((value: unknown, index) => sameData(value, b[index]));
    }
    if (!isPlainObject(a) || !isPlainObject(b)) return false;
    const names = Object.keys(a);
    return names.length === Object.keys(b).length
        && names.every(name => Object.hasOwn(b, name) && sameData(Reflect.get(a, name), Reflect.get(b, name)));
}

function isPlainObject(value: unknown): value is object {
    if (typeof value !== 'object' || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}
