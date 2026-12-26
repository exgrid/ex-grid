// The text of a calculated field (ADR-0914): Excel's, over the sums of fields. It is read into a Custom Aggregation's
// expression (ADR-0888), which alone the engine computes. Every refusal is one sentence, C#'s own, and a reason a panel can
// say in the user's language. The C# engine's PivotFormula.

import { elementAt } from '../must';
import { checkedExpression, expressionReads, type PivotExpression } from './expression';

/** Why a formula cannot be read (ADR-0914). `at` counts characters from 1, the `=` among them. */
export type PivotFormulaRefusal =
    | { readonly reason: 'not-a-formula' | 'no-field' | 'open-parenthesis' | 'open-quote' | 'too-deep' }
    | { readonly reason: 'function'; readonly name: string }
    | { readonly reason: 'arguments'; readonly name: string }
    | { readonly reason: 'unread'; readonly at: number };

/** What reading a formula answers: what it computes, or why it cannot be read, in a sentence that begins with `it` and as a
 * reason. */
export type PivotFormulaReading =
    | { readonly expression: PivotExpression; readonly fields: readonly string[] }
    | { readonly refusal: PivotFormulaRefusal; readonly says: string };

/** The functions a formula takes, in the order a list shows them. */
export const pivotFormulaFunctions = Object.freeze([
    'IF', 'AND', 'OR', 'NOT', 'IFERROR', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'INT', 'ABS', 'MIN', 'MAX', 'SUM', 'SQRT', 'POWER', 'LN', 'EXP',
] as const);

type FunctionName = (typeof pivotFormulaFunctions)[number];

class Refused extends Error {
    readonly refusal: PivotFormulaRefusal;
    readonly says: string;

    constructor(refusal: PivotFormulaRefusal, says: string) {
        super(says);
        this.refusal = refusal;
        this.says = says;
    }
}

interface Reference {
    readonly from: number;
    readonly to: number;
    readonly name: string;
}

/** Reads the formula `text`, beginning with `=`. What a name in it is, is asked of nobody: a layout answers for its fields. */
export function readPivotFormula(text: string): PivotFormulaReading {
    const given: unknown = text;
    if (typeof given !== 'string') throw new TypeError('A formula is text.');
    const reader = new FormulaReader(text);
    try {
        const expression = reader.read();
        return Object.freeze({ expression, fields: Object.freeze([...new Set(expressionReads(expression, '').map(({ field }) => field))]) });
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the refusal is the answer, and anything else is rethrown
        if (!(error instanceof Refused)) throw error;
        return Object.freeze({ refusal: error.refusal, says: error.says });
    }
}

/** A field's name as a formula writes it: as it is, or in single quotes where it is not one word. */
export function pivotFormulaName(name: string): string {
    return wordOf(name, 0) === name ? name : `'${name.replaceAll('\'', '\'\'')}'`;
}

/** The formula with each field in it written as `nameOf` answers its name: a caption for a name, or a name for a caption. A
 * text that cannot be read has the names before the place it stops at written so, and the rest as it is. */
export function renamePivotFormula(text: string, nameOf: (name: string) => string): string {
    const reader = new FormulaReader(text);
    try {
        reader.read();
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a text half written is renamed as far as it reads
        if (!(error instanceof Refused)) throw error;
    }
    let written = '';
    let at = 0;
    for (const { from, to, name } of reader.references) {
        written += text.slice(at, from) + pivotFormulaName(nameOf(name));
        at = to;
    }
    return written + text.slice(at);
}

// The word that begins at `at`, or '' where none does: letters, digits, `_` and `.`, no digit first.
function wordOf(text: string, at: number): string {
    let to = at;
    for (let ch = text.charAt(to); /^[\p{L}\p{M}\p{N}_.]$/u.test(ch); ch = text.charAt(to)) {
        if (to === at && !/^[\p{L}_]$/u.test(ch)) break;
        to++;
    }
    return text.slice(at, to);
}

// The levels a text nests before its expression is made: Excel's own limit, which bounds how deep the reader calls itself.
const deepest = 64;

const comparisons = ['<>', '<=', '>=', '=', '<', '>'] as const;

function comparison(sign: (typeof comparisons)[number], left: PivotExpression, right: PivotExpression): PivotExpression {
    switch (sign) {
        case '<>': return { notEqual: [left, right] };
        case '<=': return { lessOrEqual: [left, right] };
        case '>=': return { greaterOrEqual: [left, right] };
        case '=': return { equal: [left, right] };
        case '<': return { less: [left, right] };
        case '>': return { greater: [left, right] };
        default: throw new Error(`Internal: '${String(sign satisfies never)}' is no comparison.`);
    }
}

class FormulaReader {
    /** The fields named so far, in their order. */
    readonly references: Reference[] = [];
    readonly #text: string;
    #at = 1;
    #open = 0;

    constructor(text: string) {
        this.#text = text;
    }

    read(): PivotExpression {
        if (!this.#text.startsWith('=')) throw new Refused({ reason: 'not-a-formula' }, 'it is written as a formula, beginning with \'=\'');
        const root = this.#comparison();
        if (this.#next() !== '') throw this.#unread(this.#at);
        if (this.references.length === 0) throw new Refused({ reason: 'no-field' }, 'it reads no field');
        try {
            return checkedExpression(root);
        } catch (error) {
            if (!(error instanceof RangeError)) throw error;
            throw new Refused({ reason: 'too-deep' }, 'it nests over 32 deep');
        }
    }

    // The character the reader stands at, past any space; '' at the end.
    #next(): string {
        while (/^[ \t\r\n\u00A0\u3000]$/u.test(this.#text.charAt(this.#at))) this.#at++;
        return this.#text.charAt(this.#at);
    }

    #comparison(): PivotExpression {
        let left = this.#sum();
        for (;;) {
            this.#next();
            const sign = comparisons.find(each => this.#text.startsWith(each, this.#at));
            if (sign === undefined) return left;
            this.#at += sign.length;
            left = comparison(sign, left, this.#sum());
        }
    }

    #sum(): PivotExpression {
        let left = this.#product();
        for (let op = this.#next(); op === '+' || op === '-'; op = this.#next()) {
            this.#at++;
            const right = this.#product();
            left = op === '-' ? { subtract: [left, right] } : { add: [...(sumOf(left) ?? [left]), right] };
        }
        return left;
    }

    #product(): PivotExpression {
        let left = this.#power();
        for (let op = this.#next(); op === '*' || op === '/'; op = this.#next()) {
            this.#at++;
            const right = this.#power();
            left = op === '*' ? { multiply: [left, right] } : { divide: [left, right] };
        }
        return left;
    }

    // From the left, as Excel's: 2^3^2 is 64.
    #power(): PivotExpression {
        let left = this.#percent();
        while (this.#next() === '^') {
            this.#at++;
            left = { power: [left, this.#percent()] };
        }
        return left;
    }

    #percent(): PivotExpression {
        let of = this.#signed();
        while (this.#next() === '%') {
            this.#at++;
            of = { divide: [of, 100] };
        }
        return of;
    }

    // A sign binds tighter than any operation, as Excel's does: -a^2 is (-a)^2.
    #signed(): PivotExpression {
        let negative = false;
        for (let sign = this.#next(); sign === '+' || sign === '-'; sign = this.#next()) {
            this.#at++;
            if (sign === '-') negative = !negative;
        }
        const of = this.#operand();
        if (!negative) return of;
        return typeof of === 'number' ? -of : { subtract: [0, of] };
    }

    #operand(): PivotExpression {
        const ch = this.#next();
        if (ch === '(') return this.#within();
        if (ch === '\'') return this.#quoted();
        const number = /^(?:\d+(?:\.\d*)?|\.\d+)/u.exec(this.#text.slice(this.#at));
        if (number !== null) return this.#number(number[0]);
        const from = this.#at;
        const word = wordOf(this.#text, from);
        if (word === '') throw this.#unread(from);
        this.#at += word.length;
        if (this.#next() !== '(') return this.#field(from, from + word.length, word);
        const name = word.toUpperCase();
        const known = pivotFormulaFunctions.find(each => each === name);
        if (known === undefined) {
            throw new Refused({ reason: 'function', name }, `it calls ${name}, which a calculated field does not have; it has ${pivotFormulaFunctions.join(', ')}`);
        }
        return called(known, this.#arguments(known));
    }

    #field(from: number, to: number, name: string): PivotExpression {
        this.references.push({ from, to, name });
        return { sum: name };
    }

    // A name in single quotes, a quote inside written twice.
    #quoted(): PivotExpression {
        const from = this.#at;
        let name = '';
        for (let at = from + 1; ; at++) {
            const ch = this.#text.charAt(at);
            if (ch === '') throw new Refused({ reason: 'open-quote' }, 'it has a quote that is not closed');
            if (ch === '\'') {
                if (this.#text.charAt(at + 1) !== '\'') {
                    if (name === '') throw this.#unread(from);
                    this.#at = at + 1;
                    return this.#field(from, at + 1, name);
                }
                at++;
            }
            name += ch;
        }
    }

    #number(text: string): PivotExpression {
        // A number of more digits than a double holds is refused, never rounded to one that is not the one written.
        if (text.replace('.', '').replace(/^0+/u, '').length > 15) throw this.#unread(this.#at, text);
        this.#at += text.length;
        return Number(text);
    }

    #within(): PivotExpression {
        this.#enter();
        const inside = this.#comparison();
        this.#leave();
        return inside;
    }

    #arguments(name: FunctionName): readonly PivotExpression[] {
        this.#enter();
        const given: PivotExpression[] = [];
        if (this.#next() !== ')') {
            given.push(this.#comparison());
            while (this.#next() === ',') {
                this.#at++;
                given.push(this.#comparison());
            }
        }
        this.#leave();
        const [least, most] = takes[name];
        if (given.length < least || given.length > most) {
            throw new Refused({ reason: 'arguments', name }, `it gives ${name} ${given.length === 1 ? '1 argument' : `${given.length} arguments`}, and ${name} takes ${
                most === Infinity ? 'one or more' : least === most ? least : `${least} or ${most}`}`);
        }
        return given;
    }

    #enter(): void {
        if (this.#open === deepest) throw new Refused({ reason: 'too-deep' }, 'it nests over 32 deep');
        this.#open++;
        this.#at++;
    }

    #leave(): void {
        const close = this.#next();
        if (close === '') throw new Refused({ reason: 'open-parenthesis' }, 'it has a parenthesis that is not closed');
        if (close !== ')') throw this.#unread(this.#at);
        this.#at++;
        this.#open--;
    }

    #unread(at: number, what: string = wordOf(this.#text, at)): Refused {
        const refusal = { reason: 'unread', at: at + 1 } as const;
        const place = `it cannot be read at character ${at + 1}`;
        const point = this.#text.codePointAt(at);
        if (point === undefined) return new Refused(refusal, `${place}: it ends there`);
        return new Refused(refusal, `${place}: '${what === '' ? String.fromCodePoint(point) : what}'`);
    }
}

function sumOf(expression: PivotExpression): readonly PivotExpression[] | undefined {
    return typeof expression === 'object' && 'add' in expression ? expression.add : undefined;
}

const takes: Readonly<Record<FunctionName, readonly [least: number, most: number]>> = {
    IF: [2, 3], AND: [1, Infinity], OR: [1, Infinity], NOT: [1, 1], IFERROR: [2, 2], ROUND: [2, 2], ROUNDUP: [2, 2], ROUNDDOWN: [2, 2], INT: [1, 1],
    ABS: [1, 1], MIN: [1, Infinity], MAX: [1, Infinity], SUM: [1, Infinity], SQRT: [1, 1], POWER: [2, 2], LN: [1, 1], EXP: [1, 1],
};

function called(name: FunctionName, given: readonly PivotExpression[]): PivotExpression {
    const first = elementAt(given, 0);
    const second = (): PivotExpression => elementAt(given, 1);
    const only = given.length === 1;
    switch (name) {
        // IF without its third answers FALSE in Excel, which is 0.
        case 'IF': return { if: [first, second(), given.length === 3 ? elementAt(given, 2) : 0] };
        case 'AND': return only ? { notEqual: [first, 0] } : { and: given };
        case 'OR': return only ? { notEqual: [first, 0] } : { or: given };
        case 'NOT': return { not: first };
        case 'IFERROR': return { ifError: [first, second()] };
        case 'ROUND': return { round: [first, second()] };
        case 'ROUNDUP': return { roundUp: [first, second()] };
        case 'ROUNDDOWN': return { roundDown: [first, second()] };
        case 'INT': return { int: first };
        case 'ABS': return { abs: first };
        case 'MIN': return only ? first : { smallest: given };
        case 'MAX': return only ? first : { largest: given };
        case 'SUM': return only ? first : { add: given };
        case 'SQRT': return { sqrt: first };
        case 'POWER': return { power: [first, second()] };
        case 'LN': return { ln: first };
        case 'EXP': return { exp: first };
        default: throw new Error(`Internal: '${String(name satisfies never)}' is no function of a formula.`);
    }
}
