// A call of a Custom Function (ADR-0843; C#'s Functions.Custom.cs): its arguments read as Excel's own functions read theirs,
// left to right, before the application's code is called; and what that code answers taken as an Operand, or refused.
import type { CustomArgument, CustomFunctionCall, DeclaredCustomFunction } from '../../custom-function';
import { elementAt } from '../../must';
import { Value, type ErrorValue } from '../../value';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { ValueArray } from '../value-array';
import { arrayArgument } from './arrays';
import { numberArgument, scalarArgument, textArgument, truthOf } from './shared';
import { textLimit } from './text';

/** What one argument was read as, or that it was left out. */
type Read =
    | { readonly takes: 'number'; readonly number: number }
    | { readonly takes: 'text'; readonly text: string }
    | { readonly takes: 'boolean'; readonly boolean: boolean }
    | { readonly takes: 'value'; readonly value: Value | undefined }
    | { readonly takes: 'range'; readonly array: ValueArray }
    | { readonly takes: 'nothing' };

/** What the application's code answered, or what it threw. */
export type CustomAnswer = { readonly answer: unknown } | { readonly thrown: unknown };

/**
 * One call of `custom`: `#VALUE!` for a count of arguments it does not take, the first Error Value among the arguments that
 * take none, and otherwise what the application's code answers. What it throws refuses the Formula, as an answer that is
 * no Value does. `#GETTING_DATA` answered makes the Formula wait, as a Linked Table's column does (ADR-0049).
 */
export function callCustom(call: FunctionCall, custom: DeclaredCustomFunction): Operand {
    const { cells, self } = call.evaluator;
    if (call.count < custom.minimumArguments || call.count > custom.maximumArguments) return Operand.ofError('#VALUE!');
    const reads: Read[] = [];
    for (let i = 0; i < call.count; i++) {
        const read = readArgument(call, i, custom.argumentAt(i));
        if (read instanceof Operand) return read;
        reads.push(read);
    }
    const outcome = cells.runCustom(custom, new Reader(custom, reads));
    if ('thrown' in outcome) {
        cells.customFailed(custom, self, outcome.thrown);
        return call.evaluator.refuse();
    }
    const result = resultOf(outcome.answer);
    if (typeof result === 'string') {
        cells.customFailed(custom, self, new TypeError(`${custom.name} answered ${result} (ADR-0843).`));
        return call.evaluator.refuse();
    }
    if (result.isError && result.scalar?.error === '#GETTING_DATA') cells.waits();
    return result;
}

function readArgument(call: FunctionCall, index: number, argument: CustomArgument): Read | Operand {
    if (argument.optional === true && !call.has(index)) return { takes: 'nothing' };
    switch (argument.takes) {
        case 'number': {
            const number = numberArgument(call, index);
            return number instanceof Operand ? number : { takes: 'number', number };
        }
        case 'text': {
            const text = textArgument(call, index);
            return text instanceof Operand ? text : { takes: 'text', text };
        }
        case 'boolean': {
            const value = scalarArgument(call, index);
            if (value instanceof Operand) return value;
            const boolean = value === undefined ? false : truthOf(value);
            return boolean === undefined ? Operand.ofError('#VALUE!') : { takes: 'boolean', boolean };
        }
        case 'value': {
            const value = scalarArgument(call, index);
            if (!(value instanceof Operand)) return { takes: 'value', value };
            const error = value.scalar;
            return argument.takesErrors === true && error !== undefined && !error.isRefused ? { takes: 'value', value: error } : value;
        }
        case 'range': {
            const array = arrayArgument(call, index, true);
            if (array instanceof Operand) {
                const error = array.scalar;
                return argument.takesErrors === true && error !== undefined && !error.isRefused ? { takes: 'range', array: ValueArray.single(error) } : array;
            }
            if (argument.takesErrors !== true) {
                for (const value of array.nonBlank()) if (value.isError) return Operand.of(value);
            }
            return { takes: 'range', array };
        }
        default:
            throw new Error(`Internal: ${String(argument.takes)} is nothing an argument takes.`);
    }
}

/** The arguments of one call, as the application's code reads them. */
class Reader implements CustomFunctionCall {
    readonly #custom: DeclaredCustomFunction;
    readonly #reads: readonly Read[];

    constructor(custom: DeclaredCustomFunction, reads: readonly Read[]) {
        this.#custom = custom;
        this.#reads = reads;
    }

    get count(): number {
        return this.#reads.length;
    }

    has(index: number): boolean {
        const read = this.#reads[index];
        return read !== undefined && read.takes !== 'nothing';
    }

    number(index: number): number {
        const read = this.#at(index);
        return read.takes === 'number' ? read.number : this.#wrong(index, read, 'number');
    }

    text(index: number): string {
        const read = this.#at(index);
        return read.takes === 'text' ? read.text : this.#wrong(index, read, 'text');
    }

    boolean(index: number): boolean {
        const read = this.#at(index);
        return read.takes === 'boolean' ? read.boolean : this.#wrong(index, read, 'boolean');
    }

    value(index: number): Value | undefined {
        const read = this.#at(index);
        return read.takes === 'value' ? read.value : this.#wrong(index, read, 'value');
    }

    range(index: number): readonly (readonly (Value | undefined)[])[] {
        const array = this.#array(index, 'range');
        const values = array.all();
        return Array.from({ length: array.rows }, (_, r) => values.slice(r * array.columns, (r + 1) * array.columns));
    }

    numbers(index: number): readonly number[] {
        const numbers: number[] = [];
        for (const value of this.#array(index, 'numbers').nonBlank()) {
            if (value.isError) throw new TypeError(`Argument ${String(index)} of ${this.#custom.name} holds ${value.error}, which numbers(${String(index)}) cannot pass over: read it with range(${String(index)}).`);
            if (value.kind === 'number') numbers.push(value.number);
        }
        return numbers;
    }

    error(error: ErrorValue): Value {
        return Value.fromError(error);
    }

    #array(index: number, reader: string): ValueArray {
        const read = this.#at(index);
        return read.takes === 'range' ? read.array : this.#wrong(index, read, reader);
    }

    #at(index: number): Read {
        const read = this.#reads[index];
        return read === undefined ? { takes: 'nothing' } : read;
    }

    #wrong(index: number, read: Read, reader: string): never {
        if (read.takes === 'nothing') throw new RangeError(`Argument ${String(index)} of ${this.#custom.name} was left out: ask has(${String(index)}) before reading it.`);
        throw new TypeError(`Argument ${String(index)} of ${this.#custom.name} takes a ${read.takes}, which ${reader}(${String(index)}) does not read.`);
    }
}

/** The answer as an Operand, or in words what it is when it is no Value: read as an untyped application may answer. */
function resultOf(answer: unknown): Operand | string {
    if (!Array.isArray(answer)) {
        const value = valueOf(answer);
        return typeof value === 'string' ? value : Operand.of(value);
    }
    const rows: readonly unknown[] = answer;
    if (rows.length === 0) return Operand.ofError('#CALC!');
    const lists: (readonly unknown[])[] = [];
    for (const row of rows) {
        if (!Array.isArray(row)) return 'a list that is not a list of rows';
        lists.push(row);
    }
    const columns = elementAt(lists, 0).length;
    if (lists.some(row => row.length !== columns)) return 'rows of different lengths';
    if (columns === 0) return Operand.ofError('#CALC!');
    if (lists.length * columns > ValueArray.mostCells) return Operand.ofError('#NUM!');
    const array = new ValueArray(lists.length, columns);
    for (const [r, row] of lists.entries()) {
        for (const [c, item] of row.entries()) {
            const value = valueOf(item);
            if (typeof value === 'string') return value;
            array.set(r, c, value);
        }
    }
    return Operand.ofArray(array);
}

function valueOf(answer: unknown): Value | string {
    if (typeof answer === 'number') return Number.isFinite(answer) ? Value.fromNumber(answer) : Value.fromError('#NUM!');
    if (typeof answer === 'string') return answer.length > textLimit ? Value.fromError('#VALUE!') : Value.fromText(answer);
    if (typeof answer === 'boolean') return Value.fromBoolean(answer);
    if (answer === undefined || answer === null) return 'nothing';
    if (answer instanceof Promise) return 'a promise, which a Formula cannot wait for';
    if (!(answer instanceof Value)) return `a ${typeof answer} that is no Value`;
    if (answer.isRefused) return 'a Refused Formula\'s Value';
    return answer.isError && answer.error === '#CIRC!' ? '#CIRC!, which only a cycle is' : answer;
}
