// A table part read (ECMA-376 Part 1, §18.5.1.2), as ExGrid.Data.Xlsx's TableRead reads it.

import { autoFilterRead } from './auto-filter-read';
import { parseCell } from './cell-reference';
import type { XlsxTableRead } from './model';
import { bool, int } from './values';
import type { WholeElement } from './whole-element';
import { decodeXString } from './x-string';
import { XlsxError, type XlsxPlace } from './xlsx-error';

/** What `<table>` says, or its refusal as malformed where it names no table, no range or a column with no name. */
export function tableRead(element: WholeElement, where: XlsxPlace): XlsxTableRead {
    const attribute = (name: string): string | undefined => element.attributes.get(name);
    const child = (name: string): WholeElement | undefined => element.children.find(c => c.name === name);
    const name = attribute('displayName');
    const reference = attribute('ref');
    if (element.name !== 'table' || name === undefined || reference === undefined) {
        throw new XlsxError('malformed', 'A table part names no table, or no cells of one.', where);
    }
    const colon = reference.indexOf(':');
    const first = parseCell(colon < 0 ? reference : reference.slice(0, colon));
    const last = parseCell(colon < 0 ? reference : reference.slice(colon + 1));
    if (first === undefined || last === undefined || last.row < first.row || last.column < first.column) {
        throw new XlsxError('malformed', `'${reference}' is not the range of a table.`, where);
    }
    const columns = child('tableColumns');
    const names = (columns === undefined ? [] : columns.children).filter(c => c.name === 'tableColumn').map(c => {
        const column = c.attributes.get('name');
        if (column === undefined) throw new XlsxError('malformed', `A column of the table '${name}' has no name.`, where);
        return decodeXString(column);
    });
    const rows = (count: string | undefined, absent: boolean): boolean => count === undefined ? absent : int(count, where) !== 0;
    const style = child('tableStyleInfo');
    const styleName = style?.attributes.get('name');
    const filter = child('autoFilter');
    return Object.freeze({
        name: decodeXString(name), firstRow: first.row, firstColumn: first.column, lastRow: last.row, lastColumn: last.column,
        columns: Object.freeze(names),
        hasHeaders: rows(attribute('headerRowCount'), true),
        hasTotals: rows(attribute('totalsRowCount'), false),
        style: style === undefined ? null : Object.freeze({
            name: styleName === undefined ? null : styleName,
            firstColumn: bool(style.attributes.get('showFirstColumn')), lastColumn: bool(style.attributes.get('showLastColumn')),
            rowStripes: bool(style.attributes.get('showRowStripes')), columnStripes: bool(style.attributes.get('showColumnStripes')),
        }),
        autoFilter: filter === undefined ? null : autoFilterRead(filter),
    });
}
