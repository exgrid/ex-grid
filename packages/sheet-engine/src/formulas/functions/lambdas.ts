// The functions that call a LAMBDA (C#'s Functions.Lambdas.cs; ADR-0845): MAP, REDUCE, SCAN, BYROW, BYCOL and MAKEARRAY,
// and ISOMITTED, which asks about one's parameter.
import { elementAt } from '../../must';
import { Value } from '../../value';
import type { FunctionCall } from '../function-definition';
import type { Lambda } from '../lambda';
import { Operand } from '../operand';
import { Area } from '../reference';
import { ValueArray } from '../value-array';
import { arrayArgument, made } from './arrays';
import { booleanResult, numberArgument } from './shared';

/** LAMBDA is read into a `LambdaNode` of its own, and never called as a function: declared as LET is. */
export function lambdaFunction(): Operand {
    throw new Error('Internal: LAMBDA is evaluated as a LambdaNode, never as a call.');
}

/** An array a `LAMBDA` is given parts of: a range's as References, so what reads a Reference reads them as Excel's does. */
interface Parts {
    readonly rows: number;
    readonly columns: number;
    /** The rectangle of `rows` by `columns` cells whose first is at `row` and `column`; a `line` of one computed Value stays an array. */
    part(row: number, column: number, rows: number, columns: number, line?: boolean): Operand;
}

/** Argument `index` in parts. Refused: one Error Value, and an argument left empty, of which no page says what becomes. */
function partsOf(call: FunctionCall, index: number): Parts | Operand {
    if (!call.has(index)) return call.evaluator.refuse();
    const source = call.keepingBlanks(index);
    if (source.isError) return call.evaluator.refuse();
    if (source.kind === 'area') {
        const { row1, column1, rows, columns } = source.area;
        if (rows * columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
        return { rows, columns, part: (r, c, height, width) => source.sameSheet(new Area(row1 + r, column1 + c, row1 + r + height - 1, column1 + c + width - 1)) };
    }
    const array = arrayArgument(call, index, true);
    if (array instanceof Operand) return array;
    return {
        rows: array.rows,
        columns: array.columns,
        part: (r, c, height, width, line) => {
            const part = new ValueArray(height, width);
            for (let i = 0; i < height; i++) {
                for (let j = 0; j < width; j++) part.set(i, j, array.at(r + i, c + j));
            }
            const operand = line === true && part.isSingle ? Operand.asArray(part.at(0, 0)) : Operand.ofArray(part);
            return source.keptBlank ? operand.withKeptBlank() : operand;
        },
    };
}

/** An array of what `at` answers for each cell, row by row: one Value each. Refused: several, or a `LAMBDA`, for one. */
function each(call: FunctionCall, rows: number, columns: number, at: (row: number, column: number) => Operand): Operand {
    if (rows * columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
    const result = new ValueArray(rows, columns);
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
            const value = call.evaluator.scalarOf(at(r, c));
            if (value?.isRefused === true) return Operand.of(value);
            result.set(r, c, value);
        }
    }
    return made(result);
}

/** MAP: the array of what the `LAMBDA` answers for each Value, or for the Values at each place of several arrays. Refused: arrays of different sizes. */
export function map(call: FunctionCall): Operand {
    const arrays: Parts[] = [];
    for (let i = 0; i < call.count - 1; i++) {
        const parts = partsOf(call, i);
        if (parts instanceof Operand) return parts;
        arrays.push(parts);
    }
    const { rows, columns } = elementAt(arrays, 0);
    if (arrays.some(a => a.rows !== rows || a.columns !== columns)) return call.evaluator.refuse();
    const lambda = call.lambda(call.count - 1, arrays.length);
    if (lambda instanceof Operand) return lambda;
    return each(call, rows, columns, (r, c) => call.evaluator.apply(lambda, arrays.map(a => a.part(r, c, 1, 1))));
}

/** REDUCE: the accumulator the `LAMBDA` leaves after the last Value; it may be an array. Refused: one that is a `LAMBDA`. */
export function reduce(call: FunctionCall): Operand {
    return accumulated(call, (parts, lambda, start) => {
        let accumulator = start === undefined ? parts.part(0, 0, 1, 1) : start;
        for (let i = start === undefined ? 1 : 0; i < parts.rows * parts.columns; i++) {
            const value = parts.part(Math.floor(i / parts.columns), i % parts.columns, 1, 1);
            accumulator = call.evaluator.apply(lambda, [accumulator, value]);
            if (accumulator.kind === 'lambda') return call.evaluator.refuse();
        }
        return accumulator;
    });
}

/** SCAN: every accumulator REDUCE goes through, laid out as the array is, each one Value. */
export function scan(call: FunctionCall): Operand {
    return accumulated(call, (parts, lambda, start) => {
        let accumulator = start;
        return each(call, parts.rows, parts.columns, (r, c) => {
            const value = parts.part(r, c, 1, 1);
            accumulator = accumulator === undefined ? value : call.evaluator.apply(lambda, [accumulator, value]);
            return accumulator;
        });
    });
}

/** The array, the `LAMBDA` and the initial value of REDUCE and SCAN, `undefined` where the first Value stands for one left out. */
function accumulated(call: FunctionCall, run: (parts: Parts, lambda: Lambda, start: Operand | undefined) => Operand): Operand {
    const start = call.has(0) ? call.keepingBlanks(0) : undefined;
    const parts = partsOf(call, 1);
    if (parts instanceof Operand) return parts;
    const lambda = call.lambda(2, 2);
    return lambda instanceof Operand ? lambda : run(parts, lambda, start);
}

/** BYROW: a column of what the `LAMBDA` answers for each row, one Value each. */
export function byRow(call: FunctionCall): Operand {
    return byLine(call, (parts, answer) => each(call, parts.rows, 1, r => answer(parts.part(r, 0, 1, parts.columns, true))));
}

/** BYCOL: a row of what the `LAMBDA` answers for each column, one Value each. */
export function byCol(call: FunctionCall): Operand {
    return byLine(call, (parts, answer) => each(call, 1, parts.columns, (_, c) => answer(parts.part(0, c, parts.rows, 1, true))));
}

function byLine(call: FunctionCall, run: (parts: Parts, answer: (line: Operand) => Operand) => Operand): Operand {
    const parts = partsOf(call, 0);
    if (parts instanceof Operand) return parts;
    const lambda = call.lambda(1, 1);
    return lambda instanceof Operand ? lambda : run(parts, line => call.evaluator.apply(lambda, [line]));
}

/** MAKEARRAY: an array of what the `LAMBDA` answers for each row and column, from 1. A size below 1 is `#VALUE!`; one that is no whole number is refused. */
export function makeArray(call: FunctionCall): Operand {
    const sizes: number[] = [];
    for (const i of [0, 1]) {
        const size = numberArgument(call, i);
        if (size instanceof Operand) return size;
        if (size < 1) return Operand.ofError('#VALUE!');
        if (!Number.isInteger(size)) return call.evaluator.refuse();
        sizes.push(size);
    }
    const lambda = call.lambda(2, 2);
    if (lambda instanceof Operand) return lambda;
    return each(call, elementAt(sizes, 0), elementAt(sizes, 1), (r, c) =>
        call.evaluator.apply(lambda, [Operand.of(Value.fromNumber(r + 1)), Operand.of(Value.fromNumber(c + 1))]));
}

/** ISOMITTED: whether the call of a `LAMBDA` left its parameter empty. Refused: anything else asked about. */
export function isOmitted(call: FunctionCall): Operand {
    const node = call.argument(0);
    if (node.kind !== 'name' || node.binding?.isParameter !== true) return call.evaluator.refuse();
    return booleanResult(call.evaluator.isLeftEmpty(node));
}
