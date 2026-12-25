// Reads a Formula in Excel's invariant syntax (ADR-0047) into nodes, with Excel's operator precedence, from the
// loosest binding: comparison (= <> < > <= >=), &, + -, * /, ^, %, then negation — so -2^2 is 4 and 2^3^2 is 64,
// as in Excel. Anything it cannot read is refused with a FormulaSyntaxError, as Excel refuses such a Formula;
// that includes, as Excel refuses it, a call that gives an argument Excel takes only as a Reference something that
// can never be one. The reference operators (ADR-0834) bind tighter than any of those: `:` first, then `@`, then a
// space, then the union's `,`, which is read inside parentheses alone. An intersection with a name in it is #NAME?
// while the name is not defined, whatever the other side is (ADR-0047, second run).
//
// LET's names (ADR-0181), as Excel's keyboard accepts them: a name is seen by the values bound after it and by
// its own LET's calculation, and an inner LET may bind it again; the parser resolves each name to its binding
// where it stands, so a name read before its binding, or inside its own value, resolves to none and is #NAME?.
// LAMBDA's parameters (ADR-0845) are named and scoped the same way, seen by its calculation alone; a "(" straight after a
// LAMBDA, or after a name bound where no declared function has that name, calls it.
import { equalsIgnoreCase, ignoreCaseKey, isAsciiDigit, isLetter, toUpperInvariant } from '../dotnet';
import { FormulaSyntaxError } from '../formula-syntax-error';
import { elementAt } from '../must';
import type { FunctionDefinition } from './function-definition';
import { findFunction } from './function-library';
import { tokenize, type Token } from './lexer';
import {
    ArrayNode, BinaryNode, BooleanNode, ErrorNode, FunctionNode, IntersectionNode, InvokeNode, LambdaNode, LetBinding, LetNode, MissingNode, NameNode, NumberNode,
    ParenthesesNode, PercentNode, RangeNode, ReferenceNode, SingleNode, StructuredReferenceNode, TextNode, UnaryNode, UnionNode, type Node,
} from './nodes';
import type { StructuredReference } from './structured-reference';

/**
 * The most levels of nested functions a Formula holds, a `LET` counted as one: 64, Excel's own limit, past which
 * Excel refuses the Formula on entry.
 */
export const mostNestedFunctions = 64;

/**
 * The deepest Formula the engine reads (`Node.depth`): parentheses, signs, `%`, functions, the right operands of
 * operators and the `LET` names read, each counted as a level, while a chain of operators down their left
 * operands is not. Deeper, a walk of the Formula could exhaust the stack, so the Formula is refused on entry.
 */
export const mostNesting = 256;

/** The longest name Excel's keyboard took: 249 characters (LET-ADDITIONAL-002; 250 refused, LET-KEYS-013). */
const longestLetName = 249;

/** The most names one `LET` binds: 126 (LET-029; a 127th is refused, LET-030). */
const mostLetNames = 126;

/** The most parameters a `LAMBDA` takes, as its page says (ADR-0845). */
const mostParameters = 253;

/** One `LET` or `LAMBDA` being read: the names bound so far, in scope, and every name it binds, later ones included. */
interface LetScope {
    readonly bound: LetBinding[];
    /** Every name it binds, as `ignoreCaseKey` keys them. */
    readonly names: Set<string>;
}

/** Parses a Formula; `formula` starts with `=`. */
export function parseFormula(formula: string): Node {
    return parseFormulaWithTokens(formula).node;
}

/** What a Formula is read in beside its text: the Defined Names it can read (ADR-0832). */
export interface FormulaNames {
    /** How many draws are counted before the Formula's first (ADR-0180). */
    readonly firstPlace: number;
    /** What the name no `LET` binds stands for, `qualifier` being the Sheet's name before it; `undefined` for none. */
    resolve(name: string, qualifier: string | undefined, called: boolean): LetBinding | undefined;
    /** What is computed in a structured reference's place, where it reads a Sheet Table (ADR-0833); `undefined` for any other. */
    table(reference: StructuredReference): Node | undefined;
}

/** Parses a Formula with the Defined Names it reads bound. One the engine reads on its own is refused here only past `mostNesting`. */
export function parseFormulaIn(formula: string, names: FormulaNames): Node {
    return new Parser(formula, tokenize(formula, 1), names).parse();
}

/** How many calls of `RAND`, `RANDBETWEEN` and `RANDARRAY` a Formula's text holds (ADR-0180). */
export function countDraws(formula: string): number {
    if (!/rand/iu.test(formula)) return 0;
    const tokens = tokenize(formula, 1);
    return tokens.filter((t, i) => isDrawCall(t, tokens[i + 1])).length;
}

/** Parses a Formula, and gives the tokens it was read from. */
export function parseFormulaWithTokens(formula: string): { node: Node; tokens: readonly Token[] } {
    if (formula.length === 0 || formula.charAt(0) !== '=') throw new FormulaSyntaxError(formula, 0, "a Formula begins with '='.");
    const parser = new Parser(formula, tokenize(formula, 1));
    return { node: parser.parse(), tokens: parser.tokens };
}

/** Where a part of a Formula stands in its text: from `start` up to `end`. */
export interface Span { readonly start: number; readonly end: number }

/** Parses a Formula, and gives where each of its References, names, calls, ranges, intersections and `@`s stands. */
export function parseFormulaWithSpans(formula: string): { node: Node; spans: ReadonlyMap<Node, Span> } {
    const spans = new Map<Node, Span>();
    return { node: new Parser(formula, tokenize(formula, 1), undefined, spans).parse(), spans };
}

class Parser {
    /** Where each part a reference operator can take stands, recorded where it is asked for. */
    readonly #spans: Map<Node, Span> | undefined;
    readonly #formula: string;
    readonly tokens: readonly Token[];
    #at = 0;
    /** The `LET`s and `LAMBDA`s being read, the innermost last: the scopes a name is resolved in (ADR-0181). */
    readonly #lets: LetScope[] = [];
    /** How many parentheses, signs and calls the parser is inside: its own recursion, kept within `mostNesting`. */
    #nesting = 0;
    /** How many calls the parser is inside, kept within `mostNestedFunctions`. */
    #functions = 0;

    /** The Defined Names the Formula is read with; `undefined` where it is read by its text alone. */
    readonly #names: FormulaNames | undefined;

    constructor(formula: string, tokens: readonly Token[], names?: FormulaNames, spans?: Map<Node, Span>) {
        this.#spans = spans;
        this.#formula = formula;
        this.tokens = tokens;
        this.#names = names;
    }

    parse(): Node {
        if (this.#peek().kind === 'end') throw new FormulaSyntaxError(this.#formula, 1, 'the Formula is empty.');
        const node = this.#parseComparison();
        if (this.#peek().kind !== 'end') throw this.#unexpected();
        this.#bounded(node, this.#peek());
        return node;
    }

    /** Records that `node` stands from the token at `from` up to the one last read. */
    #spanned(node: Node, from: number): Node {
        if (this.#spans !== undefined) {
            const last = elementAt(this.tokens, this.#at - 1);
            this.#spans.set(node, { start: elementAt(this.tokens, from).position, end: last.position + last.length });
        }
        return node;
    }

    #peek(): Token {
        return elementAt(this.tokens, this.#at);
    }

    #next(): Token {
        return elementAt(this.tokens, this.#at++);
    }

    #peekOperator(...ops: string[]): boolean {
        return this.#peek().kind === 'operator' && ops.includes(this.#peek().text);
    }

    /**
     * For `RAND`, `RANDBETWEEN` and `RANDARRAY`: how many calls of these stand before this one in the Formula's text — its
     * place among the Formula's draws (ADR-0180). 0 for any other function.
     */
    #drawPlace(name: Token): number {
        if (!isDraw(name.text)) return 0;
        let place = this.#names === undefined ? 0 : this.#names.firstPlace;
        for (let i = 0; elementAt(this.tokens, i).position < name.position; i++) {
            if (isDrawCall(elementAt(this.tokens, i), this.tokens[i + 1])) place++;
        }
        return place;
    }

    #unexpected(): FormulaSyntaxError {
        const peek = this.#peek();
        if (peek.kind === 'end') return new FormulaSyntaxError(this.#formula, peek.position, 'the Formula ends too early.');
        return new FormulaSyntaxError(this.#formula, peek.position, `'${peek.text}' is not expected here.`);
    }

    /**
     * An expression: operands joined by binary operators, read with a stack of operators rather than a method for
     * each level of precedence. An operator applies every operator before it that binds at least as tightly,
     * which makes each associate to the left, as in Excel.
     */
    #parseComparison(): Node {
        const operands: Node[] = [this.#parseUnary()];
        const operators: Token[] = [];
        const apply = (): void => {
            const op = pop(operators);
            const right = pop(operands);
            const left = pop(operands);
            operands.push(this.#bounded(new BinaryNode(op.text, left, right), op));
        };
        for (;;) {
            if (this.#peek().kind !== 'operator') break;
            const level = precedence(this.#peek().text);
            if (level <= 0) break;
            while (operators.length > 0 && precedence(elementAt(operators, operators.length - 1).text) >= level) apply();
            operators.push(this.#next());
            operands.push(this.#parseUnary());
        }
        while (operators.length > 0) apply();
        return elementAt(operands, 0);
    }

    /**
     * An operand: signs, then an intersection or a primary, then any `%`. Negation binds tighter than `^` in
     * Excel, and `%` tighter than negation. A run of signs is read in a loop, not by recursion.
     */
    #parseUnary(): Node {
        const signs: Token[] = [];
        while (this.#peekOperator('-', '+')) {
            const sign = this.#next();
            signs.push(sign);
            this.#enter(sign);
        }
        let node = this.#parseIntersection();
        while (this.#peekOperator('%')) node = this.#bounded(new PercentNode(node), this.#next());
        for (let i = signs.length - 1; i >= 0; i--) {
            const sign = elementAt(signs, i);
            node = this.#bounded(new UnaryNode(sign.text === '-' ? '-' : '+', node), sign);
            this.#nesting--;
        }
        return node;
    }

    /**
     * The intersection operator, whitespace between two References, names, structured references or calls that give a
     * Reference, which binds tighter than `%` and negation in Excel (ADR-0834).
     */
    #parseIntersection(): Node {
        const from = this.#at;
        let node = this.#parseSingle();
        while (referenceLike(node) && this.#peek().afterSpace && this.#isIntersectionOperand(this.#at)) {
            const at = this.#peek();
            node = this.#spanned(this.#bounded(new IntersectionNode(node, this.#parseSingle()), at), from);
        }
        return node;
    }

    /** Whether the token at `index` starts what an intersection takes: a Reference, a structured one, a name, or a call that gives a Reference. */
    #isIntersectionOperand(index: number): boolean {
        const t = elementAt(this.tokens, index);
        if (t.kind === 'reference' || t.kind === 'structuredReference') return true;
        if (t.kind !== 'name') return false;
        const after = elementAt(this.tokens, index + 1);
        if (after.kind === 'leftParenthesis' && !after.afterSpace) return findFunction(t.text)?.returnsReference === true;
        return !equalsIgnoreCase(t.text, 'TRUE') && !equalsIgnoreCase(t.text, 'FALSE');
    }

    /** `@`, which takes one Value of what follows it (ADR-0834), then a range. */
    #parseSingle(): Node {
        if (!this.#peekOperator('@')) return this.#parseRange();
        const from = this.#at;
        const at = this.#next();
        this.#enter(at);
        const node = this.#spanned(this.#bounded(new SingleNode(this.#parseRange()), at), from);
        this.#nesting--;
        return node;
    }

    /** A primary, or the range from one to another where the lexer read no Reference whole: `A1:INDEX(A:A,5)` (ADR-0834). */
    #parseRange(): Node {
        const from = this.#at;
        let node = this.#spanned(this.#parsePrimary(), from);
        while (referenceLike(node) && this.#peekOperator(':')) {
            const at = this.#next();
            const start = this.#peek();
            const right = this.#parsePrimary();
            if (!referenceLike(right)) throw new FormulaSyntaxError(this.#formula, start.position, 'a range ends at a Reference.');
            node = this.#spanned(this.#bounded(new RangeNode(node, right), at), from);
        }
        return node;
    }

    /** A primary, and every call written straight after it: `LAMBDA(x,x+1)(2)` (ADR-0845). */
    #parsePrimary(): Node {
        let node = this.#parseOperand();
        while (this.#peek().kind === 'leftParenthesis' && !this.#peek().afterSpace && canBeCalled(node)) {
            const at = this.#peek();
            this.#enterFunction(at);
            node = this.#bounded(new InvokeNode(node, this.#argumentList()), at);
            this.#functions--;
            this.#nesting--;
        }
        return node;
    }

    #parseOperand(): Node {
        const t = this.#peek();
        switch (t.kind) {
            case 'number':
                this.#next();
                return new NumberNode(t.number);
            case 'text':
                this.#next();
                return new TextNode(t.text);
            case 'error':
                this.#next();
                if (t.error === undefined) throw new Error('Internal: an error token holds its Error Value.');
                return new ErrorNode(t.error);
            case 'array':
                this.#next();
                if (t.array === undefined) throw new Error('Internal: an array token holds its Values.');
                return new ArrayNode(t.array);
            case 'reference':
                this.#next();
                if (t.reference === undefined) throw new Error('Internal: a reference token holds its Reference.');
                return new ReferenceNode(t.reference);
            case 'structuredReference':
                this.#next();
                if (t.structured === undefined) throw new Error('Internal: a structured reference token holds what it names.');
                return this.#names?.table(t.structured) ?? new StructuredReferenceNode(t.structured);
            case 'leftParenthesis': {
                this.#enter(this.#next());
                const inner = this.#parseUnion();
                if (this.#peek().kind !== 'rightParenthesis') throw this.#unexpected();
                this.#nesting--;
                return this.#bounded(new ParenthesesNode(inner), this.#next());
            }
            case 'name': {
                this.#next();
                if (t.sheetName !== undefined) return this.#bounded(new NameNode(t.text, t.position, this.#names?.resolve(t.text, t.sheetName, false), t.sheetName), t);
                if (this.#peek().kind === 'leftParenthesis' && !this.#peek().afterSpace) return this.#parseCall(t);
                if (equalsIgnoreCase(t.text, 'TRUE')) return new BooleanNode(true);
                if (equalsIgnoreCase(t.text, 'FALSE')) return new BooleanNode(false);
                return this.#bounded(new NameNode(t.text, t.position, this.#resolve(t.text) ?? this.#names?.resolve(t.text, undefined, false)), t);
            }
            case 'operator':
            case 'optionalName':
            case 'rightParenthesis':
            case 'comma':
            case 'end':
                throw this.#unexpected();
            default:
                throw new Error(`Internal: ${String(t.kind satisfies never)} is no kind of token.`);
        }
    }

    /** What stands in parentheses: an expression, or the union of several References (ADR-0834). */
    #parseUnion(): Node {
        const at = this.#peek();
        const parts = [this.#parseComparison()];
        while (this.#peek().kind === 'comma') {
            if (!referenceLike(elementAt(parts, parts.length - 1))) throw this.#unexpected();
            this.#next();
            const start = this.#peek();
            const part = this.#parseComparison();
            if (!referenceLike(part)) throw new FormulaSyntaxError(this.#formula, start.position, 'a union holds only References.');
            parts.push(part);
        }
        return parts.length === 1 ? elementAt(parts, 0) : this.#bounded(new UnionNode(parts), at);
    }

    #parseCall(name: Token): Node {
        const definition = findFunction(name.text);
        const binding = definition === undefined ? this.#resolve(name.text) ?? this.#names?.resolve(name.text, undefined, true) : undefined;
        this.#enterFunction(name);
        const call = binding !== undefined ? new InvokeNode(new NameNode(name.text, name.position, binding), this.#argumentList())
            : definition?.name === 'LET' ? this.#parseLet(name)
                : definition?.name === 'LAMBDA' ? this.#parseLambda(name)
                    : this.#parseArguments(name, definition);
        this.#functions--;
        this.#nesting--;
        return this.#bounded(call, name);
    }

    /** Goes one level deeper into parentheses, a sign or a call, refusing the Formula once that is deeper than `mostNesting`. */
    #enter(at: Token): void {
        if (++this.#nesting > mostNesting) throw this.#tooDeep(at.position);
    }

    /** Goes into a call's arguments, refusing a 65th level of nested functions as Excel does (`mostNestedFunctions`). */
    #enterFunction(name: Token): void {
        if (this.#functions + 1 > mostNestedFunctions) {
            throw new FormulaSyntaxError(this.#formula, name.position,
                `functions are nested more than ${String(mostNestedFunctions)} levels deep; Excel refuses such a Formula too.`, { isBeyondLimit: true });
        }
        this.#functions++;
        this.#enter(name);
    }

    /** The node, or a refusal when it is deeper than `mostNesting` (`Node.depth`). */
    #bounded<T extends Node>(node: T, at: Token): T {
        if (node.depth > mostNesting) throw this.#tooDeep(at.position);
        return node;
    }

    #tooDeep(position: number): FormulaSyntaxError {
        return new FormulaSyntaxError(this.#formula, position,
            `the Formula is nested more than ${String(mostNesting)} levels deep (parentheses, signs, functions, and operators within operators); ExSheet cannot compute one so deep.`,
            { isBeyondLimit: true });
    }

    /** The arguments of a call, from its `(` to its `)`: none for `()`. */
    #argumentList(): Node[] {
        this.#next(); // (
        const args: Node[] = [];
        if (this.#peek().kind === 'rightParenthesis') {
            this.#next();
            return args;
        }
        for (;;) {
            args.push(this.#argumentOrMissing());
            if (this.#peek().kind !== 'comma' && this.#peek().kind !== 'rightParenthesis') throw this.#unexpected();
            if (this.#next().kind === 'rightParenthesis') return args;
        }
    }

    #argumentOrMissing(): Node {
        return this.#peek().kind === 'comma' || this.#peek().kind === 'rightParenthesis' ? MissingNode.instance : this.#parseComparison();
    }

    #parseArguments(name: Token, definition: FunctionDefinition | undefined): FunctionNode {
        const args = this.#argumentList();
        if (definition === undefined) return new FunctionNode(name.text, args, undefined, 0, name.position);
        // Excel refuses a call with too few or too many arguments when the Formula is entered.
        if (args.length < definition.minimumArguments) {
            throw new FormulaSyntaxError(this.#formula, name.position, `${definition.name} takes at least ${String(definition.minimumArguments)} argument(s).`);
        }
        if (args.length > definition.maximumArguments) {
            throw new FormulaSyntaxError(this.#formula, name.position, `${definition.name} takes at most ${String(definition.maximumArguments)} argument(s).`);
        }
        if (definition.inPairs && (args.length - definition.pairOffset) % 2 !== 0) {
            throw new FormulaSyntaxError(this.#formula, name.position, `${definition.name} takes its arguments in pairs.`);
        }
        const only = definition.referenceOnly;
        if (only !== undefined) {
            for (let i = only.first; i <= only.last && i < args.length; i++) {
                if (neverAReference(elementAt(args, i))) {
                    throw new FormulaSyntaxError(this.#formula, name.position, `${definition.name} takes only a Reference as its argument ${String(i + 1)}.`);
                }
            }
        }
        return new FunctionNode(definition.name, args, definition, this.#drawPlace(name));
    }

    /** The binding a name reads where it stands: the innermost `LET` that has bound it so far; `undefined` for none. */
    #resolve(name: string): LetBinding | undefined {
        for (let s = this.#lets.length - 1; s >= 0; s--) {
            const binding = elementAt(this.#lets, s).bound.find(b => equalsIgnoreCase(b.name, name));
            if (binding !== undefined) return binding;
        }
        return undefined;
    }

    /**
     * `LET(name1, value1, …, calculation)`: each value read with the names bound before it in scope, the
     * calculation with all of them. A value left empty is bound as the empty argument it is (LET-107, run 17).
     * Refused on entry, as Excel refuses each: too few arguments, an even number of them, a missing calculation,
     * a name bound twice, a 127th name, and a name `letNameRefusal` refuses.
     */
    #parseLet(let_: Token): LetNode {
        this.#next(); // (
        const scope: LetScope = { bound: [], names: new Set() };
        this.#lets.push(scope);
        const args: Node[] = [];
        let named: LetBinding | undefined;
        if (this.#peek().kind === 'rightParenthesis') throw new FormulaSyntaxError(this.#formula, let_.position, 'LET takes at least 3 argument(s).');
        for (;;) {
            const start = this.#peek();
            const argument = this.#argumentOrMissing();
            const index = args.length;
            args.push(argument);
            if (this.#peek().kind === 'rightParenthesis') {
                this.#next();
                break;
            }
            if (this.#peek().kind !== 'comma') throw this.#unexpected();
            this.#next();
            if (index % 2 === 0) {
                // A name, with its value to follow.
                if (scope.names.size === mostLetNames) {
                    throw new FormulaSyntaxError(this.#formula, start.position, `a LET binds at most ${String(mostLetNames)} names.`);
                }
                const name = this.#letName(argument, start);
                const key = ignoreCaseKey(name);
                if (scope.names.has(key)) throw new FormulaSyntaxError(this.#formula, start.position, `'${name}' is bound twice in one LET.`);
                scope.names.add(key);
                named = new LetBinding(name);
            } else {
                if (named === undefined) throw new Error('Internal: a LET value follows its name.');
                named.value = argument;
                scope.bound.push(named);
                named = undefined;
            }
        }
        this.#lets.pop();
        if (args.length < 3) throw new FormulaSyntaxError(this.#formula, let_.position, 'LET takes at least 3 argument(s).');
        if (args.length % 2 === 0) throw new FormulaSyntaxError(this.#formula, let_.position, 'LET takes names and their values in pairs, then one calculation.');
        const calculation = elementAt(args, args.length - 1);
        if (calculation.kind === 'missing') throw new FormulaSyntaxError(this.#formula, let_.position, "LET's calculation is missing.");
        return new LetNode(scope.bound, calculation);
    }

    /**
     * `LAMBDA(parameter1, [parameter2], …, calculation)` (ADR-0845): the last argument is the calculation, and those before it name
     * the parameters, under `LET`'s rules for a name. Refused on entry: a name twice, a 254th parameter, a missing
     * calculation, and a parameter a call must give after one it may leave out.
     */
    #parseLambda(lambda: Token): LambdaNode {
        this.#next(); // (
        const scope: LetScope = { bound: [], names: new Set() };
        this.#lets.push(scope);
        let required: number | undefined;
        for (;;) {
            const start = this.#peek();
            const optional = start.kind === 'optionalName';
            const argument = optional ? new NameNode(this.#next().text, start.position, undefined) : this.#argumentOrMissing();
            if (optional && this.#peek().kind !== 'comma') throw this.#unexpected();
            if (this.#peek().kind === 'rightParenthesis') {
                this.#next();
                this.#lets.pop();
                if (argument.kind === 'missing') throw new FormulaSyntaxError(this.#formula, lambda.position, "LAMBDA's calculation is missing.");
                return new LambdaNode(scope.bound, required ?? scope.bound.length, argument); // with none written [y], a call gives them all
            }
            if (this.#peek().kind !== 'comma') throw this.#unexpected();
            this.#next();
            if (scope.names.size === mostParameters) {
                throw new FormulaSyntaxError(this.#formula, start.position, `a LAMBDA takes at most ${String(mostParameters)} parameters.`);
            }
            const name = this.#letName(argument, start, 'LAMBDA parameter');
            if (optional) required ??= scope.bound.length;
            else if (required !== undefined) throw new FormulaSyntaxError(this.#formula, start.position, `'${name}' must be given, and stands after a parameter that may be left out.`);
            const key = ignoreCaseKey(name);
            if (scope.names.has(key)) throw new FormulaSyntaxError(this.#formula, start.position, `'${name}' is a parameter twice in one LAMBDA.`);
            scope.names.add(key);
            scope.bound.push(new LetBinding(name, true));
        }
    }

    /** The argument as a `LET` name or a `LAMBDA` parameter's (`what`), or a refusal saying why it cannot be one. */
    #letName(argument: Node, start: Token, what = 'LET name'): string {
        if (argument.kind !== 'name') {
            const refusal = argument.kind === 'reference' ? `'${start.text}' reads as a Reference, and cannot be a ${what}.`
                : argument.kind === 'boolean' ? `${toUpperInvariant(start.text)} cannot be a ${what}.`
                    : `a ${what} is expected here.`;
            throw new FormulaSyntaxError(this.#formula, start.position, refusal);
        }
        const refusal = argument.sheetName === undefined ? letNameRefusal(argument.name, what) : `a ${what} is no Sheet's.`;
        if (refusal !== undefined) throw new FormulaSyntaxError(this.#formula, start.position, refusal);
        return argument.name;
    }
}

function isDrawCall(t: Token, after: Token | undefined): boolean {
    return t.kind === 'name' && isDraw(t.text) && after?.kind === 'leftParenthesis' && !after.afterSpace;
}

function isDraw(text: string): boolean {
    return equalsIgnoreCase(text, 'RAND') || equalsIgnoreCase(text, 'RANDBETWEEN') || equalsIgnoreCase(text, 'RANDARRAY');
}

/** Whether a node can give a Reference, for the reference operators (ADR-0834): what a cell deleted leaves, `#REF!`, too. */
function referenceLike(node: Node): boolean {
    switch (node.kind) {
        case 'reference':
        case 'structuredReference':
        case 'name':
        case 'intersection':
        case 'range':
        case 'union':
        case 'single':
        case 'let':
        case 'invoke':
            return true;
        case 'error': return node.error === '#REF!';
        case 'parentheses': return referenceLike(node.inner);
        case 'function': return node.function?.returnsReference === true;
        case 'lambda':
        case 'number':
        case 'text':
        case 'boolean':
        case 'array':
        case 'missing':
        case 'unary':
        case 'percent':
        case 'binary':
            return false;
        default:
            throw new Error(`Internal: ${String(node)} is no kind of node.`);
    }
}

/**
 * How tightly a binary operator binds, from the loosest: comparison, `&`, `+ -`, `* /`, `^`; 0 for a token that
 * is no binary operator (`%`). Every one associates to the left, `^` too, as in Excel.
 */
function precedence(op: string): number {
    switch (op) {
        case '=': case '<>': case '<': case '>': case '<=': case '>=': return 1;
        case '&': return 2;
        case '+': case '-': return 3;
        case '*': case '/': return 4;
        case '^': return 5;
        default: return 0;
    }
}

/**
 * Whether an argument can never be a Reference, as Excel tells one when a Formula is entered: a number, a text
 * or a boolean, an operator's result (but parentheses around a Reference), or a call of a declared function that
 * never gives one, such as `SEQUENCE`.
 */
function neverAReference(argument: Node): boolean {
    switch (argument.kind) {
        case 'number':
        case 'text':
        case 'boolean':
        case 'array':
        case 'binary':
        case 'unary':
        case 'percent':
            return true;
        case 'parentheses':
            return neverAReference(argument.inner);
        case 'function':
            return argument.function !== undefined && !argument.function.returnsReference;
        case 'error':
        case 'intersection':
        case 'invoke':
        case 'lambda':
        case 'range':
        case 'union':
        case 'single':
        case 'let':
        case 'missing':
        case 'name':
        case 'reference':
        case 'structuredReference':
            return false;
        default:
            throw new Error(`Internal: ${String(argument)} is no kind of node.`);
    }
}

/** Whether a `(` straight after a node calls it: a `LAMBDA`, what a call or a `LET` gives, or one of those in parentheses (ADR-0845). */
function canBeCalled(node: Node): boolean {
    return node.kind === 'lambda' || node.kind === 'invoke' || node.kind === 'let' || (node.kind === 'parentheses' && canBeCalled(node.inner));
}

/**
 * Why a name cannot be a `LET` name, nor a `LAMBDA` parameter's, or `undefined` when it can (ADR-0181): it starts with a letter of any script
 * or `_`, goes on with letters, ASCII digits and `_`, and is at most 249 characters.
 */
function letNameRefusal(name: string, what: string): string | undefined {
    if (name.length > longestLetName) return `a ${what} is at most ${String(longestLetName)} characters.`;
    const first = name.charCodeAt(0);
    let valid = isLetter(first) || first === 0x5f;
    for (let i = 1; i < name.length && valid; i++) {
        const c = name.charCodeAt(i);
        valid = isLetter(c) || isAsciiDigit(c) || c === 0x5f;
    }
    return valid ? undefined : `'${name}' cannot be a ${what}: a name begins with a letter or _, and holds only letters, digits and _.`;
}

function pop<T>(stack: T[]): T {
    const top = stack.pop();
    if (top === undefined) throw new Error('Internal: the parser popped an empty stack.');
    return top;
}
