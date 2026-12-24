// DAVERAGE, DCOUNT, DCOUNTA, DGET, DMAX, DMIN, DPRODUCT, DSTDEV, DSTDEVP, DSUM, DVAR and DVARP (C#'s
// Functions.Database.cs; ADR-0840): a range of records under a row of labels, and a range of criteria under labels of
// their own. The criteria of one row must all hold; the rows are alternatives. Each criterion is read as COUNTIF reads
// one, but a text with no operator finds the texts that begin with it.
import { equalsIgnoreCase } from '../../dotnet';
import { Value } from '../../value';
import type { Culture } from '../../culture';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import type { ValueArray } from '../value-array';
import { averageOf, maxOf, minOf } from './core';
import { Criterion } from './criteria';
import { productOf, spreadOf } from './math';
import { numberResult, scalarArgument } from './shared';

/** A range argument read whole, its blanks kept. Refused: anything but cells, which Excel takes no other list in. */
function rangeArgument(call: FunctionCall, index: number): ValueArray | Operand {
    const operand = call.operand(index);
    if (operand.isError) return operand;
    return operand.kind === 'area' ? call.evaluator.toArray(operand) : call.evaluator.refuse();
}

/** The column of `database` under the label `name`, without regard to case, the first of several; `undefined` where none is. */
function columnOf(database: ValueArray, name: string): number | undefined {
    for (let c = 0; c < database.columns; c++) {
        const label = database.at(0, c);
        if (label?.kind === 'text' && equalsIgnoreCase(label.text, name)) return c;
    }
    return undefined;
}

/** One cell of the criteria range: whether a record's Value meets it, `undefined` where that is not settled. */
type Test = (candidate: Value | undefined) => boolean | undefined;

/**
 * A criterion as these functions read it, `undefined` where its reading is not settled. A text with no operator finds
 * the texts that begin with it, `=text` those that equal it.
 */
function testOf(value: Value, culture: Culture): Test | undefined {
    if (value.kind === 'text' && value.text === '') return undefined;
    const exact = Criterion.parse(value, culture);
    if (exact === undefined) return undefined;
    if (exact.wanted?.kind === 'text') {
        const prefix = Criterion.parse(Value.fromText(`=${exact.wanted.text}*`), culture);
        if (prefix === undefined) return undefined;
        if (value.kind === 'text' && !value.text.startsWith('=') && exact.operator === '=') return candidate => prefix.matches(candidate);
        if (exact.operator === '=') return candidate => exact.matches(candidate);
        // <>text: whether it leaves out the texts that only begin with it, no page says.
        return candidate => {
            const other = exact.matches(candidate);
            return other === true && prefix.matches(candidate) !== false ? undefined : other;
        };
    }
    if (exact.wanted?.kind !== 'number' || exact.operator !== '=') return candidate => exact.matches(candidate);
    // A text that reads as the number: COUNTIF counts it, and no page says whether these do.
    return candidate => {
        const same = exact.matches(candidate);
        return candidate?.kind === 'text' && same === true ? undefined : same;
    };
}

/** The records that meet the criteria, as rows of `database`. Refused: a criterion under no label of the list, which Excel may read as a Formula of its own, and one that is not settled. */
function records(call: FunctionCall, database: ValueArray): readonly number[] | Operand {
    const criteria = rangeArgument(call, 2);
    if (criteria instanceof Operand) return criteria;
    if (criteria.rows < 2) return call.evaluator.refuse();
    const alternatives: { readonly column: number; readonly test: Test }[][] = [];
    for (let r = 1; r < criteria.rows; r++) {
        const all: { readonly column: number; readonly test: Test }[] = [];
        for (let c = 0; c < criteria.columns; c++) {
            const value = criteria.at(r, c);
            if (value === undefined) continue;
            const label = criteria.at(0, c);
            if (label?.isError === true) return Operand.of(label);
            const column = label === undefined ? undefined : columnOf(database, call.evaluator.toText(label));
            const test = testOf(value, call.evaluator.culture);
            if (column === undefined || test === undefined) return call.evaluator.refuse();
            all.push({ column, test });
        }
        alternatives.push(all);
    }
    const met: number[] = [];
    for (let r = 1; r < database.rows; r++) {
        let one = false;
        for (const all of alternatives) {
            let every = true;
            for (const { column, test } of all) {
                const holds = test(database.at(r, column));
                if (holds === undefined) return call.evaluator.refuse();
                if (!holds) every = false;
            }
            if (every) one = true;
        }
        if (one) met.push(r);
    }
    return met;
}

/**
 * The Values of the field in the records that meet the criteria, blanks as `undefined`. The field is a label, or a
 * column's number from 1; one that is none is `#VALUE!`. Left out, which DCOUNT and DCOUNTA allow, it gives
 * `undefined` as the column.
 */
function fieldValues(call: FunctionCall, optional: boolean): { readonly column: number | undefined; readonly values: readonly (Value | undefined)[] } | Operand {
    const database = rangeArgument(call, 0);
    if (database instanceof Operand) return database;
    let column: number | undefined;
    if (call.has(1)) {
        const field = scalarArgument(call, 1);
        if (field instanceof Operand) return field;
        if (field?.kind === 'text') column = columnOf(database, field.text);
        else if (field?.kind === 'number') column = Math.trunc(field.number) - 1;
        else return call.evaluator.refuse();
        if (column === undefined || column < 0 || column >= database.columns) return Operand.ofError('#VALUE!');
    } else if (!optional) return call.evaluator.refuse();
    const met = records(call, database);
    if (met instanceof Operand) return met;
    const from = column;
    return { column, values: met.map(r => (from === undefined ? undefined : database.at(r, from))) };
}

/** The numbers of the field, texts, booleans and blanks passed over; the first Error Value is the result. */
function overField(call: FunctionCall, reduce: (numbers: number[]) => Operand): Operand {
    const field = fieldValues(call, false);
    if (field instanceof Operand) return field;
    const numbers: number[] = [];
    for (const value of field.values) {
        if (value?.isError === true) return Operand.of(value);
        if (value?.kind === 'number') numbers.push(value.number);
    }
    return reduce(numbers);
}

export function dSum(call: FunctionCall): Operand {
    return overField(call, numbers => numberResult(numbers.reduce((a, b) => a + b, 0)));
}

export function dAverage(call: FunctionCall): Operand {
    return overField(call, averageOf);
}

export function dMax(call: FunctionCall): Operand {
    return overField(call, maxOf);
}

export function dMin(call: FunctionCall): Operand {
    return overField(call, minOf);
}

export function dProduct(call: FunctionCall): Operand {
    return overField(call, productOf);
}

export function dStDev(call: FunctionCall): Operand {
    return overField(call, numbers => spreadOf(numbers, true, true));
}

export function dStDevP(call: FunctionCall): Operand {
    return overField(call, numbers => spreadOf(numbers, false, true));
}

export function dVar(call: FunctionCall): Operand {
    return overField(call, numbers => spreadOf(numbers, true, false));
}

export function dVarP(call: FunctionCall): Operand {
    return overField(call, numbers => spreadOf(numbers, false, false));
}

/** DCOUNT: the records whose field is a number, or, with no field, every record that meets the criteria. */
export function dCount(call: FunctionCall): Operand {
    const field = fieldValues(call, true);
    if (field instanceof Operand) return field;
    return numberResult(field.column === undefined ? field.values.length : field.values.filter(v => v?.kind === 'number').length);
}

/** DCOUNTA: the records whose field is not blank, or, with no field, every record that meets the criteria. */
export function dCountA(call: FunctionCall): Operand {
    const field = fieldValues(call, true);
    if (field instanceof Operand) return field;
    return numberResult(field.column === undefined ? field.values.length : field.values.filter(v => v !== undefined).length);
}

/** DGET: the one record's field; no record is `#VALUE!`, and more than one `#NUM!`. Refused: a blank field. */
export function dGet(call: FunctionCall): Operand {
    const field = fieldValues(call, false);
    if (field instanceof Operand) return field;
    if (field.values.length === 0) return Operand.ofError('#VALUE!');
    if (field.values.length > 1) return Operand.ofError('#NUM!');
    const [value] = field.values;
    return value === undefined ? call.evaluator.refuse() : Operand.of(value);
}
