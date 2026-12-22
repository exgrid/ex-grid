// A worksheet's `<autoFilter>` read whole (ECMA-376 Part 1, §18.3.1.2), as ExGrid.Data.Xlsx's AutoFilterRead reads it: the
// value lists and Custom AutoFilters the model holds, and the names of what else the file holds, for the reader of the file
// to say. Nothing here judges which rows a filter keeps.

import { maxColumns, maxRows, parseCell } from './cell-reference';
import { parseDigits } from './invariant';
import type { XlsxAutoFilter, XlsxAutoFilterRead, XlsxCustomFilter, XlsxFilterColumn, XlsxFilterOperator } from './model';
import { bool } from './values';
import { decodeXString } from './x-string';

/** An element read whole: its name, its attributes by local name, its child elements. */
export interface WholeElement {
    readonly name: string;
    readonly attributes: ReadonlyMap<string, string>;
    readonly children: readonly WholeElement[];
}

const operators: readonly XlsxFilterOperator[] = ['equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual'];

/** What `<autoFilter>` says: its range, its filters the model holds, and what else it holds, each named once. */
export function autoFilterRead(element: WholeElement): XlsxAutoFilterRead {
    const notRead: string[] = [];
    const add = (name: string): void => {
        if (!notRead.includes(name)) notRead.push(name);
    };
    const reference = element.attributes.get('ref');
    const range = reference === undefined ? undefined : rangeOf(reference);
    const columns: XlsxFilterColumn[] = [];
    for (const child of element.children) {
        if (child.name !== 'filterColumn') {
            add(child.name);
            continue;
        }
        const id = child.attributes.get('colId');
        const column = id === undefined ? undefined : parseDigits(id);
        if (bool(child.attributes.get('hiddenButton')) || child.attributes.get('showButton') === '0' || child.attributes.get('showButton') === 'false') {
            add('hiddenButton');
        }
        if (column === undefined || (range !== undefined && column > range.lastColumn - range.firstColumn) || columns.some(c => c.column === column)) {
            add('filterColumn');
            continue;
        }
        for (const held of child.children) {
            const read = held.name === 'filters' ? valueList(held, column, add)
                : held.name === 'customFilters' ? customFilters(held, column, add)
                    : (add(held.name), undefined);
            if (read !== undefined && !columns.some(c => c.column === column)) columns.push(read);
        }
    }
    return Object.freeze({
        reference: reference === undefined ? null : reference,
        filter: range === undefined ? null : Object.freeze({ ...range, columns: Object.freeze(columns) }),
        notRead: Object.freeze(notRead),
    });
}

/** The range of a `ref` that is a header row and a row below it, or `undefined`. */
function rangeOf(reference: string): Omit<XlsxAutoFilter, 'columns'> | undefined {
    const [first, last, more] = reference.split(':');
    if (first === undefined || last === undefined || more !== undefined) return undefined;
    const from = parseCell(first);
    const to = parseCell(last);
    if (from === undefined || to === undefined || to.row <= from.row || to.column < from.column || to.row >= maxRows || to.column >= maxColumns) return undefined;
    return { headerRow: from.row, firstColumn: from.column, lastRow: to.row, lastColumn: to.column };
}

/** `<filters>`: the values listed and whether blanks are kept; dates grouped by year, month or day are not held. */
function valueList(element: WholeElement, column: number, add: (name: string) => void): XlsxFilterColumn | undefined {
    const values: string[] = [];
    let held = true;
    for (const child of element.children) {
        if (child.name === 'filter') {
            const value = child.attributes.get('val');
            if (value !== undefined) values.push(decodeXString(value));
        } else {
            add(child.name);
            held = false;
        }
    }
    return held ? Object.freeze({ kind: 'values', column, values: Object.freeze(values), blanks: bool(element.attributes.get('blank')) }) : undefined;
}

/** `<customFilters>`: one condition or two, by an operator the model holds; anything else is not held. */
function customFilters(element: WholeElement, column: number, add: (name: string) => void): XlsxFilterColumn | undefined {
    const conditions: XlsxCustomFilter[] = [];
    for (const child of element.children) {
        // Equal is the operator a file names by naming none (ST_FilterOperator's default).
        const operator = child.attributes.get('operator');
        const known = operator === undefined ? 'equal' : operators.find(o => o === operator);
        const value = child.attributes.get('val');
        if (child.name !== 'customFilter' || known === undefined || value === undefined) {
            add('customFilters');
            return undefined;
        }
        conditions.push(Object.freeze({ operator: known, value: decodeXString(value) }));
    }
    if (conditions.length < 1 || conditions.length > 2) {
        add('customFilters');
        return undefined;
    }
    return Object.freeze({ kind: 'custom', column, conditions: Object.freeze(conditions), and: bool(element.attributes.get('and')) });
}
