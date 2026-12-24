// A Computed Column's formula over one row (ADR-0894), as ExGrid.Data's RowFormula computes it: ADR-0802's formula, read by the same
// reader, for a grid whose rows are the Consumer's own objects and not a Snapshot's. It computes in decimals only, which is
// how a grid compares its numbers (ADR-0023).

import { decimalAdd, decimalMultiply, decimalQuotient, decimalCanonical } from './aggregates/decimal-arithmetic';
import { readFormula, referenceTo, stepsOf, type FormulaRefusal, type FormulaStep } from './computed-formula';
import type { SnapshotDecimal } from './decimal';

/** Why a formula over a row is refused: what {@link FormulaRefusal} says of its text, or a column it cannot read. */
export type RowFormulaRefusal = FormulaRefusal
    | { readonly reason: 'unknown-column' | 'not-a-number'; readonly name: string };

/** What reading a formula answers: the formula, or why it cannot be read, in a sentence that begins with `it` and as a reason. */
export type RowFormulaReading =
    | { readonly formula: RowFormula }
    | { readonly refusal: RowFormulaRefusal; readonly says: string };

/** What a formula may read by a name: a number, something else, or nothing of that name. */
export type RowFormulaColumn = 'number' | 'other' | undefined;

class Refused extends Error {
    readonly refusal: RowFormulaRefusal;
    readonly says: string;

    constructor(refusal: RowFormulaRefusal, says: string) {
        super(says);
        this.refusal = refusal;
        this.says = says;
    }
}

/**
 * A formula over one row (ADR-0894): `+ - * /`, a sign, parentheses, plain numbers, and `[@name]` for the row's value in the column
 * `name`, in Excel's order of precedence, computed in decimals.
 */
export class RowFormula {
    /** The formula as it was written, beginning with `=`. */
    readonly text: string;
    /** The columns it reads, each once, in the order it first names them. */
    readonly reads: readonly string[];
    readonly #steps: readonly FormulaStep[];

    private constructor(text: string, steps: readonly FormulaStep[]) {
        this.text = text;
        this.#steps = steps;
        this.reads = Object.freeze([...new Set(steps.flatMap(step => step.op === 'column' ? [step.column.name] : []))]);
        Object.freeze(this);
    }

    /** Reads `text`, asking `columnOf` what each name in it is. */
    static read(text: string, columnOf: (name: string) => RowFormulaColumn): RowFormulaReading {
        const given: unknown = text;
        if (typeof given !== 'string') throw new TypeError('A formula is text.');
        try {
            const { root } = readFormula(text, name => {
                const column = columnOf(name);
                if (column === undefined) throw new Refused({ reason: 'unknown-column', name }, `it reads column '${name}', which is not there`);
                if (column !== 'number') throw new Refused({ reason: 'not-a-number', name }, `it reads column '${name}', which holds no numbers`);
                return { name, kind: 'decimal', formula: undefined };
            }, (says, why) => new Refused(why, `it ${says}`));
            return Object.freeze({ formula: new RowFormula(text, stepsOf(root)) });
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the refusal is the answer, and anything else is rethrown
            if (!(error instanceof Refused)) throw error;
            return Object.freeze({ refusal: error.refusal, says: error.says });
        }
    }

    /** What the formula comes to over a row whose value in a column is what `valueOf` answers, `null` a Blank: a decimal without trailing
     * zeros; or `null`, where a column it reads is Blank, it divides by 0, or no decimal holds an answer on the way. */
    over(valueOf: (name: string) => SnapshotDecimal | null): SnapshotDecimal | null {
        const values = new Map<string, SnapshotDecimal>();
        for (const name of this.reads) {
            const value = valueOf(name);
            if (value === null) return null;
            values.set(name, value);
        }
        const stack: SnapshotDecimal[] = [];
        const taken = (): SnapshotDecimal => {
            const value = stack.pop();
            if (value === undefined) throw new Error('Internal: a step of a formula finds nothing to work on.');
            return value;
        };
        for (const step of this.#steps) {
            let answer: SnapshotDecimal | undefined;
            switch (step.op) {
                case 'number':
                    answer = step.value;
                    break;
                case 'column':
                    answer = values.get(step.column.name);
                    break;
                case 'negate':
                    answer = negated(taken());
                    break;
                case 'add':
                case 'subtract':
                case 'multiply':
                case 'divide': {
                    const right = taken();
                    const left = taken();
                    if (step.op === 'divide' && right.mantissa === 0n) return null;
                    answer = step.op === 'add' ? decimalAdd(left, right) : step.op === 'subtract' ? decimalAdd(left, negated(right))
                        : step.op === 'multiply' ? decimalMultiply(left, right) : decimalQuotient(left, right);
                    break;
                }
                case 'ratio': throw new Error('Internal: a formula over a row has no ratio of sums.');
                default: throw new Error(`Internal: '${String(step satisfies never)}' is no step of a formula.`);
            }
            if (answer === undefined) return null;
            stack.push(answer);
        }
        return decimalCanonical(taken());
    }

    /** The formula with each column it reads written as `nameOf` answers its name: a header for a name, or a name for a header. */
    static renamed(text: string, nameOf: (name: string) => string): string {
        // A reference as the reader takes one: [@name] or [@[name]], a character it escapes written after a '.
        return text.replace(/\[@(?:\[((?:'.|[^\]'])*)\]|((?:'.|[^\]'[])*))\]/gsu, (whole, nested: string | undefined, plain: string | undefined) => {
            const written = nested === undefined ? plain : nested;
            return written === undefined || written === '' ? whole : referenceTo(nameOf(written.replace(/'(.)/gsu, '$1')));
        });
    }
}

function negated({ mantissa, scale }: SnapshotDecimal): SnapshotDecimal {
    return { mantissa: -mantissa, scale };
}
