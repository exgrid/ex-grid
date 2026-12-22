// A Sheet's AutoFilter across a file (ADR-0733 §1), as ExSheet.Xlsx's AutoFilterFile carries it: the value lists and Custom
// AutoFilters both ways, Text Filters as Excel writes them (`begins with x` is `equal x*`), numbers in the file's invariant
// form and the Sheet's culture, and the rows a file hides under a criterion opened as filtered.

import type { XlsxAutoFilter, XlsxAutoFilterRead, XlsxCustomFilter, XlsxFilterColumn } from '@ex-grid/data-xlsx';
import {
    CellAddress, CellRange, HiddenPositions, SheetAutoFilter,
    type AutoFilterCondition, type AutoFilterCriterion, type Culture,
} from '@ex-grid/sheet-engine';
import { parseDouble, roundTrip } from './invariant';
import type { NotCarriedKind } from './open-report';

/** What the file layer names that is a criterion ExSheet's AutoFilter has no place for. */
const criteriaNotCarried = ['top10', 'colorFilter', 'dynamicFilter', 'iconFilter', 'dateGroupItem', 'customFilters', 'filterColumn'];

/** An AutoFilter read from a file, and what of it the Open Report says. */
export interface FileAutoFilter {
    readonly filter: SheetAutoFilter | undefined;
    readonly notCarried: readonly { readonly kind: NotCarriedKind; readonly detail: string }[];
}

/**
 * The Sheet's AutoFilter from what the file layer read (ADR-0733 §1): each value list and Custom AutoFilter it holds; a
 * criterion ExSheet has no place for opens as none and is said (`autoFilterCriterion`), and so is anything else of it
 * (`autoFilter`: a sort state, a hidden button, a range of no rows below its header).
 */
export function autoFilterFromFile(read: XlsxAutoFilterRead | null, culture: Culture): FileAutoFilter {
    if (read === null) return { filter: undefined, notCarried: [] };
    const notCarried = read.notRead.map(name => ({ kind: (criteriaNotCarried.includes(name) ? 'autoFilterCriterion' : 'autoFilter') as NotCarriedKind, detail: name }));
    const file = read.filter;
    if (file === null) return { filter: undefined, notCarried: [...notCarried, { kind: 'autoFilter', detail: 'range' }] };
    const criteria = new Map<number, AutoFilterCriterion>();
    for (const column of file.columns) criteria.set(file.firstColumn + column.column, criterionFromFile(column, culture));
    const range = new CellRange(new CellAddress(file.headerRow, file.firstColumn), new CellAddress(file.lastRow, file.lastColumn));
    return { filter: SheetAutoFilter.of(range, criteria), notCarried };
}

/**
 * The rows a file hides, split as a Sheet holds them (ADR-0733 §1): where the AutoFilter opens with a criterion, those it
 * hides below its header are filtered, as Excel cannot tell them from rows hidden by hand there either, and the rest stay
 * hidden; otherwise every one stays hidden.
 */
export function splitHidden(hidden: HiddenPositions, filter: SheetAutoFilter | undefined): { readonly hidden: HiddenPositions; readonly filtered: HiddenPositions } {
    if (filter === undefined || !filter.filters) return { hidden, filtered: HiddenPositions.none };
    const first = filter.headerRow + 1;
    const last = filter.range.last.row;
    const filtered = HiddenPositions.of(hidden.runs
        .filter(run => run.last >= first && run.first <= last)
        .map(run => ({ first: Math.max(run.first, first), last: Math.min(run.last, last) })));
    return { hidden: hidden.show(first, last), filtered };
}

/** The AutoFilter as the file layer writes it, its criteria by column from its first (ADR-0733 §1). */
export function autoFilterToFile(filter: SheetAutoFilter, culture: Culture): XlsxAutoFilter {
    const first = filter.range.first;
    const last = filter.range.last;
    return {
        headerRow: first.row, firstColumn: first.column, lastRow: last.row, lastColumn: last.column,
        columns: [...filter.criteria].map(([column, criterion]) => criterionToFile(column - first.column, criterion, culture)),
    };
}

/** The rows a Sheet writes hidden: those it hides and those its AutoFilter leaves out, as Excel writes both. */
export function hiddenInFile(hidden: HiddenPositions, filtered: HiddenPositions): HiddenPositions {
    let rows = hidden;
    for (const run of filtered.runs) rows = rows.hide(run.first, run.last);
    return rows;
}

function criterionFromFile(column: XlsxFilterColumn, culture: Culture): AutoFilterCriterion {
    if (column.kind === 'values') return { kind: 'values', values: [...column.values], blanks: column.blanks };
    return { kind: 'conditions', conditions: column.conditions.map(c => conditionFromFile(c, culture)), join: column.and ? 'and' : 'or' };
}

/** A text pattern Excel writes for a Text Filter: text with no wildcard, between the wildcards that make it one. */
const contains = /^\*([^*?~]+)\*$/;
const beginsWith = /^([^*?~]+)\*$/;
const endsWith = /^\*([^*?~]+)$/;

function conditionFromFile(condition: XlsxCustomFilter, culture: Culture): AutoFilterCondition {
    const value = condition.value;
    switch (condition.operator) {
        case 'equal': {
            const inner = contains.exec(value) ?? beginsWith.exec(value) ?? endsWith.exec(value);
            if (inner?.[1] === undefined) return { operator: 'equals', operand: operandFromFile(value, culture) };
            const operator = contains.test(value) ? 'contains' : beginsWith.test(value) ? 'beginsWith' : 'endsWith';
            return { operator, operand: inner[1] };
        }
        case 'notEqual': {
            const inner = contains.exec(value)?.[1];
            return inner === undefined ? { operator: 'notEquals', operand: operandFromFile(value, culture) } : { operator: 'doesNotContain', operand: inner };
        }
        case 'greaterThan':
        case 'greaterThanOrEqual':
        case 'lessThan':
        case 'lessThanOrEqual':
            return { operator: condition.operator, operand: operandFromFile(value, culture) };
        default:
            throw new Error(`Internal: the filter operator ${String(condition.operator)} is not mapped.`);
    }
}

/** A value the file holds as an invariant number, as the Sheet's culture types it; any other value as it stands. */
function operandFromFile(value: string, culture: Culture): string {
    const number = /^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$/.test(value) ? parseDouble(value) : undefined;
    return number === undefined ? value : SheetAutoFilter.operandText(number, culture);
}

function criterionToFile(column: number, criterion: AutoFilterCriterion, culture: Culture): XlsxFilterColumn {
    if (criterion.kind === 'values') return { kind: 'values', column, values: [...criterion.values], blanks: criterion.blanks };
    return { kind: 'custom', column, conditions: criterion.conditions.map(c => conditionToFile(c, culture)), and: criterion.join === 'and' };
}

function conditionToFile(condition: AutoFilterCondition, culture: Culture): XlsxCustomFilter {
    const operand = condition.operand;
    switch (condition.operator) {
        case 'beginsWith': return { operator: 'equal', value: `${operand}*` };
        case 'endsWith': return { operator: 'equal', value: `*${operand}` };
        case 'contains': return { operator: 'equal', value: `*${operand}*` };
        case 'doesNotContain': return { operator: 'notEqual', value: `*${operand}*` };
        case 'equals': return { operator: 'equal', value: operandToFile(operand, culture) };
        case 'notEquals': return { operator: 'notEqual', value: operandToFile(operand, culture) };
        case 'greaterThan':
        case 'greaterThanOrEqual':
        case 'lessThan':
        case 'lessThanOrEqual':
            return { operator: condition.operator, value: operandToFile(operand, culture) };
        default:
            throw new Error(`Internal: the filter operator ${String(condition.operator)} is not mapped.`);
    }
}

/** An operand that reads as a number in the Sheet's culture, and holds no wildcard, in the file's invariant form; any other as it stands. */
function operandToFile(operand: string, culture: Culture): string {
    if (operand.includes('*') || operand.includes('?')) return operand;
    const number = SheetAutoFilter.operandNumber(operand, culture);
    return number === undefined ? operand : roundTrip(number);
}
