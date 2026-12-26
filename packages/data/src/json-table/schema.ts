// How a JSON file of rows is read into a Snapshot (ADR-1007), as ExGrid.Data's JsonTableSchema declares it: how the
// file lays its rows out, and each column's kind and the member it is read from. JSON tells no decimal from a double,
// no integer and no date, so the kinds are declared, never guessed. A Schema that contradicts itself is the
// Consumer's mistake, not the file's, so `jsonPlan` refuses it with a `TypeError` before a byte is read.

import { checkedDateFormats, isList, kindName } from '../csv/schema';
import { DateFormat } from '../csv/date-text';
import type { SnapshotKind } from '../snapshot';

/**
 * How a JSON file lays its rows out. `rows` is a list of objects, one for each row; `lines` an object on each line,
 * which is NDJSON, or JSON Lines; `columns` one object, whose members are the columns, each a list with a value for
 * each row.
 */
export type JsonTableLayout = 'rows' | 'lines' | 'columns';

/** What a date written as a number counts, from 1970-01-01 00:00. */
export type JsonEpoch = 'seconds' | 'milliseconds' | 'microseconds' | 'nanoseconds';

/**
 * One column of a {@link JsonTableSchema}: the member it is read from, and the kind its values are read as. A `null`,
 * and a member a row does not have, is a Blank. A `decimal` is a number, or its digits in a string, read exactly; a
 * `double` a number, or `"NaN"`, `"Infinity"` or `"-Infinity"`; an `integer` a whole number, or its digits in a
 * string; a `date` a string, or a number under `epoch`; `text` a string, and a `boolean` `true` or `false`. A value
 * its kind does not read is refused, never converted.
 */
export interface JsonTableColumn {
    /** The Snapshot column's name, unique within the Schema; the member it is read from unless `member` says another. */
    readonly name: string;
    /** The kind every value of the column is read as. */
    readonly kind: SnapshotKind;
    /** The member the column is read from, matched exactly. */
    readonly member?: string;
    /** The Snapshot column's caption; its name when left out. */
    readonly caption?: string;
    /** The exact formats a Date column reads, tried in order, in .NET's custom format strings;
     * {@link jsonDateFormats} when left out. A value with an offset (`zzz`, `K`) or marked UTC (`Z`) is held as the
     * clock it shows: `yyyy-MM-ddTHH:mm:ss.FFFK` reads what JavaScript's `JSON.stringify` writes of a `Date`. */
    readonly dateFormats?: readonly string[];
    /** Reads a Date column from numbers, each counting so many of this from 1970-01-01 00:00, as the clock value
     * that is in UTC. */
    readonly epoch?: JsonEpoch;
    /** Whether the member may be missing from the whole file, which leaves the column Blank; when it is false, or left
     * out, a member no row has is refused, since its name may be misspelt. */
    readonly optional?: boolean;
}

/** How a JSON file of rows is read into a Snapshot (ADR-1007): declared, never guessed. A member no column reads is
 * passed over. */
export interface JsonTableSchema {
    /** The columns to read, in the order the Snapshot holds them. */
    readonly columns: readonly JsonTableColumn[];
    /** How the file lays its rows out; `rows` when left out. */
    readonly layout?: JsonTableLayout;
    /** The name of the Text or Integer column whose value tells each row from every other. A Blank key, and a key
     * carried by two rows, fail the read. */
    readonly recordKey?: string;
}

/** The formats a Date column reads when it declares none: ISO 8601's date, or its date and time with a `T` or a space
 * between them, to the minute or to seven decimal places of a second, with no offset. */
export const jsonDateFormats: readonly string[] = Object.freeze([
    'yyyy-MM-dd',
    'yyyy-MM-ddTHH:mm',
    'yyyy-MM-dd HH:mm',
    'yyyy-MM-ddTHH:mm:ss',
    'yyyy-MM-dd HH:mm:ss',
    'yyyy-MM-ddTHH:mm:ss.FFFFFFF',
    'yyyy-MM-dd HH:mm:ss.FFFFFFF',
]);

/** A column checked, with what it reads copied. */
export interface PlannedJsonColumn {
    readonly name: string;
    readonly caption: string;
    readonly kind: SnapshotKind;
    readonly member: string;
    readonly dateFormats: readonly DateFormat[];
    readonly epoch: JsonEpoch | undefined;
    readonly optional: boolean;
}

/** A Schema checked before any byte is read. */
export interface JsonPlan {
    readonly columns: readonly PlannedJsonColumn[];
    readonly layout: JsonTableLayout;
    readonly recordKey: string | undefined;
}

const kinds: readonly string[] = ['text', 'decimal', 'double', 'integer', 'date', 'boolean'];
const layouts: readonly string[] = ['rows', 'lines', 'columns'];
const epochs: readonly string[] = ['seconds', 'milliseconds', 'microseconds', 'nanoseconds'];

function wrong(message: string): TypeError {
    return new TypeError(message);
}

/** Checks `schema` and copies what it declares; a Schema that contradicts itself is refused with a `TypeError`. */
export function jsonPlan(schema: JsonTableSchema): JsonPlan {
    if (!isList(schema.columns) || schema.columns.length === 0) throw wrong('A Schema declares at least one column.');
    const layout = schema.layout === undefined ? 'rows' : schema.layout;
    if (!layouts.includes(layout)) throw wrong(`The layout ${JSON.stringify(layout)} is not one a JSON file is read in: 'rows', 'lines' or 'columns'.`);
    const names = new Set<string>();
    const members = new Map<string, string>();
    const columns = schema.columns.map((column, i): PlannedJsonColumn => {
        const { name, kind } = column;
        if (typeof name !== 'string' || name === '') throw wrong(`The Schema's column ${i} has no name; every column has one.`);
        if (names.has(name)) throw wrong(`A column named '${name}' is declared twice; a column's name is unique within a Snapshot.`);
        names.add(name);
        if (!kinds.includes(kind)) throw wrong(`Column '${name}' is declared with the kind '${kind}', which a Snapshot does not hold.`);
        const member = column.member === undefined ? name : column.member;
        const other = members.get(member);
        if (other !== undefined) throw wrong(`Columns '${other}' and '${name}' both read the member '${member}'.`);
        members.set(member, name);
        const { epoch, dateFormats } = column;
        if (kind !== 'date' && (epoch !== undefined || dateFormats !== undefined)) {
            throw wrong(`Column '${name}' declares how a date is written, and is ${kindName(kind)}.`);
        }
        if (epoch !== undefined && !epochs.includes(epoch)) {
            throw wrong(`Column '${name}' counts its dates in ${JSON.stringify(epoch)}, which is none of 'seconds', 'milliseconds', 'microseconds' and 'nanoseconds'.`);
        }
        if (epoch !== undefined && dateFormats !== undefined) throw wrong(`Column '${name}' reads its dates as numbers and as text; declare its epoch or its date formats.`);
        return Object.freeze({
            name,
            caption: column.caption === undefined ? name : column.caption,
            kind,
            member,
            dateFormats: kind === 'date' && epoch === undefined ? checkedDateFormats(name, dateFormats, undefined, jsonDateFormats) : Object.freeze([]),
            epoch,
            optional: column.optional === true,
        });
    });
    if (schema.recordKey !== undefined) {
        const key = columns.find(column => column.name === schema.recordKey);
        if (key === undefined) throw wrong(`The Record Key names '${schema.recordKey}', which is not a declared column.`);
        if (key.kind !== 'text' && key.kind !== 'integer') throw wrong(`Only a Text or an Integer column can be the Record Key; '${key.name}' is ${kindName(key.kind)}.`);
    }
    return Object.freeze({ columns: Object.freeze(columns), layout, recordKey: schema.recordKey });
}
