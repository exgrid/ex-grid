// The parts of a rule recorded in a Sheet Document, read by name (C#'s JsonParts.cs): what the readers of a Sheet's
// Conditional Formats and Data Validations share (ADR-0770, ADR-0773).
import { CellRange } from './cell-range';
import { FormulaSyntaxError } from './formula-syntax-error';
import { jsonDouble, jsonInt32, jsonText, type JsonElement } from './json-element';
import { SheetDocumentError } from './sheet-document-parts';

/** What `make` makes of the document's parts; a rule that is not one is the document's fault, said as one. @internal */
export function made<T>(make: () => T): T {
    try {
        return make();
    } catch (e) {
        if (e instanceof RangeError || e instanceof FormulaSyntaxError || e instanceof TypeError) throw new SheetDocumentError(e.message, { cause: e });
        throw e;
    }
}

/** The ranges a rule applies to, `what` naming the rule. @internal */
export function readRanges(parts: Parts, what: string): CellRange[] {
    return parts.items('ranges').map(range => {
        const read = range.kind === 'string' ? CellRange.tryParse(range.value) : undefined;
        if (read === undefined) throw new SheetDocumentError(`'${jsonText(range)}' is not a range ${what} applies to.`);
        return read;
    });
}

/** The properties of one object, each read by name once: one left unread when the reading ends is not part of it. @internal */
export class Parts {
    readonly #what: string;
    readonly #given = new Map<string, JsonElement>();
    readonly #read = new Set<string>();

    constructor(element: JsonElement, what: string) {
        if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' is not ${what}.`);
        this.#what = what;
        for (const [name, value] of element.properties) {
            if (this.#given.has(name)) throw new SheetDocumentError(`'${name}' is written twice in ${what}.`);
            this.#given.set(name, value);
        }
    }

    optional(name: string): JsonElement | undefined {
        this.#read.add(name);
        return this.#given.get(name);
    }

    required(name: string): JsonElement {
        const value = this.optional(name);
        if (value === undefined) throw new SheetDocumentError(`'${name}' is missing from ${this.#what}.`);
        return value;
    }

    text(name: string): string {
        const value = this.required(name);
        if (value.kind !== 'string') throw this.#not(name, value);
        return value.value;
    }

    items(name: string): readonly JsonElement[] {
        const value = this.required(name);
        if (value.kind !== 'array') throw this.#not(name, value);
        return value.items;
    }

    whole(name: string): number {
        const value = this.required(name);
        const number = jsonInt32(value);
        if (number === undefined) throw this.#not(name, value);
        return number;
    }

    number(name: string): number {
        const value = this.required(name);
        const number = jsonDouble(value);
        if (number === undefined) throw this.#not(name, value);
        return number;
    }

    flagIfGiven(name: string): boolean | undefined {
        const value = this.optional(name);
        if (value === undefined) return undefined;
        if (value.kind !== 'true' && value.kind !== 'false') throw this.#not(name, value);
        return value.kind === 'true';
    }

    flag(name: string, absent?: boolean): boolean {
        const value = this.flagIfGiven(name) ?? absent;
        if (value === undefined) throw new SheetDocumentError(`'${name}' is missing from ${this.#what}.`);
        return value;
    }

    oneOf<T extends string>(name: string, all: readonly T[]): T {
        const written = this.text(name);
        const found = all.find(each => each === written);
        if (found === undefined) throw new SheetDocumentError(`'${written}' is not the '${name}' of ${this.#what}.`);
        return found;
    }

    end(): void {
        for (const name of this.#given.keys()) if (!this.#read.has(name)) throw new SheetDocumentError(`'${name}' is not part of ${this.#what}.`);
    }

    #not(name: string, value: JsonElement): SheetDocumentError {
        return new SheetDocumentError(`'${jsonText(value)}' is not the '${name}' of ${this.#what}.`);
    }
}
