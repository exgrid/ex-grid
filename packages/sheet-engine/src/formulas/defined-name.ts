// The Workbook's Defined Names (C#'s DefinedName.cs; CONTEXT.md, ADR-0832): what a name can be, and a Formula read with
// the names it reads bound to what they stand for.
import { CellAddress } from '../cell-address';
import { equalsIgnoreCase, isAsciiDigit, isLetter, startsWithAtIgnoreCase } from '../dotnet';
import type { Entry } from '../entry';
import { FormulaSyntaxError } from '../formula-syntax-error';
import type { Sheet } from '../sheet';
import { nodeOf, type HeldTable } from '../sheet-table';
import { ErrorNode, LetBinding, LetNode, type Node } from './nodes';
import { countDraws, mostNesting, parseFormulaIn } from './parser';
import { StructuredReference } from './structured-reference';

/** The longest name Excel takes: 255 characters. */
const longestName = 255;

/** What Excel's own names begin with (`_xlnm.Print_Area`). */
const builtInPrefix = '_xlnm.';

const rowColumnPattern = /^[Rr][0-9]*(?:[Cc][0-9]*)?$|^[Cc][0-9]*$/u;

/** A Defined Name, its Sheet told apart by `S`: the Sheet itself in a Workbook, its name in a document. Immutable. */
export interface NameOf<S> {
    readonly name: string;
    /** The Sheet whose own name it is, or `undefined` for one of the Workbook. */
    readonly scope: S | undefined;
    /** The Formula it stands for, every Reference in it absolute and qualified. */
    readonly refersTo: Entry;
    /** Whether it is hidden, as a file can hide one: read by Formulas, and offered nowhere. */
    readonly hidden: boolean;
}

/** One Defined Name a Workbook holds. */
export type HeldName = NameOf<Sheet>;

/**
 * Why `name` is not a name Excel lets a workbook define, or `undefined` when it is one: a letter of any script, `_` or
 * `\`, then letters, digits, `_`, `.`, `\` and `?`, at most 255 characters, and nothing that reads as a Reference in A1
 * or R1C1 notation, nor `TRUE` or `FALSE`, nor one of Excel's own, which begin with `_xlnm.`.
 */
export function whyNotADefinedName(name: string): string | undefined {
    if (name.length === 0) return 'A Defined Name cannot be empty.';
    if (name.length > longestName) return `A Defined Name is at most ${String(longestName)} characters.`;
    for (let i = 0; i < name.length; i++) {
        const c = name.charCodeAt(i);
        const first = isLetter(c) || c === 0x5f || c === 0x5c;
        if (!first && (i === 0 || !(isAsciiDigit(c) || c === 0x2e || c === 0x3f))) {
            return `'${name}' cannot be a Defined Name: a name begins with a letter, _ or \\, and holds only letters, digits, _, ., \\ and ?.`;
        }
    }
    if (CellAddress.tryParse(name) !== undefined || rowColumnPattern.test(name)) return `'${name}' reads as a Reference, and cannot be a Defined Name.`;
    if (startsWithAtIgnoreCase(name, 0, builtInPrefix)) return `'${name}' cannot be a Defined Name: Excel keeps the names that begin with ${builtInPrefix}`;
    if (equalsIgnoreCase(name, 'TRUE') || equalsIgnoreCase(name, 'FALSE')) return `'${name}' cannot be a Defined Name.`;
    return undefined;
}

/** Why `refersTo` is nothing a Defined Name stands for: no Formula, or one with a Reference that is relative or names no Sheet; `undefined` when it is. */
export function whyNotStoodFor(name: string, refersTo: Entry): string | undefined {
    if (refersTo.parsed === undefined) return `What '${name}' stands for is a Formula, which begins with =.`;
    for (const reference of refersTo.parsed.references()) {
        if (reference.sheetName === undefined) return `'${name}' stands for ${reference.write()}, which does not name its Sheet.`;
        if (!(reference.row1Absolute && reference.column1Absolute && reference.row2Absolute && reference.column2Absolute)) {
            return `'${name}' stands for ${reference.write()}, a relative Reference, which would name other cells in each cell that reads it: write it with $.`;
        }
    }
    for (const { structured } of refersTo.parsed.structuredReferences()) {
        if (structured.table.length === 0) return `'${name}' stands for ${structured.write()}, which does not name its table.`;
        if (structured.rows === 'thisRow') return `'${name}' stands for ${structured.write()}, the row of the cell that reads it, which would be another in each cell.`;
    }
    return undefined;
}

/** Whether `own` reads itself among the names that `find` finds, however far round. */
export function readsItself<S>(own: NameOf<S>, find: (name: string, qualifier: string | undefined, from: S | undefined) => NameOf<S> | undefined): boolean {
    const seen = new Set<NameOf<S>>();
    const queue = [own];
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
        if (next.refersTo.parsed === undefined) continue;
        for (const read of namesRead(next.refersTo.parsed)) {
            const held = find(read.name, read.sheetName, next.scope);
            if (held === own) return true;
            if (held === undefined || seen.has(held)) continue;
            seen.add(held);
            queue.push(held);
        }
    }
    return false;
}

/** A name a Formula reads or calls: a NameNode, or the call of what is no function ExSheet declares. */
export interface NameRead {
    readonly name: string;
    /** The Sheet's name written before it, unquoted. */
    readonly sheetName: string | undefined;
    /** Where it stands in the Formula's text. */
    readonly position: number;
    /** Whether it is called, as no table is. */
    readonly called: boolean;
}

/** The names a Formula reads that nothing in it binds, each where it stands, those it calls among them (`Tax(B2)`, where `Tax` stands for a `LAMBDA`). */
export function namesRead(node: Node): NameRead[] {
    switch (node.kind) {
        case 'name': return node.binding === undefined ? [{ name: node.name, sheetName: node.sheetName, position: node.position, called: false }] : [];
        case 'lambda': return namesRead(node.calculation);
        case 'invoke': return [node.callee, ...node.arguments].flatMap(namesRead);
        case 'intersection': return [...namesRead(node.left), ...namesRead(node.right)];
        case 'parentheses': return namesRead(node.inner);
        case 'unary':
        case 'percent': return namesRead(node.operand);
        case 'binary': return [...node.operands()].flatMap(namesRead);
        case 'function': {
            const read = node.arguments.flatMap(namesRead);
            return node.position === undefined ? read : [{ name: node.name, sheetName: undefined, position: node.position, called: true }, ...read];
        }
        case 'let': return [...node.bindings.flatMap(b => namesRead(b.value)), ...namesRead(node.calculation)];
        case 'number':
        case 'text':
        case 'boolean':
        case 'error':
        case 'missing':
        case 'reference':
        case 'structuredReference':
            return [];
        default: throw new Error(`Internal: ${String((node as { kind: unknown }).kind)} is no kind of node.`);
    }
}

/** Where a Formula that is bound stands, and how it finds what it reads. */
export interface NamesAt {
    readonly sheet: Sheet;
    /** Its row, 0-based, which `[@Revenue]` reads. */
    readonly row: number;
    readonly find: FindName;
    /** The Sheet Table named so, or, for no name, the one the Formula stands in (ADR-0833). */
    readonly table: (name: string) => HeldTable | undefined;
    /** Whether it is a rule's Formula, which reads a table only through a name that stands for its cells (ADR-0770, ADR-0773). */
    readonly isRule?: boolean;
}

/** How a Formula finds a name where it reads one: the name, its Sheet qualifier, and the Sheet it is read from. */
export type FindName = (name: string, qualifier: string | undefined, from: Sheet | undefined) => HeldName | undefined;

/**
 * `formula` read with every Defined Name it reads bound to what the name stands for, as a `LET` binds one: computed
 * when first read, and at most once; and with the cells each structured reference and each bare name of a Sheet Table
 * reads in its place (ADR-0833). `undefined` where it reads none that is defined. The bindings stand around the
 * Formula, so its References, Linked Tables and calls are its own and its names', and it is recalculated for either.
 * Throws a FormulaSyntaxError where the names nest deeper than the engine computes.
 */
export function bindNames(formula: string, { sheet, row, find, table: findTable, isRule = false }: NamesAt): Node | undefined {
    const bindings = new Map<HeldName | HeldTable, LetBinding>();
    const read = { table: false };
    let places = countDraws(formula);
    let depth = 0;
    const bindingOf = (held: HeldName): LetBinding => {
        const known = bindings.get(held);
        if (known !== undefined) return known;
        const text = held.refersTo.formula;
        if (text === undefined) throw new Error('Internal: a Defined Name stands for a Formula.');
        if (++depth > mostNesting) throw new FormulaSyntaxError(text, 0, `names stand for names more than ${String(mostNesting)} deep.`, { isBeyondLimit: true });
        const firstPlace = places;
        places += countDraws(text);
        const binding = new LetBinding(held.name);
        binding.value = parse(text, held.scope, firstPlace);
        bindings.set(held, binding);
        depth--;
        return binding;
    };
    const parse = (text: string, from: Sheet | undefined, firstPlace: number): Node => parseFormulaIn(text, {
        firstPlace,
        resolve: (name, qualifier, called) => {
            const held = find(name, qualifier, from);
            if (held !== undefined) return bindingOf(held);
            const table = qualifier === undefined && !called && !(isRule && depth === 0) ? findTable(name) : undefined;
            if (table === undefined) return undefined;
            let binding = bindings.get(table);
            if (binding === undefined) {
                binding = new LetBinding(table.name);
                binding.value = nodeOf(table, new StructuredReference(table.name, undefined, undefined, undefined), from, undefined);
                bindings.set(table, binding);
            }
            return binding;
        },
        table: reference => {
            const table = findTable(reference.table);
            // A Formula in no table that names none has nothing to read; Excel refuses one as it is typed.
            if (table === undefined && reference.table.length > 0) return undefined;
            read.table = true;
            if (table === undefined) return ErrorNode.refusal;
            return nodeOf(table, reference, from, row);
        },
    });
    const node = parse(formula, sheet, 0);
    if (bindings.size === 0) return read.table ? node : undefined;
    return new LetNode([...bindings.values()], node, true);
}

/** What `node` stands for where it is a Defined Name alone (`=Rates`), through the names it stands for; else `node` itself. */
export function stoodFor(node: Node): Node {
    let read = node.kind === 'let' && node.definesNames ? node.calculation : node;
    while (read.kind === 'name' && read.binding !== undefined) read = read.binding.value;
    return read === node || (node.kind === 'let' && read === node.calculation) ? node : read;
}
