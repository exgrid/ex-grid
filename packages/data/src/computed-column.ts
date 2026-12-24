// Computed Columns (ADR-0802), as ExGrid.Data's ComputedColumn computes them: a column a Board Input computes from its
// own by a formula over the row, once, over a whole Snapshot, when the input is bound. Decimals and integers are
// computed as C#'s decimal, never as doubles; a row with no answer is a Blank, counted by why; and a ratio's total is
// the division of its sums. The answers are C#'s to the last digit: tests/cases/data/computed-column.json holds both.

import {
    addInto, decimalToNumber, divideInto, multiplyInto, ratioInto, stripZeros, subtractInto, type DecimalRegister,
} from './aggregates/decimal-arithmetic';
import { addDoubleToSum, finishSum, noSum, type AggregateSum } from './aggregates/aggregation';
import { BoardRefusedError } from './board-refused-error';
import { readFormula, stepsOf, type FormulaColumn, type FormulaNode, type FormulaReading, type FormulaStep } from './computed-formula';
import type { SnapshotDecimal } from './decimal';
import { elementAt } from './must';
import {
    decimalColumnOf, doubleColumnOf, heldNumbersOf, lineageOf, snapshotWith, type HeldNumbers, type Snapshot, type SnapshotColumn, type SnapshotKind,
} from './snapshot';
import { grouped } from './snapshot-error';

/** A Computed Column (ADR-0802): a column a Board Input computes from its own, by a formula over the row. */
export interface ComputedColumn {
    /** The column's name, one of the input's from here on. */
    readonly name: string;
    /** Its formula as it was written, beginning with `=`. */
    readonly formula: string;
    /** The kind its formula gives it: a decimal, or a double where a double is among the columns it reads. */
    readonly kind: 'decimal' | 'double';
    /** Whether its formula divides by a column, itself or through one it reads: a ratio, whose rows are never summed. */
    readonly isRatio: boolean;
    /** The columns it divides by, in order; empty for one that is no ratio. */
    readonly dividesBy: readonly string[];
    /** Why its ratio of sums has no one meaning, said of the column (`adds a column to a ratio`), or `undefined` where
     * {@link ComputedColumn.ratioOfSums} answers. */
    readonly noRatioOfSums: string | undefined;
    /**
     * A ratio's total over `rows` of `snapshot`, which holds the input's Computed Columns: what is above the division,
     * summed, by what is below it, summed over the same rows. A row in which either side is Blank is in neither sum; one
     * whose divisor is 0 is in both. `null`, a Blank, where the divisor sums to 0 or no finite number, or no decimal,
     * holds the answer. Refused with an `Error` for a column that {@link ComputedColumn.noRatioOfSums} says has none.
     */
    ratioOfSums(snapshot: Snapshot, rows: readonly number[]): SnapshotDecimal | number | null;
}

/** How many rows of a Computed Column are Blank, and why (ADR-0802). Each is counted once, by the first reason met. */
export interface ComputedBlanks {
    /** The column's name. */
    readonly column: string;
    /** The rows that are Blank, whatever the reason. */
    readonly count: number;
    /** Those in which a column it reads holds no value. */
    readonly missingValue: number;
    /** Those in which it divides by 0. */
    readonly zeroDivisor: number;
    /** Those whose answer in doubles is no finite number. */
    readonly notFinite: number;
}

/** A Snapshot with an input's Computed Columns, and what its rows with no answer lack. */
export interface ComputedSnapshot {
    /** The rows, version and Record Key of the Snapshot it was computed over, with its columns, shared, and the
     * Computed Columns after them. */
    readonly snapshot: Snapshot;
    /** One for each Computed Column, in order. */
    readonly blanks: readonly ComputedBlanks[];
}

/** What a declaration writes of a Computed Column. */
export interface ComputedColumnInput {
    /** The column's name. */
    readonly name: string;
    /** Its formula, beginning with `=`. */
    readonly formula: string;
}

// What computing a row comes to: an answer, or why there is none. A reason's number is also its byte in a column's
// reasons, where 0 is a row with an answer.
const answered = 0;
const missingValue = 1;
const zeroDivisor = 2;
const notFinite = 3;
const tooWide = 4;
type Outcome = typeof answered | typeof missingValue | typeof zeroDivisor | typeof notFinite | typeof tooWide;

/** A column as a formula reads it: its numbers, and a byte for each row that is not 0 where it is Blank, saying why. */
interface Operand {
    readonly numbers: HeldNumbers;
    readonly reasons: Uint8Array | undefined;
}

type Instruction = (row: number) => Outcome;

/** The formulas of an input's Computed Columns, read in order: each reads the input's `columns` and those before it.
 * `refused` makes the error of a refusal, `at` the column's place in the list and `member` what of it was refused. */
export function readComputedColumns(input: string, columns: readonly { readonly name: string; readonly kind: SnapshotKind }[],
    list: readonly ComputedColumnInput[], refused: (at: number, member: 'name' | 'formula', message: string) => Error): readonly HeldComputedColumn[] {
    const readable = new Map<string, FormulaColumn>(columns.map(({ name, kind }) => [name, { name, kind, formula: undefined }]));
    const names = new Set<string>();
    list.forEach(({ name }, i) => {
        if (name === '') throw refused(i, 'name', `A computed column of input '${input}' has no name.`);
        if (readable.has(name)) throw refused(i, 'name', `Input '${input}' computes column '${name}', which it also declares.`);
        if (names.has(name)) throw refused(i, 'name', `Input '${input}' computes column '${name}' twice.`);
        names.add(name);
    });
    return Object.freeze(list.map(({ name, formula }, i) => {
        const says = (what: string): Error => refused(i, 'formula', `Column '${name}' ${what}.`);
        const reading = readFormula(formula, reads => {
            const column = readable.get(reads);
            if (column === undefined) {
                if (reads === name) throw says('reads itself');
                if (names.has(reads)) throw says(`reads column '${reads}', which is computed after it; write '${reads}' first`);
                throw says(`reads column '${reads}', which input '${input}' does not declare`);
            }
            if (column.kind !== 'decimal' && column.kind !== 'double' && column.kind !== 'integer') {
                throw says(`reads column '${reads}', which is ${column.kind === 'text' ? 'text' : `a ${column.kind}`}; a formula computes over numbers`);
            }
            return column;
        }, says);
        const computed = new HeldComputedColumn(input, name, formula, reading);
        readable.set(name, { name, kind: computed.kind, formula: reading });
        return computed;
    }));
}

/** `snapshot` with `columns` computed over all its rows. The caller has checked that it holds every column they read, of
 * its kind, and none of theirs. */
export function computeColumns(snapshot: Snapshot, columns: readonly HeldComputedColumn[]): ComputedSnapshot {
    lineageOf(snapshot, 'What columns are computed over');
    const operands = new Map<string, Operand>();
    const added: SnapshotColumn[] = [];
    const blanks: ComputedBlanks[] = [];
    for (const column of columns) {
        const { computed, reasons, count } = column.over(snapshot, operands);
        added.push(computed);
        blanks.push(count);
        operands.set(column.name, { numbers: heldNumbersOf(computed), reasons });
    }
    return Object.freeze({ snapshot: snapshotWith(snapshot, added), blanks: Object.freeze(blanks) });
}

function operandOf(snapshot: Snapshot, column: FormulaColumn): Operand {
    const held = snapshot.column(column.name);
    if (held.kind !== column.kind) throw new TypeError(`The column '${column.name}' is ${held.kind}, and the formula reads it as ${column.kind}.`);
    const numbers = heldNumbersOf(held);
    return { numbers, reasons: numbers.blanks };
}

/** A Computed Column with its formula read. */
export class HeldComputedColumn implements ComputedColumn {
    readonly name: string;
    readonly formula: string;
    readonly kind: 'decimal' | 'double';
    readonly isRatio: boolean;
    readonly dividesBy: readonly string[];
    readonly noRatioOfSums: string | undefined;
    readonly #input: string;
    readonly #reading: FormulaReading;

    constructor(input: string, name: string, formula: string, reading: FormulaReading) {
        const { ratio } = reading;
        this.#input = input;
        this.#reading = reading;
        this.name = name;
        this.formula = formula;
        this.kind = reading.inDoubles ? 'double' : 'decimal';
        this.isRatio = ratio !== undefined;
        this.dividesBy = reading.dividesBy;
        this.noRatioOfSums = ratio === undefined ? 'divides by no column' : ratio.whole ? undefined : ratio.does;
        Object.freeze(this);
    }

    /** The column over every row of `snapshot`, reading `operands` where they hold what it reads. */
    over(snapshot: Snapshot, operands: ReadonlyMap<string, Operand>): {
        readonly computed: SnapshotColumn; readonly reasons: Uint8Array | undefined; readonly count: ComputedBlanks;
    } {
        const { rowCount } = snapshot;
        const read = (column: FormulaColumn): Operand => operands.get(column.name) ?? operandOf(snapshot, column);
        const counts = [0, 0, 0, 0];
        let reasons: Uint8Array | undefined;
        // Computes a row, noting why it has no answer.
        const computes = (part: Part) => (row: number): boolean => {
            const outcome = part.at(row);
            if (outcome === answered) return true;
            if (outcome === tooWide) throw this.#tooWide(row);
            reasons ??= new Uint8Array(rowCount);
            reasons[row] = outcome;
            counts[outcome] = elementAt(counts, outcome) + 1;
            return false;
        };
        let make: (blanks: Uint8Array | undefined) => SnapshotColumn;
        if (this.kind === 'double') {
            const part = new DoublePart(this.#reading.root, read);
            const computed = computes(part);
            const values = new Float64Array(rowCount);
            for (let row = 0; row < rowCount; row++) if (computed(row)) values[row] = part.value.number;
            make = blanks => doubleColumnOf(this.name, values, blanks);
        } else {
            const part = new ExactPart(this.#reading.root, read);
            const computed = computes(part);
            const mantissas: bigint[] = [];
            const scales = new Uint8Array(rowCount);
            for (let row = 0; row < rowCount; row++) {
                if (computed(row)) {
                    stripZeros(part.value);
                    mantissas.push(part.value.mantissa);
                    scales[row] = part.value.scale;
                } else {
                    mantissas.push(0n);
                }
            }
            make = blanks => decimalColumnOf(this.name, mantissas, scales, blanks);
        }
        const [, missing, zero, infinite] = counts;
        if (missing === undefined || zero === undefined || infinite === undefined) throw new Error('Internal: a reason without its count.');
        return {
            computed: make(reasons?.map(reason => (reason === answered ? 0 : 1))),
            reasons,
            count: Object.freeze({
                column: this.name, count: missing + zero + infinite, missingValue: missing, zeroDivisor: zero, notFinite: infinite,
            }),
        };
    }

    ratioOfSums(snapshot: Snapshot, rows: readonly number[]): SnapshotDecimal | number | null {
        const { ratio } = this.#reading;
        if (ratio?.whole !== true) throw new Error(`Column '${this.name}' ${String(this.noRatioOfSums)}, so it has no ratio of sums.`);
        lineageOf(snapshot, 'What a ratio is summed over');
        const read = (column: FormulaColumn): Operand => operandOf(snapshot, column);
        for (const row of rows) {
            if (!Number.isInteger(row) || row < 0 || row >= snapshot.rowCount) {
                throw new RangeError(`Row ${row} lies outside the Snapshot's ${snapshot.rowCount} rows.`);
            }
        }
        const summed = (above: Part, below: Part, add: () => void): void => {
            for (const row of rows) {
                // A Blank on either side leaves the row out before the other is computed, as it leaves the row's own answer Blank.
                if (above.blankAt(row) !== answered || below.blankAt(row) !== answered) continue;
                const outcomes = [above.at(row), below.at(row)];
                if (outcomes.includes(tooWide)) throw this.#tooWide(row);
                if (outcomes.every(outcome => outcome === answered)) add();
            }
        };
        if (this.kind === 'double') {
            const above = new DoublePart(ratio.above, read);
            const below = new DoublePart(ratio.below, read);
            const sums: readonly [AggregateSum, AggregateSum] = [noSum(), noSum()];
            let first = true;
            summed(above, below, () => {
                addDoubleToSum(sums[0], above.value.number, first);
                addDoubleToSum(sums[1], below.value.number, first);
                first = false;
            });
            sums.forEach(finishSum);
            const [over, under] = [sums[0].double, sums[1].double];
            if (!Number.isFinite(over) || !Number.isFinite(under) || under === 0) return null;
            const quotient = { number: over / under };
            if (!Number.isFinite(quotient.number)) return null;
            const outside = new DoublePart(ratio.outside, read, quotient);
            return outside.at(0) === answered ? outside.value.number : null;
        }
        const above = new ExactPart(ratio.above, read);
        const below = new ExactPart(ratio.below, read);
        const over = { mantissa: 0n, scale: 0 };
        const under = { mantissa: 0n, scale: 0 };
        summed(above, below, () => {
            addWhole(over, above.value);
            addWhole(under, below.value);
        });
        if (under.mantissa === 0n) return null;
        const quotient = { mantissa: 0n, scale: 0 };
        if (!ratioInto(quotient, over.mantissa * 10n ** BigInt(under.scale), under.mantissa * 10n ** BigInt(over.scale))) return null;
        const outside = new ExactPart(ratio.outside, read, quotient);
        if (outside.at(0) !== answered) return null;
        stripZeros(outside.value);
        return Object.freeze({ ...outside.value });
    }

    // A sum, a product or a quotient wider than a decimal is a formula that is wrong, said by its row, counted from 1.
    #tooWide(row: number): BoardRefusedError {
        return new BoardRefusedError(this.#input, `Input '${this.#input}', row ${grouped(row + 1)}: column '${this.name}' comes to more than a decimal holds.`);
    }
}

// Adds to a sum of any width, so that no digit of it depends on the order its rows came in.
function addWhole(sum: DecimalRegister, value: SnapshotDecimal): void {
    if (value.scale > sum.scale) {
        sum.mantissa *= 10n ** BigInt(value.scale - sum.scale);
        sum.scale = value.scale;
    }
    sum.mantissa += value.scale === sum.scale ? value.mantissa : value.mantissa * 10n ** BigInt(sum.scale - value.scale);
}

/** A formula, or one side of its division, ready to compute a row: a row in which a column it reads is Blank has no
 * answer whatever the rest comes to, and otherwise its steps are taken in order until one has none. */
abstract class Part {
    readonly #blankIn: readonly Uint8Array[];
    readonly #instructions: readonly Instruction[];

    constructor(reasons: readonly Uint8Array[], instructions: readonly Instruction[]) {
        this.#blankIn = reasons;
        this.#instructions = instructions;
    }

    /** Why a column the part reads is Blank at `row`, the first of them as the formula has them, or that none is. */
    blankAt(row: number): Outcome {
        for (const reasons of this.#blankIn) {
            const reason = reasons[row];
            if (reason === missingValue || reason === zeroDivisor || reason === notFinite) return reason;
        }
        return answered;
    }

    /** Computes `row` into the part's value, and says whether it has one. */
    at(row: number): Outcome {
        const blank = this.blankAt(row);
        if (blank !== answered) return blank;
        for (const instruction of this.#instructions) {
            const outcome = instruction(row);
            if (outcome !== answered) return outcome;
        }
        return answered;
    }
}

/** The Blanks of each column `root` reads that has any, in the order it reads them. */
function blankIn(root: FormulaNode, read: (column: FormulaColumn) => Operand): readonly Uint8Array[] {
    const found = new Set<Uint8Array>();
    for (const step of stepsOf(root)) {
        if (step.op !== 'column') continue;
        const { reasons } = read(step.column);
        if (reasons !== undefined) found.add(reasons);
    }
    return [...found];
}

/** The steps of `root` as instructions over registers, each step's register known before a row is computed. */
function instructionsOf<R extends object>(root: FormulaNode, register: () => R, load: (step: FormulaStep, into: R) => Instruction,
    negate: (of: R) => Instruction, operate: (op: 'add' | 'subtract' | 'multiply' | 'divide', left: R, right: R) => Instruction,
): { readonly value: R; readonly instructions: readonly Instruction[] } {
    const registers: R[] = [];
    const instructions: Instruction[] = [];
    let held = 0;
    for (const step of stepsOf(root)) {
        switch (step.op) {
            case 'number':
            case 'column':
            case 'ratio':
                if (held === registers.length) registers.push(register());
                instructions.push(load(step, elementAt(registers, held)));
                held++;
                break;
            case 'negate':
                instructions.push(negate(elementAt(registers, held - 1)));
                break;
            case 'add':
            case 'subtract':
            case 'multiply':
            case 'divide':
                held--;
                instructions.push(operate(step.op, elementAt(registers, held - 1), elementAt(registers, held)));
                break;
            default:
                throw new Error(`Internal: '${String(step satisfies never)}' is no step of a formula.`);
        }
    }
    return { value: elementAt(registers, 0), instructions };
}

/** A formula over decimals and integers, computed as C#'s decimal. */
class ExactPart extends Part {
    readonly value: DecimalRegister;

    constructor(root: FormulaNode, read: (column: FormulaColumn) => Operand, ratio?: SnapshotDecimal) {
        const { value, instructions } = instructionsOf<DecimalRegister>(
            root,
            () => ({ mantissa: 0n, scale: 0 }),
            (step, into) => {
                if (step.op === 'column') return exactlyRead(read(step.column).numbers, into);
                const held = step.op === 'number' ? step.value : ratio;
                if (held === undefined) throw new Error('Internal: a ratio is read where none is given.');
                return () => {
                    into.mantissa = held.mantissa;
                    into.scale = held.scale;
                    return answered;
                };
            },
            of => () => {
                of.mantissa = -of.mantissa;
                return answered;
            },
            (op, left, right) => {
                switch (op) {
                    case 'add': return () => (addInto(left, left, right) ? answered : tooWide);
                    case 'subtract': return () => (subtractInto(left, left, right) ? answered : tooWide);
                    case 'multiply': return () => (multiplyInto(left, left, right) ? answered : tooWide);
                    case 'divide': return () => {
                        if (right.mantissa === 0n) return zeroDivisor;
                        return divideInto(left, left, right) ? answered : tooWide;
                    };
                    default: throw new Error(`Internal: '${String(op satisfies never)}' is no operation.`);
                }
            },
        );
        super(blankIn(root, read), instructions);
        this.value = value;
    }
}

function exactlyRead(numbers: HeldNumbers, into: DecimalRegister): Instruction {
    switch (numbers.kind) {
        case 'decimal': {
            const { mantissas, scales } = numbers;
            return row => {
                into.mantissa = elementAt(mantissas, row);
                into.scale = elementAt(scales, row);
                return answered;
            };
        }
        case 'integer': {
            const { values } = numbers;
            return row => {
                into.mantissa = elementAt(values, row);
                into.scale = 0;
                return answered;
            };
        }
        case 'double': throw new Error('Internal: a formula over a double computes in doubles.');
        default: throw new Error(`Internal: ${String(numbers satisfies never)} holds no numbers.`);
    }
}

/** A double being worked out. */
interface DoubleRegister {
    number: number;
}

/** A formula a double is among: every number it reads as the double C# converts it to, and every step in doubles. A
 * number or an answer that is not finite, on the way too, leaves the row with none: 1 over an infinity is 0 in doubles,
 * and no figure. */
class DoublePart extends Part {
    readonly value: DoubleRegister;

    constructor(root: FormulaNode, read: (column: FormulaColumn) => Operand, ratio?: DoubleRegister) {
        const { value, instructions } = instructionsOf<DoubleRegister>(
            root,
            () => ({ number: 0 }),
            (step, into) => {
                if (step.op === 'column') return doublyRead(read(step.column).numbers, into);
                const held = step.op === 'number' ? Number(step.text) : ratio?.number;
                if (held === undefined) throw new Error('Internal: a ratio is read where none is given.');
                return () => {
                    into.number = held;
                    return answered;
                };
            },
            of => () => {
                of.number = -of.number;
                return answered;
            },
            (op, left, right) => {
                const finite = (): Outcome => (Number.isFinite(left.number) ? answered : notFinite);
                switch (op) {
                    case 'add': return () => {
                        left.number += right.number;
                        return finite();
                    };
                    case 'subtract': return () => {
                        left.number -= right.number;
                        return finite();
                    };
                    case 'multiply': return () => {
                        left.number *= right.number;
                        return finite();
                    };
                    case 'divide': return () => {
                        if (right.number === 0) return zeroDivisor;
                        left.number /= right.number;
                        return finite();
                    };
                    default: throw new Error(`Internal: '${String(op satisfies never)}' is no operation.`);
                }
            },
        );
        super(blankIn(root, read), instructions);
        this.value = value;
    }
}

function doublyRead(numbers: HeldNumbers, into: DoubleRegister): Instruction {
    switch (numbers.kind) {
        case 'decimal': {
            const { mantissas, scales } = numbers;
            const exact = { mantissa: 0n, scale: 0 };
            return row => {
                exact.mantissa = elementAt(mantissas, row);
                exact.scale = elementAt(scales, row);
                into.number = decimalToNumber(exact);
                return answered;
            };
        }
        case 'integer': {
            const { values } = numbers;
            return row => {
                into.number = Number(elementAt(values, row));
                return answered;
            };
        }
        case 'double': {
            const { values } = numbers;
            return row => {
                into.number = elementAt(values, row);
                return Number.isFinite(into.number) ? answered : notFinite;
            };
        }
        default: throw new Error(`Internal: ${String(numbers satisfies never)} holds no numbers.`);
    }
}
