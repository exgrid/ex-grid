import { CellAddress } from '../cell-address';
import { parseNumber } from '../constant-parser';
import type { Culture } from '../culture';
import { writtenText } from '../number-text';
import { elementAt } from '../must';
import { Value, type ErrorValue } from '../value';
import { approximatelyEqual, finalAdd, power } from './arithmetic';
import type { CellReader } from './cell-reader';
import { namesRead } from './defined-name';
import { nthOf } from './draws';
import { isUndeclaredExcelFunction } from './excel-function-names';
import { FunctionCall, type ComputedArguments, type FunctionDefinition, type ThreeDArgument } from './function-definition';
import { callCustom } from './functions/custom';
import { paired, type Shape } from './known-shape';
import { namedFunction, type BindingSlot, type Lambda } from './lambda';
import { isSurelyOne, liftedAs, type Lifted } from './lifting';
import { ErrorNode, FunctionNode, LambdaNode, LetBinding, MissingNode, NameNode, sharedArea, type InvokeNode, type LetNode, type Node } from './nodes';
import { Operand } from './operand';
import { Area } from './reference';
import { wrapReference } from './reference-shift';
import { compareText } from './text-order';
import { ValueArray } from './value-array';

/** A number, or the Error Value met where one was wanted (C#'s `out ErrorValue? error`). */
export type NumberOrError = number | ErrorValue;

/**
 * How deep calls go inside a `LAMBDA`'s own (ADR-0845): each function, `LET` and `LAMBDA` read inside another. Excel's page
 * says too deep a recursion fails and gives no depth; deeper than this, one of a function given itself could exhaust the
 * stack, so the Formula is refused.
 */
export const mostLambdaLevels = 256;

/** The most calls of its `LAMBDA`s one Formula makes, past which it is refused rather than run on (ADR-0845): a call for each cell of a whole column. */
export const mostLambdaCalls = 2 ** 20;

/** A node to compute, or (`operands`) one whose operands are computed and stand on the stack of results. */
interface Step {
    readonly node: Node;
    readonly operands: boolean;
}

/**
 * Evaluates a parsed Formula to a Value, as Excel does: IEEE doubles, a blank read as 0, Error Values carried
 * through, left to right (ADR-0047).
 */
export class Evaluator {
    readonly culture: Culture;
    readonly cells: CellReader;
    /** The cell whose Formula is being evaluated, which `ROW()` and `COLUMN()` read; `undefined` for a Formula evaluated in no cell. */
    self: CellAddress | undefined;

    /** How far every relative Reference is read from where it is written, wrapping at the Sheet's edges: a Conditional
     * Format's Formula is written for one cell and judged for every cell it covers (ADR-0770). */
    offset = { rows: 0, columns: 0 };

    /**
     * The refusal of the Formula being evaluated, or `undefined`: `Value.refusal` once a function or an operator
     * has refused it, else `Value.refusedName` once it has called a function Excel has and ExSheet does not
     * declare, or named a Linked Table bare.
     */
    #refusal: Value | undefined;

    /**
     * The `LET` bindings in scope while their `LET` is evaluated, each computed when first read (ADR-0181), and the
     * parameters of the `LAMBDA` being called: a call's own scope, while it lasts (ADR-0845).
     */
    #bindings = new Map<LetBinding, BindingSlot>();

    /** The slots of the bindings `#operator` has taken out of scope while their value is computed. */
    #bindingsOutOfScope = new Map<LetBinding, BindingSlot>();

    /** How many calls of a `LAMBDA` the Formula being evaluated has made (`mostLambdaCalls`). */
    #lambdaCalls = 0;

    /** Which of them is being computed, from 1; 0 outside every one. A draw in it is its own (`drawInCall`). */
    #lambdaCall = 0;

    /** How deep the calls go inside it (`mostLambdaLevels`). */
    #levels = 0;

    constructor(cells: CellReader, culture: Culture) {
        this.cells = cells;
        this.culture = culture;
    }

    /**
     * A Formula's result. It is never blank: a Formula that reads an empty cell shows 0. When the Formula's last
     * operation is an addition or a subtraction whose result nearly cancels, the result is 0, as Excel's is.
     */
    evaluate(node: Node): Value {
        const value = this.scalarOf(this.evaluateResult(node));
        return value === undefined ? Value.fromNumber(0) : value;
    }

    /**
     * A Formula's result as it spills (ADR-0125): a range or an array of more than one Value is returned as it
     * is, for the Sheet to spill; anything else is one Value, never blank. A Formula a call or an operator
     * refused is the refusal, `#VALUE!`, whatever the rest of it made of it.
     */
    evaluateResult(node: Node): Operand {
        // A Formula computed on demand while another is evaluated has its own refusal; the outer Formula's is put back after it.
        const outerRefusal = this.#refusal;
        const [outerCalls, outerCall] = [this.#lambdaCalls, this.#lambdaCall];
        this.#refusal = undefined;
        this.#lambdaCalls = 0;
        this.#lambdaCall = 0;
        try {
            const result = this.#result(node);
            const refusal = this.#refusalSoFar();
            return refusal === undefined ? result : Operand.of(refusal);
        } finally {
            this.#refusal = outerRefusal;
            this.#lambdaCalls = outerCalls;
            this.#lambdaCall = outerCall;
        }
    }

    /**
     * Refuses the Formula being evaluated: its result is the refusal, `#VALUE!` (`Value.refusal`), whatever the
     * functions and operators around it make of the Error Value returned here, so `IFERROR` cannot catch it
     * (ADR-0047; 2026-10-12, decided with the user: a refusal is never caught, anywhere).
     */
    refuse(): Operand {
        this.#refusal = Value.refusal;
        return Operand.of(Value.refusal);
    }

    /**
     * Refuses the Formula being evaluated with `#NAME?` (`Value.refusedName`): a call of a function Excel has and
     * ExSheet does not declare, or a declared Linked Table's bare name (2026-10-13, decided with the user). A
     * refusal by `refuse` in the same Formula comes before it.
     */
    refuseName(): Operand {
        this.#refusal ??= Value.refusedName;
        return Operand.of(Value.refusedName);
    }

    /** `refuse`, for a function that answers with a Value: the Formula is refused, and the refusal is returned to stand where the Value would. */
    refused(): Value {
        this.#refusal = Value.refusal;
        return Value.refusal;
    }

    /** The refusal of the Formula being evaluated, read after a computation that may have set it. */
    #refusalSoFar(): Value | undefined {
        return this.#refusal;
    }

    #result(node: Node): Operand {
        // The names a Formula reads stand around it: its last operation is still its own (ADR-0832).
        if (node.kind === 'let' && node.definesNames) return this.#let(node, calculation => this.#result(calculation));
        if (node.kind === 'binary' && (node.operator === '+' || node.operator === '-')) {
            const left = this.operand(node.left);
            const right = this.operand(node.right);
            if (isMulti(left) || isMulti(right)) return this.#elementwise(node.operator, left, right);
            return Operand.of(this.#binaryValues(node.operator, this.scalarOf(left), this.scalarOf(right), true));
        }
        const result = this.operand(node);
        // One Value in braces is that Value.
        if (isMulti(result) && !(result.kind === 'array' && result.arrayOf().isSingle)) return result;
        // A LAMBDA in a cell that does not call it, as its page says (ADR-0845).
        if (result.kind === 'lambda') return Operand.ofError('#CALC!');
        const value = this.scalarOf(result);
        return Operand.of(value === undefined ? Value.fromNumber(0) : value);
    }

    /** An operand read whole, as an array: a range's cells, a Linked Table's column, or one Value. */
    toArray(operand: Operand): ValueArray {
        switch (operand.kind) {
            case 'array':
                return operand.arrayOf();
            case 'area': {
                const area = operand.area;
                if (area.rows * area.columns > ValueArray.mostCells) return ValueArray.single(Value.fromError('#NUM!'));
                const array = new ValueArray(area.rows, area.columns);
                const cells = operand.cellsOf();
                for (const address of cells.nonBlankIn(area)) array.set(address.row - area.row1, address.column - area.column1, cells.read(address));
                return array;
            }
            case 'column': {
                const column = operand.columnOf();
                if (column.length === 0) return ValueArray.single(Value.fromError('#VALUE!'));
                const values = new ValueArray(column.length, 1);
                for (let i = 0; i < column.length; i++) values.set(i, 0, column[i]);
                return values;
            }
            case 'scalar':
            case 'missing':
            case 'threeD':
            case 'lambda':
            case 'union':
                return ValueArray.single(this.scalarOf(operand));
            default:
                throw new Error(`Internal: ${String(operand.kind)} is no kind of operand.`);
        }
    }

    /** An operator applied element by element, the two arrays broadcast as Excel broadcasts them (ADR-0125). */
    #elementwise(op: string, leftOperand: Operand, rightOperand: Operand): Operand {
        const left = this.toArray(leftOperand);
        const right = this.toArray(rightOperand);
        const rows = left.rows === 1 ? right.rows : right.rows === 1 ? left.rows : Math.max(left.rows, right.rows);
        const columns = left.columns === 1 ? right.columns : right.columns === 1 ? left.columns : Math.max(left.columns, right.columns);
        if (rows * columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
        const result = new ValueArray(rows, columns);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < columns; c++) result.set(r, c, this.#binaryValues(op, left.broadcast(r, c), right.broadcast(r, c), false));
        }
        return Operand.ofArray(result);
    }

    /** A function of one Value applied to each Value of an operand that holds several. */
    #map(operand: Operand, each: (value: Value | undefined) => Value): Operand {
        if (!isMulti(operand)) return Operand.of(each(this.scalarOf(operand)));
        const source = this.toArray(operand);
        const result = new ValueArray(source.rows, source.columns);
        for (let r = 0; r < source.rows; r++) {
            for (let c = 0; c < source.columns; c++) result.set(r, c, each(source.at(r, c)));
        }
        return Operand.ofArray(result);
    }

    /**
     * What a node evaluates to. Operators, parentheses and the `LET` names read are computed in a loop with a
     * stack of their own (`#operator`), so the evaluator's recursion goes only through calls and `LET`s, which
     * the parser bounds.
     */
    operand(node: Node): Operand {
        switch (node.kind) {
            case 'binary':
            case 'parentheses':
            case 'unary':
            case 'percent':
                return this.#operator(node);
            case 'name':
                return node.binding === undefined ? this.#leaf(node) : this.#operator(node);
            case 'let':
            case 'function':
            case 'invoke':
                return this.#deeper(node);
            case 'lambda':
                return Operand.ofLambda({ node, scope: new Map(this.#bindings) });
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'missing':
            case 'reference':
            case 'structuredReference':
            case 'intersection':
            case 'range':
            case 'union':
            case 'single':
            case 'array':
                return this.#leaf(node);
            default:
                return unreachableNode(node);
        }
    }

    /** A `LET` or a call; inside a `LAMBDA`'s own call one level deeper, and refused past `mostLambdaLevels` (ADR-0845). */
    #deeper(node: LetNode | FunctionNode | InvokeNode): Operand {
        if (this.#levels === 0) return this.#within(node);
        if (this.#levels >= mostLambdaLevels) return this.refuse();
        this.#levels++;
        try {
            return this.#within(node);
        } finally {
            this.#levels--;
        }
    }

    #within(node: LetNode | FunctionNode | InvokeNode): Operand {
        return node.kind === 'let' ? this.#let(node) : node.kind === 'function' ? this.#call(node) : this.#invoke(node);
    }

    /**
     * A `LAMBDA` called (ADR-0845). Refused, as no page says: what is no `LAMBDA` called, a name of a function Excel has
     * and ExSheet does not declare, a 3D Reference given, and `()` after one that must be given one.
     */
    #invoke(node: InvokeNode): Operand {
        if (node.callee.kind === 'name' && isUndeclaredExcelFunction(node.callee.name)) return this.refuseName();
        const callee = this.operand(node.callee).lambda;
        if (callee === undefined) return this.refuse();
        if (node.arguments.length === 0 && callee.node.required === 1) return this.refuse();
        const args = node.arguments.map(argument => this.operand(argument));
        return args.some(argument => argument.kind === 'threeD') ? this.refuse() : this.apply(callee, args);
    }

    /**
     * What `lambda` answers for the arguments, a parameter left out left empty: more of them than its parameters, or
     * fewer than it asks for, is `#VALUE!`, as its page says. Its calculation reads the names in scope where the `LAMBDA` stands, and its parameters. Once the Formula
     * is refused no call is made: nothing it could answer would show.
     */
    apply(lambda: Lambda, args: readonly Operand[]): Operand {
        const { parameters, required, calculation } = lambda.node;
        if (args.length < required || args.length > parameters.length) return Operand.ofError('#VALUE!');
        if (this.#refusal?.error === '#VALUE!') return Operand.of(this.#refusal);
        if (++this.#lambdaCalls > mostLambdaCalls || this.#levels >= mostLambdaLevels) return this.refuse();
        const outer = { bindings: this.#bindings, outOfScope: this.#bindingsOutOfScope, call: this.#lambdaCall };
        this.#bindings = new Map(lambda.scope);
        parameters.forEach((parameter, i) => this.#bindings.set(parameter, { value: i < args.length ? elementAt(args, i) : Operand.missing }));
        this.#bindingsOutOfScope = new Map();
        this.#lambdaCall = this.#lambdaCalls;
        this.#levels++;
        try {
            return this.operand(calculation);
        } finally {
            this.#levels--;
            this.#bindings = outer.bindings;
            this.#bindingsOutOfScope = outer.outOfScope;
            this.#lambdaCall = outer.call;
        }
    }

    /**
     * An argument that asks for a function of `count` arguments (ADR-0845): a `LAMBDA`, of any count, or the name of one
     * of those `namedFunction` finds, which is the `LAMBDA` that calls it. Anything else is refused, one left empty included.
     */
    functionOf(argument: Node, count: number): Lambda | Operand {
        if (argument.kind === 'name' && argument.binding === undefined) {
            const definition = namedFunction(argument.name);
            if (definition === undefined) return this.refuse();
            if (count < definition.minimumArguments || count > definition.maximumArguments) return Operand.ofError('#VALUE!');
            const parameters = Array.from({ length: count }, (_, i) => new LetBinding(`_${String(i)}`, true));
            const call = new FunctionNode(definition.name, parameters.map(p => new NameNode(p.name, argument.position, p)), definition);
            return { node: new LambdaNode(parameters, count, call), scope: new Map() };
        }
        const { lambda } = this.operand(argument);
        return lambda === undefined ? this.refuse() : lambda;
    }

    /** Whether an argument is left empty where it is read, a `LAMBDA`'s parameter as its call left it (`MissingNode.isEmpty`). */
    isLeftEmpty(argument: Node): boolean {
        return MissingNode.isEmpty(argument, parameter => this.#bindings.get(parameter)?.value?.kind === 'missing');
    }

    /** A draw as a call of a `LAMBDA` reads it: each call draws its own, the next after the last's (ADR-0845). */
    drawInCall(draw: bigint): bigint {
        return this.#lambdaCall === 0 ? draw : nthOf(draw, this.#lambdaCall);
    }

    /** A call: the application's code for a Custom Function (ADR-0843), `#NAME?` for any other name outside the declared set, refused where Excel has the function and ExSheet does not. */
    #call(f: FunctionNode): Operand {
        const definition = f.function;
        if (definition === undefined) {
            const custom = this.cells.customFunction(f.name);
            if (custom !== undefined) return callCustom(new FunctionCall(this, f.arguments, f.place, unaskedThreeD), custom);
            return isUndeclaredExcelFunction(f.name) ? this.refuseName() : Operand.ofError('#NAME?');
        }
        if (spanWhereOneSheetIsAsked(f)) return Operand.ofError('#VALUE!');
        // Only an argument that may hold several Values is computed before the function asks for it.
        const count = f.arguments.length;
        const lifting = f.arguments.map((_, i) => liftedAs(definition, i, count));
        if (f.arguments.every((a, i) => !isApplied(lifting[i]) || isSurelyOne(a))) return definition.invoke(new FunctionCall(this, f.arguments, f.place, definition.threeD));
        const computed = new CallArguments(this, f.arguments);
        const over = f.arguments.some((a, i) => {
            if (!isApplied(lifting[i]) || isSurelyOne(a)) return false;
            const given = computed.compute(i);
            return holdsSeveral(given) && (lifting[i] === 'each' || (given.kind === 'array' && !given.isSpillRange));
        });
        return over ? this.#lifted(f, definition, lifting, computed)
            : definition.invoke(new FunctionCall(this, f.arguments, f.place, definition.threeD, computed));
    }

    /**
     * A call given an array where it wants one Value (ADR-0836): the function applied to each Value, the arrays paired as an
     * operator pairs them, and its answers an array. An element is an ordinary call: a range's Value is given as its cell, so
     * a blank or a number in it is read as it would be alone. An empty cell handed on is 0 in the array, as in Excel's
     * `MIN(IF(…))`. Refused where an element would itself be several Values, which Excel's arrays do not hold either.
     */
    #lifted(f: FunctionNode, definition: FunctionDefinition, lifting: readonly Lifted[], computed: CallArguments): Operand {
        let shape: Shape = { rows: 1, columns: 1 };
        const over = new Map<number, Operand>();
        for (const [i, as] of lifting.entries()) {
            if (as === 'whole') continue;
            const given = computed.read(i);
            // Not computed for one element and left for another: a refusal in it is the Formula's.
            if (this.#refusalSoFar() !== undefined) return this.#refusalAgain();
            if (as === 'eachOfArray' && (given.kind === 'area' || given.isSpillRange)) continue;
            if (!holdsSeveral(given)) continue;
            const extent = extentOf(given);
            const both = paired(shape, extent);
            if (extent === undefined || both === undefined || both.rows * both.columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
            shape = both;
            over.set(i, given);
        }
        const result = new ValueArray(shape.rows, shape.columns);
        for (let r = 0; r < shape.rows; r++) {
            for (let c = 0; c < shape.columns; c++) {
                const element = new Map<number, Operand>();
                for (const [i, given] of over) element.set(i, elementOf(given, r, c));
                const answer = definition.invoke(new FunctionCall(this, f.arguments, f.place, definition.threeD, computed.at(element)));
                if (holdsSeveral(answer) || answer.keptBlank) return this.refuse();
                const value = this.scalarOf(answer);
                if (this.#refusalSoFar() !== undefined) return this.#refusalAgain();
                result.set(r, c, value === undefined ? Value.fromNumber(0) : value);
            }
        }
        return Operand.ofArray(result);
    }

    #refusalAgain(): Operand {
        const refusal = this.#refusal;
        if (refusal === undefined) throw new Error('Internal: nothing refused the Formula.');
        return Operand.of(refusal);
    }

    /** A node evaluated before anything asks for it, and the refusal that computing it was: the Formula's only once it is read. */
    ahead(node: Node): Ahead {
        const before = this.#refusal;
        this.#refusal = undefined;
        try {
            const operand = this.operand(node);
            return { operand, refusal: this.#refusalSoFar() };
        } finally {
            this.#refusal = before;
        }
    }

    /** What `ahead` computed, now read: its refusal is the Formula's. */
    readAhead(ahead: Ahead): Operand {
        if (ahead.refusal === Value.refusal) this.#refusal = ahead.refusal;
        else if (ahead.refusal !== undefined) this.#refusal ??= ahead.refusal;
        return ahead.operand;
    }

    /** A node that holds no other to compute: a constant, a Reference, a Linked Table's column, or a name nothing binds. */
    #leaf(node: Node): Operand {
        switch (node.kind) {
            case 'number': return Operand.of(Value.fromNumber(node.number));
            case 'text': return Operand.of(Value.fromText(node.text));
            case 'boolean': return Operand.of(Value.fromBoolean(node.value));
            case 'error': return node === ErrorNode.refusal ? this.refuse() : Operand.ofError(node.error);
            case 'missing': return Operand.missing;
            case 'reference': {
                const reference = wrapReference(node.reference, this.offset.rows, this.offset.columns);
                if (reference.lastSheetName !== undefined) {
                    // A 3D Reference is its rectangle on every Sheet of its span; one that names a Sheet the
                    // Workbook lacks is #NAME?, and its spill #REF!, as Excel answered (ADR-0331 §7, ticket 12).
                    if (reference.spilled) return Operand.ofError('#REF!');
                    if (reference.sheetName === undefined) throw new Error('Internal: a 3D Reference names the Sheet that starts its span.');
                    const sheets = this.cells.resolveSpan(reference.sheetName, reference.lastSheetName);
                    return sheets === undefined ? Operand.ofError('#NAME?') : Operand.ofThreeD(reference.area, sheets);
                }
                // A Reference reads the Sheet its qualifier names; a name no Sheet of the Workbook has names nothing (ADR-0046, ADR-0331).
                const sheet = this.cells.resolve(reference.sheetName);
                if (sheet === undefined) return Operand.ofError('#REF!');
                if (reference.spilled) return sheet.spill(new CellAddress(reference.row1, reference.column1));
                return Operand.ofArea(reference.area, sheet);
            }
            case 'structuredReference': {
                // A Linked Table is read by its columns alone (ADR-0049); a Sheet Table's cells stand in a structured reference's place (ADR-0833).
                const { table, columnAlone } = node.structured;
                if (columnAlone !== undefined) return this.cells.tableColumn(table, columnAlone);
                return this.cells.isLinkedTable(table) ? this.refuseName() : Operand.ofError('#NAME?');
            }
            case 'name':
                return this.#namesLinkedTable(node) ? this.refuseName() : Operand.ofError('#NAME?');
            case 'intersection':
                if (this.#namesLinkedTable(node)) return this.refuseName();
                return namesRead(node).length === 0 ? this.#joined(node.left, node.right, sharedArea) : Operand.ofError('#NAME?');
            case 'range':
                return this.#joined(node.left, node.right, boundingArea);
            case 'union':
                return this.#union(node.parts);
            case 'single':
                return this.#single(this.operand(node.operand));
            case 'array':
                return Operand.ofConstant(node.array);
            case 'let':
            case 'lambda':
            case 'invoke':
            case 'function':
            case 'parentheses':
            case 'unary':
            case 'percent':
            case 'binary':
                throw new Error(`Internal: no evaluation for ${node.kind} as a leaf.`);
            default:
                return unreachableNode(node);
        }
    }

    /**
     * The rectangle `join` makes of two operands' (ADR-0834): the cells they share, `#NULL!` for none, or those from one to the
     * other. The first Error Value of the two is the answer; on two Sheets, or of what is no one rectangle, it is refused.
     */
    #joined(leftNode: Node, rightNode: Node, join: (a: Area, b: Area) => Area | undefined): Operand {
        const left = this.operand(leftNode);
        if (left.isError) return left;
        const right = this.operand(rightNode);
        if (right.isError) return right;
        // Excel answers so for a 3D Reference on either side (ADR-0331 §7).
        if (left.kind === 'threeD' || right.kind === 'threeD') return Operand.ofError('#VALUE!');
        if (left.kind !== 'area' || right.kind !== 'area' || left.cells !== right.cells) return this.refuse();
        const area = join(left.area, right.area);
        return area === undefined ? Operand.ofError('#NULL!') : left.sameSheet(area);
    }

    #union(nodes: readonly Node[]): Operand {
        const parts: Operand[] = [];
        for (const node of nodes) {
            const part = this.operand(node);
            if (part.isError) return part;
            if (part.kind === 'union') parts.push(...part.partsOf());
            else if (part.kind === 'area') parts.push(part);
            else return this.refuse();
        }
        return Operand.ofUnion(parts);
    }

    /**
     * `@` (ADR-0834): a range's cell on the Formula's row, or column for a range of one row, `#VALUE!` where it has none there;
     * an array's first Value; one Value as it is.
     */
    #single(operand: Operand): Operand {
        switch (operand.kind) {
            case 'scalar':
            case 'missing':
                return operand;
            case 'area': {
                const { row1, column1, row2, column2, isSingleCell } = operand.area;
                if (isSingleCell) return operand;
                if (this.self === undefined) return this.refuse();
                const { row, column } = this.self;
                if (column1 === column2 && row >= row1 && row <= row2) return operand.sameSheet(new Area(row, column1, row, column1));
                if (row1 === row2 && column >= column1 && column <= column2) return operand.sameSheet(new Area(row1, column, row1, column));
                return Operand.ofError('#VALUE!');
            }
            case 'array':
                // A Spill Range's cells have a place, which its Values do not say.
                return operand.isSpillRange ? this.refuse() : Operand.ofScalar(operand.arrayOf().at(0, 0)).withKeptBlank();
            case 'column':
                return operand.columnOf().length === 1 ? operand : this.refuse();
            case 'threeD':
            case 'union':
            // No page says what a LAMBDA read as a Value is (ADR-0845).
            case 'lambda':
                return this.refuse();
            default:
                throw new Error('Internal: no kind of operand.');
        }
    }

    /** Whether an unbound name, or a side of an intersection, is a declared Linked Table's bare name (ADR-0049). */
    #namesLinkedTable(node: Node): boolean {
        if (node.kind === 'name') return node.binding === undefined && this.cells.isLinkedTable(node.name);
        if (node.kind === 'intersection') return this.#namesLinkedTable(node.left) || this.#namesLinkedTable(node.right);
        if (node.kind === 'parentheses') return this.#namesLinkedTable(node.inner);
        return false;
    }

    /**
     * An operand used as one Value: a single cell is read; a rectangle of more than one cell refuses the Formula
     * (`refused`): what wants one Value is applied to each Value of it before this (ADR-0836), and where it is not,
     * ExSheet will not pick one cell of it silently. An empty argument is blank. A 3D Reference is `#REF!` where it is written, and `#VALUE!` where a
     * function handed it on, as Excel answered (ADR-0331 §7).
     */
    scalarOf(operand: Operand): Value | undefined {
        switch (operand.kind) {
            case 'scalar':
                return operand.scalar;
            case 'area':
                return operand.area.isSingleCell ? operand.cellsOf().read(new CellAddress(operand.area.row1, operand.area.column1)) : this.refused();
            case 'column': {
                const column = operand.columnOf();
                return column.length === 1 ? column[0] : this.refused();
            }
            case 'array': {
                const array = operand.arrayOf();
                return array.isSingle ? array.at(0, 0) : this.refused();
            }
            case 'threeD':
                return Value.fromError(operand.handedOn ? '#VALUE!' : '#REF!');
            case 'union':
                return this.refused();
            case 'missing':
                return undefined;
            case 'lambda':
                // No page says what a LAMBDA read as a Value is (ADR-0845).
                return this.refused();
            default:
                throw new Error(`Internal: ${String(operand.kind)} is no kind of operand.`);
        }
    }

    /** The Values of a range that are not blank, in order: row-major for cells, top to bottom for a Linked Table's column. */
    *rangeValues(range: Operand): Generator<Value> {
        switch (range.kind) {
            case 'area': {
                const cells = range.cellsOf();
                for (const address of cells.nonBlankIn(range.area)) yield readNonBlank(cells, address);
                return;
            }
            case 'column':
                for (const value of range.columnOf()) {
                    if (value !== undefined) yield value;
                }
                return;
            case 'array':
                yield* range.arrayOf().nonBlank();
                return;
            case 'threeD':
                // Sheet by Sheet in tab order, each row-major (ADR-0331 §7).
                for (const sheet of range.sheetsOf()) {
                    for (const address of sheet.nonBlankIn(range.area)) yield readNonBlank(sheet, address);
                }
                return;
            case 'union':
                for (const part of range.partsOf()) yield* this.rangeValues(part);
                return;
            case 'scalar':
            case 'missing':
            case 'lambda':
                throw new RangeError('Not a range.');
            default:
                throw new Error(`Internal: ${String(range.kind)} is no kind of operand.`);
        }
    }

    scalar(node: Node): Value | undefined {
        return this.scalarOf(this.operand(node));
    }

    /**
     * `LET` (ADR-0181): its calculation, with its names in scope. A binding is computed when its name is first
     * read and at most once, every read giving that one Value; one never read is never computed.
     */
    #let(let_: LetNode, compute: (calculation: Node) => Operand = calculation => this.operand(calculation)): Operand {
        const outer = let_.bindings.map(binding => {
            const slot = this.#bindings.get(binding);
            this.#bindings.set(binding, { value: undefined });
            return slot;
        });
        try {
            return compute(let_.calculation);
        } finally {
            outer.forEach((slot, i) => {
                const binding = let_.bindings[i];
                if (binding === undefined) throw new Error('Internal: a LET lost a binding.');
                if (slot === undefined) this.#bindings.delete(binding);
                else this.#bindings.set(binding, slot);
            });
        }
    }

    #negate(op: '+' | '-', value: Value | undefined): Value {
        const operand = this.toNumber(value);
        if (typeof operand !== 'number') return Value.fromError(operand);
        return Value.fromNumber(op === '-' ? -operand : operand);
    }

    #percent(value: Value | undefined): Value {
        const operand = this.toNumber(value);
        return typeof operand !== 'number' ? Value.fromError(operand) : numberValue(operand / 100);
    }

    /**
     * Operators, parentheses and the `LET` names read, computed with a stack of their own rather than by
     * recursion, so that a chain as long as Excel accepts, parentheses and signs as deep as the parser reads,
     * or a chain of names each bound to the one before, never deepen the call stack. A name's binding is
     * computed where it is first read and at most once; it is out of scope while its value is computed.
     */
    #operator(top: Node): Operand {
        const work: Step[] = [{ node: top, operands: false }];
        const done: Operand[] = [];
        // The bindings taken out of scope while their value is computed: put back if anything throws.
        const computing: LetBinding[] = [];
        try {
            for (let step = work.pop(); step !== undefined; step = work.pop()) {
                if (step.operands) this.#combine(step.node, done, computing);
                else this.#expand(step.node, work, done, computing);
            }
        } finally {
            this.#putBack(computing);
        }
        return pop(done);
    }

    /** Puts the bindings taken out of scope while their value was computed back in scope. */
    #putBack(computing: readonly LetBinding[]): void {
        for (const binding of computing) {
            const slot = this.#bindingsOutOfScope.get(binding);
            if (slot === undefined) throw new Error('Internal: a binding out of scope lost its slot.');
            this.#bindings.set(binding, slot);
            this.#bindingsOutOfScope.delete(binding);
        }
    }

    /** Puts a node's operands on the work stack, after itself, or computes a node that holds none of those. */
    #expand(node: Node, work: Step[], done: Operand[], computing: LetBinding[]): void {
        switch (node.kind) {
            case 'parentheses':
                // A 3D Reference in parentheses is #NAME?, as Excel answered =(Sheet1:Sheet3!B2) (ADR-0331 §7).
                if (node.inner.kind === 'reference' && node.inner.reference.isThreeD) {
                    done.push(Operand.ofError('#NAME?'));
                    return;
                }
                work.push({ node: node.inner, operands: false });
                return;
            case 'unary':
            case 'percent':
                work.push({ node, operands: true }, { node: node.operand, operands: false });
                return;
            case 'binary':
                work.push({ node, operands: true }, { node: node.right, operands: false }, { node: node.left, operands: false });
                return;
            case 'name': {
                const binding = node.binding;
                if (binding === undefined) {
                    done.push(this.operand(node));
                    return;
                }
                // Read: the Value once computed; else computed now, out of scope while it is.
                const slot = this.#bindings.get(binding);
                if (slot === undefined) {
                    done.push(Operand.ofError('#NAME?'));
                    return;
                }
                if (slot.value !== undefined) {
                    done.push(slot.value);
                    return;
                }
                this.#bindings.delete(binding);
                this.#bindingsOutOfScope.set(binding, slot);
                computing.push(binding);
                work.push({ node, operands: true }, { node: binding.value, operands: false });
                return;
            }
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
            case 'missing':
            case 'reference':
            case 'structuredReference':
            case 'let':
            case 'lambda':
            case 'invoke':
            case 'intersection':
            case 'range':
            case 'union':
            case 'single':
            case 'array':
            case 'function':
                done.push(this.operand(node));
                return;
            default:
                return unreachableNode(node);
        }
    }

    /** Computes a node from its operands' results, on top of the stack of results. */
    #combine(node: Node, done: Operand[], computing: LetBinding[]): void {
        switch (node.kind) {
            case 'unary': {
                const operator = node.operator;
                done.push(this.#map(pop(done), value => this.#negate(operator, value)));
                return;
            }
            case 'percent':
                done.push(this.#map(pop(done), value => this.#percent(value)));
                return;
            case 'binary': {
                const right = pop(done);
                const left = pop(done);
                done.push(isMulti(left) || isMulti(right)
                    ? this.#elementwise(node.operator, left, right)
                    : Operand.of(this.#binaryValues(node.operator, this.scalarOf(left), this.scalarOf(right), false)));
                return;
            }
            case 'name': {
                const binding = node.binding;
                if (binding === undefined) throw new Error('Internal: an unbound name has no operands to combine.');
                const slot = this.#bindingsOutOfScope.get(binding);
                if (slot === undefined) throw new Error('Internal: a binding computed lost its slot.');
                this.#bindingsOutOfScope.delete(binding);
                computing.splice(computing.indexOf(binding), 1);
                this.#bindings.set(binding, slot);
                // A name bound to a 3D Reference hands it on, as LET's did in Excel (ADR-0331 §7).
                const value = pop(done).handOn();
                slot.value = value;
                done.push(value);
                return;
            }
            case 'array':
            case 'boolean':
            case 'error':
            case 'function':
            case 'intersection':
            case 'invoke':
            case 'lambda':
            case 'range':
            case 'union':
            case 'single':
            case 'let':
            case 'missing':
            case 'number':
            case 'parentheses':
            case 'reference':
            case 'structuredReference':
            case 'text':
                throw new Error(`Internal: ${node.kind} has no operands to combine.`);
            default:
                throw new Error(`Internal: ${String(node)} is no kind of node.`);
        }
    }

    #binaryValues(op: string, left: Value | undefined, right: Value | undefined, finalOperation: boolean): Value {
        switch (op) {
            case '&':
                if (left?.isError === true) return left;
                if (right?.isError === true) return right;
                return Value.fromText(this.toText(left) + this.toText(right));
            case '=':
            case '<>':
            case '<':
            case '>':
            case '<=':
            case '>=': {
                if (left?.isError === true) return left;
                if (right?.isError === true) return right;
                const order = compareValues(left, right, approximatelyEqual);
                switch (op) {
                    case '=': return Value.fromBoolean(order === 0);
                    case '<>': return Value.fromBoolean(order !== 0);
                    case '<': return Value.fromBoolean(order < 0);
                    case '>': return Value.fromBoolean(order > 0);
                    case '<=': return Value.fromBoolean(order <= 0);
                    case '>=': return Value.fromBoolean(order >= 0);
                }
            }
            default:
                break;
        }

        const a = this.toNumber(left);
        if (typeof a !== 'number') return Value.fromError(a);
        const b = this.toNumber(right);
        if (typeof b !== 'number') return Value.fromError(b);
        switch (op) {
            case '+': return numberValue(finalOperation ? finalAdd(a, b) : a + b);
            case '-': return numberValue(finalOperation ? finalAdd(a, -b) : a - b);
            case '*': return numberValue(a * b);
            case '/': return b === 0 ? Value.fromError('#DIV/0!') : numberValue(a / b);
            case '^': {
                if (a === 0 && b === 0) return Value.fromError('#NUM!');
                if (a === 0 && b < 0) return Value.fromError('#DIV/0!');
                const raised = power(a, b);
                return raised === undefined ? Value.fromError('#NUM!') : numberValue(raised);
            }
            default: throw new Error(`Internal: no operator ${op}.`);
        }
    }

    /**
     * Excel's coercion of an operand to a number: a blank is 0, a boolean 1 or 0, text that reads as a typed
     * number would under the Sheet's culture is that number, other text is `#VALUE!`.
     */
    toNumber(value: Value | undefined): NumberOrError {
        if (value === undefined) return 0;
        switch (value.kind) {
            case 'number': return value.number;
            case 'boolean': return value.boolean ? 1 : 0;
            case 'error': return value.error;
            case 'text': {
                const parsed = parseNumber(value.text, this.culture);
                return parsed === undefined ? '#VALUE!' : parsed;
            }
            default: throw new Error(`Internal: ${String(value.kind)} is no kind of Value.`);
        }
    }

    /** Excel's coercion to text: a blank is empty, a number is written as Excel writes one into text under the Sheet's culture. */
    toText(value: Value | undefined): string {
        if (value === undefined) return '';
        switch (value.kind) {
            case 'text': return value.text;
            case 'number': return writtenText(value.number, this.culture);
            case 'boolean': return value.boolean ? 'TRUE' : 'FALSE';
            case 'error': return value.error;
            default: throw new Error(`Internal: ${String(value.kind)} is no kind of Value.`);
        }
    }
}

/** An argument computed before the function asks for it (`Evaluator.ahead`). */
interface Ahead { readonly operand: Operand; readonly refusal: Value | undefined }

/** The arguments of one call, each computed at most once, for every element the call is applied to (ADR-0836). */
class CallArguments implements ComputedArguments {
    readonly #evaluator: Evaluator;
    readonly #nodes: readonly Node[];
    readonly #ahead: (Ahead | undefined)[] = [];

    constructor(evaluator: Evaluator, nodes: readonly Node[]) {
        this.#evaluator = evaluator;
        this.#nodes = nodes;
    }

    /** Argument `index`, computed and not yet read. */
    compute(index: number): Operand {
        return this.#computed(index).operand;
    }

    read(index: number): Operand {
        return this.#evaluator.readAhead(this.#computed(index));
    }

    /** These arguments with `element` in place of the arrays the call is applied over. */
    at(element: ReadonlyMap<number, Operand>): ComputedArguments {
        return { read: index => element.get(index) ?? this.read(index) };
    }

    #computed(index: number): Ahead {
        const known = this.#ahead[index];
        if (known !== undefined) return known;
        const node = this.#nodes[index];
        if (node === undefined) throw new Error(`Internal: argument ${String(index)} of ${String(this.#nodes.length)} is read.`);
        const ahead = this.#evaluator.ahead(node);
        this.#ahead[index] = ahead;
        return ahead;
    }
}

function isApplied(lifted: Lifted | undefined): boolean {
    return lifted === 'each' || lifted === 'eachOfArray';
}

/** Whether an operand is more than one Value, or a Spill Range or a Linked Table's column, whatever its size; one Value in braces is that Value. */
function holdsSeveral(operand: Operand): boolean {
    return isMulti(operand) && (operand.kind !== 'array' || operand.isSpillRange || !operand.arrayOf().isSingle);
}

function extentOf(operand: Operand): Shape | undefined {
    switch (operand.kind) {
        case 'area': return { rows: operand.area.rows, columns: operand.area.columns };
        case 'column': return { rows: Math.max(1, operand.columnOf().length), columns: 1 };
        case 'array': return { rows: operand.arrayOf().rows, columns: operand.arrayOf().columns };
        case 'scalar':
        case 'missing':
        case 'threeD':
        case 'union':
        case 'lambda':
            return undefined;
        default: throw new Error('Internal: no kind of operand.');
    }
}

/** The element at `row`, `column` of what a call is applied over, paired as `ValueArray.broadcast` pairs: a range's is its cell. */
function elementOf(operand: Operand, row: number, column: number): Operand {
    switch (operand.kind) {
        case 'area': {
            const area = operand.area;
            const r = area.rows === 1 ? 0 : row;
            const c = area.columns === 1 ? 0 : column;
            if (r >= area.rows || c >= area.columns) return Operand.ofError('#N/A');
            return operand.sameSheet(new Area(area.row1 + r, area.column1 + c, area.row1 + r, area.column1 + c));
        }
        case 'column': {
            const values = operand.columnOf();
            // A column of no rows is #VALUE!, as an operator reads it.
            if (values.length === 0) return Operand.ofError('#VALUE!');
            const r = values.length === 1 ? 0 : row;
            return r < values.length ? Operand.ofScalar(values[r]) : Operand.ofError('#N/A');
        }
        case 'array': {
            const value = Operand.ofScalar(operand.arrayOf().broadcast(row, column));
            return operand.keptBlank ? value.withKeptBlank() : value;
        }
        case 'scalar':
        case 'missing':
        case 'threeD':
        case 'union':
        case 'lambda':
            throw new Error(`Internal: a ${operand.kind} holds no elements.`);
        default: throw new Error('Internal: no kind of operand.');
    }
}

/** The smallest rectangle that holds both. */
function boundingArea(a: Area, b: Area): Area {
    return new Area(Math.min(a.row1, b.row1), Math.min(a.column1, b.column1), Math.max(a.row2, b.row2), Math.max(a.column2, b.column2));
}

/** Whether an operand holds more than one Value: a range of several cells, a Linked Table's column of several, or an array. */
export function isMulti(operand: Operand): boolean {
    switch (operand.kind) {
        case 'area': return !operand.area.isSingleCell;
        case 'column': return operand.columnOf().length !== 1;
        case 'array': return true;
        case 'scalar':
        case 'missing':
        case 'threeD':
        case 'lambda':
        case 'union':
            return false;
        default: throw new Error(`Internal: ${String(operand.kind)} is no kind of operand.`);
    }
}

/** A result that is not a finite double is `#NUM!`, as in Excel. */
export function numberValue(result: number): Value {
    return Number.isFinite(result) ? Value.fromNumber(result) : Value.fromError('#NUM!');
}

/**
 * Excel's comparison: a blank is the empty value of the other side's kind (0, "" or FALSE); numbers sort before
 * text, and text before booleans; numbers compare exactly, unless `equalNumbers` says two are equal (the
 * comparison operators compare at Excel's precision); text compares as Excel collates it (`compareText`).
 */
export function compareValues(left: Value | undefined, right: Value | undefined, equalNumbers?: (a: number, b: number) => boolean): number {
    if (left === undefined && right === undefined) return 0;
    const a = left ?? emptyOf(defined(right).kind);
    const b = right ?? emptyOf(a.kind);
    if (a.kind !== b.kind) return Math.sign(rank(a) - rank(b));
    switch (a.kind) {
        case 'number':
            if (equalNumbers?.(a.number, b.number) === true) return 0;
            return a.number < b.number ? -1 : a.number > b.number ? 1 : 0;
        case 'text': return compareText(a.text, b.text);
        case 'boolean':
        case 'error':
            return Math.sign(Number(a.boolean) - Number(b.boolean));
        default: throw new Error(`Internal: ${String(a.kind)} is no kind of Value.`);
    }
}

function rank(value: Value): number {
    return value.kind === 'number' ? 0 : value.kind === 'text' ? 1 : 2;
}

function emptyOf(kind: Value['kind']): Value {
    return kind === 'text' ? Value.fromText('') : kind === 'boolean' ? Value.fromBoolean(false) : Value.fromNumber(0);
}

function defined(value: Value | undefined): Value {
    if (value === undefined) throw new Error('Internal: one side of a comparison is a Value.');
    return value;
}

function readNonBlank(cells: CellReader, address: CellAddress): Value {
    const value = cells.read(address);
    if (value === undefined) throw new Error(`Internal: ${address.toString()} was listed as not blank.`);
    return value;
}

function pop<T>(stack: T[]): T {
    const top = stack.pop();
    if (top === undefined) throw new Error('Internal: the evaluator popped an empty stack.');
    return top;
}

/** Excel has no Custom Function of ExSheet's to say what a 3D Reference is to it: the Formula is refused (ADR-0843). */
function unaskedThreeD(): ThreeDArgument {
    return 'unasked';
}

/**
 * Whether a 3D Reference is written as an argument where the function asks for a range of one Sheet: the call
 * is `#VALUE!` before anything of it is read, as Excel's `SUMIF(Sheet1:Sheet3!B2,">0")` is (ADR-0331 §7).
 */
function spanWhereOneSheetIsAsked(f: FunctionNode): boolean {
    const policy = f.function?.threeD;
    if (policy === undefined) return false;
    return f.arguments.some((argument, i) => argument.kind === 'reference' && argument.reference.isThreeD && policy(i, f.arguments.length) === 'oneSheet');
}

function unreachableNode(node: never): never {
    throw new Error(`Internal: no evaluation for ${String(node)}.`);
}
