// LINEST, LOGEST, TREND and GROWTH (C#'s Functions.Regression.cs; ADR-0840). The least squares are solved exactly in
// whole numbers, from the doubles the cells hold, and each answer is rounded once: columns that lie on one another are
// known for what they are, where a computation in doubles leaves coefficients of its own rounding.
import { elementAt } from '../../must';
import { Value } from '../../value';
import { BigReal, exp } from '../big-real';
import { decompose } from '../correctly-rounded';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import * as portable from '../portable-math';
import { ValueArray } from '../value-array';
import { eliminate, matrixArgument, type Matrix } from './matrices';
import { flagOr } from './whole-numbers';

/** The bits an answer is carried to before it is rounded to a double's 53. */
const precision = 160;

/** The most work one fit does, observations × (variables + 1)²: past it a Formula would hold the Sheet, and it is refused. */
const mostWork = 2_000_000;

/** Numbers as whole ones, each times 2^`scale`. */
function wholes(numbers: readonly number[]): { readonly whole: readonly bigint[]; readonly scale: number } {
    const parts = numbers.map(x => {
        const { significand, exponent } = decompose(x);
        if (significand === 0n) return { m: 0n, e: 0 };
        let [m, e] = [significand, exponent];
        while (m % 2n === 0n) [m, e] = [m / 2n, e + 1];
        return { m: x < 0 ? -m : m, e };
    });
    const scale = parts.reduce((most, p) => Math.max(most, -p.e), 0);
    return { whole: parts.map(p => p.m << BigInt(p.e + scale)), scale };
}

/** The observations of a regression: `y`, and each variable's column of `x`. */
interface Observations {
    readonly y: readonly number[];
    readonly x: readonly (readonly number[])[];
    /** Whether one observation is a column of the arrays, and the variables are their rows. */
    readonly across: boolean;
    /** Whether there is one variable, whose new Values may lie in any shape. */
    readonly single: boolean;
}

/** The variables of an array: one, read row by row, or a column each, or a row each. */
function variablesOf(matrix: Matrix, single: boolean, across: boolean): readonly (readonly number[])[] {
    if (single) return [matrix.numbers];
    const { rows, columns, numbers } = matrix;
    return across
        ? Array.from({ length: rows }, (_, v) => numbers.slice(v * columns, (v + 1) * columns))
        : Array.from({ length: columns }, (_, v) => Array.from({ length: rows }, (_unused, r) => elementAt(numbers, r * columns + v)));
}

/** `known_y's` and `known_x's`: with x left out, 1, 2, 3, …; an x that does not go with y is `#REF!`. */
function observations(call: FunctionCall, logarithms: boolean): Observations | Operand {
    const known = matrixArgument(call, 0);
    if (known instanceof Operand) return known;
    let y = known.numbers;
    if (logarithms) {
        if (y.some(v => v <= 0)) return Operand.ofError('#NUM!');
        y = y.map(portable.log);
    }
    if (!call.has(1)) return { y, x: [y.map((_, i) => i + 1)], across: false, single: true };
    const x = matrixArgument(call, 1);
    if (x instanceof Operand) return x;
    const single = x.rows === known.rows && x.columns === known.columns;
    const across = known.rows === 1;
    if (!single && !(known.columns === 1 && x.rows === known.rows) && !(across && x.columns === known.columns)) return Operand.ofError('#REF!');
    return { y, x: variablesOf(x, single, across), across, single };
}

/** A regression solved: every answer a quotient of whole numbers. */
interface Fit {
    /** The coefficient of each variable, and then the constant where there is one. */
    readonly coefficients: readonly BigReal[];
    /** The diagonal of the inverse of X'X, in the same order. */
    readonly spread: readonly BigReal[];
    readonly residual: BigReal;
    readonly total: BigReal;
    readonly degrees: number;
}

function quotient(n: bigint, d: bigint, e: number): BigReal {
    return new BigReal(n, e).dividedBy(new BigReal(d, 0), precision);
}

function dot(a: readonly bigint[], b: readonly bigint[]): bigint {
    return a.reduce((sum, v, i) => sum + v * elementAt(b, i), 0n);
}

/** Least squares by the normal equations, solved exactly. `undefined` where the columns determine no one answer, there are not enough observations, or the work is too much. */
function fit(observed: Observations, constant: boolean): Fit | undefined {
    const count = observed.y.length;
    const size = observed.x.length + (constant ? 1 : 0);
    if (count < size || count * size * size > mostWork) return undefined;
    const columns = observed.x.map(wholes);
    if (constant) columns.push({ whole: observed.y.map(() => 1n), scale: 0 });
    const y = wholes(observed.y);
    const products = columns.map(c => dot(c.whole, y.whole));
    const rows = columns.map((a, r) => [...columns.map(b => dot(a.whole, b.whole)), elementAt(products, r), ...columns.map((_, c) => (r === c ? 1n : 0n))]);
    const determinant = eliminate(rows, size);
    if (determinant === 0n) return undefined;
    const squares = dot(y.whole, y.whole);
    const sum = y.whole.reduce((a, b) => a + b, 0n);
    const explained = products.reduce((a, b, r) => a + b * elementAt(elementAt(rows, r), size), 0n);
    return {
        coefficients: columns.map((c, r) => quotient(elementAt(elementAt(rows, r), size), determinant, c.scale - y.scale)),
        spread: columns.map((c, r) => quotient(elementAt(elementAt(rows, r), size + 1 + r), determinant, 2 * c.scale)),
        residual: quotient(determinant * squares - explained, determinant, -2 * y.scale),
        total: constant ? quotient(BigInt(count) * squares - sum * sum, BigInt(count), -2 * y.scale) : new BigReal(squares, -2 * y.scale),
        degrees: count - size,
    };
}

/** e to a BigReal's power as a double; past what a double holds, infinite or 0. */
function exponential(x: BigReal): number {
    if (x.top > 11) return x.sign > 0 ? Infinity : 0;
    return exp(x, precision).toDouble();
}

/**
 * LINEST and LOGEST: the coefficients, the last variable's first and the constant last, and with `stats` four rows more:
 * their standard errors; r² and the standard error of y; F and the degrees of freedom; the sums of squares. Refused:
 * variables of which one follows from the others, no more observations than coefficients where the statistics are asked,
 * and the statistics of a fit with nothing left over.
 */
function estimate(call: FunctionCall, logarithms: boolean): Operand {
    const observed = observations(call, logarithms);
    if (observed instanceof Operand) return observed;
    const constant = flagOr(call, 2, true);
    if (constant instanceof Operand) return constant;
    const stats = flagOr(call, 3, false);
    if (stats instanceof Operand) return stats;
    const solved = fit(observed, constant);
    if (solved === undefined) return call.evaluator.refuse();
    const variables = observed.x.length;
    const answers: (number | undefined)[][] = [];
    const inOrder = (numbers: readonly number[], none: number | undefined): (number | undefined)[] =>
        [...numbers.slice(0, variables).toReversed(), constant ? elementAt(numbers, variables) : none];
    const shown = logarithms ? exponential : (x: BigReal): number => x.toDouble();
    answers.push(inOrder(solved.coefficients.map(shown), logarithms ? 1 : 0));
    if (stats) {
        if (solved.degrees === 0 || solved.residual.sign <= 0) return call.evaluator.refuse();
        const variance = solved.residual.dividedBy(BigReal.whole(solved.degrees), precision);
        const regression = solved.total.minus(solved.residual).kept(precision);
        answers.push(inOrder(solved.spread.map(s => s.times(variance, precision).sqrt(precision).toDouble()), undefined));
        answers.push([regression.dividedBy(solved.total, precision).toDouble(), variance.sqrt(precision).toDouble()]);
        answers.push([regression.dividedBy(variance.times(BigReal.whole(variables), precision), precision).toDouble(), solved.degrees]);
        answers.push([regression.toDouble(), solved.residual.toDouble()]);
    }
    return numbersResult(answers.map(row => [...row, ...Array.from<undefined>({ length: variables + 1 - row.length })]));
}

/** An array of numbers, `#N/A` where there is none. */
function numbersResult(rows: readonly (readonly (number | undefined)[])[]): Operand {
    const result = new ValueArray(rows.length, elementAt(rows, 0).length);
    for (const [r, row] of rows.entries()) {
        for (const [c, number] of row.entries()) {
            if (number !== undefined && !Number.isFinite(number)) return Operand.ofError('#NUM!');
            result.set(r, c, number === undefined ? Value.fromError('#N/A') : Value.fromNumber(number));
        }
    }
    return Operand.ofArray(result);
}

export function linest(call: FunctionCall): Operand {
    return estimate(call, false);
}

export function logest(call: FunctionCall): Operand {
    return estimate(call, true);
}

/** TREND and GROWTH: y at each of `new_x's`, on the line or the curve LINEST or LOGEST finds; a new x that does not go with the known ones is `#REF!`. */
function predict(call: FunctionCall, logarithms: boolean): Operand {
    const observed = observations(call, logarithms);
    if (observed instanceof Operand) return observed;
    const constant = flagOr(call, 3, true);
    if (constant instanceof Operand) return constant;
    const at = call.has(2) ? 2 : call.has(1) ? 1 : 0;
    const wanted = matrixArgument(call, at);
    if (wanted instanceof Operand) return wanted;
    const variables = observed.x.length;
    if (!observed.single && variables !== (observed.across ? wanted.rows : wanted.columns)) return Operand.ofError('#REF!');
    const solved = fit(observed, constant);
    if (solved === undefined) return call.evaluator.refuse();
    const x = at === 0 ? observed.x : variablesOf(wanted, observed.single, observed.across);
    const [rows, columns] = observed.single ? [wanted.rows, wanted.columns] : observed.across ? [1, wanted.columns] : [wanted.rows, 1];
    const y = elementAt(x, 0).map((_, i) => {
        let sum = constant ? elementAt(solved.coefficients, variables) : BigReal.zero;
        for (let v = 0; v < variables; v++) sum = sum.plus(elementAt(solved.coefficients, v).times(BigReal.of(elementAt(elementAt(x, v), i)), precision)).kept(2 * precision);
        return logarithms ? exponential(sum) : sum.toDouble();
    });
    return numbersResult(Array.from({ length: rows }, (_, r) => y.slice(r * columns, (r + 1) * columns)));
}

export function trend(call: FunctionCall): Operand {
    return predict(call, false);
}

export function growth(call: FunctionCall): Operand {
    return predict(call, true);
}
