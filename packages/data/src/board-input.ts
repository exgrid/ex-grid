// A Board Input (ADR-0341), as ExGrid.Data's BoardInput reads, checks and binds one: the name a Board gives a
// piece of its data and each column's declared kind, checked against a source's shape before any row is drawn.
// The refusals are worded as C# words them, so the shared cases of tests/cases/data/ hold both to one text.

import { canonicalDecimal, decimalLimit, isSnapshotDecimal, maxDecimalScale, type SnapshotDecimal } from './decimal';
import { daysIn, ticksOf } from './dates';
import {
    JsonNumber, JsonTextError, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, jsonRawText, readJsonText, type JsonValue,
} from './json';
import { jsonStringText } from './json-write';
import { createSnapshot, snapshotWith, type Snapshot, type SnapshotColumn, type SnapshotColumnInput, type SnapshotKind } from './snapshot';
import type { DataShape, DataShapeColumn } from './arrow/reader';
import { BoardRefusedError } from './board-refused-error';
import { readEnteredColumns, type EnteredColumn, type EnteredColumnInput, type EnteredPlace } from './entered-column';
import {
    computeColumns, readComputedColumns, type ComputedColumn, type ComputedColumnInput, type ComputedSnapshot, type HeldComputedColumn,
} from './computed-column';

/** A value as a Snapshot hands it out: text, a decimal, a double, an integer or a date's ticks as a `bigint`, a boolean, or
 * `null` for a Blank. */
export type SnapshotValue = string | SnapshotDecimal | number | bigint | boolean | null;

const kindNames: readonly SnapshotKind[] = Object.freeze(['text', 'decimal', 'double', 'integer', 'date', 'boolean']);

/** The JSON name of each kind, as a declaration writes it, in the order C# lists them. */
export const boardKindNames: readonly SnapshotKind[] = kindNames;

const declarationKeys = ['columns', 'key', 'entered', 'computed'];
const columnKeys = ['name', 'type'];
const computedKeys = ['name', 'formula'];
const enteredKeys = ['name', 'type', 'choices', 'startsAs', 'ask', 'reads'];

/** A source that answers its shape before any row (ADR-0341), as `IShapedSource` does in C#: `undefined` where it
 * was given none to say, which a Board refuses to bind rather than guess from rows. */
export interface ShapedSource {
    /** The source's shape, or `undefined`. */
    shape(signal?: AbortSignal): Promise<DataShape | undefined>;
}

function jsonStrings(list: readonly string[]): string {
    return `[${list.map(jsonStringText).join(',')}]`;
}

/** The column of `shape` named `name` (ordinal), or `undefined` where it has none. */
export function shapeColumn(shape: DataShape, name: string): DataShapeColumn | undefined {
    return shape.columns.find(column => column.name === name);
}

/**
 * A Board Input (ADR-0341): the name a Board gives a piece of its data, and each column's name and kind, written by
 * whoever composed the Board while they knew what the data means. A workflow binds it to a source at run time; the
 * source's shape is checked against it before any row is drawn. Kinds are never inferred from rows. Beside the columns
 * its source holds it may have others the user fills in, kept by the key that names a row (ADR-0806), and compute others from
 * them all, by a formula over the row (ADR-0802).
 */
export class BoardInput {
    readonly #name: string;
    readonly #columns: readonly DataShapeColumn[];
    readonly #key: readonly string[];
    readonly #entered: readonly EnteredColumn[];
    readonly #computed: readonly HeldComputedColumn[];
    readonly #shape: DataShape;
    readonly #byName: ReadonlyMap<string, DataShapeColumn>;

    /** An input named `name` declaring `columns`, in order, and computing `computed` from them, each reading the
     * columns, those of `entered`, which the user fills in under the `key` that names a row, and those before it. An empty name,
     * no columns, a column with no name or named twice, a kind a Snapshot does not hold, a key that names no row, a column to
     * fill in that {@link BoardInput.read} would refuse and a formula that cannot be read are refused with a `TypeError`. */
    constructor(name: string, columns: readonly DataShapeColumn[], computed: readonly ComputedColumnInput[] = [], key: readonly string[] = [],
        entered: readonly EnteredColumnInput[] = []) {
        if (name === '') throw new TypeError('An input has a name.');
        if (columns.length === 0) throw new TypeError(`Input '${name}' declares no column.`);
        const byName = new Map<string, DataShapeColumn>();
        for (const column of columns) {
            if (column.name === '') throw new TypeError(`A column of input '${name}' has no name.`);
            if (!kindNames.includes(column.kind)) throw new TypeError(`Column '${column.name}' has no kind a Snapshot holds.`);
            if (byName.has(column.name)) throw new TypeError(`Column '${column.name}' is named twice in the shape.`);
            byName.set(column.name, Object.freeze({ name: column.name, kind: column.kind }));
        }
        this.#name = name;
        this.#columns = Object.freeze([...byName.values()]);
        const unkinded = entered.find(column => !kindNames.includes(column.kind));
        if (unkinded !== undefined) throw new TypeError(`Column '${unkinded.name}' has no kind a Snapshot holds.`);
        this.#key = Object.freeze([...key]);
        this.#entered = readEnteredColumns(name, this.#columns, key, entered, (_, message) => new TypeError(message));
        this.#computed = readComputedColumns(name, [...this.#columns, ...this.#entered], computed, (_, _member, message) => new TypeError(message));
        for (const column of this.#entered) byName.set(column.name, Object.freeze({ name: column.name, kind: column.kind, entered: column }));
        for (const column of this.#computed) byName.set(column.name, Object.freeze({ name: column.name, kind: column.kind, computed: column }));
        this.#byName = byName;
        this.#shape = Object.freeze({ columns: Object.freeze([...byName.values()]) });
    }

    /** The input's name, as the Board's views name it in their `data`. */
    get name(): string {
        return this.#name;
    }

    /** The columns declared, in order: what a source holds, and what its shape is checked against. */
    get columns(): readonly DataShapeColumn[] {
        return this.#columns;
    }

    /** The Computed Columns (ADR-0802), in order; empty for an input that computes none. */
    get computed(): readonly ComputedColumn[] {
        return this.#computed;
    }

    /** The columns whose values together name one row, by which what the user fills in is kept (ADR-0806); empty for an
     * input with no Entered Column. */
    get key(): readonly string[] {
        return this.#key;
    }

    /** The Entered Columns (ADR-0806), in order; empty for an input the user fills nothing in of. */
    get entered(): readonly EnteredColumn[] {
        return this.#entered;
    }

    /** Every column a view may name, as a shape: the columns declared, then the Entered Columns, then the Computed Columns. */
    get shape(): DataShape {
        return this.#shape;
    }

    /** The column a view names `name` (ordinal), declared, entered or computed, or `undefined`. */
    column(name: string): DataShapeColumn | undefined {
        return this.#byName.get(name);
    }

    /**
     * Reads a declaration as a Board writes it, `{"columns": [{"name": "desk", "type": "text"}, …]}`, and beside
     * `columns`, where the user fills any in, `"key": ["id"], "entered": [{"name": "decision", "type": "text"}, …]`, and where
     * the input computes any, `"computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}, …]`.
     * A member the declaration does not have, a missing or empty name, a type that is none of {@link boardKindNames},
     * a column named twice, an empty list, a key that names no row, choices of a column that is no text, a start from a column of
     * another kind and a formula that cannot be read are refused, naming `path`, where the
     * declaration stands (`inputs.trades`).
     */
    static read(name: string, declaration: JsonValue, path: string): BoardInput {
        if (name === '') throw new BoardRefusedError(path, 'An input has an empty name.');
        if (!isJsonObject(declaration)) throw new BoardRefusedError(path, `Input '${name}' is not an object.`);
        for (const member of jsonMemberNames(declaration)) {
            if (!declarationKeys.includes(member)) throw new BoardRefusedError(`${path}.${member}`, `Input '${name}' has no member '${member}'.`);
        }
        const list = jsonMember(declaration, 'columns');
        if (!isJsonArray(list)) throw new BoardRefusedError(`${path}.columns`, `Input '${name}' declares its columns as a list.`);
        const columns: DataShapeColumn[] = [];
        const named = new Set<string>();
        list.forEach((column, i) => {
            const at = `${path}.columns[${i}]`;
            if (!isJsonObject(column)) throw new BoardRefusedError(at, `A column of input '${name}' is not an object.`);
            for (const member of jsonMemberNames(column)) {
                if (!columnKeys.includes(member)) throw new BoardRefusedError(`${at}.${member}`, `A column of input '${name}' has no member '${member}'.`);
            }
            const columnName = jsonMember(column, 'name');
            if (typeof columnName !== 'string' || columnName === '') throw new BoardRefusedError(`${at}.name`, `A column of input '${name}' has no name.`);
            if (named.has(columnName)) throw new BoardRefusedError(`${at}.name`, `Input '${name}' declares column '${columnName}' twice.`);
            named.add(columnName);
            const type = jsonMember(column, 'type');
            const kind = kindNames.find(k => k === type);
            if (kind === undefined) {
                throw new BoardRefusedError(`${at}.type`,
                    `Column '${columnName}' of input '${name}' declares no type; it is one of ${kindNames.join(', ')}, never guessed from the data.`);
            }
            columns.push({ name: columnName, kind });
        });
        if (columns.length === 0) throw new BoardRefusedError(`${path}.columns`, `Input '${name}' declares no column.`);
        const key = readKey(name, jsonMember(declaration, 'key'), `${path}.key`);
        const entered = readEnteredList(name, jsonMember(declaration, 'entered'), `${path}.entered`);
        const computed = readComputedList(name, jsonMember(declaration, 'computed'), `${path}.computed`);
        // Read here for a refusal that names its path, which the constructor has none of.
        readEnteredColumns(name, columns, key, entered, (at, message) => new BoardRefusedError(enteredPath(path, at), message));
        readComputedColumns(name, [...columns, ...entered], computed, (i, member, message) => new BoardRefusedError(`${path}.computed[${i}].${member}`, message));
        return new BoardInput(name, columns, computed, key, entered);
    }

    /** The declaration as a Board writes it, which {@link BoardInput.read} reads back to the same input: `columns`,
     * `key` and `entered` where the user fills any in, and `computed` where the input computes any, each formula as it was written. */
    writeDeclaration(): string {
        const columns = this.#columns.map(column => `{"name":${jsonStringText(column.name)},"type":${jsonStringText(column.kind)}}`);
        const computed = this.#computed.map(column => `{"name":${jsonStringText(column.name)},"formula":${jsonStringText(column.formula)}}`);
        const entered = this.#entered.map(({ name, kind, choices, startsAs, ask, reads }) => `{"name":${jsonStringText(name)},"type":${jsonStringText(kind)}`
            + `${choices === undefined ? '' : `,"choices":${jsonStrings(choices)}`}${startsAs === undefined ? '' : `,"startsAs":${jsonStringText(startsAs)}`}${ask === undefined ? '' : `,"ask":${jsonStringText(ask)},"reads":${jsonStrings(reads)}`}}`);
        return `{"columns":[${columns.join(',')}]${entered.length === 0 ? '' : `,"key":${jsonStrings(this.#key)},"entered":[${entered.join(',')}]`}${computed.length === 0 ? '' : `,"computed":[${computed.join(',')}]`}}`;
    }

    /**
     * Checks a source's shape against the declaration: every declared column is there, of the kind declared. A
     * column the source has and the input does not declare is no mismatch; the views cannot name it. A mismatch is
     * refused naming the input and the column.
     */
    check(shape: DataShape): void {
        for (const declared of this.columns) {
            const held = shapeColumn(shape, declared.name);
            if (held === undefined) {
                throw new BoardRefusedError(this.#name, `Input '${this.#name}' declares column '${declared.name}', which its source does not have.`);
            }
            if (held.kind !== declared.kind) {
                throw new BoardRefusedError(this.#name,
                    `Input '${this.#name}', column '${declared.name}': declared ${declared.kind}, and its source holds ${held.kind}.`);
            }
        }
    }

    /**
     * Asks `source` its shape, before any row, and checks it against the declaration. A source that says no shape
     * is refused: its kinds are never inferred from rows, which a first page of Blanks would get wrong.
     */
    async checkSource(source: ShapedSource, signal?: AbortSignal): Promise<DataShape> {
        const shape = await source.shape(signal);
        if (shape === undefined) {
            throw new BoardRefusedError(this.#name,
                `Input '${this.#name}' is bound to a source that does not say its shape, and its kinds are not guessed from its rows.`);
        }
        this.check(shape);
        return shape;
    }

    /** Binds `snapshot` to this input: its shape checked, and the Snapshot itself returned, unchanged. */
    bind(snapshot: Snapshot): Snapshot {
        this.check({ columns: snapshot.columns.map(column => ({ name: column.name, kind: column.kind })) });
        return snapshot;
    }

    /**
     * `snapshot`, bound to this input, with the Entered Columns after its own (ADR-0806): the same rows, version and Record
     * Key, its columns shared, and each Entered Column holding what `values` gives under its name, one value for each row.
     * Refused where the Snapshot's shape does not match the declaration, and where it already holds a column the user fills
     * in; a column `values` leaves out, or gives another number of values than there are rows, throws.
     */
    withEntered(snapshot: Snapshot, values: ReadonlyMap<string, readonly SnapshotValue[]>): Snapshot {
        this.bind(snapshot);
        const added = this.#entered.map((column): SnapshotColumn => {
            if (snapshot.columns.some(held => held.name === column.name)) {
                throw new BoardRefusedError(this.#name,
                    `The user fills in column '${column.name}' of input '${this.#name}', which its source already holds; give it a name of its own.`);
            }
            const given = values.get(column.name);
            if (given?.length !== snapshot.rowCount) throw new RangeError(`Column '${column.name}' is given one value for each of the ${snapshot.rowCount} rows.`);
            return createSnapshot({ columns: [columnInput(column, given)] }).column(column.name);
        });
        return added.length === 0 ? snapshot : snapshotWith(snapshot, added);
    }

    /**
     * `snapshot`, bound to this input, with the Computed Columns after its own (ADR-0802): the same rows, version and
     * Record Key, its columns shared, and each Computed Column computed over every row. A row with no answer is a
     * Blank, and `blanks` counts them by why. Refused where the Snapshot's shape does not match the declaration, where
     * it already holds a column an input computes, and where a row's answer is wider than a decimal, naming the row.
     */
    withComputed(snapshot: Snapshot): ComputedSnapshot {
        this.bind(snapshot);
        for (const { name } of this.#computed) {
            if (snapshot.columns.some(column => column.name === name)) {
                throw new BoardRefusedError(this.#name,
                    `Input '${this.#name}' computes column '${name}', which its source already holds; declare it in columns to show the source's.`);
            }
        }
        return computeColumns(snapshot, this.#computed);
    }

    /**
     * Data that arrived as JSON, a list of objects, made a Snapshot by the declared kinds: one column per declared
     * column, in order. A member missing or `null` is a Blank; a member the input does not declare, a Computed
     * Column's among them, is not read. A value that does not convert is refused by input, row and column, never dropped or read as zero: a `decimal` is
     * a JSON number or its digits as a string, read exactly; a `double` a number, or `"NaN"`, `"Infinity"` or
     * `"-Infinity"`; an `integer` a whole number, or its digits as a string; a `date` a string `yyyy-MM-dd`, or with
     * a time `yyyy-MM-ddTHH:mm[:ss[.fffffff]]`, never with an offset; `text` a string, and a `boolean` `true` or
     * `false`. The refusal's path is `input[row].column`, the row counted from 0.
     */
    fromJson(json: string): Snapshot {
        let rows: JsonValue;
        try {
            rows = readJsonText(json);
        } catch (error) {
            if (!(error instanceof JsonTextError)) throw error;
            throw new BoardRefusedError(this.#name, `The data of input '${this.#name}' is not JSON: ${error.message}`, { cause: error });
        }
        if (!isJsonArray(rows)) throw new BoardRefusedError(this.#name, `The data of input '${this.#name}' is not a list of rows.`);
        const values = this.columns.map((): unknown[] => []);
        rows.forEach((element, row) => {
            if (!isJsonObject(element)) {
                throw new BoardRefusedError(`${this.#name}[${row}]`, `Input '${this.#name}', row ${grouped(row + 1)}: is not an object.`);
            }
            this.columns.forEach((column, c) => {
                const value = jsonMember(element, column.name);
                const into = values[c];
                if (into === undefined) throw new Error('Internal: a column without its values.');
                if (value === undefined || value === null) {
                    into.push(null);
                    return;
                }
                const read = convert(column.kind, value);
                if (read === undefined) {
                    throw new BoardRefusedError(`${this.#name}[${row}].${column.name}`,
                        `Input '${this.#name}', row ${grouped(row + 1)}, column '${column.name}': ${shown(value)} is not ${article(column.kind)}.`);
                }
                into.push(read);
            });
        });
        return createSnapshot({ columns: this.columns.map((column, c) => columnInput(column, values[c])) });
    }
}

function enteredPath(path: string, at: EnteredPlace): string {
    if ('entered' in at) return `${path}.entered[${at.entered}].${at.member}`;
    return at.key === undefined ? `${path}.key` : `${path}.key[${at.key}]`;
}

function readKey(input: string, list: JsonValue | undefined, path: string): readonly string[] {
    if (list === undefined) return [];
    const said = `Input '${input}' lists the columns that name a row, in 'key'.`;
    if (!isJsonArray(list) || list.length === 0) throw new BoardRefusedError(path, said);
    return list.map((name, i) => {
        if (typeof name !== 'string') throw new BoardRefusedError(`${path}[${i}]`, said);
        return name;
    });
}

// A declaration's entered columns, each of the right form; what they say of one another is read after.
function readEnteredList(input: string, list: JsonValue | undefined, path: string): readonly EnteredColumnInput[] {
    if (list === undefined) return [];
    if (!isJsonArray(list)) throw new BoardRefusedError(path, `Input '${input}' lists the columns the user fills in, in 'entered'.`);
    return list.map((column, i): EnteredColumnInput => {
        const at = `${path}[${i}]`;
        if (!isJsonObject(column)) throw new BoardRefusedError(at, `A column of input '${input}' the user fills in is not an object.`);
        for (const member of jsonMemberNames(column)) {
            if (!enteredKeys.includes(member)) throw new BoardRefusedError(`${at}.${member}`, `A column of input '${input}' the user fills in has no member '${member}'.`);
        }
        const name = jsonMember(column, 'name');
        if (typeof name !== 'string' || name === '') throw new BoardRefusedError(`${at}.name`, `A column of input '${input}' the user fills in has no name.`);
        const type = jsonMember(column, 'type');
        const kind = kindNames.find(k => k === type);
        if (kind === undefined) throw new BoardRefusedError(`${at}.type`, `Column '${name}' of input '${input}' declares no type; it is one of ${kindNames.join(', ')}.`);
        const choicesValue = jsonMember(column, 'choices');
        let choices: readonly string[] | undefined;
        if (choicesValue !== undefined) {
            const said = `The choices of column '${name}' are texts, one at least.`;
            if (!isJsonArray(choicesValue)) throw new BoardRefusedError(`${at}.choices`, said);
            choices = choicesValue.map(choice => {
                if (typeof choice !== 'string') throw new BoardRefusedError(`${at}.choices`, said);
                return choice;
            });
        }
        const startsAs = jsonMember(column, 'startsAs');
        if (startsAs !== undefined && typeof startsAs !== 'string') throw new BoardRefusedError(`${at}.startsAs`, `Column '${name}' starts as a column of the input, named by a string.`);
        const ask = jsonMember(column, 'ask');
        if (ask !== undefined && typeof ask !== 'string') throw new BoardRefusedError(`${at}.ask`, `The question of column '${name}' is a text.`);
        const readsValue = jsonMember(column, 'reads');
        let reads: readonly string[] | undefined;
        if (readsValue !== undefined) {
            const said = `Column '${name}' lists the columns it reads, in 'reads'.`;
            if (!isJsonArray(readsValue)) throw new BoardRefusedError(`${at}.reads`, said);
            reads = readsValue.map(read => {
                if (typeof read !== 'string') throw new BoardRefusedError(`${at}.reads`, said);
                return read;
            });
        }
        return { name, kind, choices, startsAs, ask, reads };
    });
}

// A declaration's computed columns, each of the right form; what their names and formulas say is read after.
function readComputedList(input: string, list: JsonValue | undefined, path: string): readonly ComputedColumnInput[] {
    if (list === undefined) return [];
    if (!isJsonArray(list)) throw new BoardRefusedError(path, `Input '${input}' declares its computed columns as a list.`);
    return list.map((column, i) => {
        const at = `${path}[${i}]`;
        if (!isJsonObject(column)) throw new BoardRefusedError(at, `A computed column of input '${input}' is not an object.`);
        for (const member of jsonMemberNames(column)) {
            if (computedKeys.includes(member)) continue;
            throw new BoardRefusedError(`${at}.${member}`,
                `A computed column of input '${input}' has no member '${member}'${member === 'type' ? '; its kind follows from its formula' : ''}.`);
        }
        const name = jsonMember(column, 'name');
        if (typeof name !== 'string' || name === '') throw new BoardRefusedError(`${at}.name`, `A computed column of input '${input}' has no name.`);
        const formula = jsonMember(column, 'formula');
        if (typeof formula !== 'string') throw new BoardRefusedError(`${at}.formula`, `Column '${name}' is written as a formula, beginning with '='.`);
        return { name, formula };
    });
}

// Each kind's values as createSnapshot takes them, which are of that kind.
function columnInput(column: Pick<DataShapeColumn, 'name' | 'kind'>, values: readonly unknown[] | undefined): SnapshotColumnInput {
    if (values === undefined) throw new Error('Internal: a column without its values.');
    const { name } = column;
    const of = <T>(is: (value: unknown) => value is T): (T | null)[] => values.map(value => {
        if (value === null || is(value)) return value;
        throw new Error(`Internal: a value of column '${name}' is not of its kind.`);
    });
    switch (column.kind) {
        case 'text': return { name, kind: 'text', values: of((v): v is string => typeof v === 'string') };
        case 'boolean': return { name, kind: 'boolean', values: of((v): v is boolean => typeof v === 'boolean') };
        case 'double': return { name, kind: 'double', values: of((v): v is number => typeof v === 'number') };
        case 'integer': return { name, kind: 'integer', values: of((v): v is bigint => typeof v === 'bigint') };
        case 'date': return { name, kind: 'date', values: of((v): v is bigint => typeof v === 'bigint') };
        case 'decimal': return { name, kind: 'decimal', values: of(isSnapshotDecimal) };
        default: throw new Error(`Internal: ${String(column.kind)} is not a kind.`);
    }
}

function grouped(count: number): string {
    return count.toString().replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
}

function shown(value: JsonValue): string {
    const raw = jsonRawText(value);
    return raw.length <= 40 ? raw : `${raw.slice(0, 37)}...`;
}

function article(kind: SnapshotKind): string {
    switch (kind) {
        case 'integer': return 'an integer';
        case 'text': return 'text';
        case 'decimal': case 'double': case 'date': case 'boolean': return `a ${kind}`;
        default: throw new Error(`Internal: ${String(kind)} is not a kind.`);
    }
}

const int64Min = -(2n ** 63n);
const int64Max = 2n ** 63n - 1n;

/** A value of `kind` read from `value`, or `undefined` where it does not convert. */
function convert(kind: SnapshotKind, value: JsonValue): string | SnapshotDecimal | number | bigint | boolean | undefined {
    switch (kind) {
        case 'text': return typeof value === 'string' ? value : undefined;
        case 'boolean': return typeof value === 'boolean' ? value : undefined;
        case 'decimal':
            if (value instanceof JsonNumber) return decimalOfNumber(value.raw);
            return typeof value === 'string' ? decimalOfDigits(value) : undefined;
        case 'double':
            if (value instanceof JsonNumber) return Number.isFinite(value.double) ? value.double : undefined;
            if (value === 'NaN') return Number.NaN;
            if (value === 'Infinity') return Number.POSITIVE_INFINITY;
            if (value === '-Infinity') return Number.NEGATIVE_INFINITY;
            return undefined;
        case 'integer': {
            // TryGetInt64 reads a number's spelling with no fraction or exponent; long.TryParse a sign and digits.
            const digits = value instanceof JsonNumber ? (/^-?\d+$/u.test(value.raw) ? value.raw : undefined)
                : typeof value === 'string' && /^[+-]?\d+$/u.test(value) ? value : undefined;
            if (digits === undefined) return undefined;
            const whole = BigInt(digits);
            return whole >= int64Min && whole <= int64Max ? whole : undefined;
        }
        case 'date': return typeof value === 'string' ? ticksOfText(value) : undefined;
        default: throw new Error(`Internal: ${String(kind)} is not a kind.`);
    }
}

/** The decimal a JSON number's spelling writes exactly, exponent read, as `JsonElement.TryGetDecimal` reads it;
 * `undefined` where no decimal holds it exactly. */
function decimalOfNumber(raw: string): SnapshotDecimal | undefined {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u.exec(raw);
    if (match === null) return undefined;
    const [, sign = '', whole = '', fraction = '', exponent = '0'] = match;
    let digits = (whole + fraction).replace(/^0+(?=\d)/u, '');
    let places = fraction.length - Number(exponent);
    // A decimal has at most 29 digits, so an exponent past them is refused before its zeros are written out.
    if (/^0+$/u.test(digits)) return canonicalDecimal(0n, 0);
    if (places < -29) return undefined;
    while (places > 0 && digits.endsWith('0')) {
        digits = digits.slice(0, -1);
        places--;
    }
    if (places < 0) {
        digits += '0'.repeat(-places);
        places = 0;
    }
    if (places > maxDecimalScale) return undefined;
    const magnitude = BigInt(digits);
    if (magnitude >= decimalLimit) return undefined;
    return canonicalDecimal(sign === '-' ? -magnitude : magnitude, places);
}

/** The decimal digits as text write, a sign and a point allowed, as `decimal.TryParse` under
 * `AllowLeadingSign | AllowDecimalPoint` reads them; `undefined` where no decimal holds them exactly. */
function decimalOfDigits(text: string): SnapshotDecimal | undefined {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?$/u.exec(text);
    if (match === null) return undefined;
    const [, sign = '', whole = '', fraction = ''] = match;
    if (whole === '' && fraction === '') return undefined;
    const places = fraction.replace(/0+$/u, '');
    if (places.length > maxDecimalScale) return undefined;
    const magnitude = BigInt(`${whole === '' ? '0' : whole}${places}`);
    if (magnitude >= decimalLimit) return undefined;
    return canonicalDecimal(sign === '-' ? -magnitude : magnitude, places.length);
}

/** The ticks of a date's text in one of the forms a declaration takes, or `undefined`. */
function ticksOfText(text: string): bigint | undefined {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,7}))?)?)?$/u.exec(text);
    if (match === null) return undefined;
    const [, year = '', month = '', day = '', hour = '0', minute = '0', second = '0', fraction = ''] = match;
    const y = Number(year), mo = Number(month), d = Number(day), h = Number(hour), mi = Number(minute), s = Number(second);
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo) || h > 23 || mi > 59 || s > 59) return undefined;
    return ticksOf(y, mo, d, h, mi, s, Number(fraction.padEnd(7, '0')));
}
