// The Export Table (ADR-1004): the columns and the rows a file is written from, whatever the format. The grid's core makes
// one from a grid's columns and its source; a page without a grid makes one by hand.

import { grouped } from '../snapshot-error';

/** One column of an {@link ExportTable}. */
export interface ExportColumn<Row> {
    /** What the options of a file and a refusal name the column by. */
    readonly name: string;
    /** The text of its header; `name` when left out. */
    readonly header?: string;
    /**
     * Reads the column's value from a row. What the value is decides what the file holds: a `number`, a `bigint` or an
     * exact decimal (`{ mantissa, scale }`) is a number; a boolean a boolean; a Temporal date or a `Date` a date; `null`
     * and `undefined` nothing; a string text; and any other object its own `toString()`.
     */
    readonly value: (row: Row) => unknown;
    /** The text the column shows for a row, for a file asked to hold what a screen shows; the value's own when left out. */
    readonly text?: (row: Row) => string;
}

/** A label over adjacent columns, in a line above the headers. */
export interface ExportHeader {
    /** The text. */
    readonly label: string;
    /** The first column it stands over, from 0. */
    readonly firstColumn: number;
    /** How many columns it stands over. */
    readonly columnCount: number;
}

/** What a file is written from: columns, and the rows in the order the file lists them. */
export interface ExportTable<Row> {
    /** The columns, in the file's order. At least one. */
    readonly columns: readonly ExportColumn<Row>[];
    /** Every row the file holds. */
    readonly rows: readonly Row[];
    /** The lines above the headers, the highest first, each its labels from left to right; none when left out. */
    readonly headerTiers?: readonly (readonly ExportHeader[])[];
    /** Whether a row stands out, as a grid's group and total rows do: an `.xlsx` writes it in bold. No row when left out. */
    readonly emphasised?: (row: Row) => boolean;
}

/** How far a write has come. */
export interface ExportProgress {
    /** The rows written so far. */
    readonly rows: number;
    /** The rows there are to write. */
    readonly totalRows: number;
}

/**
 * Why a file was not written:
 * - `value`: a cell holds what no file holds, such as a function or an invalid `Date`;
 * - `text`: a text is longer than the 32,767 characters a cell of Excel holds, or holds half of a surrogate pair, which no
 *   file carries;
 * - `tooManyRows`, `tooManyColumns`: more than a worksheet's 1,048,576 rows or 16,384 columns;
 * - `source`: the source could not hand over its whole result.
 */
export type ExportRefusal = 'value' | 'text' | 'tooManyRows' | 'tooManyColumns' | 'source';

/** The place an {@link ExportError} names. */
export interface ExportPlace {
    /** The 1-based number of the row, the header not counted. */
    readonly row?: number;
    /** The column's `name`. */
    readonly column?: string;
}

/** A file refused whole, and nothing written: `Row 12,345, column 'Note': …`. */
export class ExportError extends Error {
    /** Why. */
    readonly refusal: ExportRefusal;
    /** The 1-based number of the row refused, or `undefined` when the refusal is not about one row. */
    readonly row: number | undefined;
    /** The name of the column refused, or `undefined` when the refusal is not about one column. */
    readonly column: string | undefined;

    /** A refusal for `reason`, a sentence that follows the row and the column `place` names. */
    constructor(refusal: ExportRefusal, reason: string, place: ExportPlace = {}) {
        const at = [...(place.row === undefined ? [] : [`row ${grouped(place.row)}`]), ...(place.column === undefined ? [] : [`column '${place.column}'`])].join(', ');
        super(at === '' ? reason : `${at.slice(0, 1).toUpperCase()}${at.slice(1)}: ${reason}`);
        this.name = 'ExportError';
        this.refusal = refusal;
        this.row = place.row;
        this.column = place.column;
    }
}

/** A column's header text. */
export function headerOf(column: Pick<ExportColumn<never>, 'name' | 'header'>): string {
    return column.header === undefined ? column.name : column.header;
}
