// A Parquet file's footer (github.com/apache/parquet-format, parquet.thrift), as much of it as a read takes (ADR-1008):
// the columns with their types, and the row groups with where each column's pages lie.

import { SnapshotError } from '../snapshot-error';
import { BrokenParquet, readThrift, type ThriftStruct } from './thrift';

/** The physical types, by the numbers the format gives them. */
export type PhysicalType = 'BOOLEAN' | 'INT32' | 'INT64' | 'INT96' | 'FLOAT' | 'DOUBLE' | 'BYTE_ARRAY' | 'FIXED_LEN_BYTE_ARRAY';

const physicalTypes: readonly PhysicalType[] = ['BOOLEAN', 'INT32', 'INT64', 'INT96', 'FLOAT', 'DOUBLE', 'BYTE_ARRAY', 'FIXED_LEN_BYTE_ARRAY'];

/** The units a time and a timestamp are counted in. */
export type ParquetUnit = 'MILLIS' | 'MICROS' | 'NANOS';

/** What a column's bytes mean, as its annotation says: the logical type, or the older converted type where there is none. */
export type Annotation =
    | { readonly id: 'NONE' | 'STRING' | 'ENUM' | 'JSON' | 'UUID' | 'DATE' }
    | { readonly id: 'DECIMAL'; readonly precision: number; readonly scale: number }
    | { readonly id: 'TIME' | 'TIMESTAMP'; readonly unit: ParquetUnit }
    | { readonly id: 'INTEGER'; readonly bitWidth: number; readonly signed: boolean }
    | { readonly id: 'OTHER'; readonly name: string };

/** A column of plain values. */
export interface ParquetLeaf {
    readonly physical: PhysicalType;
    /** The bytes of a value of `FIXED_LEN_BYTE_ARRAY`. */
    readonly length: number;
    readonly annotation: Annotation;
    /** Whether a row may have no value, which its pages then say for each. */
    readonly optional: boolean;
    /** Where the column stands among all the file's columns of plain values. */
    readonly ordinal: number;
}

/** A column as the file's schema names it: of plain values, or nested, by what it is. */
export interface ParquetField {
    readonly name: string;
    readonly column: ParquetLeaf | string;
}

/** Where the pages of a column's row group lie. */
export interface ColumnChunk {
    readonly codec: number;
    readonly start: number;
    readonly length: number;
    readonly encrypted: boolean;
}

export interface RowGroup {
    readonly rows: number;
    /** By {@link ParquetLeaf.ordinal}. */
    readonly chunks: readonly ColumnChunk[];
}

export interface ParquetFooter {
    readonly rows: number;
    readonly fields: readonly ParquetField[];
    readonly groups: readonly RowGroup[];
}

/** The refusal of a file that does not hold what the format says. */
export function malformed(what: string, column?: string): SnapshotError {
    return column === undefined ? new SnapshotError(`The Parquet file is malformed: ${what}.`) : new SnapshotError(`the Parquet file is malformed: ${what}.`, { column });
}

/** Reads the footer's bytes. */
export function readFooter(bytes: Uint8Array): ParquetFooter {
    try {
        return footerOf(readThrift(bytes, 0).value);
    } catch (error) {
        if (error instanceof BrokenParquet) throw malformed(`its footer cannot be read, because ${error.message}`);
        throw error;
    }
}

function footerOf(file: ThriftStruct): ParquetFooter {
    // FileMetaData: version (1), schema (2), num_rows (3), row_groups (4).
    const { fields, columns } = fieldsOf(file.structs(2));
    const groups = file.structs(4).map((group): RowGroup => {
        // RowGroup: columns (1), total_byte_size (2), num_rows (3).
        const chunks = group.structs(1).map(chunkOf);
        if (chunks.length !== columns) throw new BrokenParquet('a row group does not hold every column');
        return { rows: group.count(3), chunks };
    });
    const rows = file.count(3);
    if (groups.reduce((sum, group) => sum + group.rows, 0) !== rows) throw new BrokenParquet('its row groups do not hold the rows it says');
    return { rows, fields, groups };
}

function chunkOf(chunk: ThriftStruct): ColumnChunk {
    // ColumnChunk: file_path (1), meta_data (3), crypto_metadata (8).
    if (chunk.has(8)) return { codec: 0, start: 0, length: 0, encrypted: true };
    if (chunk.has(1)) throw new BrokenParquet('a column of it lies in another file');
    // ColumnMetaData: codec (4), total_compressed_size (7), data_page_offset (9), dictionary_page_offset (11).
    const data = chunk.needed(3);
    const pages = data.count(9);
    const dictionary = data.integer(11);
    // Some writers say 0 where there is no dictionary.
    const start = dictionary !== undefined && dictionary > 0 && dictionary < pages ? dictionary : pages;
    return { codec: data.count(4), start, length: data.count(7), encrypted: false };
}

/** The schema's own columns, and how many columns of plain values there are below them. The list holds the tree's
 * elements one after another, each group before what is in it. */
function fieldsOf(elements: readonly ThriftStruct[]): { readonly fields: readonly ParquetField[]; readonly columns: number } {
    const [root] = elements;
    if (root === undefined) throw new BrokenParquet('its schema is empty');
    let at = 1;
    let columns = 0;
    const next = (): ThriftStruct => {
        const element = elements[at++];
        if (element === undefined) throw new BrokenParquet('its schema ends early');
        return element;
    };
    /** Passes over what is in a group of `children`. */
    const pass = (children: number): void => {
        for (let left = children; left > 0; left--) {
            // SchemaElement: num_children (5).
            const inside = next().integer(5);
            if (inside === undefined || inside === 0) columns++;
            else left += inside;
        }
    };
    const fields: ParquetField[] = [];
    for (let left = root.count(5); left > 0; left--) {
        const element = next();
        const name = element.text(4);
        const children = element.integer(5);
        // SchemaElement: repetition_type (3), REQUIRED 0, OPTIONAL 1, REPEATED 2.
        const repetition = element.integer(3);
        if (children !== undefined && children > 0) {
            const annotation = annotationOf(element);
            fields.push({ name, column: annotation.id === 'OTHER' ? annotation.name : 'STRUCT' });
            pass(children);
            continue;
        }
        const ordinal = columns++;
        if (repetition === 2) {
            fields.push({ name, column: 'LIST' });
            continue;
        }
        // SchemaElement: type (1), type_length (2).
        const physical = physicalTypes[element.count(1)];
        const length = physical === 'FIXED_LEN_BYTE_ARRAY' ? element.count(2) : 0;
        if (physical === undefined || length > 0x7fff_ffff) throw new BrokenParquet(`its column '${name}' is of a type the format does not have`);
        fields.push({ name, column: { physical, length, annotation: annotationOf(element), optional: repetition === 1, ordinal } });
    }
    if (at !== elements.length) throw new BrokenParquet('its schema holds more than its columns');
    return { fields, columns };
}

const none: Annotation = { id: 'NONE' };

function annotationOf(element: ThriftStruct): Annotation {
    // SchemaElement: converted_type (6), scale (7), precision (8), logicalType (10).
    const logical = element.struct(10);
    if (logical !== undefined) return logicalOf(logical);
    const converted = element.integer(6);
    switch (converted) {
        case undefined: return none;
        case 0: return { id: 'STRING' };
        case 1:
        case 2: return { id: 'OTHER', name: 'MAP' };
        case 3: return { id: 'OTHER', name: 'LIST' };
        case 4: return { id: 'ENUM' };
        case 5: return decimalOf(element.integer(8), element.integer(7));
        case 6: return { id: 'DATE' };
        case 7: return { id: 'TIME', unit: 'MILLIS' };
        case 8: return { id: 'TIME', unit: 'MICROS' };
        case 9: return { id: 'TIMESTAMP', unit: 'MILLIS' };
        case 10: return { id: 'TIMESTAMP', unit: 'MICROS' };
        case 11:
        case 12:
        case 13:
        case 14: return { id: 'INTEGER', bitWidth: 8 << (converted - 11), signed: false };
        case 15:
        case 16:
        case 17:
        case 18: return { id: 'INTEGER', bitWidth: 8 << (converted - 15), signed: true };
        case 19: return { id: 'JSON' };
        case 20: return { id: 'OTHER', name: 'BSON' };
        case 21: return { id: 'OTHER', name: 'INTERVAL' };
        default: return { id: 'OTHER', name: `numbered ${converted}` };
    }
}

/** The types a Snapshot does not read, by the number of their field in the LogicalType union. */
const otherTypes: ReadonlyMap<number, string> = new Map([
    [2, 'MAP'], [3, 'LIST'], [11, 'UNKNOWN'], [13, 'BSON'], [15, 'FLOAT16'], [16, 'VARIANT'], [17, 'GEOMETRY'], [18, 'GEOGRAPHY'],
]);

function logicalOf(union: ThriftStruct): Annotation {
    const [id] = union.ids;
    if (id === undefined) return none;
    const type = union.needed(id);
    switch (id) {
        case 1: return { id: 'STRING' };
        case 4: return { id: 'ENUM' };
        // DecimalType: scale (1), precision (2).
        case 5: return decimalOf(type.integer(2), type.integer(1));
        case 6: return { id: 'DATE' };
        case 7: return { id: 'TIME', unit: unitOf(type) };
        case 8: return { id: 'TIMESTAMP', unit: unitOf(type) };
        // IntType: bitWidth (1), isSigned (2).
        case 10: return { id: 'INTEGER', bitWidth: type.count(1), signed: type.flag(2) === true };
        case 12: return { id: 'JSON' };
        case 14: return { id: 'UUID' };
        default: {
            const name = otherTypes.get(id);
            return { id: 'OTHER', name: name === undefined ? `numbered ${id}` : name };
        }
    }
}

/** TimeType and TimestampType: isAdjustedToUTC (1), unit (2), a union of MILLIS (1), MICROS (2) and NANOS (3). */
function unitOf(type: ThriftStruct): ParquetUnit {
    const [id] = type.needed(2).ids;
    if (id === 1) return 'MILLIS';
    if (id === 2) return 'MICROS';
    if (id === 3) return 'NANOS';
    throw new BrokenParquet('a time is counted in a unit the format does not have');
}

function decimalOf(precision: number | undefined, declared: number | undefined): Annotation {
    // A scale left out is 0, which the format says.
    const scale = declared === undefined ? 0 : declared;
    if (precision === undefined || precision < 1 || scale < 0 || scale > precision) throw new BrokenParquet('a decimal does not say its digits and places');
    return { id: 'DECIMAL', precision, scale };
}

/** A column's type as a refusal names it. */
export function typeNameOf(column: ParquetLeaf | string): string {
    if (typeof column === 'string') return column;
    const { annotation, physical, length } = column;
    switch (annotation.id) {
        case 'NONE': return physical === 'FIXED_LEN_BYTE_ARRAY' ? `${physical}(${length})` : physical;
        case 'DECIMAL': return `DECIMAL(${annotation.precision}, ${annotation.scale})`;
        case 'TIME':
        case 'TIMESTAMP': return `${annotation.id}(${annotation.unit})`;
        case 'INTEGER': return `${annotation.signed ? 'INT' : 'UINT'}_${annotation.bitWidth}`;
        case 'OTHER': return annotation.name;
        case 'STRING':
        case 'ENUM':
        case 'JSON':
        case 'UUID':
        case 'DATE':
        default: return annotation.id;
    }
}
