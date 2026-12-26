// What the rules of a Sheet that apply to ranges share, its Conditional Formats and its Data Validations (C#'s
// RangedRules.cs; ADR-0770 section 4, ADR-0773 section 6): where a rule goes when rows are inserted, cells are pasted over it
// or a fill extends it, and how its Formulas are held.

import { CellAddress } from './cell-address';
import { CellRange } from './cell-range';
import { Entry } from './entry';
import type { Node } from './formulas/nodes';
import type { Reference } from './formulas/reference';
import type { LocalReferences, StructuralEdit } from './formulas/structural-edit';
import { defined, elementAt } from './must';

/** A rule over ranges of a Sheet, whose relative References are written for the corner of its ranges taken together: a
 * ConditionalFormat and a DataValidation have this shape, and neither says so in a surface this is no part of. @internal */
export interface RangedRule<T> {
    readonly ranges: readonly CellRange[];
    readonly corner: CellAddress;
    /** Whether what it says of a cell reads all the ranges it applies to. */
    readonly readsItsRanges: boolean;
    /** This rule over other ranges, asking of each cell what it asked before: its relative References follow the corner. */
    over(ranges: readonly CellRange[]): T;
    /** This rule with its Formulas as they are written, for other ranges. */
    with(parts: { readonly ranges: readonly CellRange[] }): T;
    /** This rule with its Formulas' References mapped. */
    rewritten(map: (reference: Reference) => Reference | undefined, requalify?: (sheet: string) => string | undefined): T;
    /** Whether `other`, wherever it applies, says of a cell what this rule would. */
    saysAs(other: T): boolean;
    equals(other: T): boolean;
    /** Whether its ranges are `ranges`, in the same order. */
    coversExactly(ranges: readonly CellRange[]): boolean;
}

/** `ranges` as given, each once. Throws a RangeError for none. @internal */
export function distinctRanges(ranges: Iterable<CellRange>, what: string): readonly CellRange[] {
    const distinct: CellRange[] = [];
    for (const range of ranges) if (!distinct.some(d => d.equals(range))) distinct.push(range);
    if (distinct.length === 0) throw new RangeError(`${what} applies to at least one range.`);
    return Object.freeze(distinct);
}

/**
 * `rule` after rows or columns are inserted or deleted: its ranges moved, grown and shrunk, the rows inserted after one it
 * covers taking it, and its Formulas rewritten as a cell's; `undefined` where no cell is left, `rule` itself where nothing
 * changed. @internal
 */
export function restructuredRule<T extends RangedRule<T>>(rule: T, edit: StructuralEdit, sheet: LocalReferences): T | undefined {
    const ranges = rule.ranges.map(range => restructuredRange(range, edit)).filter(range => range !== undefined);
    if (ranges.length === 0) return undefined;
    // The Formulas are written for the cell that stands at the new corner, where it stood before, rewritten, and written
    // for the corner again: a rule over every row keeps its corner where the row inserted there stood nowhere.
    const to = cornerOf(ranges);
    const stood = edit.inverse.move(to) ?? to;
    const now = defined(edit.move(stood), 'where the cell a rule\'s corner is read from goes');
    const after = rule.over([new CellRange(stood)]).rewritten(reference => edit.map(reference, sheet)).with({ ranges: [new CellRange(now)] }).over(ranges);
    return after.equals(rule) ? rule : after;
}

/** `rule` without the cells of `cut`; `rule` itself where it covered none, `undefined` where none is left. @internal */
export function ruleWithout<T extends RangedRule<T>>(rule: T, cut: CellRange): T | undefined {
    if (!rule.ranges.some(range => overlap(range, cut) !== undefined)) return rule;
    const ranges = rule.ranges.flatMap(range => minus(range, cut));
    return ranges.length === 0 ? undefined : rule.over(ranges);
}

/** The cells of a copied block that are laid down together, and the cell their top-left one lands on: the whole block, or the
 * rows of it that fall between two rows a paste leaves out (ADR-0733 section 5). @internal */
export interface PastedPart {
    readonly source: CellRange;
    readonly origin: CellAddress;
}

/**
 * `rules` after a paste of `parts` of what was copied, over the cells of `written` (ADR-0770
 * section 4, ADR-0773 section 6): the cells written leave the rules they were under, and take those of the cells copied. A rule judged on each
 * cell is extended where the Sheet has one that says the same, and goes first where it has none; one that reads its
 * ranges keeps the cells it covered already, and over the others is a rule of its own. @internal
 */
export function rulesAfterPaste<T extends RangedRule<T>>(
    rules: readonly T[], copied: readonly T[], parts: readonly PastedPart[], written: readonly CellRange[],
): readonly T[] {
    const placed = copied.map(rule => ({
        rule,
        ranges: parts.flatMap(({ source, origin }) => within(rule.ranges, source).map(range => moved(range, origin.row - source.first.row, origin.column - source.first.column))),
    }));
    return rulesWritten(rules, placed, written, false);
}

/**
 * `rules` after a fill from `source` over `target`, which extends it along one axis: every rule of the source goes on over
 * the cells its own cells are repeated on, and the target's own go (ADR-0770 section 4). `written` is the target less the
 * rows the fill leaves out, whose cells keep the rules they have (ADR-0733 section 5). @internal
 */
export function rulesAfterFill<T extends RangedRule<T>>(rules: readonly T[], source: CellRange, target: CellRange, written: readonly CellRange[]): readonly T[] {
    const vertical = target.first.column === source.first.column && target.last.column === source.last.column;
    const placed = rules.map(rule => ({
        rule,
        ranges: within(rule.ranges, source).flatMap(range => repeated(range, source, target, vertical)).flatMap(range => within(written, range)),
    })).filter(({ ranges }) => ranges.length > 0);
    return rulesWritten(rules, placed, written, true);
}

/**
 * `rules` with the cells of `written` taken from every one of them, then each rule of `placed` over its ranges: into the rule
 * that says the same, or as a rule before the rest. @internal
 */
export function rulesWritten<T extends RangedRule<T>>(
    rules: readonly T[], placed: readonly { readonly rule: T; readonly ranges: readonly CellRange[] }[],
    written: readonly CellRange[], extending: boolean,
): readonly T[] {
    if (rules.length === 0 && placed.length === 0) return rules;
    // Each rule beside the ranges it had, which tell whether it is the very rule a cell came from.
    const list: { readonly was: T; left: readonly CellRange[] }[] = rules.map(rule => ({
        was: rule,
        left: written.reduce<readonly CellRange[]>((ranges, cut) => ranges.flatMap(range => minus(range, cut)), rule.ranges),
    }));
    const added: T[] = [];
    for (const { rule, ranges } of placed) {
        if (ranges.length === 0) continue;
        const own = list.find(({ was }) => (rule.readsItsRanges ? was.equals(rule) : was.saysAs(rule)));
        if (own !== undefined && (extending || !rule.readsItsRanges)) {
            own.left = joined([...own.left, ...ranges]);
            continue;
        }
        let others = ranges;
        if (own !== undefined) {
            // The cells the rule covered before stay in it; the rest are compared among themselves.
            own.left = joined([...own.left, ...ranges.flatMap(range => own.was.ranges.map(had => overlap(had, range)).filter(range_ => range_ !== undefined))]);
            others = own.was.ranges.reduce<readonly CellRange[]>((rest, had) => rest.flatMap(range => minus(range, had)), ranges);
        }
        if (others.length > 0) added.push(rule.over(joined(others)));
    }
    return [...added, ...list.flatMap(({ was, left }) => (left.length === 0 ? [] : [was.coversExactly(left) ? was : was.over(left)]))];
}

function moved(range: CellRange, rows: number, columns: number): CellRange {
    return new CellRange(new CellAddress(range.first.row + rows, range.first.column + columns), new CellAddress(range.last.row + rows, range.last.column + columns));
}

// The cells of `target` a fill gives what the cells of `range`, a part of `source`, hold: the source repeated along the fill, on either side of it.
function repeated(range: CellRange, source: CellRange, target: CellRange, vertical: boolean): CellRange[] {
    const at = (address: CellAddress): number => (vertical ? address.row : address.column);
    const length = vertical ? source.rowCount : source.columnCount;
    const spanning = at(range.first) === at(source.first) && at(range.last) === at(source.last);
    const across = (first: number, last: number): CellRange => (vertical
        ? new CellRange(new CellAddress(first, range.first.column), new CellAddress(last, range.last.column))
        : new CellRange(new CellAddress(range.first.row, first), new CellAddress(range.last.row, last)));
    if (spanning) return [across(at(target.first), at(target.last))];
    const result: CellRange[] = [];
    // The first repeat of the source that reaches the target, wherever it stands before or after the source.
    for (let shift = Math.floor((at(target.first) - at(source.first)) / length) * length; at(range.first) + shift <= at(target.last); shift += length) {
        const first = Math.max(at(range.first) + shift, at(target.first));
        const last = Math.min(at(range.last) + shift, at(target.last));
        if (first <= last) result.push(across(first, last));
    }
    return result;
}

/** A Formula as the engine writes it, and as it is computed. @internal */
export interface Judging {
    readonly formula: string;
    readonly node: Node;
}

/** @internal */
export function parsedFormula(formula: string): Judging {
    const entry = Entry.fromFormula(formula);
    if (entry.formula === undefined || entry.parsed === undefined) throw new Error('Internal: a Formula is parsed.');
    return { formula: entry.formula, node: entry.parsed };
}

/** The part of `a` inside `b`, or `undefined` where they share no cell. @internal */
export function overlap(a: CellRange, b: CellRange): CellRange | undefined {
    const top = Math.max(a.first.row, b.first.row);
    const left = Math.max(a.first.column, b.first.column);
    const bottom = Math.min(a.last.row, b.last.row);
    const right = Math.min(a.last.column, b.last.column);
    return top > bottom || left > right ? undefined : new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
}

// The parts of `ranges` inside `area`, in their order.
function within(ranges: readonly CellRange[], area: CellRange): CellRange[] {
    return ranges.map(range => overlap(range, area)).filter(range => range !== undefined);
}

/** `range` less the cells of `cut`: the rows above it, those beside it left then right, and the rows below. @internal */
export function minus(range: CellRange, cut: CellRange): CellRange[] {
    const shared = overlap(range, cut);
    if (shared === undefined) return [range];
    const left: CellRange[] = [];
    const add = (top: number, first: number, bottom: number, last: number): void => {
        if (top <= bottom && first <= last) left.push(new CellRange(new CellAddress(top, first), new CellAddress(bottom, last)));
    };
    add(range.first.row, range.first.column, shared.first.row - 1, range.last.column);
    add(shared.first.row, range.first.column, shared.last.row, shared.first.column - 1);
    add(shared.first.row, shared.last.column + 1, shared.last.row, range.last.column);
    add(shared.last.row + 1, range.first.column, range.last.row, range.last.column);
    return left;
}

/**
 * `ranges` with those that overlap or stand side by side over the same columns made one, and so over the same rows, until
 * no two make one; each in the place of the first of those it is made of. @internal
 */
export function joined(ranges: readonly CellRange[]): CellRange[] {
    let list = ranges.map((range, at) => ({ range, at }));
    for (let before = -1; before !== list.length;) {
        before = list.length;
        list = joinedAlong(joinedAlong(list, true), false);
    }
    return list.toSorted((a, b) => a.at - b.at).map(({ range }) => range);
}

function joinedAlong(list: readonly { readonly range: CellRange; readonly at: number }[], rows: boolean): { range: CellRange; at: number }[] {
    const across = (range: CellRange): readonly [number, number] => (rows ? [range.first.column, range.last.column] : [range.first.row, range.last.row]);
    const along = (range: CellRange): readonly [number, number] => (rows ? [range.first.row, range.last.row] : [range.first.column, range.last.column]);
    const order = ({ range, at }: { readonly range: CellRange; readonly at: number }): readonly number[] => [...across(range), along(range)[0], at];
    const sorted = list.toSorted((a, b) => {
        const second = order(b);
        const at = order(a).findIndex((part, i) => part !== second[i]);
        return at < 0 ? 0 : elementAt(order(a), at) - elementAt(second, at);
    });
    const result: { range: CellRange; at: number }[] = [];
    for (const next of sorted) {
        const last = result.at(-1);
        if (last === undefined || across(last.range)[0] !== across(next.range)[0] || across(last.range)[1] !== across(next.range)[1]
            || along(next.range)[0] > along(last.range)[1] + 1) {
            result.push(next);
            continue;
        }
        const end = along(last.range)[1] >= along(next.range)[1] ? last.range.last : next.range.last;
        result[result.length - 1] = { range: new CellRange(last.range.first, end), at: Math.min(last.at, next.at) };
    }
    return result;
}

/** The top-left corner of `ranges` taken together. @internal */
export function cornerOf(ranges: readonly CellRange[]): CellAddress {
    let { row, column } = elementAt(ranges, 0).first;
    for (const { first } of ranges) {
        row = Math.min(row, first.row);
        column = Math.min(column, first.column);
    }
    return new CellAddress(row, column);
}

// A range after an insertion or a deletion. An insertion inside it, or just past its end, grows it: the rows inserted take
// the rule of the row before them, as they take its Cell Format (ADR-0046).
function restructuredRange(range: CellRange, edit: StructuralEdit): CellRange | undefined {
    const rows = edit.axis === 'rows';
    const first = rows ? range.first.row : range.first.column;
    const last = rows ? range.last.row : range.last.column;
    const edge = edit.size - 1;
    // A range of every row (column) keeps every row through an edit along them.
    if (first === 0 && last === edge) return range;
    let from = first;
    let to = last;
    if (edit.isInsert) {
        if (first >= edit.start) from = first + edit.count;
        if (last >= edit.start - 1) to = Math.min(last + edit.count, edge);
        if (from > edge) return undefined;
    } else {
        const end = edit.start + edit.count - 1;
        if (first >= edit.start && last <= end) return undefined;
        from = first < edit.start ? first : first > end ? first - edit.count : edit.start;
        to = last > end ? last - edit.count : last >= edit.start ? edit.start - 1 : last;
    }
    return rows
        ? new CellRange(new CellAddress(from, range.first.column), new CellAddress(to, range.last.column))
        : new CellRange(new CellAddress(range.first.row, from), new CellAddress(range.last.row, to));
}

/** `formula` with its References mapped as a cell's are. @internal */
export function rewrittenFormula(formula: string, map: (reference: Reference) => Reference | undefined, requalify?: (sheet: string) => string | undefined): string {
    const mapped = Entry.rewrite(Entry.fromFormula(formula), map, requalify).formula;
    if (mapped === undefined) throw new Error('Internal: a Formula rewritten is a Formula.');
    return mapped;
}

/**
 * A rule's Formula as an untyped caller may hand it, as the engine writes it. Throws a TypeError for what is no Formula, a
 * FormulaSyntaxError for one that cannot be read, and a RangeError for one that reads a table by name, as Excel refuses there. @internal
 */
export function checkedRuleFormula(formula: unknown, rule: string, adr: string): string {
    if (typeof formula !== 'string' || !formula.startsWith('=')) throw new TypeError(`${JSON.stringify(formula)} is not a Formula: it begins with '='.`);
    const read = parsedFormula(formula);
    for (const { structured } of read.node.structuredReferences()) {
        throw new RangeError(`${rule}'s Formula cannot read a table by name, as ${structured.write()} does; it can read the cells, or a Defined Name for them (${adr}).`);
    }
    return read.formula;
}
