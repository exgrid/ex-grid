// MMULT, MDETERM, MINVERSE and MUNIT (C#'s Functions.Matrices.cs; ADR-0840). A determinant and an inverse are
// computed exactly, in whole numbers, and rounded once: a matrix that has no inverse is known for one, where a
// computation in doubles leaves a determinant such as 6.66E-16 and an inverse of numbers in the quadrillions.
import { elementAt } from '../../must';
import { Value } from '../../value';
import { bitLength, decompose, roundToDouble } from '../correctly-rounded';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { ValueArray } from '../value-array';
import { arrayArgument } from './arrays';
import { numberArgument, numberResult } from './shared';

/** The most rows MDETERM and MINVERSE take: the work grows with their cube, and past this a Formula would hold the Sheet. */
const mostRows = 64;

/** A matrix's numbers, row by row; a blank, a text or a boolean among them is `#VALUE!`. */
export interface Matrix {
    readonly rows: number;
    readonly columns: number;
    readonly numbers: readonly number[];
}

export function matrixArgument(call: FunctionCall, index: number): Matrix | Operand {
    const array = arrayArgument(call, index);
    if (array instanceof Operand) return array;
    const numbers: number[] = [];
    for (const value of array.all()) {
        if (value?.isError === true) return Operand.of(value);
        if (value?.kind !== 'number') return Operand.ofError('#VALUE!');
        numbers.push(value.number);
    }
    return { rows: array.rows, columns: array.columns, numbers };
}

/** MMULT: the first array's columns must be as many as the second's rows, or `#VALUE!`. */
export function mMult(call: FunctionCall): Operand {
    const a = matrixArgument(call, 0);
    if (a instanceof Operand) return a;
    const b = matrixArgument(call, 1);
    if (b instanceof Operand) return b;
    if (a.columns !== b.rows) return Operand.ofError('#VALUE!');
    if (a.rows * b.columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
    const result = new ValueArray(a.rows, b.columns);
    for (let r = 0; r < a.rows; r++) {
        for (let c = 0; c < b.columns; c++) {
            let sum = 0;
            for (let k = 0; k < a.columns; k++) sum += elementAt(a.numbers, r * a.columns + k) * elementAt(b.numbers, k * b.columns + c);
            if (!Number.isFinite(sum)) return Operand.ofError('#NUM!');
            result.set(r, c, Value.fromNumber(sum));
        }
    }
    return Operand.ofArray(result);
}

/** The square matrix of argument 0 as whole numbers, each the double's own value times 2^`scale`. Refused: more than `mostRows` rows. */
function wholeMatrix(call: FunctionCall): { readonly size: number; readonly rows: bigint[][]; readonly scale: number } | Operand {
    const matrix = matrixArgument(call, 0);
    if (matrix instanceof Operand) return matrix;
    const size = matrix.rows;
    if (size !== matrix.columns) return Operand.ofError('#VALUE!');
    if (size > mostRows) return call.evaluator.refuse();
    const parts = matrix.numbers.map(x => {
        const { significand, exponent } = decompose(x);
        if (significand === 0n) return { significand, exponent: 0 };
        let [m, e] = [significand, exponent];
        while (m % 2n === 0n) [m, e] = [m / 2n, e + 1];
        return { significand: x < 0 ? -m : m, exponent: e };
    });
    const scale = Math.max(...parts.map(p => (p.significand === 0n ? -Infinity : -p.exponent)), 0);
    const rows: bigint[][] = [];
    for (let r = 0; r < size; r++) rows.push(parts.slice(r * size, (r + 1) * size).map(p => p.significand << BigInt(p.significand === 0n ? 0 : p.exponent + scale)));
    return { size, rows, scale };
}

/**
 * Bareiss's elimination over whole numbers, every division exact, each row carrying `extra` columns more: the
 * matrix becomes its determinant times the unit matrix, and the columns beside it the adjugate times what they
 * were. Gives the determinant, 0 where there is no inverse.
 */
export function eliminate(rows: bigint[][], size: number): bigint {
    let divisor = 1n;
    let sign = 1n;
    for (let k = 0; k < size; k++) {
        const at = rows.findIndex((row, r) => r >= k && row[k] !== 0n);
        if (at < 0) return 0n;
        if (at !== k) {
            const held = elementAt(rows, k);
            rows[k] = elementAt(rows, at);
            rows[at] = held;
            sign = -sign;
        }
        const pivotRow = elementAt(rows, k);
        const pivot = elementAt(pivotRow, k);
        for (let r = 0; r < size; r++) {
            if (r === k) continue;
            const row = elementAt(rows, r);
            const factor = elementAt(row, k);
            for (let c = 0; c < row.length; c++) row[c] = (pivot * elementAt(row, c) - factor * elementAt(pivotRow, c)) / divisor;
        }
        divisor = pivot;
    }
    if (sign < 0n) {
        for (const row of rows) for (let c = 0; c < row.length; c++) row[c] = -elementAt(row, c);
        return -divisor;
    }
    return divisor;
}

/** The double nearest `p` / `q` × 2^`e`: a quotient of 64 bits or more, its last bit set where anything is left over. */
function quotientToDouble(p: bigint, q: bigint, e: number): number {
    if (p === 0n) return 0;
    const [n, d] = [p < 0n ? -p : p, q < 0n ? -q : q];
    const shift = Math.max(0, 66 + bitLength(d) - bitLength(n));
    const shifted = n << BigInt(shift);
    const whole = shifted / d;
    const rounded = roundToDouble(whole * 2n + (shifted % d === 0n ? 0n : 1n), e - shift - 1);
    return (p < 0n) === (q < 0n) ? rounded : -rounded;
}

/** MDETERM: the determinant, exact and rounded once; an array that is not square is `#VALUE!`. */
export function mDeterm(call: FunctionCall): Operand {
    const matrix = wholeMatrix(call);
    if (matrix instanceof Operand) return matrix;
    return numberResult(roundToDouble(eliminate(matrix.rows, matrix.size), -matrix.scale * matrix.size));
}

/** MINVERSE: the inverse, exact and each number rounded once; an array that is not square is `#VALUE!`, and one with no inverse `#NUM!`. */
export function mInverse(call: FunctionCall): Operand {
    const matrix = wholeMatrix(call);
    if (matrix instanceof Operand) return matrix;
    const { size, scale } = matrix;
    const rows = matrix.rows.map((row, r) => [...row, ...row.map((_, c) => (r === c ? 1n : 0n))]);
    const determinant = eliminate(rows, size);
    if (determinant === 0n) return Operand.ofError('#NUM!');
    const result = new ValueArray(size, size);
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const number = quotientToDouble(elementAt(elementAt(rows, r), size + c), determinant, scale);
            if (!Number.isFinite(number)) return Operand.ofError('#NUM!');
            result.set(r, c, Value.fromNumber(number));
        }
    }
    return Operand.ofArray(result);
}

/** MUNIT: the unit matrix of a size, truncated; 0 or below is `#VALUE!`, and one larger than the engine can hold `#NUM!`. */
export function mUnit(call: FunctionCall): Operand {
    const given = numberArgument(call, 0);
    if (given instanceof Operand) return given;
    const size = Math.trunc(given);
    if (size <= 0) return Operand.ofError('#VALUE!');
    if (size * size > ValueArray.mostCells) return Operand.ofError('#NUM!');
    const result = new ValueArray(size, size);
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) result.set(r, c, Value.fromNumber(r === c ? 1 : 0));
    }
    return Operand.ofArray(result);
}
