// Entered Columns (ADR-0806), as ExGrid.Data's EnteredColumn declares them: a column of a Board Input the user fills in,
// kept beside the data under the key that names each of its rows. The refusals are worded as C# words them.

import type { SnapshotKind } from './snapshot';
import { foldCase } from './text-casing';

/** An Entered Column (ADR-0806): a column of a Board Input that no source holds and the user fills in. */
export interface EnteredColumn {
    /** The column's name, one of the input's from here on. */
    readonly name: string;
    /** The kind of its values. */
    readonly kind: SnapshotKind;
    /** The only values a text column takes, or `undefined` for one that takes any. */
    readonly choices: readonly string[] | undefined;
    /** The input's column of the same kind whose value stands in each row until the user writes another, or `undefined` for a
     * column that starts Blank. */
    readonly startsAs: string | undefined;
}

/** What a declaration writes of an Entered Column. */
export interface EnteredColumnInput {
    /** The column's name. */
    readonly name: string;
    /** The kind of its values. */
    readonly kind: SnapshotKind;
    /** The only values it takes; for a text column alone. */
    readonly choices?: readonly string[] | undefined;
    /** The column whose value stands in each row until the user writes another. */
    readonly startsAs?: string | undefined;
}

/** What of a declaration a refusal is of: the key, one of its names, or a member of an entered column. */
export type EnteredPlace = { readonly key: number | undefined } | { readonly entered: number; readonly member: 'name' | 'choices' | 'startsAs' };

/** The columns the user fills in, checked against the input's `columns` and the key that names a row. `refused` makes the
 * error of a refusal of what stands at a place. */
export function readEnteredColumns(input: string, columns: readonly { readonly name: string; readonly kind: SnapshotKind }[], key: readonly string[],
    list: readonly EnteredColumnInput[], refused: (at: EnteredPlace, message: string) => Error): readonly EnteredColumn[] {
    const declared = new Map(columns.map(({ name, kind }) => [name, kind]));
    if (list.length === 0) {
        if (key.length > 0) throw refused({ key: undefined }, `Input '${input}' names its rows by a key, and has no column for the user to fill in.`);
        return Object.freeze([]);
    }
    if (key.length === 0) {
        throw refused({ key: undefined }, `Input '${input}' has columns the user fills in, and no key: name the columns whose values together name one row, in 'key'.`);
    }
    key.forEach((name, i) => {
        const kind = declared.get(name);
        if (kind === undefined) throw refused({ key: i }, `The key of input '${input}' names column '${name}', which it does not declare.`);
        if (kind === 'double') throw refused({ key: i }, `The key of input '${input}' names column '${name}', a double, which names no row exactly.`);
        if (key.indexOf(name) !== i) throw refused({ key: i }, `The key of input '${input}' names column '${name}' twice.`);
    });
    const names = new Set<string>();
    return Object.freeze(list.map(({ name, kind, choices, startsAs }, i) => {
        const says = (member: 'name' | 'choices' | 'startsAs', what: string): Error => refused({ entered: i, member }, what);
        if (name === '') throw says('name', `A column of input '${input}' the user fills in has no name.`);
        if (declared.has(name)) throw says('name', `The user fills in column '${name}' of input '${input}', which it also declares; give it a name of its own, and "startsAs" to start from the data's.`);
        if (names.has(name)) throw says('name', `The user fills in column '${name}' of input '${input}' twice.`);
        names.add(name);
        if (choices !== undefined) {
            if (kind !== 'text') throw says('choices', `Column '${name}' is ${kind}, and only text has choices.`);
            if (choices.length === 0 || choices.includes('')) throw says('choices', `The choices of column '${name}' are texts, one at least.`);
            const twice = choices.find((choice, c) => choices.findIndex(other => foldCase(other) === foldCase(choice)) !== c);
            if (twice !== undefined) throw says('choices', `The choices of column '${name}' hold '${twice}' twice.`);
        }
        if (startsAs !== undefined) {
            const from = declared.get(startsAs);
            if (from === undefined) throw says('startsAs', `Column '${name}' starts as column '${startsAs}', which input '${input}' does not declare.`);
            if (from !== kind) throw says('startsAs', `Column '${name}' is ${kind} and starts as column '${startsAs}', which is ${from}; both are of one kind.`);
        }
        return Object.freeze({ name, kind, choices: choices === undefined ? undefined : Object.freeze([...choices]), startsAs });
    }));
}
