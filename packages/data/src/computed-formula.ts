// The formula of a Computed Column (ADR-0802), read as ExGrid.Data's ComputedFormula reads it: Excel's, over one row.
// `[@pnl]` is this row's `pnl`; `+ - * /`, a sign, parentheses and plain numbers, in Excel's order of precedence, and
// nothing else. What a total of the column is follows from the formula's shape, so that is read here too. Every
// refusal is one sentence, C#'s own; tests/cases/data/computed-column.json holds both readers to it.

import { canonicalDecimal } from '../../shared/src/canonical-decimal';
import { decimalAdd, decimalMultiply, decimalQuotient } from './aggregates/decimal-arithmetic';
import { decimalLimit, maxDecimalScale, type SnapshotDecimal } from './decimal';
import { elementAt } from './must';
import type { SnapshotKind } from './snapshot';

/** A column a formula reads: one the input declares, or one computed before it, with what its own formula says. */
export interface FormulaColumn {
    readonly name: string;
    readonly kind: SnapshotKind;
    readonly formula: FormulaReading | undefined;
}

/** What a formula says of its column: its parts, whether it computes in doubles, and what its total is. */
export interface FormulaReading {
    readonly root: FormulaNode;
    /** Whether a double is among the columns it reads, which makes its answer one. */
    readonly inDoubles: boolean;
    /** Its ratio, where it divides by a column, itself or through one it reads. */
    readonly ratio: FormulaRatio | undefined;
    /** The columns it divides by, as it names them and then as the ratios it reads do; empty for an amount. */
    readonly dividesBy: readonly string[];
}

/** A formula that divides by a column: one such division with only numbers outside it, or why that is not so. */
export type FormulaRatio =
    | {
        readonly whole: true;
        /** What is above the division. */
        readonly above: FormulaNode;
        /** What is below it. */
        readonly below: FormulaNode;
        /** The formula with the division's answer in the division's place, a step whose `op` is `ratio`. */
        readonly outside: FormulaNode;
    }
    | {
        readonly whole: false;
        /** What the formula does, said of its column. */
        readonly does: string;
    };

/** Why a formula cannot be read, for words other than the sentence's (ADR-0894). `at` counts characters from 1, the `=` among them. */
export type FormulaRefusal =
    | { readonly reason: 'not-a-formula' | 'no-column' | 'zero-divisor' | 'open-parenthesis' }
    | { readonly reason: 'function'; readonly name: string }
    | { readonly reason: 'whole-column'; readonly name: string }
    | { readonly reason: 'unread'; readonly at: number };

type OperationName = 'add' | 'subtract' | 'multiply' | 'divide';

/** One step of a formula, taken after its operands'. */
export type FormulaStep =
    | { readonly op: 'number'; readonly text: string; readonly value: SnapshotDecimal }
    | { readonly op: 'column'; readonly column: FormulaColumn }
    | { readonly op: 'ratio' }
    | { readonly op: 'negate' }
    | { readonly op: OperationName };

/** A part of a formula. */
export interface FormulaNode {
    readonly step: FormulaStep;
    readonly operands: readonly FormulaNode[];
    /** Whether a column is among what it reads. */
    readonly reads: boolean;
    /** Its value where it reads none and a decimal holds it. */
    readonly constant: SnapshotDecimal | undefined;
    readonly ratio: FormulaRatio | undefined;
}

const twoDivisions: FormulaRatio = Object.freeze({ whole: false, does: 'has more than one division by a column' });
const columnAdded: FormulaRatio = Object.freeze({ whole: false, does: 'adds a column to a ratio' });
const columnMultiplied: FormulaRatio = Object.freeze({ whole: false, does: 'multiplies a ratio by a column' });

const divisionsPlace: FormulaNode = Object.freeze({
    step: Object.freeze({ op: 'ratio' }), operands: Object.freeze([]), reads: false, constant: undefined, ratio: undefined,
});

// Excel's own limit on levels of nesting, which also bounds how deep the reader calls itself.
const deepest = 64;

/**
 * Reads the formula `text` of a computed column. `column` answers a name with the column it is, or throws the refusal
 * of one that cannot be read there; `refused` makes the error of a refusal from what it says of the column, `reads no
 * column` for one that reads none.
 */
export function readFormula(text: string, column: (name: string) => FormulaColumn, refused: (says: string, why: FormulaRefusal) => Error): FormulaReading {
    const root = new FormulaReader(text, column, refused).read();
    const steps = stepsOf(root);
    return Object.freeze({
        root,
        inDoubles: steps.some(step => step.op === 'column' && step.column.kind === 'double'),
        ratio: root.ratio,
        dividesBy: Object.freeze(divisorsOf(root)),
    });
}

/** A formula's steps in the order they are taken, each after its operands. Walked without a call for each level, since
 * a sum of a thousand terms is a thousand deep. */
export function stepsOf(root: FormulaNode): readonly FormulaStep[] {
    const steps: FormulaStep[] = [];
    const left = [root];
    for (let node = left.pop(); node !== undefined; node = left.pop()) {
        steps.push(node.step);
        left.push(...node.operands);
    }
    return steps.toReversed();
}

function divisorsOf(root: FormulaNode): string[] {
    const names = new Set<string>();
    const left = [root];
    for (let node = left.pop(); node !== undefined; node = left.pop()) {
        const { step, operands } = node;
        if (step.op === 'column') step.column.formula?.dividesBy.forEach(name => names.add(name));
        else if (step.op === 'divide') {
            for (const below of stepsOf(elementAt(operands, 1))) if (below.op === 'column') names.add(below.column.name);
        }
        left.push(...operands.toReversed());
    }
    return [...names];
}

function operation(op: OperationName, left: FormulaNode, right: FormulaNode): FormulaNode {
    return Object.freeze({
        step: Object.freeze({ op }),
        operands: Object.freeze([left, right]),
        reads: left.reads || right.reads,
        constant: left.constant === undefined || right.constant === undefined ? undefined : constantOf(op, left.constant, right.constant),
        ratio: ratioOf(op, left, right),
    });
}

function constantOf(op: OperationName, left: SnapshotDecimal, right: SnapshotDecimal): SnapshotDecimal | undefined {
    switch (op) {
        case 'add': return decimalAdd(left, right);
        case 'subtract': return decimalAdd(left, negated(right));
        case 'multiply': return decimalMultiply(left, right);
        // The reader refuses a division by a number that is 0 before it makes one.
        case 'divide': return decimalQuotient(left, right);
        default: throw new Error(`Internal: '${String(op satisfies never)}' is no operation.`);
    }
}

function negated(value: SnapshotDecimal): SnapshotDecimal {
    return Object.freeze({ mantissa: -value.mantissa, scale: value.scale });
}

// What total an operation's answer has (ADR-0802): a ratio's own where it holds one division by columns, with only
// numbers outside it.
function ratioOf(op: OperationName, left: FormulaNode, right: FormulaNode): FormulaRatio | undefined {
    if (op === 'divide' && right.reads) {
        return left.ratio === undefined && right.ratio === undefined
            ? Object.freeze({ whole: true, above: left, below: right, outside: divisionsPlace })
            : twoDivisions;
    }
    if (left.ratio !== undefined && right.ratio !== undefined) return twoDivisions;
    const ratio = left.ratio ?? right.ratio;
    if (ratio === undefined || !ratio.whole) return ratio;
    if (left.ratio === undefined ? left.reads : right.reads) return op === 'multiply' ? columnMultiplied : columnAdded;
    const outside = left.ratio === undefined ? operation(op, left, ratio.outside) : operation(op, ratio.outside, right);
    return Object.freeze({ ...ratio, outside });
}

/** `[@name]`, what a formula writes for this row's value of the column `name`, its special characters escaped. */
export function referenceTo(name: string): string {
    return `[@${name.replace(/[[\]#'@]/gu, '\'$&')}]`;
}

class FormulaReader {
    readonly #text: string;
    readonly #column: (name: string) => FormulaColumn;
    readonly #refused: (says: string, why: FormulaRefusal) => Error;
    #at = 1;
    #open = 0;

    constructor(text: string, column: (name: string) => FormulaColumn, refused: (says: string, why: FormulaRefusal) => Error) {
        this.#text = text;
        this.#column = column;
        this.#refused = refused;
    }

    read(): FormulaNode {
        if (!this.#text.startsWith('=')) throw this.#refused('is written as a formula, beginning with \'=\'', { reason: 'not-a-formula' });
        const root = this.#sum();
        if (this.#next() !== '') throw this.#unread(this.#at);
        if (!root.reads) throw this.#refused('reads no column', { reason: 'no-column' });
        return root;
    }

    // The character the reader stands at, past any space; '' at the end.
    #next(): string {
        while (/^[ \t\r\n]$/u.test(this.#text.charAt(this.#at))) this.#at++;
        return this.#text.charAt(this.#at);
    }

    #sum(): FormulaNode {
        let left = this.#product();
        for (let op = this.#next(); op === '+' || op === '-'; op = this.#next()) {
            this.#at++;
            left = operation(op === '+' ? 'add' : 'subtract', left, this.#product());
        }
        return left;
    }

    #product(): FormulaNode {
        let left = this.#signed();
        for (let op = this.#next(); op === '*' || op === '/'; op = this.#next()) {
            this.#at++;
            const right = this.#signed();
            if (op === '/' && right.constant?.mantissa === 0n) throw this.#refused('divides by 0', { reason: 'zero-divisor' });
            left = operation(op === '*' ? 'multiply' : 'divide', left, right);
        }
        return left;
    }

    // A sign binds tighter than any operation, as Excel's does: -[@a]*[@b] is (-a)*b.
    #signed(): FormulaNode {
        let negative = false;
        for (let sign = this.#next(); sign === '+' || sign === '-'; sign = this.#next()) {
            this.#at++;
            if (sign === '-') negative = !negative;
        }
        const of = this.#operand();
        if (!negative) return of;
        const { ratio } = of;
        const negate = (node: FormulaNode): Pick<FormulaNode, 'step' | 'operands'> =>
            ({ step: Object.freeze({ op: 'negate' }), operands: Object.freeze([node]) });
        return Object.freeze({
            ...negate(of),
            reads: of.reads,
            constant: of.constant === undefined ? undefined : negated(of.constant),
            ratio: ratio === undefined || !ratio.whole ? ratio
                : Object.freeze({ ...ratio, outside: Object.freeze({ ...divisionsPlace, ...negate(ratio.outside) }) }),
        });
    }

    #operand(): FormulaNode {
        const ch = this.#next();
        if (ch === '(') return this.#parenthesis();
        if (ch === '[') {
            const { name, ofRow } = this.#reference();
            if (!ofRow) throw this.#whole(name);
            const column = this.#column(name);
            return Object.freeze({
                step: Object.freeze({ op: 'column', column }), operands: Object.freeze([]), reads: true, constant: undefined,
                ratio: column.formula?.ratio,
            });
        }
        const number = /^(?:\d+(?:\.\d*)?|\.\d+)/u.exec(this.#text.slice(this.#at));
        if (number !== null) return this.#number(number[0]);
        const word = this.#wordAt(this.#at);
        if (word === '') throw this.#unread(this.#at);
        const from = this.#at;
        this.#at += word.length;
        const after = this.#next();
        if (after === '(') {
            throw this.#refused(`calls ${word.toUpperCase()}; a computed column adds, subtracts, multiplies and divides. A sheet view takes Excel's functions`,
                { reason: 'function', name: word.toUpperCase() });
        }
        // trades[pnl], a column of a table by name, is the whole of it, as [pnl] is.
        if (after === '[') {
            const { name, ofRow } = this.#reference();
            if (!ofRow) throw this.#whole(name);
        }
        throw this.#unread(from);
    }

    #whole(name: string): Error {
        return this.#refused(`reads the whole of column '${name}'; a computed column reads its own row, ${referenceTo(name)}`, { reason: 'whole-column', name });
    }

    #parenthesis(): FormulaNode {
        if (this.#open === deepest) throw this.#unread(this.#at);
        this.#open++;
        this.#at++;
        const inside = this.#sum();
        const close = this.#next();
        if (close === '') throw this.#refused('has a parenthesis that is not closed', { reason: 'open-parenthesis' });
        if (close !== ')') throw this.#unread(this.#at);
        this.#at++;
        this.#open--;
        return inside;
    }

    #number(text: string): FormulaNode {
        const [before = '', after = ''] = text.split('.');
        const whole = before.replace(/^0+/u, '');
        const places = after.replace(/0+$/u, '');
        // A number no decimal holds exactly is refused, never rounded to one that is not the one written.
        if (places.length > maxDecimalScale || whole.length + places.length > maxDecimalScale + 1) throw this.#unread(this.#at, text);
        const digits = BigInt(`0${whole}${places}`);
        if (digits >= decimalLimit) throw this.#unread(this.#at, text);
        this.#at += text.length;
        const value = canonicalDecimal(digits, places.length);
        return Object.freeze({
            step: Object.freeze({ op: 'number', text, value }), operands: Object.freeze([]), reads: false, constant: value, ratio: undefined,
        });
    }

    // [@name] or [@[name]], this row's value, or [name], the whole column; in a name [ ] # ' and @ are written after a '.
    #reference(): { readonly name: string; readonly ofRow: boolean } {
        const from = this.#at;
        this.#at++;
        const ofRow = this.#text.charAt(this.#at) === '@';
        if (ofRow) this.#at++;
        const nested = this.#text.charAt(this.#at) === '[';
        if (nested) this.#at++;
        let name = '';
        for (let ch = this.#text.charAt(this.#at); ch !== ']'; ch = this.#text.charAt(this.#at)) {
            if (ch === '') throw this.#unread(from);
            if (ch === '\'') {
                const escaped = this.#text.charAt(this.#at + 1);
                if (escaped === '' || !'[]#\'@'.includes(escaped)) throw this.#unread(this.#at);
                name += escaped;
                this.#at += 2;
            } else {
                if ('[#@'.includes(ch)) throw this.#unread(this.#at);
                name += ch;
                this.#at++;
            }
        }
        if (name === '') throw this.#unread(this.#at);
        this.#at++;
        if (nested) {
            if (this.#text.charAt(this.#at) !== ']') throw this.#unread(this.#at === this.#text.length ? from : this.#at);
            this.#at++;
        }
        return { name, ofRow };
    }

    // The word that begins at `at`, a function's name as Excel spells one, or '' where none does.
    #wordAt(at: number): string {
        const word = /^[A-Za-z_][A-Za-z0-9_.]*/u.exec(this.#text.slice(at));
        return word === null ? '' : word[0];
    }

    // What stands at `at` cannot be read there, its place counted from 1 with the '='.
    #unread(at: number, what: string = this.#wordAt(at)): Error {
        const place = `cannot be read at character ${at + 1}`;
        if (at === this.#text.length) return this.#refused(`${place}: its formula ends there`, { reason: 'unread', at: at + 1 });
        const point = this.#text.codePointAt(at);
        if (point === undefined) throw new Error(`Internal: character ${at} is outside the formula.`);
        return this.#refused(`${place}: '${what === '' ? String.fromCodePoint(point) : what}'`, { reason: 'unread', at: at + 1 });
    }
}
