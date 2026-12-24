// What a Conditional Format and a Data Validation share across a file (ADR-0770 section 6, ADR-0773 section 8), as
// ExSheet.Xlsx's RuleParts holds it: the ranges a rule applies to, and its Formulas as the engine reads them.

import { CellAddress, CellRange, Culture, Entry, FormulaSyntaxError } from '@ex-grid/sheet-engine';
import { defined } from './must';
import { readStoredFormula } from './stored-formula';

/** A range of a rule's `sqref`, which the file layer has read. */
export function rangeOf(reference: string): CellRange {
    const [first, last] = reference.split(':');
    const corner = defined(CellAddress.tryParse(defined(first, 'the first corner of a range')), 'a cell the file layer read');
    return new CellRange(corner, last === undefined ? corner : defined(CellAddress.tryParse(last), 'a cell the file layer read'));
}

/** The Entry of a Formula given with its `=`. */
export function formulaEntry(formula: string): Entry {
    return defined(Entry.parse(formula, Culture.invariant), 'the Entry of a Formula');
}

/** A rule's Formula as the engine writes it, or `undefined` for one ExSheet cannot read, or that names what it does not have. */
export function ruleFormula(stored: string, readable: (entry: Entry) => boolean): string | undefined {
    const { read, problem } = readStoredFormula(stored);
    if (problem !== 'none') return undefined;
    let entry: Entry;
    try {
        entry = formulaEntry(read);
    } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a Formula the engine cannot read leaves its rule out, said by name; anything else is rethrown
        if (e instanceof FormulaSyntaxError) return undefined;
        throw e;
    }
    return readable(entry) ? entry.formula : undefined;
}

/** A Formula as the file stores it, and whether it names a Sheet. */
export interface StoredRuleFormula {
    readonly text: string;
    readonly namesSheet: boolean;
}
