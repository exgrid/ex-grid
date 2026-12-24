// The View State's JSON (ADR-0207): a whole GridViewState, or a GridQuery alone, written as the C# core's
// GridViewStateJson writes it, byte for byte, and read back refusing what it refuses, in its words and at the
// path it names. Free of the DOM: a Board's grid view (ADR-0342) reads it as a grid does. The form, and what
// each side refuses, is the C# class's documentation; this file transcribes it.

import { JsonNumber, JsonTextError, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, readJsonText } from '@ex-grid/data';
import type { JsonObject, JsonValue } from '@ex-grid/data';
import { filterOperatorsFor, searchWords } from '../query/filter';
import type { FilterClause, FilterCombinator, FilterOperator, FilterSpec, GridFilter, GridSearch } from '../query/filter';
import { filterGroupDepth, isFilterGroup, type FilterCondition, type FilterGroup } from '../query/filter-group';
import type { FilterPeriod } from '../query/filter-periods';
import type { QueryColumn } from '../query/columns';
import type { SortDirection, SortSpec } from '../query/sort';
import type { GridQuery } from '../source/fetching-source';
import { roundTripText } from './float-text';
import { jsonArray, jsonObject, jsonString } from './json-text';
import {
    decimalOperandText, floatOperandText, integerRanges, kindNames, maxTicks, offsetText, operandTags, readDateOnlyText,
    readDateTimeOffsetText, readDateTimeText, readDecimalText, readFloatText, readIntegerText, ticksOperandText,
} from './operand-text';
import {
    combinatorOf, GridViewState, isTagged,
    type ColumnViewState, type ColumnViewStateWidth, type ViewStateDateTimeKind, type ViewStateIntegerType, type ViewStateOperand,
} from './view-state';

/** The version a document is written as while it holds nothing a later version added (ADR-0207). */
const version = 1;
/** The version of a document whose filter holds a Search (ADR-0852), a period (ADR-0854) or conditions across columns (ADR-0855),
 * or that pins a column at the trailing edge (ADR-0857), which a release that knows only version 1 then
 * refuses by its version rather than read without it. */
const laterVersion = 2;
const versionsRead = `this reader reads versions ${version} and ${laterVersion}`;

/**
 * A View State's or a Query's JSON refused by the reader: text that is not JSON, a document not in the form of
 * version 1, a column the grid does not have, a value that is not its tag's type (ADR-0207). Its message is
 * the C# core's `JsonException` message, word for word, except where the text is not JSON at all, where the
 * words after "cannot be read:" are the platform's own.
 */
export class GridViewStateJsonError extends Error {
    /** Where in the document the refusal stands, as the C# core's `JsonException.Path` says it (`$`,
     * `$.columns[0].width`, `$.filter.columns['Notional'].clauses[0].value`); `undefined` where it has none:
     * a refusal of what a part means rather than of its shape, and text that is not JSON. */
    readonly path: string | undefined;

    /** A refusal saying `message`, at `path` where it stands at one. */
    constructor(message: string, path?: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'GridViewStateJsonError';
        this.path = path;
    }
}

/** A column as the View State's reader may be told it, to hold what a part means against it (ADR-0207's note of
 * 2026-12-22): its name, its declared type and date type, and whether it carries a value to sort and filter by. A
 * {@link GridColumn} is one. */
export type ViewStateColumnDeclaration = Pick<QueryColumn<never>, 'name' | 'type' | 'dateType' | 'queryable'>;

// ---- Names --------------------------------------------------------------------------------------------
//
// Written out rather than derived, so that a name is the form's, and another case or a number is refused.

const operatorNames: Readonly<Record<FilterOperator, string>> = Object.freeze({
    equals: 'Equals', notEquals: 'NotEquals', greaterThan: 'GreaterThan', greaterThanOrEqual: 'GreaterThanOrEqual',
    lessThan: 'LessThan', lessThanOrEqual: 'LessThanOrEqual', contains: 'Contains', doesNotContain: 'DoesNotContain',
    startsWith: 'StartsWith', endsWith: 'EndsWith', in: 'In', isBlank: 'IsBlank', isNotBlank: 'IsNotBlank',
});
const directionNames: Readonly<Record<SortDirection, string>> = Object.freeze({ ascending: 'Ascending', descending: 'Descending' });
const combinatorNames: Readonly<Record<FilterCombinator, string>> = Object.freeze({ and: 'And', or: 'Or' });

const periodNames: Readonly<Record<FilterPeriod, string>> = Object.freeze({
    today: 'Today', yesterday: 'Yesterday', tomorrow: 'Tomorrow', thisWeek: 'ThisWeek', lastWeek: 'LastWeek', nextWeek: 'NextWeek',
    thisMonth: 'ThisMonth', lastMonth: 'LastMonth', nextMonth: 'NextMonth', thisQuarter: 'ThisQuarter', lastQuarter: 'LastQuarter', nextQuarter: 'NextQuarter',
    thisYear: 'ThisYear', lastYear: 'LastYear', nextYear: 'NextYear', yearToDate: 'YearToDate', last7Days: 'Last7Days', last30Days: 'Last30Days',
    last90Days: 'Last90Days', last6Months: 'Last6Months', last12Months: 'Last12Months', last24Months: 'Last24Months',
});

/** The member of `names` whose name is `name`, or `undefined`. */
function named<T extends string>(names: Readonly<Record<T, string>>, name: string): T | undefined {
    return (Object.keys(names) as T[]).find(key => names[key] === name); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the keys of a Record<T, string> are T's members
}

/** The name `names` gives `value`, or `undefined` where `value` is none of its members. */
function nameOf<T extends string>(names: Readonly<Record<T, string>>, value: unknown): string | undefined {
    return typeof value === 'string' && Object.hasOwn(names, value) ? names[value as T] : undefined; // oxlint-disable-line typescript/no-unsafe-type-assertion -- an own key of the Record is one of T's members
}

/** A value no name names, as the C# core shows an enum's: its number, or what an untyped caller passed. */
function shown(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value) : typeof value;
}

function capital(text: string): string {
    return text.length === 0 ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

// ---- Writing ------------------------------------------------------------------------------------------

/**
 * A whole View State as JSON, the C# core's text byte for byte. Refuses with an `Error` an operand that is not
 * a {@link ViewStateOperand}, a Double or Single that is not finite, and an Opaque Filter (the C# core's
 * `NotSupportedException`); with a `TypeError` what reading would refuse: a sort level, a column's filter, its
 * clauses or a clause that is missing, a sort level or a filter that names no column, and a direction, a
 * combinator or an operator that is none of the model's; and an operand whose value is not of its type, with a
 * `TypeError`, or outside its type's range, with a `RangeError`.
 */
export function writeGridViewStateJson(viewState: GridViewState): string {
    if (!(viewState instanceof GridViewState)) throw new TypeError('A View State is written from a GridViewState.');
    const columns = viewState.columns.map(column => jsonObject([
        ['column', jsonString(column.column)],
        ['width', 'px' in column.width ? roundTripText(column.width.px, 'double') : '"Auto"'],
        ['pinned', column.pinned ? 'true' : 'false'],
        ...(column.pinnedTrailing === true ? [['pinnedTrailing', 'true'] as const] : []),
    ]));
    return documentText([['columns', jsonArray(columns)], ['sorts', writeSorts(viewState.sorts)]], writeFilter(viewState.filter),
        viewState.pinnedTrailingColumnCount > 0);
}

/** A Query alone as JSON, the C# core's text byte for byte: for a Consumer's own server, or to keep the sort
 * and the filter without the columns. Refuses what {@link writeGridViewStateJson} refuses, and a range that
 * holds no rows, with a `TypeError`. */
export function writeGridQueryJson(query: GridQuery): string {
    const { range } = query;
    if (!(range.count >= 1)) {
        throw new TypeError(`A Query's range is a run of at least one row, and ${range.count} rows at ${range.start} is not: a RowRange left at its default (ADR-0001).`);
    }
    const sorts: unknown = query.sorts;
    if (!Array.isArray(sorts)) throw new TypeError("A Query's sorts are a list, empty for none.");
    const written = jsonObject([['start', String(range.start)], ['count', String(range.count)]]);
    return documentText([['range', written], ['sorts', writeSorts(query.sorts)]], writeFilter(query.filter));
}

function documentText(members: readonly (readonly [string, string])[], filter: WrittenFilter | undefined, later = false): string {
    return jsonObject([['version', String(later || filter?.later === true ? laterVersion : version)], ...members, ...(filter === undefined ? [] : [['filter', filter.text] as const])]);
}

function writeSorts(sorts: readonly SortSpec[]): string {
    return jsonArray(sorts.map((sort: SortSpec | null | undefined, i) => {
        const where = `Sort level ${i + 1}`;
        if (sort === null || sort === undefined) throw new TypeError(`${where} is null.`);
        if (typeof sort.column !== 'string' || sort.column === '') throw new TypeError(`${where} names no column.`);
        const direction = nameOf(directionNames, sort.direction);
        if (direction === undefined) throw new TypeError(`${where}: ${shown(sort.direction)} is not a SortDirection this version names.`);
        return jsonObject([['column', jsonString(sort.column)], ['direction', jsonString(direction)]]);
    }));
}

/** A filter's text, and whether it holds what version 2 added. */
interface WrittenFilter {
    readonly text: string;
    readonly later: boolean;
}

function writeFilter(filter: GridFilter | null | undefined): WrittenFilter | undefined {
    if (filter === null || filter === undefined) return undefined;
    const columns: unknown = filter.columns;
    if (typeof columns !== 'object' || columns === null) throw new TypeError("The filter's columns are a dictionary, empty for none.");
    if (filter.opaque !== undefined && filter.opaque !== null) {
        throw new Error(
            "The filter's Opaque Filter has no JSON form here: its meaning is the Consumer's alone (ADR-0002, ADR-0023). "
            + 'Keep it beside the View State, and write the filter without it (filter with { Opaque = null }) (ADR-0207).');
    }
    const written = columnOrder(filter.columns).map((name): readonly [string, string] => {
        if (name === '') throw new TypeError('The filter names no column.');
        return [name, writeSpec(filter.columns[name], `the filter on '${name}'`)];
    });
    const { search, where } = filter;
    const later = !isAbsent(search) || !isAbsent(where) || Object.values(filter.columns).some(spec => presentPeriod(spec) !== undefined);
    return {
        text: jsonObject([
            ['columns', jsonObject(written)],
            ...(isAbsent(search) ? [] : [['search', writeSearch(search)] as const]),
            ...(isAbsent(where) ? [] : [['where', writeGroup(where, '', 1)] as const]),
        ]),
        later,
    };
}

// `place` says where the group stands: empty for the Filter's own, "2" for the group that is its second condition.
function writeGroup(group: FilterGroup, place: string, depth: number): string {
    const at = groupAt(place);
    if (depth > filterGroupDepth) throw new TypeError(`${capital(at)} stands more than ${filterGroupDepth} deep (ADR-0855).`);
    const combinator = nameOf(combinatorNames, group.combinator);
    if (combinator === undefined) throw new TypeError(`${capital(at)}: ${shown(group.combinator)} is not a FilterCombinator this version names.`);
    const conditions: unknown = group.conditions;
    if (!Array.isArray(conditions) || conditions.length === 0) throw new TypeError(`${capital(at)} holds no condition; leave it out instead (ADR-0855).`);
    return jsonObject([['combinator', jsonString(combinator)], ['conditions', jsonArray(group.conditions.map((condition: FilterCondition | null | undefined, i) => {
        const inner = placeIn(place, i);
        if (condition === null || condition === undefined) throw new TypeError(`Condition ${inner} is null.`);
        if (isFilterGroup(condition)) return writeGroup(condition, inner, depth + 1);
        if (typeof condition.column !== 'string' || condition.column === '') throw new TypeError(`Condition ${inner} names no column.`);
        return jsonObject([['column', jsonString(condition.column)], ['spec', writeSpec(condition.spec, conditionAt(inner, condition.column))]]);
    }))]]);
}

function placeIn(place: string, index: number): string {
    return place === '' ? String(index + 1) : `${place}.${index + 1}`;
}

function groupAt(place: string): string {
    return place === '' ? "the filter's group of conditions" : `the group of conditions ${place}`;
}

function conditionAt(place: string, column: string): string {
    return `condition ${place} on '${column}'`;
}

function writeSpec(spec: FilterSpec | null | undefined, on: string): string {
    if (spec === null || spec === undefined) throw new TypeError(`${capital(on)} is null.`);
    const clauses: unknown = spec.clauses;
    if (!Array.isArray(clauses)) throw new TypeError(`${capital(on)} has no list of clauses; its clauses are a list, empty for none.`);
    const combinator = combinatorOf(spec);
    const combinatorName = nameOf(combinatorNames, combinator);
    if (combinatorName === undefined) throw new TypeError(`${capital(on)}: ${shown(combinator)} is not a FilterCombinator this version names.`);
    const clauseTexts = spec.clauses.map((clause: FilterClause | null | undefined, i) => writeClause(clause, `${on}, clause ${i + 1}`));
    const members: [string, string][] = [['combinator', jsonString(combinatorName)], ['clauses', jsonArray(clauseTexts)]];
    const period = presentPeriod(spec);
    if (period !== undefined) {
        const periodName = nameOf(periodNames, period);
        if (periodName === undefined) throw new TypeError(`${capital(on)}: ${shown(period)} is not a FilterPeriod this version names.`);
        members.push(['period', jsonString(periodName)]);
    }
    return jsonObject(members);
}

function isAbsent(value: unknown): value is null | undefined {
    return value === undefined || value === null;
}

function presentPeriod(spec: FilterSpec): unknown {
    const period: unknown = spec.period;
    return period === null ? undefined : period;
}

function writeSearch(search: GridSearch): string {
    const { text, columns }: { readonly text: unknown; readonly columns: unknown } = search;
    if (typeof text !== 'string' || searchWords(text).length === 0) throw new TypeError("The filter's Search has no word to look for; leave it out instead (ADR-0852).");
    if (!Array.isArray(columns) || columns.length === 0 || columns.some(name => typeof name !== 'string' || name === '')) {
        throw new TypeError("The filter's Search names the columns it looks in, at least one (ADR-0852).");
    }
    return jsonObject([['text', jsonString(text)], ['columns', jsonArray(search.columns.map(jsonString))]]);
}

function writeClause(clause: FilterClause | null | undefined, where: string): string {
    if (clause === null || clause === undefined) throw new TypeError(`${capital(where)} is null.`);
    const operator = nameOf(operatorNames, clause.operator);
    if (operator === undefined) throw new TypeError(`${capital(where)}: ${shown(clause.operator)} is not a FilterOperator this version names.`);
    const members: [string, string][] = [['operator', jsonString(operator)]];
    if (clause.value !== undefined && clause.value !== null) members.push(['value', writeOperand(clause.value, where)]);
    const values: unknown = clause.values;
    if (values !== undefined && values !== null) {
        if (!Array.isArray(values)) throw new TypeError(`${capital(where)}: its values are a list.`);
        members.push(['values', jsonArray(values.map((value: unknown, j) =>
            value === undefined || value === null ? 'null' : writeOperand(value, `${where}, value ${j + 1}`)))]);
    }
    return jsonObject(members);
}

function writeOperand(value: unknown, where: string): string {
    const at = capital(where);
    if (!isTagged(value)) {
        throw new Error(
            `${at}: an operand of type ${typeName(value)} has no JSON form; a filter takes text, a Boolean, `
            + 'a number, a DateTime, a DateOnly or a DateTimeOffset (ADR-0023, ADR-0207).');
    }
    const tag = operandTags[value.type];
    const operand = (text: string, kind?: string): string => jsonObject([
        ['type', jsonString(tag)], ['value', jsonString(text)], ...(kind === undefined ? [] : [['kind', jsonString(kind)] as const])]);
    const notOfType = (what: string): TypeError => new TypeError(`${at}: a ${tag} operand holds ${what}.`);
    switch (value.type) {
        case 'string':
            if (typeof value.value !== 'string') throw notOfType('a string');
            return operand(value.value);
        case 'boolean':
            if (typeof value.value !== 'boolean') throw notOfType('true or false');
            return operand(value.value ? 'true' : 'false');
        case 'decimal': {
            const { mantissa, scale }: { mantissa: unknown; scale: unknown } = value.value;
            if (typeof mantissa !== 'bigint' || typeof scale !== 'number' || !Number.isInteger(scale)) throw notOfType('a { mantissa, scale } of a bigint and a whole number');
            if (mantissa >= 1n << 96n || mantissa <= -(1n << 96n) || scale < 0 || scale > 28) {
                throw new RangeError(`${at}: a Decimal's mantissa lies below 2^96 in magnitude and its places are 0 to 28.`);
            }
            return operand(decimalOperandText({ mantissa, scale }));
        }
        case 'double':
        case 'single': {
            const number: unknown = value.value;
            if (typeof number !== 'number') throw notOfType('a number');
            if (!Number.isFinite(number)) throw new Error(`${at}: ${nonFiniteText(number)} is not a finite number, which no filter takes (ADR-0023).`);
            if (value.type === 'single' && Math.fround(number) !== number) throw new RangeError(`${at}: ${number} is not a Single; a Single holds a 32-bit float.`);
            return operand(floatOperandText(number, value.type));
        }
        case 'int64': case 'int32': case 'int16': case 'sByte':
        case 'uInt64': case 'uInt32': case 'uInt16': case 'byte':
            return operand(integerText(value.value, value.type, at));
        case 'dateTime': {
            const kind = nameOf(kindNames, value.kind);
            if (kind === undefined) throw new TypeError(`${at}: a DateTime's kind is unspecified, utc or local.`);
            return operand(ticksOperandText(ticksIn(value.ticks, at), true), kind);
        }
        case 'dateOnly': {
            const ticks = ticksIn(value.ticks, at);
            if (ticks % 864_000_000_000n !== 0n) throw new TypeError(`${at}: a DateOnly's ticks are a midnight's.`);
            return operand(ticksOperandText(ticks, false));
        }
        case 'dateTimeOffset': {
            const ticks = ticksIn(value.ticks, at);
            const offset: unknown = value.offsetMinutes;
            if (typeof offset !== 'number' || !Number.isInteger(offset) || Math.abs(offset) > 14 * 60) {
                throw new RangeError(`${at}: a DateTimeOffset's offset is a whole number of minutes within ±14:00.`);
            }
            const utc = ticks - BigInt(offset) * 600_000_000n;
            if (utc < 0n || utc > maxTicks) throw new RangeError(`${at}: the instant a DateTimeOffset names lies outside a date's range.`);
            return operand(ticksOperandText(ticks, true) + offsetText(offset));
        }
        default:
            throw new Error(`Internal: ${JSON.stringify(tag)} is a tag the writer does not take.`);
    }
}

function integerText(value: unknown, type: ViewStateIntegerType, at: string): string {
    if (typeof value !== 'bigint') throw new TypeError(`${at}: a ${operandTags[type]} operand holds a bigint.`);
    const [least, most] = integerRanges[type];
    if (value < least || value > most) throw new RangeError(`${at}: ${value} lies outside a ${operandTags[type]}'s range, ${least} to ${most}.`);
    return value.toString();
}

function ticksIn(ticks: unknown, at: string): bigint {
    if (typeof ticks !== 'bigint') throw new TypeError(`${at}: a date's ticks are a bigint.`);
    if (ticks < 0n || ticks > maxTicks) throw new RangeError(`${at}: ${ticks} ticks lie outside a date's, 0001-01-01 to 9999-12-31.`);
    return ticks;
}

/** A non-finite number as .NET writes it in the invariant culture; the C# core writes it in the current
 * culture, which the Script Core does not have. */
function nonFiniteText(value: number): string {
    if (Number.isNaN(value)) return 'NaN';
    return value > 0 ? 'Infinity' : '-Infinity';
}

function typeName(value: unknown): string {
    if (typeof value !== 'object' || value === null) return typeof value;
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype === null || typeof prototype !== 'object') return 'Object';
    const constructor: unknown = Reflect.get(prototype, 'constructor');
    return typeof constructor === 'function' && constructor.name !== '' ? constructor.name : 'Object';
}

// The order a filter's columns were read in, which an object's own keys do not keep where a name is a whole
// number, so that a View State read and written again is the text it was.
const readColumnOrder = new WeakMap<object, readonly string[]>();

function columnOrder(columns: Readonly<Record<string, FilterSpec>>): readonly string[] {
    const order = readColumnOrder.get(columns);
    return order === undefined ? Object.keys(columns) : order;
}

// ---- The form's shape ---------------------------------------------------------------------------------
//
// Held on the parsed document before anything is read from it, as the C# core holds it against its
// documents' metadata: a member this version does not have, a member it requires that is missing or null,
// and a member of the wrong JSON type, refused in the form's words, naming the member and where it stands. A
// null inside a list or a dictionary is left to the reader, which refuses it by what it stands for, or takes
// it: a Blank among In's operands.

/** The document being read, as a refusal names it, and its version. */
interface Document {
    readonly what: string;
    readonly version: number;
}

type Shape =
    | { readonly kind: 'object'; readonly members: readonly MemberShape[] }
    | { readonly kind: 'array'; readonly item: Shape }
    | { readonly kind: 'dictionary'; readonly entry: Shape }
    | { readonly kind: 'string' | 'boolean' | 'int' | 'any' };

interface MemberShape {
    readonly name: string;
    readonly shape: Shape;
    /** Whether a document leaves it out only to be refused. */
    readonly required: boolean;
    /** Whether `null` stands for it being absent. */
    readonly nullable: boolean;
}

const textShape: Shape = { kind: 'string' };
const required = (name: string, shape: Shape): MemberShape => ({ name, shape, required: true, nullable: false });
const optional = (name: string, shape: Shape): MemberShape => ({ name, shape, required: false, nullable: true });
const objectShape = (...members: MemberShape[]): Shape => ({ kind: 'object', members });

const operandShape = objectShape(required('type', textShape), required('value', textShape), optional('kind', textShape));
const clauseShape = objectShape(required('operator', textShape), optional('value', operandShape), optional('values', { kind: 'array', item: operandShape }));
const specShape = [required('combinator', textShape), required('clauses', { kind: 'array', item: clauseShape })] as const;
const filterColumns = (...later: readonly MemberShape[]): MemberShape => required('columns', { kind: 'dictionary', entry: objectShape(...specShape, ...later) });
const searchShape = objectShape(required('text', textShape), required('columns', { kind: 'array', item: textShape }));
// A condition's members, held together by the reader: a group's two, or a column's two (ADR-0855).
const conditionShape: Shape = {
    kind: 'object',
    get members(): readonly MemberShape[] {
        return [
            optional('combinator', textShape), optional('conditions', { kind: 'array', item: conditionShape }),
            optional('column', textShape), optional('spec', objectShape(...specShape, optional('period', textShape))),
        ];
    },
};
const groupShape = objectShape(required('combinator', textShape), required('conditions', { kind: 'array', item: conditionShape }));
const filterShape = (read: number): Shape => (read === version ? objectShape(filterColumns()) : objectShape(filterColumns(optional('period', textShape)), optional('search', searchShape), optional('where', groupShape)));
const sortsShape: Shape = { kind: 'array', item: objectShape(required('column', textShape), required('direction', textShape)) };
const columnMembers = [required('column', textShape), required('width', { kind: 'any' }), required('pinned', { kind: 'boolean' })] as const;
const viewStateShape = (read: number): Shape => objectShape(
    required('version', { kind: 'int' }),
    required('columns', {
        kind: 'array',
        item: read === version ? objectShape(...columnMembers) : objectShape(...columnMembers, optional('pinnedTrailing', { kind: 'boolean' })),
    }),
    required('sorts', sortsShape),
    optional('filter', filterShape(read)));
const queryShape = (read: number): Shape => objectShape(
    required('version', { kind: 'int' }),
    required('range', objectShape(required('start', { kind: 'int' }), required('count', { kind: 'int' }))),
    required('sorts', sortsShape),
    optional('filter', filterShape(read)));

function checkShape(element: JsonValue, shape: Shape, path: string, label: string, what: Document): void {
    switch (shape.kind) {
        case 'object':
            if (!isJsonObject(element)) throw misshapen(what, path, `${label} is an object, and here it is ${described(element)}`);
            for (const name of jsonMemberNames(element)) {
                const member = shape.members.find(m => m.name === name);
                if (member === undefined) throw misshapen(what, path, `it has no member '${name}' in version ${what.version}`);
                checkMember(memberValue(element, name), member, `${path}.${name}`, what);
            }
            for (const member of shape.members) {
                if (member.required && jsonMember(element, member.name) === undefined) throw misshapen(what, path, `its member '${member.name}' is missing`);
            }
            return;
        case 'array':
            if (!isJsonArray(element)) throw misshapen(what, path, `${label} is an array, and here it is ${described(element)}`);
            element.forEach((item, i) => {
                if (item !== null) checkShape(item, shape.item, `${path}[${i}]`, `item ${i + 1} of ${label}`, what);
            });
            return;
        case 'dictionary':
            if (!isJsonObject(element)) throw misshapen(what, path, `${label} is an object, and here it is ${described(element)}`);
            for (const name of jsonMemberNames(element)) {
                const entry = memberValue(element, name);
                if (entry !== null) checkShape(entry, shape.entry, `${path}['${name}']`, `'${name}' in ${label}`, what);
            }
            return;
        case 'string':
        case 'boolean':
        case 'int':
        case 'any': {
            const fits = shape.kind === 'string' ? typeof element === 'string'
                : shape.kind === 'boolean' ? typeof element === 'boolean'
                    : shape.kind === 'int' ? element instanceof JsonNumber && element.int32 !== undefined
                        : true;
            if (!fits) throw misshapen(what, path, `${label} is ${expected(shape)}, and here it is ${described(element)}`);
            return;
        }
        default:
            throw new Error('Internal: a shape of no kind.');
    }
}

function checkMember(value: JsonValue, member: MemberShape, path: string, what: Document): void {
    // A width is any JSON here: the reader refuses what is neither form, naming its column.
    if (member.shape.kind === 'any') return;
    if (value === null) {
        if (member.nullable) return;
        throw misshapen(what, path, `'${member.name}' is null, and it is ${expected(member.shape)}`);
    }
    checkShape(value, member.shape, path, `'${member.name}'`, what);
}

function expected(shape: Shape): string {
    switch (shape.kind) {
        case 'object':
        case 'dictionary': return 'an object';
        case 'array': return 'an array';
        case 'string': return 'a string';
        case 'boolean': return 'true or false';
        case 'int': return 'a whole number';
        case 'any': return 'a value of this form';
        default: throw new Error('Internal: a shape of no kind.');
    }
}

function described(element: JsonValue): string {
    if (element === null) return 'null';
    if (typeof element === 'string') return 'a string';
    if (typeof element === 'boolean') return element ? 'true' : 'false';
    if (element instanceof JsonNumber) return `the number ${element.raw}`;
    return isJsonArray(element) ? 'an array' : 'an object';
}

function misshapen({ what }: Document, path: string, words: string): GridViewStateJsonError {
    return new GridViewStateJsonError(`${what} cannot be read at ${path}: ${words} (ADR-0207).`, path);
}

function refused(message: string): GridViewStateJsonError {
    return new GridViewStateJsonError(message);
}

// ---- Reading ------------------------------------------------------------------------------------------

function parse(json: string, what: string, shapeOf: (read: number) => Shape): JsonObject {
    if (typeof json !== 'string') throw new TypeError(`${what} is read from JSON text.`);
    let root: JsonValue;
    try {
        root = readJsonText(json);
    } catch (error) {
        // One error type for every refusal: text that is not JSON, and a member named twice, which is never
        // settled by whichever came last.
        if (error instanceof JsonTextError) throw new GridViewStateJsonError(`${what} cannot be read: ${error.message}`, undefined, { cause: error });
        throw error;
    }
    if (!isJsonObject(root)) throw refused(`${what} is a JSON object.`);
    // The version is read first and alone: a later version's members are not this version's, and would be
    // refused as unknown under a message that hides the reason (ADR-0207).
    const written = jsonMember(root, 'version');
    if (!(written instanceof JsonNumber)) throw refused(`${what} names its version as a number; ${versionsRead} (ADR-0207).`);
    const read = written.int32;
    if (read !== version && read !== laterVersion) throw refused(`${what} of version ${written.raw} cannot be read; ${versionsRead} (ADR-0207).`);
    checkShape(root, shapeOf(read), '$', 'the document', { what, version: read });
    return root;
}

// The readers of a document whose shape has been held: a miss here is a defect of the shape above.

function memberValue(object: JsonObject, name: string): JsonValue {
    const value = jsonMember(object, name);
    if (value === undefined) throw new Error(`Internal: member '${name}' is named and missing.`);
    return value;
}

function textOf(object: JsonObject, name: string): string {
    const value = memberValue(object, name);
    if (typeof value !== 'string') throw new Error(`Internal: member '${name}' passed the shape as other than a string.`);
    return value;
}

function listOf(object: JsonObject, name: string): readonly JsonValue[] {
    const value = memberValue(object, name);
    if (!isJsonArray(value)) throw new Error(`Internal: member '${name}' passed the shape as other than an array.`);
    return value;
}

function objectOf(value: JsonValue): JsonObject {
    if (!isJsonObject(value)) throw new Error('Internal: an item passed the shape as other than an object.');
    return value;
}

function wholeOf(object: JsonObject, name: string): number {
    const value = memberValue(object, name);
    const whole = value instanceof JsonNumber ? value.int32 : undefined;
    if (whole === undefined) throw new Error(`Internal: member '${name}' passed the shape as other than a whole number.`);
    return whole;
}

/** A member that `null` or its absence leaves out, or its value. */
function presentOf(object: JsonObject, name: string): JsonValue | undefined {
    const value = jsonMember(object, name);
    return value === null ? undefined : value;
}

/**
 * A View State read back from the JSON {@link writeGridViewStateJson} writes, every column it names checked
 * against `columns`: the names of every column the grid can show, hidden ones included. Refuses with a
 * {@link GridViewStateJsonError} what the C# core refuses, in its words: text that is not JSON; a document
 * that is not an object, or of another version; a member this version does not have, a member it requires
 * that is missing or null, and a member of the wrong JSON type, at the path where it stands; a column the grid
 * does not have, in the columns, the sort or the filter; a column named twice, or pinned after one that is
 * not; a width that is neither `"Auto"` nor a finite, positive number; a direction, a combinator or an
 * operator this version does not name; and an operand whose tag is not one of the sixteen, whose value does
 * not parse as its tag's type in the invariant culture, a DateTime with no kind, and a kind on another type.
 *
 * `columns` are the grid's column names, or its columns themselves (a {@link GridColumn} is a
 * {@link ViewStateColumnDeclaration}); told the columns, the reader also refuses what a part means against their
 * declarations (ADR-0207's note of 2026-12-22): a sort or a filter on a column that carries no value (ADR-0020), a
 * column sorted twice, an operator the column's type does not offer (ADR-0023), a comparison without its `value`,
 * `In` without its `values`, `IsBlank` and `IsNotBlank` with either, and an operand not of the column's type: a
 * String for text, a Boolean for a boolean, a number type for a number, and a date column's own date type. Told
 * only names, it refuses none of these, as before.
 */
export function readGridViewStateJson(json: string, columns: Iterable<string> | Iterable<ViewStateColumnDeclaration>): GridViewState {
    const told = toldColumns(columns);
    const known = new Set(told.names);
    const document = parse(json, 'A View State', viewStateShape);
    const read: ColumnViewState[] = [];
    const seen = new Set<string>();
    let leading = true;
    let trailing = false;
    listOf(document, 'columns').forEach((item, i) => {
        if (item === null) throw refused(`The View State's column ${i + 1} is null.`);
        const column = objectOf(item);
        const name = knownColumn(textOf(column, 'column'), known, `The View State's column ${i + 1}`);
        if (seen.has(name)) throw refused(`Column '${name}' appears twice in the View State's columns; a column stands in one place.`);
        seen.add(name);
        const pinned = memberValue(column, 'pinned') === true;
        if (pinned && !leading) throw refused(`Column '${name}' is pinned after a column that is not; the pinned columns are the leading ones (ADR-0004).`);
        leading &&= pinned;
        const pinnedTrailing = presentOf(column, 'pinnedTrailing') === true;
        if (pinned && pinnedTrailing) throw refused(`Column '${name}' is pinned at both edges; a column stands in one place (ADR-0857).`);
        if (trailing && !pinnedTrailing) throw refused(`Column '${name}' is not pinned and stands after one pinned at the trailing edge; those are the last ones (ADR-0857).`);
        trailing = pinnedTrailing;
        const width = readWidth(memberValue(column, 'width'), name);
        read.push(pinnedTrailing ? { column: name, width, pinned, pinnedTrailing } : { column: name, width, pinned });
    });
    const sorts = readSorts(listOf(document, 'sorts'), known);
    const filter = readFilter(presentOf(document, 'filter'), known);
    if (told.declared !== undefined) {
        checkSortsMean(sorts, told.declared);
        if (filter !== undefined) checkFilterMeans(filter, told.declared);
    }
    return new GridViewState(filter === undefined ? { columns: read, sorts } : { columns: read, sorts, filter });
}

/** The columns a reader is told: their names, and their declarations where it is told those. */
function toldColumns(columns: Iterable<string> | Iterable<ViewStateColumnDeclaration>): {
    readonly names: readonly string[]; readonly declared: ReadonlyMap<string, ViewStateColumnDeclaration> | undefined;
} {
    const list: unknown[] = [...columns];
    const names = list.filter((column): column is string => typeof column === 'string');
    if (names.length === list.length) return { names, declared: undefined };
    const declared = new Map<string, ViewStateColumnDeclaration>();
    list.forEach((column, i) => {
        if (typeof column !== 'object' || column === null) {
            throw new TypeError(`Column ${i + 1} the reader is told is ${typeof column}; the columns are all names or all declared columns.`);
        }
        const name: unknown = Reflect.get(column, 'name');
        const type: unknown = Reflect.get(column, 'type');
        if (typeof name !== 'string' || name === '') throw new TypeError(`Column ${i + 1} the reader is told has no name.`);
        if (declared.has(name)) throw new TypeError(`Column '${name}' is told to the reader twice.`);
        if (type !== 'text' && type !== 'number' && type !== 'date' && type !== 'boolean') {
            throw new TypeError(`Column '${name}': a type is text, number, date or boolean, not ${String(type)} (ADR-0002).`);
        }
        const dateType: unknown = Reflect.get(column, 'dateType');
        if (dateType !== undefined && (type !== 'date' || (dateType !== 'dateTime' && dateType !== 'dateOnly' && dateType !== 'dateTimeOffset'))) {
            throw new TypeError(`Column '${name}' (${type}) declares the date type ${JSON.stringify(dateType)}; only a Date column holds dates, of dateTime, dateOnly or dateTimeOffset (ADR-0023).`);
        }
        declared.set(name, column as ViewStateColumnDeclaration); // oxlint-disable-line typescript/no-unsafe-type-assertion -- its name, type and date type were just checked
    });
    return { names: [...declared.keys()], declared };
}

// ---- What a part means, against the columns' declarations (ADR-0207's note of 2026-12-22) ----------------------

function checkSortsMean(sorts: readonly SortSpec[], declared: ReadonlyMap<string, ViewStateColumnDeclaration>): void {
    const sorted = new Set<string>();
    sorts.forEach((sort, i) => {
        if (declared.get(sort.column)?.queryable === false) {
            throw refused(`Sort level ${i + 1} is on column '${sort.column}', which carries no value to sort by (ADR-0020).`);
        }
        if (sorted.has(sort.column)) throw refused(`Sort level ${i + 1} sorts column '${sort.column}' again; a column has one level in the sort.`);
        sorted.add(sort.column);
    });
}

function checkFilterMeans(filter: GridFilter, declared: ReadonlyMap<string, ViewStateColumnDeclaration>): void {
    const unread = filter.search?.columns.find(name => declared.get(name)?.queryable === false);
    if (unread !== undefined) throw refused(`The filter's Search looks in column '${unread}', which carries no value to look in (ADR-0020).`);
    for (const name of columnOrder(filter.columns)) {
        const column = declared.get(name);
        if (column === undefined) throw new Error(`Internal: the reader took column '${name}', which it was not told.`);
        if (column.queryable === false) throw refused(`The filter is on column '${name}', which carries no value to filter by (ADR-0020).`);
        checkSpecMeans(filter.columns[name] as FilterSpec, column, name, `The filter on '${name}'`); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the name is one of the filter's own
    }
    if (filter.where !== undefined) checkGroupMeans(filter.where, declared, '');
}

function checkGroupMeans(group: FilterGroup, declared: ReadonlyMap<string, ViewStateColumnDeclaration>, place: string): void {
    group.conditions.forEach((condition, i) => {
        const inner = placeIn(place, i);
        if (isFilterGroup(condition)) {
            checkGroupMeans(condition, declared, inner);
            return;
        }
        const column = declared.get(condition.column);
        if (column === undefined) throw new Error(`Internal: the reader took column '${condition.column}', which it was not told.`);
        if (column.queryable === false) throw refused(`Condition ${inner} is on column '${condition.column}', which carries no value to filter by (ADR-0020).`);
        checkSpecMeans(condition.spec, column, condition.column, capital(conditionAt(inner, condition.column)));
    });
}

function checkSpecMeans(spec: FilterSpec, column: ViewStateColumnDeclaration, name: string, on: string): void {
    const offered = filterOperatorsFor(column.type);
    spec.clauses.forEach((clause, j) => {
        const at = `${on}, clause ${j + 1}`;
        const operator = operatorNames[clause.operator];
        if (!offered.includes(clause.operator)) {
            throw refused(`${at}: ${operator} is not an operator of a ${column.type} column; it offers ${listed(offered.map(o => operatorNames[o]))} (ADR-0023).`);
        }
        const hasValue = clause.value !== undefined && clause.value !== null;
        const hasValues = clause.values !== undefined;
        if (clause.operator === 'in') {
            if (!hasValues || hasValue) throw refused(`${at}: In takes its operands in 'values', and no 'value'.`);
        } else if (clause.operator === 'isBlank' || clause.operator === 'isNotBlank') {
            if (hasValue || hasValues) throw refused(`${at}: ${operator} takes no operand.`);
        } else if (!hasValue || hasValues) {
            throw refused(`${at}: ${operator} takes its operand in 'value', and no 'values'.`);
        }
        if (hasValue) checkOperandType(clause.value, column, name, at);
        clause.values?.forEach((one, k) => {
            if (one !== null) checkOperandType(one, column, name, `${at}, value ${k + 1}`);
        });
    });
}

function checkOperandType(operand: unknown, column: ViewStateColumnDeclaration, name: string, at: string): void {
    if (!isTagged(operand)) throw new Error(`Internal: the reader put an operand without its type in the filter on '${name}'.`);
    const dateType = column.dateType ?? 'dateTime'; // oxlint-disable-line ex-grid/no-stand-in-default -- a Date column's dates are dateTime unless declared (QueryColumn.dateType)
    const fits = column.type === 'text' ? operand.type === 'string'
        : column.type === 'boolean' ? operand.type === 'boolean'
            : column.type === 'number' ? numberTypes.includes(operand.type)
                : operand.type === dateType;
    if (fits) return;
    const holds = column.type === 'text' ? 'text'
        : column.type === 'boolean' ? 'true or false'
            : column.type === 'number' ? 'numbers'
                : `${operandTags[dateType]} dates`;
    throw refused(`${at}: column '${name}' holds ${holds}, and a ${operandTags[operand.type]} is not one (ADR-0023).`);
}

const numberTypes: readonly ViewStateOperand['type'][] = Object.freeze([
    'decimal', 'double', 'single', 'int64', 'int32', 'int16', 'sByte', 'uInt64', 'uInt32', 'uInt16', 'byte',
] as const);

function listed(items: readonly string[]): string {
    return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.slice(-1).join('')}`;
}

/**
 * A Query read back from the JSON {@link writeGridQueryJson} writes. Refuses what
 * {@link readGridViewStateJson} refuses, and a range no grid could ask for (ADR-0001). The column names it
 * carries are not checked here, since a server reading it has no grid, but where it is applied.
 */
export function readGridQueryJson(json: string): GridQuery {
    const document = parse(json, 'A Query', queryShape);
    const range = objectOf(memberValue(document, 'range'));
    const start = wholeOf(range, 'start');
    const count = wholeOf(range, 'count');
    if (start < 0 || count < 1) {
        throw refused(`A Query's range is a run of at least one row at a position of 0 or more, and ${count} rows at ${start} is not (ADR-0001).`);
    }
    const sorts = readSorts(listOf(document, 'sorts'), undefined);
    return Object.freeze({ range: Object.freeze({ start, count }), sorts, filter: readFilter(presentOf(document, 'filter'), undefined) });
}

function knownColumn(column: string, known: ReadonlySet<string> | undefined, where: string): string {
    if (column === '') throw refused(`${where} names no column.`);
    if (known !== undefined && !known.has(column)) throw refused(`${where} names column '${column}', which the grid does not have (ADR-0207).`);
    return column;
}

function readWidth(width: JsonValue, column: string): ColumnViewStateWidth {
    if (width === 'Auto') return Object.freeze({ auto: true });
    if (width instanceof JsonNumber && Number.isFinite(width.double) && width.double > 0) return Object.freeze({ px: width.double });
    throw refused(`Column '${column}': a width is "Auto" or a finite, positive number of pixels, and ${jsonRawText(width)} is neither (ADR-0016, ADR-0207).`);
}

function readSorts(sorts: readonly JsonValue[], known: ReadonlySet<string> | undefined): readonly SortSpec[] {
    return Object.freeze(sorts.map((item, i) => {
        const where = `Sort level ${i + 1}`;
        if (item === null) throw refused(`${where} is null.`);
        const sort = objectOf(item);
        const column = knownColumn(textOf(sort, 'column'), known, where);
        const name = textOf(sort, 'direction');
        const direction = named(directionNames, name);
        if (direction === undefined) throw refused(`${where}: '${name}' is not a sort direction; a direction is Ascending or Descending (ADR-0207).`);
        return Object.freeze({ column, direction });
    }));
}

function readFilter(filter: JsonValue | undefined, known: ReadonlySet<string> | undefined): GridFilter | undefined {
    if (filter === undefined) return undefined;
    const columns = objectOf(memberValue(objectOf(filter), 'columns'));
    const read: Record<string, FilterSpec> = {};
    const order = jsonMemberNames(columns);
    for (const column of order) {
        knownColumn(column, known, 'The filter');
        const where = `the filter on '${column}'`;
        const entry = memberValue(columns, column);
        if (entry === null) throw refused(`${capital(where)} is null.`);
        // Defined rather than assigned: a column named __proto__ is a column like any other.
        Object.defineProperty(read, column, { value: readSpec(objectOf(entry), where), enumerable: true });
    }
    readColumnOrder.set(read, order);
    const search = presentOf(objectOf(filter), 'search');
    const group = presentOf(objectOf(filter), 'where');
    return Object.freeze({
        columns: Object.freeze(read), ...(search === undefined ? {} : { search: readSearch(objectOf(search), known) }),
        ...(group === undefined ? {} : { where: readGroup(objectOf(group), known, '', 1) }),
    });
}

function readGroup(group: JsonObject, known: ReadonlySet<string> | undefined, place: string, depth: number): FilterGroup {
    const at = capital(groupAt(place));
    if (depth > filterGroupDepth) throw refused(`${at} stands more than ${filterGroupDepth} deep (ADR-0855).`);
    const name = textOf(group, 'combinator');
    const combinator = named(combinatorNames, name);
    if (combinator === undefined) throw refused(`${at}: '${name}' is not a combinator; a combinator is And or Or (ADR-0009, ADR-0207).`);
    const items = listOf(group, 'conditions');
    if (items.length === 0) throw refused(`${at} holds no condition (ADR-0855).`);
    return Object.freeze({
        combinator,
        conditions: Object.freeze(items.map((item, i): FilterCondition => {
            const inner = placeIn(place, i);
            if (item === null) throw refused(`Condition ${inner} is null.`);
            const condition = objectOf(item);
            const held = (...members: readonly string[]): number => members.filter(member => presentOf(condition, member) !== undefined).length;
            const [ofGroup, onColumn] = [held('combinator', 'conditions'), held('column', 'spec')];
            if (ofGroup === 2 && onColumn === 0) return readGroup(condition, known, inner, depth + 1);
            if (ofGroup !== 0 || onColumn !== 2) {
                throw refused(`Condition ${inner} is either on a column, with 'column' and 'spec', or a group, with 'combinator' and 'conditions' (ADR-0855).`);
            }
            const column = knownColumn(textOf(condition, 'column'), known, `Condition ${inner}`);
            return Object.freeze({ column, spec: readSpec(objectOf(memberValue(condition, 'spec')), conditionAt(inner, column)) });
        })),
    });
}

function readSpec(spec: JsonObject, where: string): FilterSpec {
    const clauses = listOf(spec, 'clauses').map((item, i): FilterClause => {
        const at = `${where}, clause ${i + 1}`;
        if (item === null) throw refused(`${capital(at)} is null.`);
        return readClause(objectOf(item), at);
    });
    const name = textOf(spec, 'combinator');
    const combinator = named(combinatorNames, name);
    if (combinator === undefined) throw refused(`${capital(where)}: '${name}' is not a combinator; a combinator is And or Or (ADR-0009, ADR-0207).`);
    const periodText = presentOf(spec, 'period');
    const period = periodText === undefined ? undefined : named(periodNames, textOf(spec, 'period'));
    if (periodText !== undefined && period === undefined) {
        throw refused(`${capital(where)}: '${textOf(spec, 'period')}' is not a period; a period is ${listed(Object.values(periodNames))} (ADR-0854).`);
    }
    return Object.freeze({ clauses: Object.freeze(clauses), combinator, ...(period === undefined ? {} : { period }) });
}

function readSearch(search: JsonObject, known: ReadonlySet<string> | undefined): GridSearch {
    const text = textOf(search, 'text');
    if (searchWords(text).length === 0) throw refused("The filter's Search has no word to look for (ADR-0852).");
    const columns = listOf(search, 'columns').map(name => knownColumn(typeof name === 'string' ? name : '', known, "The filter's Search"));
    if (columns.length === 0) throw refused("The filter's Search names the columns it looks in, at least one (ADR-0852).");
    return Object.freeze({ text, columns: Object.freeze(columns) });
}

function readClause(clause: JsonObject, at: string): FilterClause {
    const name = textOf(clause, 'operator');
    const operator = named(operatorNames, name);
    if (operator === undefined) throw refused(`${capital(at)}: '${name}' is not an operator this reader knows (ADR-0023, ADR-0207).`);
    const value = presentOf(clause, 'value');
    const values = presentOf(clause, 'values');
    const operand = value === undefined ? undefined : readOperand(objectOf(value), at);
    const list = values === undefined || !isJsonArray(values)
        ? undefined
        : Object.freeze(values.map((item, j) => (item === null ? null : readOperand(objectOf(item), `${at}, value ${j + 1}`))));
    return Object.freeze({ operator, ...(operand === undefined ? {} : { value: operand }), ...(list === undefined ? {} : { values: list }) });
}

function readOperand(operand: JsonObject, where: string): ViewStateOperand {
    const at = capital(where);
    const tag = textOf(operand, 'type');
    const value = textOf(operand, 'value');
    const kind = presentOf(operand, 'kind');
    if (kind !== undefined && tag !== 'DateTime') throw refused(`${at}: a kind belongs to a DateTime, and this operand is a ${tag}.`);
    const type = named(operandTags, tag);
    if (type === undefined) {
        throw refused(
            `${at}: '${tag}' is not an operand type this reader knows; it reads String, Boolean, Decimal, `
            + 'Double, Single, Int64, Int32, Int16, SByte, UInt64, UInt32, UInt16, Byte, DateTime, DateOnly and DateTimeOffset (ADR-0207).');
    }
    const read = operandOf(type, value, kind, at);
    if (read === undefined) throw refused(`${at}: '${value}' is not a ${tag} written in the invariant culture (ADR-0207).`);
    return Object.freeze(read);
}

function operandOf(type: ViewStateOperand['type'], text: string, kind: JsonValue | undefined, at: string): ViewStateOperand | undefined {
    switch (type) {
        case 'string':
            return { type, value: text };
        case 'boolean':
            return text === 'true' || text === 'false' ? { type, value: text === 'true' } : undefined;
        case 'decimal': {
            const value = readDecimalText(text);
            return value === undefined ? undefined : { type, value };
        }
        case 'double':
        case 'single': {
            const value = readFloatText(text, type);
            return value === undefined ? undefined : { type, value };
        }
        case 'int64': case 'int32': case 'int16': case 'sByte':
        case 'uInt64': case 'uInt32': case 'uInt16': case 'byte': {
            const value = readIntegerText(text, type);
            return value === undefined ? undefined : { type, value };
        }
        case 'dateTime': {
            // The kind first: a DateTime with none, or another, is refused for that before its text is read.
            const readKind = readDateTimeKind(kind, at);
            const ticks = readDateTimeText(text);
            return ticks === undefined ? undefined : { type, ticks, kind: readKind };
        }
        case 'dateOnly': {
            const ticks = readDateOnlyText(text);
            return ticks === undefined ? undefined : { type, ticks };
        }
        case 'dateTimeOffset': {
            const read = readDateTimeOffsetText(text);
            return read === undefined ? undefined : { type, ...read };
        }
        default:
            throw new Error(`Internal: ${JSON.stringify(type)} is a type the reader does not take.`);
    }
}

function readDateTimeKind(kind: JsonValue | undefined, at: string): ViewStateDateTimeKind {
    if (kind === undefined) throw refused(`${at}: a DateTime names its kind — Unspecified, Utc or Local (ADR-0207).`);
    if (typeof kind !== 'string') throw new Error("Internal: an operand's kind passed the shape as other than a string.");
    const name = kind;
    const read = named(kindNames, name);
    if (read === undefined) throw refused(`${at}: '${name}' is not a DateTime kind; a kind is Unspecified, Utc or Local (ADR-0207).`);
    return read;
}

/**
 * ExGrid's entry point for the View State's JSON (ADR-0207), as the C# core's `GridViewStateJson` is: a whole
 * {@link GridViewState}, or a {@link GridQuery} alone, written as JSON byte for byte as the C# core writes it,
 * and read back as what was written, refusing with a {@link GridViewStateJsonError} what the C# core refuses.
 * Filter operands are {@link ViewStateOperand}s, each carrying its type.
 */
export const GridViewStateJson = Object.freeze({
    /** The version a View State or a Query is written as (ADR-0207); one whose filter holds a Search is version 2 (ADR-0852).
     * Both are read. */
    version,
    /** A whole View State as JSON: {@link writeGridViewStateJson}. */
    write: writeGridViewStateJson,
    /** A View State read back, checked against the grid's columns: {@link readGridViewStateJson}. */
    read: readGridViewStateJson,
    /** A Query alone as JSON: {@link writeGridQueryJson}. */
    writeQuery: writeGridQueryJson,
    /** A Query read back: {@link readGridQueryJson}. */
    readQuery: readGridQueryJson,
});
