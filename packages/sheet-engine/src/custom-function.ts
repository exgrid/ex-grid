// The functions an application declares for its Formulas (CONTEXT.md, Custom Function; ADR-0843; C#'s CustomFunction.cs):
// their declaration, what one is handed when a Formula calls it, and what it answers.
import { CellAddress } from './cell-address';
import { ignoreCaseKey, toUpperInvariant } from './dotnet';
import { isUndeclaredExcelFunction } from './formulas/excel-function-names';
import type { ArgumentValue } from './formulas/function-definition';
import { findFunction } from './formulas/function-library';
import type { ErrorValue, Value } from './value';

/**
 * What an argument of a Custom Function takes (ADR-0843). `number`, `text` and `boolean` are one Value, read as Excel's
 * own functions read one: a blank is 0, empty text or `FALSE`, text that reads as a number is that number, and what cannot
 * be read so is `#VALUE!` without the function being called. `value` is one Value as it stands, a blank as `undefined`.
 * `range` is a rectangle: a Reference's cells, a Linked Table's column, an array, or one Value as a rectangle of one.
 */
export type CustomArgumentKind = 'number' | 'text' | 'boolean' | 'value' | 'range';

/** One argument of a Custom Function, as its declaration names it (ADR-0843). */
export interface CustomArgument {
    /** The name the argument hint shows, such as `rate`: letters, digits and `_`, beginning with a letter. */
    readonly name: string;
    /** What it takes. */
    readonly takes: CustomArgumentKind;
    /** Whether it may be left out: `CustomFunctionCall.has` says whether it was given. Every argument after it is too. */
    readonly optional?: boolean;
    /** For `value` and `range`: whether the function is handed Error Values. Unless `true`, the first one the argument
     * holds is the call's answer, as `SUM`'s is, and the function is not called. */
    readonly takesErrors?: boolean;
    /** The values it takes when it takes one of a fixed list, which completion lists at the argument (ADR-0058). */
    readonly values?: readonly ArgumentValue[];
}

/** What a Custom Function answers (ADR-0843): one Value, or an array of them row by row, which spills as any array does. */
export type CustomFunctionResult = CustomFunctionValue | readonly (readonly CustomFunctionValue[])[];

/** One Value of a Custom Function's answer: a number, text or a boolean as JavaScript holds it, or a `Value`, such as an
 * Error Value (`Value.fromError('#N/A')`). A number that is not finite is `#NUM!`. */
export type CustomFunctionValue = number | string | boolean | Value;

/**
 * One call of a Custom Function, as its `calculate` reads it (ADR-0843). Each argument is read by its place, from 0, with
 * the reader of what it was declared to take; another reader, or an argument left out, throws.
 */
export interface CustomFunctionCall {
    /** How many arguments the Formula gave. */
    readonly count: number;
    /** Whether the argument was given and not left empty. */
    has(index: number): boolean;
    /** An argument that takes a `number`. */
    number(index: number): number;
    /** An argument that takes `text`. */
    text(index: number): string;
    /** An argument that takes a `boolean`. */
    boolean(index: number): boolean;
    /** An argument that takes a `value`; `undefined` for a blank. */
    value(index: number): Value | undefined;
    /** An argument that takes a `range`, row by row; `undefined` for a blank. */
    range(index: number): readonly (readonly (Value | undefined)[])[];
    /** The numbers an argument that takes a `range` holds, row by row, its blanks, text and booleans passed over, as `SUM` reads one. */
    numbers(index: number): readonly number[];
    /** The Error Value to answer, or to put in an array answered, for a function that does not import `Value`. */
    error(error: ErrorValue): Value;
}

/**
 * A function an application declares for its Formulas (CONTEXT.md, Custom Function; ADR-0843), which every Sheet of the
 * Workbook calls as it calls one of Excel's: `=DESK.PV(B2, C2)`. It is code, never part of a document.
 */
export interface CustomFunction {
    /**
     * Its name, in any case: letters, digits, `.` and `_`, beginning with a letter. A name Excel has, whether ExSheet
     * declares it or not, is refused, and so is one that reads as a cell's address. A prefix with a dot (`DESK.PV`) keeps
     * it apart from the functions Excel adds later.
     */
    readonly name: string;
    /** One sentence saying what it returns, which completion shows. */
    readonly description: string;
    /** Its arguments, in order; none for a function that takes none. */
    readonly arguments: readonly CustomArgument[];
    /** Whether the last argument may be given again and again, up to Excel's 255 arguments in all. */
    readonly repeats?: boolean;
    /** Whether its answer can change while its arguments do not: it is then calculated at every change of the Workbook, as
     * `NOW` is (ADR-0124). Otherwise it is calculated when an argument changes, or when `Workbook.recalculateFunctions` names it. */
    readonly volatile?: boolean;
    /**
     * Computes the answer, at once, from the call's arguments alone. It is not told which cell calls it, and it must not
     * change the Workbook. What it throws refuses the Formula, whose cell shows `#VALUE!` and which no `IFERROR` catches,
     * and is handed on by `Workbook.takeFunctionFailures`. While it waits for data it answers
     * `Value.fromError('#GETTING_DATA')`, and is named to `Workbook.recalculateFunctions` once the data has come.
     */
    readonly calculate: (call: CustomFunctionCall) => CustomFunctionResult;
}

/** What a Custom Function threw as a Formula called it (ADR-0843), as `Workbook.takeFunctionFailures` hands it on. */
export interface CustomFunctionFailure {
    /** The function's name, in upper case. */
    readonly name: string;
    /** The Sheet the Formula stands on. */
    readonly sheet: string;
    /** The Formula's cell. */
    readonly cell: CellAddress;
    /** What was thrown. */
    readonly error: unknown;
}

const functionNamePattern = /^[A-Za-z][A-Za-z0-9_.]*$/;
const argumentNamePattern = /^[A-Za-z][A-Za-z0-9_]*$/;
const rowColumnPattern = /^(?:R[0-9]*C?[0-9]*|C[0-9]*)$/i;
const longestName = 255;
const argumentKinds: readonly string[] = ['number', 'text', 'boolean', 'value', 'range'];

/** The most arguments a call has: Excel's 255. */
export const mostArguments = 255;

/** A Custom Function as the engine holds it once its declaration was checked. */
export class DeclaredCustomFunction {
    /** The declaration as the application handed it: the same one handed again changes nothing. */
    readonly declaration: CustomFunction;
    /** The name in upper case. */
    readonly name: string;
    readonly arguments: readonly CustomArgument[];
    readonly minimumArguments: number;
    readonly maximumArguments: number;
    readonly volatile: boolean;

    constructor(declaration: CustomFunction) {
        this.declaration = declaration;
        this.name = toUpperInvariant(declaration.name);
        this.arguments = declaration.arguments.map(a => ({ ...a }));
        const firstOptional = this.arguments.findIndex(a => a.optional === true);
        this.minimumArguments = firstOptional < 0 ? this.arguments.length : firstOptional;
        this.maximumArguments = declaration.repeats === true ? mostArguments : this.arguments.length;
        this.volatile = declaration.volatile === true;
    }

    /** What the declaration says of the argument at `index`: past the last, the one that repeats. */
    argumentAt(index: number): CustomArgument {
        const argument = this.arguments[Math.min(index, this.arguments.length - 1)];
        if (argument === undefined) throw new Error(`Internal: ${this.name} takes no argument.`);
        return argument;
    }

    /** The argument list as a hint shows it, optional ones in brackets: `rate, [days], ...`. */
    get argumentList(): string {
        const names = this.arguments.map(a => (a.optional === true ? `[${a.name}]` : a.name));
        return this.declaration.repeats === true ? `${names.join(', ')}, ...` : names.join(', ');
    }
}

/**
 * The Custom Functions an application declares, by name without regard to case, each checked. Throws a RangeError naming the
 * first that cannot be declared and why, or one declared twice.
 */
export function declareCustomFunctions(functions: readonly CustomFunction[]): Map<string, DeclaredCustomFunction> {
    const declared = new Map<string, DeclaredCustomFunction>();
    for (const f of functions) {
        const problem = problemOf(f);
        if (problem !== undefined) throw new RangeError(`The function '${f.name}' cannot be declared: ${problem} (ADR-0843).`);
        const key = ignoreCaseKey(f.name);
        if (declared.has(key)) throw new RangeError(`The function '${f.name}' is declared twice (ADR-0843).`);
        declared.set(key, new DeclaredCustomFunction(f));
    }
    return declared;
}

/**
 * Throws what `Workbook.setCustomFunctions` would for `functions`, and declares nothing (ADR-0843): a RangeError naming the
 * first that cannot be declared and why, or a TypeError for what is no list of functions.
 */
export function checkCustomFunctions(functions: readonly CustomFunction[]): void {
    // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
    const given: unknown = functions;
    if (!Array.isArray(given)) throw new TypeError('The functions an application declares are a list (ADR-0843).');
    for (const f of functions) {
        const calculate: unknown = f.calculate;
        if (typeof calculate !== 'function') throw new TypeError(`The function '${f.name}' has no calculate to call (ADR-0843).`);
    }
    declareCustomFunctions(functions);
}

function problemOf(f: CustomFunction): string | undefined {
    const { name } = f;
    if (name.length > longestName || !functionNamePattern.test(name)) return 'a name is letters, digits, "." and "_", beginning with a letter, 255 characters at most';
    if (findFunction(name) !== undefined || isUndeclaredExcelFunction(name)) return 'Excel has a function of that name';
    if (CellAddress.tryParse(name) !== undefined || rowColumnPattern.test(name)) return 'the name reads as a cell\'s address';
    if (f.arguments.length > mostArguments) return `a call has at most ${String(mostArguments)} arguments`;
    if (f.repeats === true && f.arguments.length === 0) return 'it has no last argument to repeat';
    const names = new Set<string>();
    let optional = false;
    for (const argument of f.arguments) {
        if (!argumentNamePattern.test(argument.name)) return `'${argument.name}' is not an argument's name: letters, digits and "_", beginning with a letter`;
        if (names.has(ignoreCaseKey(argument.name))) return `it names two arguments '${argument.name}'`;
        names.add(ignoreCaseKey(argument.name));
        if (!argumentKinds.includes(argument.takes)) return `its argument '${argument.name}' takes '${argument.takes}', which is none of ${argumentKinds.join(', ')}`;
        if (optional && argument.optional !== true) return `its argument '${argument.name}' follows one that may be left out, and so may be left out too`;
        if (argument.takesErrors === true && argument.takes !== 'value' && argument.takes !== 'range') return `its argument '${argument.name}' takes a ${argument.takes}, which is no Error Value`;
        optional = argument.optional === true;
    }
    return undefined;
}
