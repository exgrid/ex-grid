// The text of a Formula the engine cannot read (C#'s UnreadText.cs; ADR-0835). Its References are found by how Excel
// writes one, not by reading the Formula: outside quotation marks and brackets, a word such as `$B$7`, `A1:C3`, `A:A`
// or `1:1`, with the Sheet named before it, is a Reference and can be nothing else. A word followed by `(` is a
// function's name, and one followed by `!` a Sheet's.
import type { Reference } from './reference';
import { rewriteReferences } from './formula-text';

const cell = /^\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6}$/u;
const column = /^\$?[A-Za-z]{1,3}$/u;
const row = /^\$?[1-9][0-9]{0,6}$/u;
const wordPattern = /[\p{L}\p{M}\p{N}_.$\\?]+/uy;

/**
 * An unread Formula's text with its References mapped as `rewriteReferences` maps a read one's. One into another
 * workbook (`[1]Rates!A2`) is mapped only with `includingOtherWorkbooks`, as a copy moves it and an insertion does not.
 */
export function rewriteUnread(text: string, map: (reference: Reference) => Reference | undefined, requalify: ((sheet: string) => string | undefined) | undefined,
    includingOtherWorkbooks: boolean): string {
    const wordAt = (at: number): string => {
        wordPattern.lastIndex = at;
        const found = wordPattern.exec(text);
        return found === null ? '' : found[0];
    };
    let written = '';
    let kept = 0;
    const rewrite = (from: number, to: number): void => {
        const piece = text.slice(from, to);
        const mapped = rewriteReferences(`=${piece}`, map, requalify).slice(1);
        if (mapped === piece) return;
        written += text.slice(kept, from) + mapped;
        kept = to;
    };
    // Where the qualifier before the word being read starts, and whether it names another workbook.
    let qualifier: { readonly at: number; readonly other: boolean } | undefined;
    let i = 0;
    while (i < text.length) {
        const c = text.charAt(i);
        if (c === '"') {
            i = afterQuoted(text, i);
            qualifier = undefined;
            continue;
        }
        if (c === "'") {
            const end = afterQuoted(text, i);
            qualifier = text.charAt(end) === '!' ? { at: i, other: text.slice(i, end).includes('[') } : undefined;
            i = qualifier === undefined ? end : end + 1;
            continue;
        }
        if (c === '[') {
            const end = afterBrackets(text, i);
            // `[1]Rates!A2`: the workbook, then its Sheet; and `[1]!Rate`, a name of it.
            let after = end + wordAt(end).length;
            if (text.charAt(after) === ':') after += 1 + wordAt(after + 1).length;
            qualifier = text.charAt(after) === '!' ? { at: i, other: true } : undefined;
            i = qualifier === undefined ? end : after + 1;
            continue;
        }
        if (c === '#' && qualifier !== undefined && text.startsWith('#REF!', i)) {
            if (!qualifier.other) rewrite(qualifier.at, i + 5);
            qualifier = undefined;
            i += 5;
            continue;
        }
        const word = wordAt(i);
        if (word === '') {
            qualifier = undefined;
            i++;
            continue;
        }
        let end = i + word.length;
        const next = text.charAt(end);
        if (next === '!') {
            qualifier = { at: i, other: false };
            i = end + 1;
            continue;
        }
        if (next === ':') {
            const second = wordAt(end + 1);
            const after = text.charAt(end + 1 + second.length);
            if (after === '!' && qualifier === undefined) {
                // A 3D Reference's span: `Sheet1:Sheet3!A1`.
                qualifier = { at: i, other: false };
                i = end + 1 + second.length + 1;
                continue;
            }
            if (after !== '(' && after !== '!' && [cell, column, row].some(kind => kind.test(word) && kind.test(second))) end += 1 + second.length;
        }
        const isReference = text.charAt(end) !== '(' && (end > i + word.length || cell.test(word));
        const from = qualifier === undefined ? i : qualifier.at;
        if (qualifier?.other === true) {
            if (isReference && includingOtherWorkbooks) rewrite(i, end);
        } else if (isReference || (qualifier !== undefined && text.charAt(end) !== '(')) {
            rewrite(from, end);
        }
        qualifier = undefined;
        i = end;
    }
    return kept === 0 ? text : written + text.slice(kept);
}

/** The words of an unread Formula that may name a Defined Name, and the tables its structured references name. */
export function namesInUnread(text: string): { readonly names: readonly string[]; readonly tables: readonly string[]; readonly readsOtherWorkbook: boolean } {
    const names = new Set<string>();
    const tables = new Set<string>();
    let readsOtherWorkbook = false;
    let i = 0;
    while (i < text.length) {
        const c = text.charAt(i);
        if (c === '"' || c === "'") {
            const end = afterQuoted(text, i);
            if (c === "'" && text.charAt(i + 1) === '[') readsOtherWorkbook = true;
            i = end;
            continue;
        }
        if (c === '[') {
            const end = afterBrackets(text, i);
            if (/^\[[0-9]+\][^\s(),[\]"']*!/u.test(text.slice(i))) readsOtherWorkbook = true;
            i = end;
            continue;
        }
        wordPattern.lastIndex = i;
        const found = wordPattern.exec(text);
        if (found === null) {
            i++;
            continue;
        }
        const word = found[0];
        const end = i + word.length;
        const next = text.charAt(end);
        if (next === '[') tables.add(word);
        else if (next !== '(' && next !== '!' && !/^[0-9.$]/u.test(word) && !cell.test(word) && !(column.test(word) && (next === ':' || text.charAt(i - 1) === ':'))
            && !/^(?:true|false)$/iu.test(word) && !word.toLowerCase().startsWith('_xlpm.') && text.charAt(i - 1) !== '#') names.add(word);
        i = end;
    }
    return { names: [...names], tables: [...tables], readsOtherWorkbook };
}

/** Past the quotation that opens at `at`; a doubled quotation mark is one of its characters. */
function afterQuoted(text: string, at: number): number {
    const quote = text.charAt(at);
    for (let i = at + 1; i < text.length; i++) {
        if (text.charAt(i) !== quote) continue;
        if (text.charAt(i + 1) !== quote) return i + 1;
        i++;
    }
    return text.length;
}

/** Past the bracket that opens at `at`, those inside it included; `'` before a character takes it as it is. */
function afterBrackets(text: string, at: number): number {
    let depth = 0;
    for (let i = at; i < text.length; i++) {
        const c = text.charAt(i);
        if (c === "'") i++;
        else if (c === '[') depth++;
        else if (c === ']' && --depth === 0) return i + 1;
    }
    return text.length;
}
