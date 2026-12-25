// A Custom Aggregation (ADR-0888): a figure the Consumer declares as arithmetic over the Aggregations of one field or of
// several, such as a sum over a sum. It is data and never a function: it stands in the layout, so a saved report, a server,
// the C# engine and an AI's tool call carry it whole, and each evaluates it from the same parts. The C# engine's
// PivotExpression.

import type { SnapshotDecimal } from '@ex-grid/data';
import { pivotAggregations, type PivotAggregation } from '../layout/pivot-enums';
import { elementAt } from '../must';
import { decimalAdd, decimalCanonical, decimalCompare, decimalOfWhole } from './exact-decimal';
import { divideByZeroValue, doubleValue, emptyValue, exactValue, numberErrorValue, type AggregateValue } from './parts';

/** An Aggregation of a named field: `{ sum: 'Revenue' }`. */
export type PivotFieldAggregate = { [K in PivotAggregation]: { readonly [P in K]: string } }[PivotAggregation];

/** Arithmetic over other expressions: `subtract`, `divide` and `power` take two, `add`, `multiply`, `largest` and
 * `smallest` two or more, and `abs`, `sqrt`, `ln` and `exp` one. A comparison of two, `and`, `or` and `not` answer 1 or 0,
 * and take any number but 0 as true; `if` takes three, `ifError` two, and a rounding a number and its places (ADR-0914). */
export type PivotExpressionCall =
    | { readonly add: readonly PivotExpression[] }
    | { readonly subtract: readonly [PivotExpression, PivotExpression] }
    | { readonly multiply: readonly PivotExpression[] }
    | { readonly divide: readonly [PivotExpression, PivotExpression] }
    | { readonly power: readonly [PivotExpression, PivotExpression] }
    | { readonly largest: readonly PivotExpression[] }
    | { readonly smallest: readonly PivotExpression[] }
    | { readonly abs: PivotExpression }
    | { readonly sqrt: PivotExpression }
    | { readonly ln: PivotExpression }
    | { readonly exp: PivotExpression }
    | { readonly equal: readonly [PivotExpression, PivotExpression] }
    | { readonly notEqual: readonly [PivotExpression, PivotExpression] }
    | { readonly less: readonly [PivotExpression, PivotExpression] }
    | { readonly lessOrEqual: readonly [PivotExpression, PivotExpression] }
    | { readonly greater: readonly [PivotExpression, PivotExpression] }
    | { readonly greaterOrEqual: readonly [PivotExpression, PivotExpression] }
    | { readonly and: readonly PivotExpression[] }
    | { readonly or: readonly PivotExpression[] }
    | { readonly not: PivotExpression }
    | { readonly if: readonly [PivotExpression, PivotExpression, PivotExpression] }
    | { readonly ifError: readonly [PivotExpression, PivotExpression] }
    | { readonly round: readonly [PivotExpression, PivotExpression] }
    | { readonly roundUp: readonly [PivotExpression, PivotExpression] }
    | { readonly roundDown: readonly [PivotExpression, PivotExpression] }
    | { readonly int: PivotExpression };

/**
 * What a Custom Aggregation computes (ADR-0888): a number; an Aggregation of the Value Field's own field, by its name
 * (`'max'`); an Aggregation of a named field (`{ sum: 'Revenue' }`); or arithmetic over expressions
 * (`{ divide: [{ sum: 'Revenue' }, { sum: 'Units' }] }`). Every cell, subtotal and grand total evaluates it over its own
 * records' Aggregations, never over the figures below it.
 */
export type PivotExpression = number | PivotAggregation | PivotFieldAggregate | PivotExpressionCall;

/** A Custom Aggregation as a Value Field carries it (ADR-0888): its name, and what it computes. */
export interface PivotCustomAggregation {
    /** What it is called: `Average price`. */
    readonly name: string;
    /** What it computes. */
    readonly expression: PivotExpression;
}

const pairs = ['subtract', 'divide', 'power', 'equal', 'notEqual', 'less', 'lessOrEqual', 'greater', 'greaterOrEqual', 'ifError', 'round', 'roundUp', 'roundDown'] as const;
const lists = ['add', 'multiply', 'largest', 'smallest', 'and', 'or'] as const;
const singles = ['abs', 'sqrt', 'ln', 'exp', 'not', 'int'] as const;
const triples = ['if'] as const;
type Operation = (typeof pairs)[number] | (typeof lists)[number] | (typeof singles)[number] | (typeof triples)[number];

// Those ADR-0888 had before a formula could be written (ADR-0914): a reader of the layout before that knows no other.
const firstOperations: readonly Operation[] = ['subtract', 'divide', 'power', 'add', 'multiply', 'largest', 'smallest', 'abs', 'sqrt', 'ln', 'exp'];

/** The deepest an expression nests: a guard on the reader's stack, never on what is computed. */
const deepest = 32;

/** An expression taken apart: what each of its forms is. */
type Read =
    | { readonly kind: 'number'; readonly value: number }
    | { readonly kind: 'aggregate'; readonly aggregation: PivotAggregation; readonly field: string | undefined }
    | { readonly kind: 'call'; readonly operation: Operation; readonly operands: readonly PivotExpression[] };

function aggregationNamed(name: string): PivotAggregation | undefined {
    return pivotAggregations.find(aggregation => aggregation === name);
}

function readExpression(expression: unknown): Read {
    if (typeof expression === 'number') {
        if (!Number.isFinite(expression)) throw new TypeError(`An expression's number is finite, not ${String(expression)} (ADR-0888).`);
        return { kind: 'number', value: expression };
    }
    if (typeof expression === 'string') {
        const aggregation = aggregationNamed(expression);
        if (aggregation === undefined) throw new TypeError(`'${expression}' is not an Aggregation an expression can read (ADR-0888).`);
        return { kind: 'aggregate', aggregation, field: undefined };
    }
    if (typeof expression !== 'object' || expression === null || Array.isArray(expression)) {
        throw new TypeError('An expression is a number, the name of an Aggregation, or an object of one member (ADR-0888).');
    }
    const members: readonly [string, unknown][] = Object.entries(expression);
    if (members.length !== 1) throw new TypeError(`An expression's object has one member, not ${members.length} (ADR-0888).`);
    const [name, value] = elementAt(members, 0);
    const aggregation = aggregationNamed(name);
    if (aggregation !== undefined) {
        if (typeof value !== 'string' || value === '') throw new TypeError(`An expression's '${name}' names the field it is of (ADR-0888).`);
        return { kind: 'aggregate', aggregation, field: value };
    }
    const single = singles.find(operation => operation === name);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each operand is read in its turn, which refuses what is none
    if (single !== undefined) return { kind: 'call', operation: single, operands: [value as PivotExpression] };
    const pair = pairs.find(operation => operation === name);
    const triple = triples.find(operation => operation === name);
    const operation = pair ?? triple ?? lists.find(known => known === name);
    if (operation === undefined) throw new TypeError(`'${name}' is not an operation an expression knows (ADR-0888).`);
    const taken = pair === undefined ? triple === undefined ? undefined : 3 : 2;
    if (!Array.isArray(value) || value.length < 2 || (taken !== undefined && value.length !== taken)) {
        throw new TypeError(`An expression's '${name}' takes ${taken === undefined ? 'two operands or more' : taken === 2 ? 'two operands' : 'three operands'} (ADR-0888).`);
    }
    return { kind: 'call', operation, operands: value as readonly PivotExpression[] };
}

// The forms of expressions already read: a report evaluates one over every cell. An expression held here is frozen.
const readForms = new WeakMap<object, Read>();

function formOf(expression: PivotExpression): Read {
    if (typeof expression !== 'object') return readExpression(expression);
    const held = readForms.get(expression);
    if (held !== undefined) return held;
    const read = readExpression(expression);
    if (Object.isFrozen(expression)) readForms.set(expression, read);
    return read;
}

// The expression checked whole and frozen.
function frozen(expression: unknown, depth: number): PivotExpression {
    if (depth > deepest) throw new RangeError(`An expression nests ${deepest} deep at most (ADR-0888).`);
    const read = readExpression(expression);
    if (read.kind === 'number') return read.value === 0 ? 0 : read.value;
    if (read.kind === 'aggregate') {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- one member, an Aggregation's name, holding a field's
        return read.field === undefined ? read.aggregation : Object.freeze({ [read.aggregation]: read.field }) as PivotFieldAggregate;
    }
    const operands = read.operands.map(operand => frozen(operand, depth + 1));
    const single = singles.some(operation => operation === read.operation);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- one member, an operation's name, holding the operands it was read to take
    return Object.freeze({ [read.operation]: single ? elementAt(operands, 0) : Object.freeze(operands) }) as unknown as PivotExpressionCall;
}

/**
 * A Custom Aggregation, checked and frozen.
 * @throws TypeError The name is empty or more than one line, or the expression is none, or reads no Aggregation.
 * @throws RangeError The expression nests too deep.
 */
export function pivotCustomAggregation(input: PivotCustomAggregation): PivotCustomAggregation {
    const { name, expression } = input;
    if (typeof name !== 'string' || name.trim() === '' || /[\r\n\t]/u.test(name)) {
        throw new TypeError('A Custom Aggregation has a name, on one line (ADR-0888).');
    }
    const checked = frozen(expression, 1);
    if (expressionReads(checked, name).length === 0) throw new TypeError(`The Custom Aggregation '${name}' reads no Aggregation of any field (ADR-0888).`);
    return Object.freeze({ name, expression: checked });
}

/** An expression, checked whole and frozen; not part of the public surface. */
export function checkedExpression(expression: PivotExpression): PivotExpression {
    return frozen(expression, 1);
}

/** Whether the expression uses an operation ADR-0888 did not have, which a layout of an earlier version cannot say. */
export function usesLaterOperations(expression: PivotExpression): boolean {
    const read = readExpression(expression);
    return read.kind === 'call' && (!firstOperations.includes(read.operation) || read.operands.some(usesLaterOperations));
}

/** How many parts an expression is made of. */
export function expressionSize(expression: PivotExpression): number {
    const read = readExpression(expression);
    return read.kind === 'call' ? read.operands.reduce<number>((count, operand) => count + expressionSize(operand), 1) : 1;
}

/** The expression with each Aggregation of a named field answered by `of`, which gives it back where it stays. */
export function withReads(expression: PivotExpression, of: (read: PivotFieldAggregate, field: string) => PivotExpression): PivotExpression {
    const read = readExpression(expression);
    if (read.kind === 'number') return expression;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an Aggregation that names its field
    if (read.kind === 'aggregate') return read.field === undefined ? expression : of(expression as PivotFieldAggregate, read.field);
    const operands = read.operands.map(operand => withReads(operand, of));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the operation as it was read, holding as many operands
    return { [read.operation]: singles.some(single => single === read.operation) ? elementAt(operands, 0) : operands } as unknown as PivotExpressionCall;
}

/** Whether two Custom Aggregations are one: the same name, and the same expression as it is written. */
export function customAggregationsEqual(a: PivotCustomAggregation | undefined, b: PivotCustomAggregation | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.name === b.name && JSON.stringify(a.expression) === JSON.stringify(b.expression);
}

/** An Aggregation an expression reads, of its field. */
export interface ExpressionRead {
    /** The field it is of. */
    readonly field: string;
    /** The Aggregation. */
    readonly aggregation: PivotAggregation;
}

/** Every Aggregation the expression reads, in the order it names them, the Value Field's own field being `own`. */
export function expressionReads(expression: PivotExpression, own: string): readonly ExpressionRead[] {
    const read = readExpression(expression);
    if (read.kind === 'number') return [];
    if (read.kind === 'aggregate') return [{ field: read.field ?? own, aggregation: read.aggregation }];
    return read.operands.flatMap(operand => expressionReads(operand, own));
}

/** Whether the expression reads the Value Field's own field without naming it: it is then an Aggregation of whichever field
 * it is chosen for, and captioned as one. */
export function readsOwnField(expression: PivotExpression): boolean {
    const read = readExpression(expression);
    if (read.kind === 'number') return false;
    return read.kind === 'aggregate' ? read.field === undefined : read.operands.some(readsOwnField);
}

const zero = exactValue(decimalOfWhole(0n));
const one = exactValue(decimalOfWhole(1n));

/**
 * The expression over one cell's Aggregations, which `read` answers for a field (ADR-0888). A cell in which every
 * Aggregation read is empty is empty; otherwise an empty one counts as 0, as Excel's arithmetic counts a Blank, but for
 * `largest` and `smallest`, which pass over it. The first error met, from the left, is the answer.
 */
export function evaluateExpression(expression: PivotExpression, own: string, read: (field: string, aggregation: PivotAggregation) => AggregateValue): AggregateValue {
    const met = { value: false };
    const valueOf = (each: PivotExpression): AggregateValue => {
        const form = formOf(each);
        if (form.kind === 'number') return Number.isSafeInteger(form.value) ? exactValue(decimalOfWhole(BigInt(form.value))) : doubleValue(form.value);
        if (form.kind === 'aggregate') {
            const value = read(form.field ?? own, form.aggregation);
            if (value.kind !== 'empty') met.value = true;
            return value;
        }
        const operands = form.operands.map(valueOf);
        // Every operand is read, so that whether the cell is empty does not turn on the one taken.
        if (form.operation === 'ifError') return elementAt(operands, 0).kind === 'error' ? elementAt(operands, 1) : elementAt(operands, 0);
        if (form.operation === 'if') {
            const when = elementAt(operands, 0);
            return when.kind === 'error' ? when : elementAt(operands, numberOf(when).number === 0 ? 2 : 1);
        }
        const error = operands.find(operand => operand.kind === 'error');
        return error ?? computed(form.operation, operands);
    };
    const value = valueOf(expression);
    if (!met.value) return emptyValue;
    // An empty branch of an `if` is 0 beside a figure that is there, as every other empty operand is.
    return value.kind === 'empty' ? zero : value;
}

type NumberValue = Extract<AggregateValue, { readonly kind: 'number' }>;

function numberOf(value: AggregateValue): NumberValue {
    const read = value.kind === 'empty' ? zero : value;
    if (read.kind !== 'number') throw new Error('Internal: an error among the operands was not the answer.');
    return read;
}

function computed(operation: Exclude<Operation, 'if' | 'ifError'>, operands: readonly AggregateValue[]): AggregateValue {
    if (operation === 'largest' || operation === 'smallest') {
        const held = operands.filter(operand => operand.kind === 'number');
        if (held.length === 0) return emptyValue;
        return held.reduce((best, each) => {
            const order = compared(each, best);
            return (operation === 'largest' ? order > 0 : order < 0) ? each : best;
        });
    }
    const numbers = operands.map(numberOf);
    const first = elementAt(numbers, 0);
    switch (operation) {
        case 'add': return numbers.reduce(added);
        case 'subtract': return added(first, negated(elementAt(numbers, 1)));
        case 'multiply': return numbers.reduce(multiplied);
        case 'divide': {
            const by = elementAt(numbers, 1).number;
            return by === 0 ? divideByZeroValue : finite(first.number / by);
        }
        case 'power': return finite(first.number ** elementAt(numbers, 1).number);
        case 'abs': return first.number < 0 ? negated(first) : first;
        case 'sqrt': return finite(Math.sqrt(first.number));
        case 'ln': return finite(Math.log(first.number));
        case 'exp': return finite(Math.exp(first.number));
        case 'equal': return truth(compared(first, elementAt(numbers, 1)) === 0);
        case 'notEqual': return truth(compared(first, elementAt(numbers, 1)) !== 0);
        case 'less': return truth(compared(first, elementAt(numbers, 1)) < 0);
        case 'lessOrEqual': return truth(compared(first, elementAt(numbers, 1)) <= 0);
        case 'greater': return truth(compared(first, elementAt(numbers, 1)) > 0);
        case 'greaterOrEqual': return truth(compared(first, elementAt(numbers, 1)) >= 0);
        case 'and': return truth(numbers.every(each => each.number !== 0));
        case 'or': return truth(numbers.some(each => each.number !== 0));
        case 'not': return truth(first.number === 0);
        case 'round': return rounded(first, elementAt(numbers, 1).number, 'nearest');
        case 'roundUp': return rounded(first, elementAt(numbers, 1).number, 'up');
        case 'roundDown': return rounded(first, elementAt(numbers, 1).number, 'down');
        case 'int': return rounded(first, 0, 'floor');
        default: throw new Error(`Internal: '${String(operation satisfies never)}' is no operation.`);
    }
}

// Two decimals by their values, anything else as doubles.
function compared(a: NumberValue, b: NumberValue): number {
    return a.exact !== undefined && b.exact !== undefined ? decimalCompare(a.exact, b.exact) : a.number - b.number;
}

// A decimal while both are and a decimal holds the sum, as C# adds them; a double otherwise.
function added(a: NumberValue, b: NumberValue): NumberValue {
    const exact = a.exact === undefined || b.exact === undefined ? undefined : decimalAdd(a.exact, b.exact);
    return numbered(exact === undefined ? doubleValue(a.number + b.number) : exactValue(exact));
}

function negated(value: NumberValue): NumberValue {
    return numbered(value.exact === undefined ? doubleValue(-value.number) : exactValue({ mantissa: -value.exact.mantissa, scale: value.exact.scale }));
}

// A decimal while both are and a decimal holds the product whole; a double otherwise, never a decimal rounded.
function multiplied(a: NumberValue, b: NumberValue): NumberValue {
    const exact = a.exact === undefined || b.exact === undefined ? undefined : product(a.exact, b.exact);
    return numbered(exact === undefined ? doubleValue(a.number * b.number) : exactValue(exact));
}

function product(a: SnapshotDecimal, b: SnapshotDecimal): SnapshotDecimal | undefined {
    const { mantissa, scale } = decimalCanonical({ mantissa: a.mantissa * b.mantissa, scale: a.scale + b.scale });
    const magnitude = mantissa < 0n ? -mantissa : mantissa;
    return scale > 28 || magnitude >= 1n << 96n ? undefined : { mantissa, scale };
}

function truth(value: boolean): AggregateValue {
    return value ? one : zero;
}

/** The most places a rounding takes either side of the point: a decimal's. */
const mostPlaces = 28;

// A number at `places` decimal places (ADR-0914): a decimal exactly, a double from the fifteen digits Excel holds of it.
function rounded(value: NumberValue, given: number, way: 'nearest' | 'up' | 'down' | 'floor'): AggregateValue {
    const places = Math.trunc(given);
    if (Math.abs(places) > mostPlaces) return numberErrorValue;
    // A double of sixteen whole digits has no decimal places to lose.
    if (value.exact === undefined && Math.abs(value.number) >= 1e15 && places >= 0) return value;
    const { mantissa, scale } = value.exact ?? fifteenDigits(value.number);
    const dropped = scale - places;
    if (dropped <= 0) return inTens(mantissa, scale);
    const unit = 10n ** BigInt(dropped);
    const magnitude = mantissa < 0n ? -mantissa : mantissa;
    const rest = magnitude % unit;
    const away = way === 'nearest' ? rest * 2n >= unit : way === 'up' ? rest > 0n : way === 'floor' && mantissa < 0n && rest > 0n;
    const kept = magnitude / unit + (away ? 1n : 0n);
    return inTens(mantissa < 0n ? -kept : kept, places);
}

// A finite double's fifteen significant digits, a half away from 0, from the shortest text that reads back as it: the one
// text both engines' languages write.
function fifteenDigits(value: number): { mantissa: bigint; scale: number } {
    const [digits = '', power = ''] = Math.abs(value).toExponential().split('e');
    const [whole = '', places = ''] = digits.split('.');
    let mantissa = BigInt(whole + places);
    let scale = places.length - Number(power);
    const over = whole.length + places.length - 15;
    if (over > 0) {
        const unit = 10n ** BigInt(over);
        mantissa = mantissa / unit + (mantissa % unit * 2n >= unit ? 1n : 0n);
        scale -= over;
    }
    return { mantissa: value < 0 ? -mantissa : mantissa, scale };
}

// A whole number of 10^-scale as a decimal where one holds it, and the nearest double where none does.
function inTens(mantissa: bigint, scale: number): AggregateValue {
    let digits = mantissa;
    let places = scale;
    while (places > 0 && digits % 10n === 0n) {
        digits /= 10n;
        places--;
    }
    if (digits === 0n) return zero;
    const whole = places < 0 && places >= -mostPlaces ? digits * 10n ** BigInt(-places) : digits;
    if (places >= -mostPlaces && places <= mostPlaces && (whole < 0n ? -whole : whole) < 1n << 96n) {
        return exactValue({ mantissa: whole, scale: Math.max(places, 0) });
    }
    return finite(Number(`${digits}e${-places}`));
}

function numbered(value: AggregateValue): NumberValue {
    if (value.kind !== 'number') throw new Error('Internal: a number was not one.');
    return value;
}

function finite(value: number): AggregateValue {
    return Number.isFinite(value) ? doubleValue(value) : numberErrorValue;
}
