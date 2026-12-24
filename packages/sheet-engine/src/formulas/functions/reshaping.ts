// The functions that take arrays apart and put them together (C#'s Functions.Reshaping.cs; ADR-0840's fifth group):
// VSTACK, HSTACK, TAKE, DROP, CHOOSECOLS, CHOOSEROWS, EXPAND, TOCOL, TOROW, WRAPROWS, WRAPCOLS, TRIMRANGE, and with
// them RANDARRAY, which draws one, and PERCENTOF, made for the arrays GROUPBY gives.
import { bitDecrement } from '../../dotnet';
import { elementAt } from '../../must';
import { Value } from '../../value';
import { between, nthOf, unitOf } from '../draws';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { Area } from '../reference';
import { ValueArray } from '../value-array';
import { arrayArgument, made } from './arrays';
import { sumOf } from './core';
import { drawFor } from './math';
import { addNumbers, numberArgument, numberResult, scalarArgument } from './shared';
import { flagOr } from './whole-numbers';

/** An array of `rows` by `columns` whose Values `at` gives; more than one array holds is `#NUM!`. */
function filled(rows: number, columns: number, at: (row: number, column: number) => Value | undefined): Operand {
    if (rows * columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
    const result = new ValueArray(rows, columns);
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) result.set(r, c, at(r, c));
    }
    return made(result);
}

/** An argument as an array, one larger than an array holds `#NUM!`. */
function wholeArray(call: FunctionCall, index: number, keepingBlanks = true): ValueArray | Operand {
    const operand = keepingBlanks ? call.keepingBlanks(index) : call.operand(index);
    if (operand.kind === 'area' && operand.area.rows * operand.area.columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
    return arrayArgument(call, index, keepingBlanks);
}

/** The arrays VSTACK and HSTACK put together: a 3D Reference gives one from each of its Sheets. Refused: an argument that is one Error Value, or left empty. */
function stacked(call: FunctionCall): readonly ValueArray[] | Operand {
    const arrays: ValueArray[] = [];
    let cells = 0;
    for (let i = 0; i < call.count; i++) {
        if (!call.has(i)) return call.evaluator.refuse();
        const operand = call.keepingBlanks(i);
        if (operand.isError) return call.evaluator.refuse();
        const parts = operand.kind === 'threeD' ? operand.sheetsOf().map(sheet => Operand.ofArea(operand.area, sheet)) : [operand];
        for (const one of parts) {
            if (one.kind === 'area') cells += one.area.rows * one.area.columns;
            if (cells > ValueArray.mostCells) return Operand.ofError('#NUM!');
            arrays.push(call.evaluator.toArray(one));
        }
    }
    return arrays;
}

const missingValue = Value.fromError('#N/A');

/** VSTACK: the arrays one under another, a narrower one filled with `#N/A`. */
export function vStack(call: FunctionCall): Operand {
    const arrays = stacked(call);
    if (arrays instanceof Operand) return arrays;
    const lines = arrays.flatMap(array => Array.from({ length: array.rows }, (_, row) => ({ array, row })));
    return filled(lines.length, arrays.reduce((most, array) => Math.max(most, array.columns), 0), (r, c) => {
        const { array, row } = elementAt(lines, r);
        return c < array.columns ? array.at(row, c) : missingValue;
    });
}

/** HSTACK: the arrays side by side, a shorter one filled with `#N/A`. */
export function hStack(call: FunctionCall): Operand {
    const arrays = stacked(call);
    if (arrays instanceof Operand) return arrays;
    const lines = arrays.flatMap(array => Array.from({ length: array.columns }, (_, column) => ({ array, column })));
    return filled(arrays.reduce((most, array) => Math.max(most, array.rows), 0), lines.length, (r, c) => {
        const { array, column } = elementAt(lines, c);
        return r < array.rows ? array.at(r, column) : missingValue;
    });
}

/** The first and last line, from 0, of the part of `size` lines a function keeps; `undefined` for none. */
type Kept = (size: number, count: number) => readonly [number, number] | undefined;

const taken: Kept = (size, count) => count === 0 ? undefined : count > 0 ? [0, Math.min(size, count) - 1] : [Math.max(0, size + count), size - 1];

const left: Kept = (size, count) => Math.abs(count) >= size ? undefined : count >= 0 ? [count, size - 1] : [0, size + count - 1];

/**
 * TAKE: the first `rows` rows and `columns` columns, or the last for a negative count; what is left out is all of
 * them. Of a Reference it is a Reference. Nothing left is `#CALC!`. Refused: a count read from a blank cell.
 */
export function take(call: FunctionCall): Operand {
    return part(call, taken);
}

/** DROP: what TAKE of the same counts leaves. */
export function drop(call: FunctionCall): Operand {
    return part(call, left);
}

function part(call: FunctionCall, keep: Kept): Operand {
    const source = call.keepingBlanks(0);
    if (source.isError) return source;
    const [rows, columns] = extent(source);
    const kept: (readonly [number, number])[] = [];
    for (const [i, size] of [[1, rows], [2, columns]] as const) {
        if (!call.has(i)) {
            kept.push([0, size - 1]);
            continue;
        }
        const count = wholeCount(call, i);
        if (count instanceof Operand) return count;
        const lines = keep(size, count);
        if (lines === undefined) return Operand.ofError('#CALC!');
        kept.push(lines);
    }
    const [[r1, r2], [c1, c2]] = [elementAt(kept, 0), elementAt(kept, 1)];
    return within(call, source, r1, r2, c1, c2);
}

/** The rows and columns of an operand. */
function extent(source: Operand): readonly [number, number] {
    if (source.kind === 'area') return [source.area.rows, source.area.columns];
    if (source.kind === 'array') return [source.arrayOf().rows, source.arrayOf().columns];
    return [source.kind === 'column' ? source.columnOf().length : 1, 1];
}

/** Rows `r1` to `r2` and columns `c1` to `c2` of an operand, from 0: a Reference's as a Reference. */
function within(call: FunctionCall, source: Operand, r1: number, r2: number, c1: number, c2: number): Operand {
    if (source.kind === 'area') {
        const { row1, column1 } = source.area;
        return source.sameSheet(new Area(row1 + r1, column1 + c1, row1 + r2, column1 + c2));
    }
    if (source.kind === 'column') return Operand.ofColumn(source.columnOf().slice(r1, r2 + 1));
    const array = call.evaluator.toArray(source);
    const result = new ValueArray(r2 - r1 + 1, c2 - c1 + 1);
    for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) result.set(r - r1, c - c1, array.at(r, c));
    }
    if (source.isSpillRange) return Operand.ofSpillRange(result);
    return source.keptBlank ? made(result) : Operand.ofArray(result);
}

/** A count, truncated; a blank cell is refused, as no page says whether it is 0 or left out. */
function wholeCount(call: FunctionCall, index: number): number | Operand {
    const value = scalarArgument(call, index);
    if (value instanceof Operand) return value;
    if (value === undefined) return call.evaluator.refuse();
    const number = numberArgument(call, index);
    return number instanceof Operand ? number : Math.trunc(number);
}

/** CHOOSECOLS: the columns of the numbers given, counted from the end when negative. */
export function chooseCols(call: FunctionCall): Operand {
    const array = wholeArray(call, 0);
    if (array instanceof Operand) return array;
    const lines = chosen(call, array.columns);
    return lines instanceof Operand ? lines : filled(array.rows, lines.length, (r, c) => array.at(r, elementAt(lines, c)));
}

/** CHOOSEROWS: as CHOOSECOLS, by rows. */
export function chooseRows(call: FunctionCall): Operand {
    const array = wholeArray(call, 0);
    if (array instanceof Operand) return array;
    const lines = chosen(call, array.rows);
    return lines instanceof Operand ? lines : filled(lines.length, array.columns, (r, c) => array.at(elementAt(lines, r), c));
}

/** The lines asked for, from 0: 0, or a number past `size`, is `#VALUE!`. An argument may be an array of numbers, read row by row; anything else in one is refused. */
function chosen(call: FunctionCall, size: number): readonly number[] | Operand {
    const lines: number[] = [];
    for (let i = 1; i < call.count; i++) {
        const given = arrayArgument(call, i);
        if (given instanceof Operand) return given;
        for (const value of given.all()) {
            if (value?.isError === true) return Operand.of(value);
            const number = given.isSingle ? numberArgument(call, i) : value?.kind === 'number' ? value.number : call.evaluator.refuse();
            if (number instanceof Operand) return number;
            const line = Math.trunc(number);
            if (line === 0 || Math.abs(line) > size) return Operand.ofError('#VALUE!');
            lines.push(line > 0 ? line - 1 : size + line);
        }
    }
    return lines;
}

/** What fills the cells an array has no Value for: `#N/A` when left out. */
function padding(call: FunctionCall, index: number): Value | undefined | Operand {
    if (!call.has(index)) return missingValue;
    const operand = call.operand(index);
    return operand.isError ? call.evaluator.scalarOf(operand) : scalarArgument(call, index);
}

/** EXPAND: the array made larger, filled with `pad_with`; a size below the array's is `#VALUE!`. */
export function expand(call: FunctionCall): Operand {
    const array = wholeArray(call, 0);
    if (array instanceof Operand) return array;
    const sizes: number[] = [];
    for (const [i, own] of [[1, array.rows], [2, array.columns]] as const) {
        // Left out, or a blank cell, is the array's own size.
        const value = call.has(i) ? scalarArgument(call, i) : undefined;
        if (value instanceof Operand) return value;
        const number = value === undefined ? own : numberArgument(call, i);
        if (number instanceof Operand) return number;
        const size = Math.trunc(number);
        if (size < own) return Operand.ofError('#VALUE!');
        sizes.push(size);
    }
    const pad = padding(call, 3);
    if (pad instanceof Operand) return pad;
    return filled(elementAt(sizes, 0), elementAt(sizes, 1), (r, c) => r < array.rows && c < array.columns ? array.at(r, c) : pad);
}

/** TOCOL: the Values in one column, read row by row, or column by column. */
export function toCol(call: FunctionCall): Operand {
    const values = lined(call);
    return values instanceof Operand ? values : filled(values.length, 1, r => values[r]);
}

/** TOROW: as TOCOL, in one row. */
export function toRow(call: FunctionCall): Operand {
    const values = lined(call);
    return values instanceof Operand ? values : filled(1, values.length, (_, c) => values[c]);
}

/** The Values of TOCOL and TOROW: `ignore` 1 leaves out the blanks, 2 the Error Values, 3 both; none left is `#CALC!`. Refused: another `ignore`. */
function lined(call: FunctionCall): readonly (Value | undefined)[] | Operand {
    const ignore = call.has(1) ? numberArgument(call, 1) : 0;
    if (ignore instanceof Operand) return ignore;
    if (![0, 1, 2, 3].includes(ignore)) return call.evaluator.refuse();
    const byColumn = flagOr(call, 2, false);
    if (byColumn instanceof Operand) return byColumn;
    const [noBlanks, noErrors] = [ignore === 1 || ignore === 3, ignore >= 2];
    const array = wholeArray(call, 0, !noBlanks);
    if (array instanceof Operand) return array;
    const values: (Value | undefined)[] = [];
    const [lines, along] = byColumn ? [array.columns, array.rows] : [array.rows, array.columns];
    for (let line = 0; line < lines; line++) {
        for (let k = 0; k < along; k++) {
            const value = byColumn ? array.at(k, line) : array.at(line, k);
            if ((noBlanks && value === undefined) || (noErrors && value?.isError === true)) continue;
            values.push(value);
        }
    }
    return values.length === 0 ? Operand.ofError('#CALC!') : values;
}

/** WRAPROWS: a row or a column cut into rows of `wrap_count`, the last filled with `pad_with`. */
export function wrapRows(call: FunctionCall): Operand {
    return wrapped(call, (values, count, lines, pad) => filled(lines, count, (r, c) => r * count + c < values.length ? values[r * count + c] : pad));
}

/** WRAPCOLS: as WRAPROWS, by columns. */
export function wrapCols(call: FunctionCall): Operand {
    return wrapped(call, (values, count, lines, pad) => filled(count, lines, (r, c) => c * count + r < values.length ? values[c * count + r] : pad));
}

/** A vector of several rows and columns is `#VALUE!`, and a `wrap_count` below 1 `#NUM!`; one of all the Values or more leaves one line, not filled. */
function wrapped(call: FunctionCall, lay: (values: readonly (Value | undefined)[], count: number, lines: number, pad: Value | undefined) => Operand): Operand {
    const vector = wholeArray(call, 0);
    if (vector instanceof Operand) return vector;
    if (vector.rows > 1 && vector.columns > 1) return Operand.ofError('#VALUE!');
    const given = numberArgument(call, 1);
    if (given instanceof Operand) return given;
    const values = vector.all();
    const count = Math.min(Math.trunc(given), values.length);
    if (count < 1) return Operand.ofError('#NUM!');
    const pad = padding(call, 2);
    if (pad instanceof Operand) return pad;
    return lay(values, count, Math.ceil(values.length / count), pad);
}

/**
 * TRIMRANGE: a range without the blank rows and columns at its edges, before (1), after (2) or both (3, when left
 * out); of a Reference it is a Reference. A Formula that answers an empty text is no blank. Refused: a range with
 * nothing in it, and another number.
 */
export function trimRange(call: FunctionCall): Operand {
    const source = call.operand(0);
    if (source.isError) return source;
    const edges: number[] = [];
    for (const i of [1, 2]) {
        const edge = call.has(i) ? numberArgument(call, i) : 3;
        if (edge instanceof Operand) return edge;
        if (![0, 1, 2, 3].includes(edge)) return call.evaluator.refuse();
        edges.push(edge);
    }
    const [rows, columns] = extent(source);
    let [r1, r2, c1, c2] = [rows, -1, columns, -1];
    const found = (r: number, c: number): void => {
        [r1, r2, c1, c2] = [Math.min(r1, r), Math.max(r2, r), Math.min(c1, c), Math.max(c2, c)];
    };
    if (source.kind === 'area') {
        for (const address of source.cellsOf().nonBlankIn(source.area)) found(address.row - source.area.row1, address.column - source.area.column1);
    } else {
        const array = call.evaluator.toArray(source);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < columns; c++) if (array.at(r, c) !== undefined) found(r, c);
        }
    }
    if (r2 < 0) return call.evaluator.refuse();
    const [ofRows, ofColumns] = [elementAt(edges, 0), elementAt(edges, 1)];
    return within(call, source,
        ofRows % 2 === 1 ? r1 : 0, ofRows >= 2 ? r2 : rows - 1, ofColumns % 2 === 1 ? c1 : 0, ofColumns >= 2 ? c2 : columns - 1);
}

/** PERCENTOF: the sum of the subset over the sum of it all, as its page defines it. */
export function percentOf(call: FunctionCall): Operand {
    const sums: number[] = [];
    for (const i of [0, 1]) {
        const numbers: number[] = [];
        const error = addNumbers(call.evaluator, call.keepingBlanks(i), numbers, false);
        if (error !== undefined) return Operand.ofError(error);
        const sum = sumOf(numbers).scalar;
        if (sum?.kind !== 'number') return Operand.ofError('#NUM!');
        sums.push(sum.number);
    }
    const all = elementAt(sums, 1);
    return all === 0 ? Operand.ofError('#DIV/0!') : numberResult(elementAt(sums, 0) / all);
}

/**
 * RANDARRAY: an array of draws (ADR-0180), each evenly spread from `min` to `max`, whole when `integer`. The call has
 * one draw as RAND does, and the array's are the numbers that follow from it, row by row. `min` not below `max` is
 * `#VALUE!`. Refused: a fractional bound of whole draws, as RANDBETWEEN's.
 */
export function randArray(call: FunctionCall): Operand {
    const given = [1, 1, 0, 1];
    for (let i = 0; i < 4; i++) {
        if (!call.has(i)) continue;
        const number = numberArgument(call, i);
        if (number instanceof Operand) return number;
        given[i] = number;
    }
    const whole = flagOr(call, 4, false);
    if (whole instanceof Operand) return whole;
    const [rows, columns, min, max] = [Math.trunc(elementAt(given, 0)), Math.trunc(elementAt(given, 1)), elementAt(given, 2), elementAt(given, 3)];
    if (rows < 0 || columns < 0) return Operand.ofError('#VALUE!');
    if (rows === 0 || columns === 0) return Operand.ofError('#CALC!');
    if (min >= max) return Operand.ofError('#VALUE!');
    if (whole && ![min, max].every(bound => Number.isInteger(bound) && Math.abs(bound) <= 2 ** 53)) return call.evaluator.refuse();
    if (!Number.isFinite(max - min)) return call.evaluator.refuse();
    const draw = drawFor(call);
    if (draw === undefined) return Operand.ofError('#GETTING_DATA');
    return filled(rows, columns, (r, c) => {
        const nth = nthOf(draw, r * columns + c);
        // Rounding may carry the last double before `max` onto it, and no draw is `max`.
        const number = whole ? between(nth, min, max) : Math.min(min + unitOf(nth) * (max - min), bitDecrement(max));
        return Value.fromNumber(number);
    });
}
