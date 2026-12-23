// A Sheet's AutoFilter (C#'s SheetAutoFilter.cs; ADR-0733): a range whose first row is its header, and a criterion per
// column, which the engine judges over the cells' Values and shown text. Immutable: setting a criterion makes another.

import { CellAddress } from './cell-address';
import { CellRange } from './cell-range';
import { parseNumber } from './constant-parser';
import type { Culture } from './culture';
import { compareValues } from './formulas/evaluator';
import { wildcardMatches } from './formulas/functions/lookup';
import { writtenText } from './number-text';
import { Value } from './value';

/** The operators a Text Filter or a Number Filter names, Excel's Custom AutoFilter's (ADR-0733 section 2). */
export type AutoFilterOperator =
    | 'equals' | 'notEquals' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual'
    | 'beginsWith' | 'endsWith' | 'contains' | 'doesNotContain';

/** The operators, in the order Excel's Custom AutoFilter lists them. */
export const autoFilterOperators: readonly AutoFilterOperator[] = Object.freeze([
    'equals', 'notEquals', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'beginsWith', 'endsWith', 'contains', 'doesNotContain',
]);

/** One condition of a Text Filter or a Number Filter: an operator and the text typed as its operand (ADR-0733). */
export interface AutoFilterCondition {
    /** What the condition asks of a cell. */
    readonly operator: AutoFilterOperator;
    /** As typed: a number in the Sheet's culture for a comparison of numbers, `*` and `?` as Excel's wildcards in text. */
    readonly operand: string;
}

/**
 * A column's criterion (ADR-0733 section 2): Excel's value list, the shown texts checked and whether (Blanks) is; or one
 * or two conditions joined by And or Or.
 */
export type AutoFilterCriterion =
    | { readonly kind: 'values'; readonly values: readonly string[]; readonly blanks: boolean }
    | { readonly kind: 'conditions'; readonly conditions: readonly AutoFilterCondition[]; readonly join: 'and' | 'or' };

/** A cell as a criterion judges it: its Value, `undefined` for a blank, and the text the cell shows. */
export interface AutoFilterCell {
    /** The cell's Value, `undefined` for a blank. */
    readonly value: Value | undefined;
    /** The text the cell shows under its Number Format. */
    readonly shown: string;
}

/**
 * A Sheet's AutoFilter (CONTEXT.md, AutoFilter; ADR-0733): its range, whose first row is the header and the rest the
 * rows it filters, and the criteria set on its columns, by the column's 0-based index on the Sheet.
 */
export class SheetAutoFilter {
    /** The range: the header row and the rows it filters. */
    readonly range: CellRange;

    /** The criteria, by the column's 0-based index on the Sheet, each inside the range. */
    readonly criteria: ReadonlyMap<number, AutoFilterCriterion>;

    private constructor(range: CellRange, criteria: ReadonlyMap<number, AutoFilterCriterion>) {
        this.range = range;
        this.criteria = criteria;
    }

    /**
     * The number a condition's operand reads as under `culture`, as the engine reads it when it judges (ADR-0733 section 2):
     * a number, a currency, a percentage or a date typed as a cell takes them; `undefined` for an operand that reads as none.
     */
    static operandNumber(operand: string, culture: Culture): number | undefined {
        return parseNumber(operand, culture);
    }

    /** The operand that reads as `number` under `culture`: the number in General form, as a user would type it. */
    static operandText(number: number, culture: Culture): string {
        return writtenText(number, culture);
    }

    /**
     * An AutoFilter over `range` with `criteria`, each checked. Throws a RangeError for a range of one row, which has a
     * header and nothing to filter, or a criterion on a column outside it; a TypeError for a criterion that is not one.
     */
    static of(range: CellRange, criteria: ReadonlyMap<number, AutoFilterCriterion> = new Map()): SheetAutoFilter {
        if (range.rowCount < 2) throw new RangeError(`An AutoFilter's range is a header row and the rows below it; ${range.toString()} is one row.`);
        const checked = new Map<number, AutoFilterCriterion>();
        for (const [column, criterion] of [...criteria].toSorted(([a], [b]) => a - b)) {
            if (!Number.isInteger(column) || column < range.first.column || column > range.last.column) {
                throw new RangeError(`An AutoFilter over ${range.toString()} has no column ${String(column)}.`);
            }
            checked.set(column, checkedCriterion(criterion));
        }
        return new SheetAutoFilter(range, checked);
    }

    /** The header row, 0-based. */
    get headerRow(): number {
        return this.range.first.row;
    }

    /** Whether any column holds a criterion. */
    get filters(): boolean {
        return this.criteria.size > 0;
    }

    /** This AutoFilter with `criterion` on `column`, or none there when `undefined`. */
    with(column: number, criterion: AutoFilterCriterion | undefined): SheetAutoFilter {
        const criteria = new Map(this.criteria);
        if (criterion === undefined) criteria.delete(column);
        else criteria.set(column, criterion);
        return SheetAutoFilter.of(this.range, criteria);
    }

    /** This AutoFilter with no criterion. */
    get cleared(): SheetAutoFilter {
        return SheetAutoFilter.of(this.range);
    }

    /**
     * Whether the row reads as kept: `cellAt` gives each column's cell on that row, and every criterion keeps it (criteria
     * on several columns join with And); `readNumber` reads an operand in the Sheet's culture. `skip` leaves one column's criterion out, as the value list of that column is
     * drawn from the rows the others keep.
     */
    keeps(cellAt: (column: number) => AutoFilterCell, readNumber: AutoFilterNumberReader, skip?: number): boolean {
        for (const [column, criterion] of this.criteria) {
            if (column !== skip && !criterionKeeps(criterion, cellAt(column), readNumber)) return false;
        }
        return true;
    }

    /**
     * The AutoFilter after `count` rows or columns are inserted at `start` (`count` above 0) or deleted from it (below 0)
     * (ADR-0733 section 5): a range that holds the place grows or shrinks, one below or right of it moves, and one whose
     * header row, or every column, is deleted goes. `edge` is the Sheet's last row or column, 0-based.
     */
    restructured(axis: 'rows' | 'columns', start: number, count: number, edge: number): SheetAutoFilter | undefined {
        const rows = axis === 'rows';
        const first = rows ? this.range.first.row : this.range.first.column;
        const last = rows ? this.range.last.row : this.range.last.column;
        const moved = count > 0 ? inserted(first, last, start, count, edge) : deleted(first, last, start, -count);
        if (moved === undefined) return undefined;
        // A deleted header row takes the AutoFilter with it: what was its first data row is no header.
        if (rows && count < 0 && first >= start && first < start - count) return undefined;
        const range = rows
            ? new CellRange(new CellAddress(moved[0], this.range.first.column), new CellAddress(moved[1], this.range.last.column))
            : new CellRange(new CellAddress(this.range.first.row, moved[0]), new CellAddress(this.range.last.row, moved[1]));
        if (range.rowCount < 2) return undefined;
        const criteria = new Map<number, AutoFilterCriterion>();
        for (const [column, criterion] of this.criteria) {
            if (rows) {
                criteria.set(column, criterion);
                continue;
            }
            if (count > 0) criteria.set(column >= start ? column + count : column, criterion);
            else if (column < start) criteria.set(column, criterion);
            else if (column >= start - count) criteria.set(column + count, criterion);
        }
        return SheetAutoFilter.of(range, criteria);
    }

    /** Whether two AutoFilters are the same range with the same criteria. */
    equals(other: SheetAutoFilter | undefined): boolean {
        if (other === undefined || !this.range.equals(other.range) || this.criteria.size !== other.criteria.size) return false;
        for (const [column, criterion] of this.criteria) {
            const theirs = other.criteria.get(column);
            if (theirs === undefined || !sameCriterion(criterion, theirs)) return false;
        }
        return true;
    }
}

/** Whether `criterion` keeps a row whose cell in its column is `cell` (ADR-0733 section 2). */
export function criterionKeeps(criterion: AutoFilterCriterion, cell: AutoFilterCell, readNumber: AutoFilterNumberReader): boolean {
    if (criterion.kind === 'values') {
        return cell.value === undefined ? criterion.blanks : criterion.values.some(text => sameShown(text, cell.shown));
    }
    const kept = criterion.conditions.map(condition => conditionKeeps(condition, cell, readNumber));
    return criterion.join === 'and' ? kept.every(Boolean) : kept.some(Boolean);
}

/**
 * Whether one condition keeps a cell. A comparison of order compares numbers where both the cell and the operand are
 * numbers, and text where both are text, without regard to case; a cell and an operand of different kinds are not kept,
 * as Excel's Number Filters pass text over. Equality reads the operand as a number where the cell is one and the operand
 * reads so, and otherwise matches the shown text, wildcards and all. Begins with, ends with, contains and does not
 * contain match the shown text. A blank cell is kept only by does not equal and does not contain a non-empty operand.
 */
function conditionKeeps(condition: AutoFilterCondition, cell: AutoFilterCell, readNumber: AutoFilterNumberReader): boolean {
    const { operator, operand } = condition;
    const negated = operator === 'notEquals' || operator === 'doesNotContain';
    if (cell.value === undefined) return negated ? operand !== '' : operator === 'equals' && operand === '';
    switch (operator) {
        case 'equals':
        case 'notEquals': {
            const number = readNumber(operand);
            const same = cell.value.kind === 'number' && number !== undefined && !hasWildcard(operand)
                ? cell.value.number === number
                : wildcardMatches(operand, cell.shown);
            return operator === 'equals' ? same : !same;
        }
        case 'beginsWith': return wildcardMatches(`${operand}*`, cell.shown);
        case 'endsWith': return wildcardMatches(`*${operand}`, cell.shown);
        case 'contains': return wildcardMatches(`*${operand}*`, cell.shown);
        case 'doesNotContain': return !wildcardMatches(`*${operand}*`, cell.shown);
        case 'greaterThan': return orderOf(cell.value, operand, readNumber, order => order > 0);
        case 'greaterThanOrEqual': return orderOf(cell.value, operand, readNumber, order => order >= 0);
        case 'lessThan': return orderOf(cell.value, operand, readNumber, order => order < 0);
        case 'lessThanOrEqual': return orderOf(cell.value, operand, readNumber, order => order <= 0);
        default: throw new Error(`Internal: ${String(operator)} is no AutoFilter operator.`);
    }
}

// A comparison of order: numbers with numbers, text with text; a cell and an operand of different kinds are not kept.
function orderOf(value: Value, operand: string, readNumber: AutoFilterNumberReader, keeps: (order: number) => boolean): boolean {
    const number = readNumber(operand);
    if (value.kind === 'number' && number !== undefined) return keeps(value.number < number ? -1 : value.number > number ? 1 : 0);
    if (value.kind === 'text' && number === undefined) return keeps(compareValues(value, Value.fromText(operand)));
    return false;
}

/** Reads an operand as a number in the Sheet's culture, as a typed entry is read, or `undefined` where it is not one. */
export type AutoFilterNumberReader = (operand: string) => number | undefined;

function hasWildcard(operand: string): boolean {
    return operand.includes('*') || operand.includes('?');
}

// Two shown texts alike as Excel's value list matches them: without regard to case.
function sameShown(a: string, b: string): boolean {
    return a.length === b.length && wildcardMatches(a.replace(/[*?~]/gu, '~$&'), b);
}

function checkedCriterion(criterion: AutoFilterCriterion): AutoFilterCriterion {
    // Checked as an untyped caller may hand it.
    const given: { readonly kind?: unknown; readonly values?: unknown; readonly blanks?: unknown; readonly conditions?: unknown; readonly join?: unknown } = criterion;
    if (given.kind === 'values') {
        if (!Array.isArray(given.values) || !given.values.every(each => typeof each === 'string')) throw new TypeError('A value list\'s values are the shown texts checked.');
        if (typeof given.blanks !== 'boolean') throw new TypeError('A value list says whether (Blanks) is checked.');
        return Object.freeze({ kind: 'values', values: Object.freeze([...new Set<string>(given.values)]), blanks: given.blanks });
    }
    if (given.kind === 'conditions') {
        const { conditions, join } = given;
        if (!Array.isArray(conditions) || conditions.length < 1 || conditions.length > 2) throw new TypeError('A Custom AutoFilter holds one condition or two.');
        if (join !== 'and' && join !== 'or') throw new TypeError('A Custom AutoFilter joins its conditions with And or Or.');
        const checked = conditions.map((condition: unknown): AutoFilterCondition => {
            const { operator, operand }: { readonly operator?: unknown; readonly operand?: unknown } = typeof condition === 'object' && condition !== null ? condition : {};
            if (typeof operator !== 'string' || !autoFilterOperators.includes(operator as AutoFilterOperator)) throw new TypeError(`${JSON.stringify(operator)} is no AutoFilter operator.`); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the check itself
            if (typeof operand !== 'string') throw new TypeError('A condition\'s operand is text.');
            return Object.freeze({ operator: operator as AutoFilterOperator, operand }); // oxlint-disable-line typescript/no-unsafe-type-assertion -- checked above
        });
        return Object.freeze({ kind: 'conditions', conditions: Object.freeze(checked), join });
    }
    throw new TypeError('An AutoFilter criterion is a value list or one or two conditions.');
}

function sameCriterion(a: AutoFilterCriterion, b: AutoFilterCriterion): boolean {
    if (a.kind === 'values' && b.kind === 'values') {
        return a.blanks === b.blanks && a.values.length === b.values.length && a.values.every((text, at) => text === b.values[at]);
    }
    if (a.kind === 'conditions' && b.kind === 'conditions') {
        return a.join === b.join && a.conditions.length === b.conditions.length
            && a.conditions.every((each, at) => each.operator === b.conditions[at]?.operator && each.operand === b.conditions[at].operand);
    }
    return false;
}

function inserted(first: number, last: number, start: number, count: number, edge: number): readonly [number, number] | undefined {
    if (start > last) return [first, last];
    if (start <= first) return first + count > edge ? undefined : [first + count, Math.min(last + count, edge)];
    return [first, Math.min(last + count, edge)];
}

function deleted(first: number, last: number, start: number, count: number): readonly [number, number] | undefined {
    const end = start + count - 1;
    if (start > last) return [first, last];
    if (end < first) return [first - count, last - count];
    const keptBefore = Math.max(0, start - first);
    const keptAfter = Math.max(0, last - end);
    if (keptBefore + keptAfter === 0) return undefined;
    const newFirst = Math.min(first, start);
    return [newFirst, newFirst + keptBefore + keptAfter - 1];
}
