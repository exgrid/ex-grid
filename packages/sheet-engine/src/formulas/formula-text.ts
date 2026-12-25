// A Formula's stored text (C#'s FormulaText.cs; ADR-0047). It keeps the whitespace it was typed with where Excel
// keeps it, which is before a token: whitespace at the end of the Formula, and before a `,`, is dropped, as Excel
// drops it on entry (observed, verification/2026-09-27-windows-excel). Each token is written in the engine's
// invariant spelling — declared function names, References, booleans and Error Values in upper case, numbers as
// Excel writes them (at most 15 significant digits, written out in full where Excel writes them so: `=1E15` is
// stored as `=1000000000000000` and `=.5` as `=0.5`), a structured reference in single brackets, a Reference
// spanning every row or every column in its whole-column or whole-row form. Rewriting References, on an
// insertion, a deletion, a copy or a fill, replaces only the Reference tokens and leaves every other character
// where it was — except that a Reference rewritten to `#REF!` takes the whitespace before it with it, as Excel's
// does.
import { Culture } from '../culture';
import { equalsIgnoreCase } from '../dotnet';
import { formulaConstantLongest, writtenText } from '../number-text';
import type { Value } from '../value';
import { findFunction } from './function-library';
import { isFormulaWhitespace, tokenize, type Token } from './lexer';
import { quoteSheetName, type Reference } from './reference';
import { StructuredReference } from './structured-reference';
import type { ValueArray } from './value-array';

/** The stored text of a Formula already read into `tokens`. */
export function normalizeFormula(formula: string, tokens: readonly Token[]): string {
    let text = '=';
    let at = 1;
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i] as Token; // oxlint-disable-line typescript/no-unsafe-type-assertion -- i is within the tokens
        // Excel keeps whitespace only where a token follows it; the end is not one, nor a comma.
        // A carriage return with its line feed is kept as the line feed alone, as Excel keeps it.
        if (token.kind !== 'end' && token.kind !== 'comma') text += formula.slice(at, token.position).replaceAll('\r\n', '\n');
        text += tokenText(formula, token, tokens[i + 1]);
        at = token.position + token.length;
    }
    return text;
}

/**
 * The stored text with every Reference passed through `map`: the new Reference, or `undefined` where the cells it
 * named no longer exist, written `#REF!` as Excel writes it, after the Reference's Sheet qualifier when it had
 * one (`Sheet1!#REF!`). `requalify`, when given, maps the qualifier of a `#REF!` already written so (a rename),
 * `undefined` for a Sheet that is gone, and that of a Sheet's own name (`Sheet1!Rate`; ADR-0832). The same string when
 * nothing changed.
 */
export function rewriteReferences(stored: string, map: (reference: Reference) => Reference | undefined,
    requalify?: (sheet: string) => string | undefined): string {
    const tokens = tokenize(stored, 1);
    let text = '';
    let changed = false;
    let at = 0;
    for (const token of tokens) {
        if ((token.kind === 'error' || token.kind === 'name') && token.sheetName !== undefined && requalify !== undefined) {
            const qualifier = token.sheetName;
            const renamed = requalify(qualifier);
            if (renamed === qualifier) continue;
            changed = true;
            text += stored.slice(at, token.position);
            // A qualifier requalified to none names a Sheet that is gone: what is left is #REF! (ADR-0331).
            if (renamed !== undefined) text += `${quoteSheetName(renamed)}!`;
            text += token.kind === 'name' && renamed !== undefined ? token.text : '#REF!';
            at = token.position + token.length;
            continue;
        }
        if (token.kind !== 'reference' || token.reference === undefined) continue;
        const reference = token.reference;
        const mapped = map(reference);
        if (mapped?.equals(reference) === true) continue;
        changed = true;
        if (mapped === undefined) {
            // The whitespace before a Reference that becomes #REF! goes with it (observed:
            // "=  A5  *  C1" with row 5 deleted is "=#REF!  *  C1"); its qualifier stays
            // (observed: "=Sheet1!A5*2" is "=Sheet1!#REF!*2").
            let kept = token.position;
            while (kept > at && isFormulaWhitespace(stored.charAt(kept - 1))) kept--;
            text += stored.slice(at, kept);
            // A qualifier requalified to none names a Sheet that is gone, and goes with it (ADR-0331); a 3D
            // Reference's span goes whole, as Excel's #REF!B2 in a copy shows (ADR-0331 §7).
            const sheet = reference.sheetName;
            if (sheet !== undefined && !reference.isThreeD && (requalify === undefined || requalify(sheet) !== undefined)) text += `${quoteSheetName(sheet)}!`;
            text += '#REF!';
        } else {
            text += stored.slice(at, token.position) + mapped.write();
        }
        at = token.position + token.length;
    }
    return changed ? text + stored.slice(at) : stored;
}

/**
 * The stored text with every structured reference written as `spell` writes it, or left as it is where it gives
 * `undefined`. The same string when nothing changed.
 */
export function rewriteStructuredReferences(stored: string, spell: (reference: StructuredReference) => string | undefined): string {
    if (!stored.includes('[')) return stored;
    let text = '';
    let at = 0;
    for (const token of tokenize(stored, 1)) {
        if (token.structured === undefined) continue;
        const spelled = spell(token.structured);
        const end = token.position + token.length;
        if (spelled === undefined || spelled === stored.slice(token.position, end)) continue;
        text += stored.slice(at, token.position) + spelled;
        at = end;
    }
    return at === 0 ? stored : text + stored.slice(at);
}

/**
 * The stored text with the names standing at `spelled`'s positions written as it spells them: the case each is defined in
 * (ADR-0832). The same string when nothing changed.
 */
export function rewriteNames(stored: string, spelled: ReadonlyMap<number, string>): string {
    let text = '';
    let at = 0;
    for (const token of tokenize(stored, 1)) {
        const name = token.kind === 'name' ? spelled.get(token.position) : undefined;
        if (name === undefined || name === token.text) continue;
        const end = token.position + token.length;
        text += stored.slice(at, end - token.text.length) + name;
        at = end;
    }
    return at === 0 ? stored : text + stored.slice(at);
}

function tokenText(formula: string, token: Token, next: Token | undefined): string {
    switch (token.kind) {
        case 'number':
            // As Excel writes a number constant back (ADR-0047): the form it gives the same number
            // written into text, which the observed cases agree on (ARITH-073..075, TEXT-057/058).
            return writtenText(token.number, Culture.invariant, formulaConstantLongest);
        case 'text':
            return `"${token.text.replaceAll('"', '""')}"`;
        case 'error': {
            const error = token.error;
            if (error === undefined) throw new Error('Internal: an error token holds its Error Value.');
            return token.sheetName === undefined ? error : `${quoteSheetName(token.sheetName)}!${error}`;
        }
        case 'array': {
            const array = token.array;
            if (array === undefined) throw new Error('Internal: an array token holds its Values.');
            return arrayText(array);
        }
        case 'reference':
            if (token.reference === undefined) throw new Error('Internal: a reference token holds its Reference.');
            return token.reference.write();
        case 'structuredReference':
            if (token.structured === undefined) throw new Error('Internal: a structured reference token holds what it names.');
            return token.structured.write();
        case 'name': {
            if (token.sheetName !== undefined) return `${quoteSheetName(token.sheetName)}!${token.text}`;
            const call = next !== undefined && next.kind === 'leftParenthesis' && !next.afterSpace;
            if (call) return findFunction(token.text)?.name ?? token.text;
            if (equalsIgnoreCase(token.text, 'TRUE')) return 'TRUE';
            if (equalsIgnoreCase(token.text, 'FALSE')) return 'FALSE';
            return token.text;
        }
        case 'end':
            return '';
        case 'operator':
        case 'optionalName':
        case 'leftParenthesis':
        case 'rightParenthesis':
        case 'comma':
            return formula.slice(token.position, token.position + token.length);
        default:
            throw new Error(`Internal: ${String(token.kind)} is no kind of token.`);
    }
}

/** An array constant as Excel writes it: no whitespace, its numbers as a Formula's constants are written (ADR-0834). */
export function arrayText(array: ValueArray): string {
    const rows: string[] = [];
    for (let r = 0; r < array.rows; r++) {
        const row: string[] = [];
        for (let c = 0; c < array.columns; c++) row.push(constantText(array.at(r, c)));
        rows.push(row.join(','));
    }
    return `{${rows.join(';')}}`;
}

function constantText(value: Value | undefined): string {
    if (value === undefined) throw new Error('Internal: an array constant holds no blank.');
    switch (value.kind) {
        case 'number': return writtenText(value.number, Culture.invariant, formulaConstantLongest);
        case 'text': return `"${value.text.replaceAll('"', '""')}"`;
        case 'boolean': return value.boolean ? 'TRUE' : 'FALSE';
        case 'error': return value.error;
        default: throw new Error(`Internal: ${String(value.kind)} is no kind of Value.`);
    }
}

/** A structured reference to one column, `Table[Column]` (ADR-0049), in single brackets whatever the column's name holds. */
export function structuredReferenceText(table: string, column: string): string {
    return new StructuredReference(table, undefined, column, undefined).write();
}
