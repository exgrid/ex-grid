import { parseConstant } from './constant-parser';
import type { Culture } from './culture';
import { formatRoundTrip } from './dotnet';
import { FormulaSyntaxError } from './formula-syntax-error';
import { namesRead } from './formulas/defined-name';
import { normalizeFormula, rewriteNames, rewriteReferences, rewriteStructuredReferences } from './formulas/formula-text';
import { ImplicitIntersection } from './formulas/implicit-intersection';
import { ArrayNode, ErrorNode, takesOneByPlace, type Node } from './formulas/nodes';
import { parseFormulaWithSpans, parseFormulaWithTokens } from './formulas/parser';
import type { Reference } from './formulas/reference';
import { shiftReference } from './formulas/reference-shift';
import type { StructuredReference } from './formulas/structured-reference';
import { distinctIgnoringCase, unboundNames } from './formulas/unbound-name-walk';
import { rewriteUnread } from './formulas/unread-text';
import { ValueArray } from './formulas/value-array';
import { elementAt } from './must';
import type { UnreadFormula } from './unread-formula';
import { parseWrittenError, Value } from './value';

/** What one structured reference of a Formula names (`Entry.tableReferences`, ADR-0833). */
export interface TableReference {
    /** The table's name as written; empty for one that names none and reads the table its cell stands in. */
    readonly table: string;
    /** Its column, or the first and the last of a range of them; empty for every column. */
    readonly columns: readonly string[];
    /** Whether it reads the row its cell stands in (`[@Revenue]`). */
    readonly isOwnRow: boolean;
    /** Whether it is `Table[Column]`, the only form that reads a Linked Table (ADR-0049). */
    readonly isColumnAlone: boolean;
}

/**
 * What a user put into a cell: a constant or a Formula (CONTEXT.md). An Entry is what a Sheet Document records,
 * and what the user sees again when editing the cell. A constant is held already parsed, never as the text that
 * was typed (ADR-0048); a Formula is held in Excel's invariant syntax (ADR-0047). Immutable.
 */
export class Entry {
    /** The constant, or `undefined` when this Entry is a Formula. */
    readonly constant: Value | undefined;
    /**
     * The Formula in invariant syntax, beginning with `=`: the whitespace as it was typed where Excel keeps it
     * (not at the end, nor before a `,`), and each token as the engine writes it (function names and References
     * in upper case, `,` between arguments, `.` as the decimal separator) (ADR-0047); `undefined` when this Entry
     * is a constant.
     */
    readonly formula: string | undefined;
    /** The parsed Formula. @internal */
    readonly parsed: Node | undefined;

    /**
     * For an Unread Cell's Entry, why the engine does not compute the Formula and the Values the file saved (ADR-0835);
     * `undefined` for every other.
     */
    readonly unread: UnreadFormula | undefined;

    private constructor(constant: Value | undefined, formula: string | undefined, parsed: Node | undefined, unread?: UnreadFormula) {
        this.constant = constant;
        this.formula = formula;
        this.parsed = parsed;
        this.unread = unread;
    }

    /** Whether this Entry is a Formula. */
    get isFormula(): boolean {
        return this.formula !== undefined;
    }

    /**
     * The functions the Formula calls that are outside ExSheet's declared set, in the text's order, each once
     * without regard to case: each gives `#NAME?` (ADR-0047). Empty for a constant, and for a Formula that calls
     * only declared functions. A reader of another program's workbook lists them before the user meets them
     * (ADR-0330 §4).
     */
    get undeclaredFunctions(): readonly string[] {
        if (this.parsed === undefined) return [];
        return distinctIgnoringCase([...this.parsed.calls()].filter(c => c.function === undefined).map(c => c.name));
    }

    /**
     * The names the Formula reads that nothing in it binds — not a function's, not a `LET`'s, not a `LAMBDA`'s
     * parameter, not `TRUE` or `FALSE` — in the text's order, each once without regard to case. Each is a
     * Defined Name where the Workbook defines it, and gives `#NAME?` where it does not; in Excel one may be an Excel
     * Table's too (ADR-0047, ADR-0330 §4, ADR-0832). Empty for a constant.
     */
    get unboundNames(): readonly string[] {
        return this.parsed === undefined ? [] : unboundNames(this.parsed);
    }

    /**
     * The Sheets the Formula names in its References (`Rates!B2`, `'My rates'!A:A`), in the text's order, each once
     * without regard to case and as written; a 3D Reference names the two its span ends at. A Reference to a Sheet
     * the Workbook does not have gives `#REF!`, so whoever writes a Formula can check them first (ADR-0800). Empty
     * for a constant, and for a Formula that reads its own Sheet unqualified.
     */
    get sheetNames(): readonly string[] {
        if (this.parsed === undefined) return [];
        return distinctIgnoringCase([...this.parsed.references()].flatMap(r => [r.sheetName, r.lastSheetName].filter(name => name !== undefined)));
    }

    /**
     * What each structured reference of the Formula reads (`Sales[Revenue]`, `[@Revenue]`), in the text's order. Empty for a
     * constant. A reader or writer of an `.xlsx` file asks whether the file's Excel Tables hold them (ADR-0330 §4, ADR-0833).
     */
    get tableReferences(): readonly TableReference[] {
        const found: TableReference[] = [];
        if (this.formula !== undefined && this.unread === undefined && this.formula.includes('[')) {
            rewriteStructuredReferences(this.formula, r => {
                found.push({
                    table: r.table, columns: [r.column, r.lastColumn].filter(c => c !== undefined),
                    isOwnRow: r.rows === 'thisRow', isColumnAlone: r.columnAlone !== undefined,
                });
                return undefined;
            });
        }
        return found;
    }

    /**
     * The Entry with each structured reference in the form Excel's Formula Bar shows — `Sales[@Revenue]` for the
     * `Sales[[#This Row],[Revenue]]` an `.xlsx` file holds, `Sales` for its `Sales[]` — and one that names no table naming `table`, which its cell stands
     * in; `undefined` leaves those as they are (ADR-0833).
     */
    withTable(table: string | undefined): Entry {
        return Entry.respelled(this, r => {
            if (r.columnAlone !== undefined) return undefined;
            return r.rows === undefined && r.column === undefined ? r.table : r.of(r.table === '' && table !== undefined ? table : r.table).write();
        }, () => undefined);
    }

    /**
     * The Entry as a Formula that takes one Value where one is wanted, as Excel's did before arrays spilled: with `@` before
     * each range, and each call that can give several Values, that stands there (`=A1:C1*2` is `=@A1:C1*2`), as Excel shows
     * the Formula of a file that is not marked as a dynamic array (ADR-0834). The same Entry where it has none.
     * @param nameOf - What a Defined Name stands for, given the Sheet written before it; `undefined` where there is none.
     */
    withImplicitIntersection(nameOf: (name: string, sheetName: string | undefined) => Entry | undefined): Entry {
        if (this.formula === undefined || this.unread !== undefined) return this;
        const { node, spans } = parseFormulaWithSpans(this.formula);
        const written = new ImplicitIntersection((name, sheet) => nameOf(name, sheet)?.parsed).write(this.formula, node, spans);
        return written === this.formula ? this : Entry.fromFormula(written);
    }

    /**
     * The Formula Excel takes one Value of without an `@` written, and shows as this one (ADR-0834): this one without its
     * `@`s, where `withImplicitIntersection` gives them back; `undefined` for one that has none, or that only `@` can say.
     * @param nameOf - What a Defined Name stands for, given the Sheet written before it; `undefined` where there is none.
     */
    withoutImplicitIntersection(nameOf: (name: string, sheetName: string | undefined) => Entry | undefined): Entry | undefined {
        if (this.formula === undefined || this.parsed === undefined || this.unread !== undefined || !takesOneByPlace(this.parsed)) return undefined;
        const { spans } = parseFormulaWithSpans(this.formula);
        const signs = [...spans].filter(([node]) => node.kind === 'single').map(([, span]) => span.start).toSorted((a, b) => b - a);
        let formula = this.formula;
        for (const at of signs) formula = formula.slice(0, at) + formula.slice(at + 1);
        const plain = Entry.fromFormula(formula);
        return plain.withImplicitIntersection(nameOf).formula === this.formula ? plain : undefined;
    }

    /**
     * The Entry that answers, spilling, what this Formula entered with Ctrl+Shift+Enter over `rows` by `columns` cells
     * answers (ADR-0834): itself, or with `@` where one cell shows an array's first Value. `undefined` for one whose text does
     * not show that the two agree.
     * @param nameOf - What a Defined Name stands for, given the Sheet written before it; `undefined` where there is none.
     */
    asEnteredOver(rows: number, columns: number, nameOf: (name: string, sheetName: string | undefined) => Entry | undefined): Entry | undefined {
        if (this.formula === undefined || this.parsed === undefined || this.unread !== undefined) return this;
        const written = new ImplicitIntersection((name, sheet) => nameOf(name, sheet)?.parsed).writeEntered(this.formula, this.parsed, rows, columns);
        if (written === undefined) return undefined;
        return written === this.formula ? this : Entry.fromFormula(written);
    }

    /**
     * The Formula that shows the same Value entered with Ctrl+Shift+Enter in one cell, where this one is an array's first Value,
     * `=@(…)` (ADR-0836): the text between the parentheses, where `asEnteredOver` gives this one back; `undefined` for any other.
     * @param nameOf - What a Defined Name stands for, given the Sheet written before it; `undefined` where there is none.
     */
    asArrayFormula(nameOf: (name: string, sheetName: string | undefined) => Entry | undefined): Entry | undefined {
        if (this.formula === undefined || this.parsed?.kind !== 'single' || this.parsed.operand.kind !== 'parentheses') return undefined;
        const { formula } = this;
        const inner = Entry.fromFormula(`=${formula.slice(formula.indexOf('(') + 1, formula.lastIndexOf(')'))}`);
        return inner.asEnteredOver(1, 1, nameOf)?.formula === formula ? inner : undefined;
    }

    /**
     * The Formula's text as an `.xlsx` file spells it, but for the prefixes of newer functions: the row it stands in spelled out in
     * each structured reference (ADR-0833), and `@` written as a call of `SINGLE` (ADR-0834); `undefined` for a constant.
     */
    get formulaInFull(): string | undefined {
        if (this.formula === undefined || this.unread !== undefined) return this.formula;
        const formula = this.parsed !== undefined && takesOneByPlace(this.parsed) ? singlesInFull(this.formula) : this.formula;
        return formula.includes('[') ? rewriteStructuredReferences(formula, r => r.columnAlone === undefined ? r.writeInFull() : undefined) : formula;
    }

    /**
     * The Entry as a copy writes it `rows` down and `columns` across from where it stands, as Excel writes a
     * copied Formula and a shared formula's cells (ADR-0048, ADR-0330 §4): each relative part of a Reference
     * moves by that distance, each absolute part (`$`) stays, a whole column or row spans every row or column
     * still, and a Reference moved off the Sheet is written `#REF!`. A constant, or a move of nothing, is this
     * Entry. Negative distances move up and left. An Unread Cell's Formula moves the same way, and its copy has no Value: the
     * file saved none for it (ADR-0835).
     */
    movedBy(rows: number, columns: number): Entry {
        if (rows === 0 && columns === 0) return this;
        if (this.unread !== undefined && this.formula !== undefined) {
            return Entry.fromUnread(rewriteUnread(this.formula, r => shiftReference(r, rows, columns), undefined, true), this.unread.withoutValues);
        }
        return Entry.rewrite(this, r => shiftReference(r, rows, columns));
    }

    /**
     * The Entry with its References mapped (`rewriteReferences`); the same instance when nothing changed.
     * @internal
     */
    static rewrite(entry: Entry, map: (reference: Reference) => Reference | undefined, requalify?: (sheet: string) => string | undefined): Entry {
        const formula = entry.formula;
        if (formula === undefined) return entry;
        if (entry.unread !== undefined) {
            const text = rewriteUnread(formula, map, requalify, false);
            return text === formula ? entry : Entry.fromUnread(text, entry.unread);
        }
        const rewritten = rewriteReferences(formula, map, requalify);
        return rewritten === formula ? entry : Entry.fromFormula(rewritten);
    }

    /**
     * The Entry with its structured references written as `spell` writes them, and the names nothing in it binds as `bare`
     * does; the same instance when nothing changed. @internal
     */
    static respelled(entry: Entry, spell: (reference: StructuredReference) => string | undefined, bare: (name: string) => string | undefined): Entry {
        const { formula, parsed } = entry;
        if (formula === undefined || parsed === undefined || entry.unread !== undefined) return entry;
        const spelled = new Map<number, string>();
        for (const name of namesRead(parsed)) {
            const text = name.sheetName === undefined && !name.called ? bare(name.name) : undefined;
            if (text !== undefined) spelled.set(name.position, text);
        }
        const named = spelled.size === 0 ? formula : rewriteNames(formula, spelled);
        const rewritten = rewriteStructuredReferences(named, spell);
        return rewritten === formula ? entry : Entry.fromFormula(rewritten);
    }

    /**
     * The constant Entry of an Error Value written exactly as Excel writes one in a file, case and all (`#N/A`,
     * `#DIV/0!`, `#SPILL!`), or `undefined` when the text is no Error Value a cell can hold: `#GETTING_DATA` and
     * `#CIRC!` are not one, and nothing else is read as a Formula or a number. A reader of another program's
     * workbook takes an error cell through it (ADR-0330 §4).
     */
    static fromErrorText(text: string): Entry | undefined {
        const error = parseWrittenError(text);
        return error === undefined ? undefined : new Entry(Value.fromError(error), undefined, undefined);
    }

    /**
     * A constant Entry. `#GETTING_DATA` and `#CIRC!` are states of a computation and cannot be one, and neither
     * can the `#VALUE!` of a cell whose Formula ExSheet refuses, read from it: held as a constant it would be an
     * Error Value a Formula can catch (ADR-0047; 2026-10-12, decided with the user: a refusal is never caught,
     * anywhere). Throws a `RangeError` for one of those.
     */
    static fromValue(constant: Value): Entry {
        if (constant.isRefused) {
            throw new RangeError(`This ${constant.error} is a Formula ExSheet refused, because it cannot answer it as Excel; held as a constant it would be an Error Value a Formula can catch.`);
        }
        if (constant.isError && (constant.error === '#GETTING_DATA' || constant.error === '#CIRC!')) {
            throw new RangeError(`${constant.error} is not a constant a cell can hold.`);
        }
        return new Entry(constant, undefined, undefined);
    }

    /**
     * A Formula Entry from its invariant text, which begins with `=`; `Entry.parse` reads the same text as the
     * same Formula. Throws a `FormulaSyntaxError` when the Formula cannot be read. @internal
     */
    static fromFormula(formula: string): Entry {
        const { node, tokens } = parseFormulaWithTokens(formula);
        return new Entry(undefined, normalizeFormula(formula, tokens), node);
    }

    /**
     * An Unread Cell's Entry (ADR-0835): `formula`, with its `=`, as the file spells it, kept as it is and never computed, and
     * what the file saved for it. Its cell shows those Values, marked; one the file saved no Value for shows the `#VALUE!` of a
     * refused Formula, and so does whatever reads it.
     */
    static fromUnread(formula: string, unread: UnreadFormula): Entry {
        if (!formula.startsWith('=')) throw new RangeError('A Formula begins with an equals sign.');
        const rows = unread.values.length;
        const columns = elementAt(unread.values, 0).length;
        const array = new ValueArray(rows, columns);
        for (const [r, row] of unread.values.entries()) for (const [c, value] of row.entries()) array.set(r, c, value);
        return new Entry(undefined, formula, unread.values.some(row => row.includes(undefined)) ? ErrorNode.refusal : new ArrayNode(array), unread);
    }

    /**
     * Reads text as a user typed it into a cell: text beginning with `=` is a Formula in invariant syntax;
     * anything else is a constant read under `culture` and recorded parsed (ADR-0048). Empty text is no Entry,
     * and gives `undefined`. Throws a `FormulaSyntaxError` when the text is a Formula that cannot be read, or
     * text with a leading `+` or `-` that Excel reads as a Formula using syntax the engine does not implement
     * (`-B2 C2`) or nested past the limits the engine reads.
     */
    static parse(typed: string, culture: Culture): Entry | undefined {
        if (typed.length === 0) return undefined;
        if (typed.startsWith('=')) return Entry.fromFormula(typed);
        const constant = parseConstant(typed, culture);
        if (constant.kind === 'text') {
            const formula = Entry.signedFormula(typed);
            if (formula !== undefined) return formula;
        }
        return new Entry(constant, undefined, undefined);
    }

    /**
     * Text typed with a leading `+` or `-` that is not a constant is the Formula it spells after an `=`, as
     * Excel's cell editor reads it: `+A1` is `=+A1` and `-A1` is `=-A1` (observed with real keys). Text that does
     * not read as a Formula that way stays text: `undefined`. Throws where the Formula is refused for its
     * size alone: kept as text it would quietly be another Entry than the one typed. @internal
     */
    static signedFormula(typed: string): Entry | undefined {
        if (typed.length < 2 || (typed[0] !== '+' && typed[0] !== '-')) return undefined;
        try {
            return Entry.fromFormula(`=${typed}`);
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- text that is no Formula stays text, as Excel keeps it
            if (e instanceof FormulaSyntaxError && !e.isBeyondLimit) return undefined;
            throw e;
        }
    }

    /** Whether typed text would not be kept as text because of its leading sign: `signedFormula` reads it as a Formula, or refuses it. @internal */
    static isSignedFormula(typed: string): boolean {
        try {
            return Entry.signedFormula(typed) !== undefined;
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a refusal is an answer here: the text is a Formula
            if (e instanceof FormulaSyntaxError) return true;
            throw e;
        }
    }

    /** Two Entries are equal when they hold the same constant (exactly) or the same Formula text, and an Unread Cell's when the file saved the same for both. */
    equals(other: Entry | undefined): boolean {
        return other !== undefined && Value.same(this.constant, other.constant) && this.formula === other.formula
            && (this.unread === undefined || other.unread === undefined ? this.unread === other.unread : this.unread.equals(other.unread));
    }

    /** Whether two Entries that may be absent are equal: both absent, or equal. */
    static same(a: Entry | undefined, b: Entry | undefined): boolean {
        if (a === undefined || b === undefined) return a === b;
        return a.equals(b);
    }

    /** The Formula text, or the constant's invariant diagnostic form. */
    toString(): string {
        if (this.formula !== undefined) return this.formula;
        if (this.constant === undefined) throw new Error('Internal: an Entry is a constant or a Formula.');
        return this.constant.kind === 'number' ? formatRoundTrip(this.constant.number) : this.constant.toString();
    }
}

/** A Formula with each `@` written as a call of `SINGLE` around what it takes one Value of (ADR-0834). */
function singlesInFull(formula: string): string {
    const edits: { readonly at: number; readonly text: string; readonly over: number }[] = [];
    for (const [node, { start, end }] of parseFormulaWithSpans(formula).spans) {
        if (node.kind === 'single') edits.push({ at: start, text: 'SINGLE(', over: 1 }, { at: end, text: ')', over: 0 });
    }
    let text = formula;
    for (const { at, text: put, over } of edits.toSorted((a, b) => b.at - a.at)) text = text.slice(0, at) + put + text.slice(at + over);
    return text;
}
