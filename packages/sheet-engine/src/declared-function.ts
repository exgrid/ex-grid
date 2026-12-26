// The declared set of functions as the typing aids see it (C#'s DeclaredFunction.cs; ADR-0047, ADR-0051, ADR-0058).
import type { DeclaredCustomFunction } from './custom-function';
import type { ArgumentValue } from './formulas/function-definition';
import { allFunctions, findFunction } from './formulas/function-library';

/**
 * A function of the declared set (ADR-0047): each gives Excel's result, and a name outside the set is `#NAME?`. A Custom
 * Function an application declares (ADR-0843) is offered as one, though `all` and `find` know only Excel's.
 * What completion offers and what the argument hint shows (ADR-0051).
 */
export class DeclaredFunction {
    /** The name in upper case, such as `SUM`. */
    readonly name: string;

    /** The argument list as Excel documents it, optional ones in brackets: `number1, [number2], ...`. */
    readonly arguments: string;

    /** One sentence saying what it returns. */
    readonly description: string;

    static #all: readonly DeclaredFunction[] | undefined;

    readonly #valuesOf: (index: number) => readonly ArgumentValue[] | undefined;

    private constructor(name: string, args: string, description: string, valuesOf: (index: number) => readonly ArgumentValue[] | undefined) {
        this.#valuesOf = valuesOf;
        this.name = name;
        this.arguments = args;
        this.description = description;
    }

    /** Every function the engine declares, in alphabetical order. */
    static get all(): readonly DeclaredFunction[] {
        DeclaredFunction.#all ??= allFunctions().map(f => new DeclaredFunction(f.name, f.arguments, f.description, index => f.values[index]));
        return DeclaredFunction.#all;
    }

    /** A Custom Function as the typing aids see it (ADR-0843). @internal */
    static ofCustom(custom: DeclaredCustomFunction): DeclaredFunction {
        return new DeclaredFunction(custom.name, custom.argumentList, custom.declaration.description,
            index => (index < custom.maximumArguments && custom.arguments.length > 0 ? custom.argumentAt(index).values : undefined));
    }

    /** The signature a hint shows: `SUM(number1, [number2], ...)`. */
    get signature(): string {
        return `${this.name}(${this.arguments})`;
    }

    /** The declared function of that name, in any case, or `undefined` when the name is not declared. */
    static find(name: string): DeclaredFunction | undefined {
        const found = findFunction(name);
        return found === undefined ? undefined : DeclaredFunction.all.find(f => f.name === found.name);
    }

    /**
     * The values argument `index` (from 0) takes when it takes one of a fixed list, in Excel's order and with
     * Excel's texts, such as `XLOOKUP`'s `match_mode`: what completion lists there (ADR-0058). Empty for an
     * argument that takes any value.
     */
    valuesOf(index: number): readonly ArgumentValue[] {
        const values = this.#valuesOf(index);
        // oxlint-disable-next-line ex-grid/no-stand-in-default -- C#'s ValuesOf: an argument without a fixed list lists none
        return values ?? [];
    }
}
