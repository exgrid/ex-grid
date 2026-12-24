// A Filter as a Grid Source keeps it (ADR-0023): copied when it is applied, so the Consumer's own objects
// behind it can change without reaching the source, compared by value, so the same Filter applied again
// is no change, and without one column's own condition, for that column's value list (ADR-0009). A member
// written as `null`, as a Query that came through JSON writes an absent one, is absent here as it is to
// the engine.

import { dateIdentity } from '../query/dates';
import type { FilterClause, FilterSpec, GridFilter, GridSearch } from '../query/filter';
import { isBlank } from '../query/query-engine';

/** A frozen copy of the Filter, down to its value lists, with no member written as `null`. */
export function snapshotFilter(filter: GridFilter | undefined): GridFilter | undefined {
    if (filter === undefined) return undefined;
    const columns = Object.fromEntries(Object.entries(filter.columns).map(([name, spec]) => [name, snapshotSpec(spec)]));
    const { search, ...rest } = filter;
    const copied = isBlank(search) ? {} : { search: Object.freeze({ text: search.text, columns: Object.freeze([...search.columns]) }) };
    return Object.freeze({ ...rest, columns: Object.freeze(columns), ...copied });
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
    if (!sameData(a.opaque, b.opaque) || !searchesEqual(a.search, b.search)) return false;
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

// A Filter, or none where it says nothing.
function whole(filter: GridFilter): GridFilter | undefined {
    const { columns, search, opaque } = filter;
    return Object.keys(columns).length === 0 && isBlank(search) && opaque === undefined ? undefined : Object.freeze({ ...filter, columns: Object.freeze(columns) });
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
