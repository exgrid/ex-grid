// A Parquet column's values as a Snapshot holds them (ADR-1008): what each type is read as, by the table ADR-0065 reads
// Arrow by, a run of rows at a time. An entry of the column's dictionary is read once, when a row first has it, so a
// dictionary's order, and an entry no row has, are nothing to the Snapshot.

import { canonicalDecimal } from '../../../shared/src/canonical-decimal';
import { ByteTextCache, notKept } from '../csv/byte-text-cache';
import { exactDecimal, unscaledText } from '../decimal';
import { widenFloat } from '../float32';
import { int64Max, int64Min } from '../must';
import { grouped } from '../snapshot-error';
import {
    BooleanBuilder, DecimalBuilder, DoubleBuilder, TextBuilder, WholeBuilder, type AnyColumnBuilder,
} from '../snapshot';
import { byteAt, int32At } from '../typed-reads';
import { WholeWords } from '../whole-words';
import type { CodedValues, FixedValues, PlainValues, TextValues } from './encodings';
import { typeNameOf, type ParquetLeaf, type ParquetUnit } from './metadata';

/** The rows of a column read at a time. */
export const sliceRows = 1 << 15;

/** A value refused, by its place among those handed over. */
export interface Refused {
    readonly at: number;
    readonly reason: string;
}

/** Room for a run of a column's values, as its builder takes them. */
abstract class Slots {
    /** Reads value `index` of `values` into slot `at`; why it is refused, or nothing. */
    abstract read(values: PlainValues, index: number, at: number): string | undefined;

    /** Takes from `entries` the entry each of `count` codes says, from the `first` on. */
    abstract gather(entries: this, codes: Int32Array, first: number, count: number): void;

    /** Appends the first `rows` rows to the column. Where `blanks` says that some are Blank, the slots hold the `held`
     * others, one after another, and each is first moved to its row. */
    abstract append(rows: number, blanks: Uint8Array | undefined, held: number): void;
}

/** Reads one column, whichever way its pages write it. */
export class ParquetColumnReader {
    readonly builder: AnyColumnBuilder;
    readonly #slots: (room: number) => Slots;
    readonly #run: Slots;
    #entries: Slots | undefined;
    #dictionary: PlainValues | undefined;
    /** Whether each entry has been read. */
    #known = new Uint8Array(0);

    constructor(builder: AnyColumnBuilder, slots: (room: number) => Slots) {
        this.builder = builder;
        this.#slots = slots;
        this.#run = slots(sliceRows);
    }

    /** Takes the dictionary of the pages that follow, or that they have none. */
    adopt(dictionary: PlainValues | undefined): void {
        this.#dictionary = dictionary;
        const count = dictionary === undefined ? 0 : dictionary.count;
        this.#entries = dictionary === undefined ? undefined : this.#slots(count);
        this.#known = new Uint8Array(count);
    }

    /** Reads `count` values from the `first` on; the first one refused, or nothing. */
    take(values: PlainValues | CodedValues, first: number, count: number): Refused | undefined {
        const run = this.#run;
        if (values.kind !== 'codes') {
            for (let at = 0; at < count; at++) {
                const reason = run.read(values, first + at, at);
                if (reason !== undefined) return { at, reason };
            }
            return undefined;
        }
        const entries = this.#entries;
        const dictionary = this.#dictionary;
        if (entries === undefined || dictionary === undefined) throw new Error('Internal: codes are read before their dictionary.');
        const known = this.#known;
        for (let at = 0; at < count; at++) {
            const code = int32At(values.codes, first + at);
            if (known[code] === 1) continue;
            if (code < 0 || code >= dictionary.count) {
                return { at, reason: `the Parquet file is malformed: the dictionary index ${code >>> 0} lies outside the dictionary's ${grouped(dictionary.count)} entries.` };
            }
            const reason = entries.read(dictionary, code, code);
            if (reason !== undefined) return { at, reason };
            known[code] = 1;
        }
        run.gather(entries, values.codes, first, count);
        return undefined;
    }

    /** Appends `rows` rows, of which those `blanks` does not mark have the `held` values taken last. */
    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        this.#run.append(rows, blanks, held);
    }

    /** What reads `column` as a Snapshot column called `name`; `undefined` for a type a Snapshot does not read. */
    static for(name: string, column: ParquetLeaf): ParquetColumnReader | undefined {
        const { annotation, physical, length } = column;
        const type = typeNameOf(column);
        const whole = (kind: 'integer' | 'date', read: ReadWhole): ParquetColumnReader => {
            const builder = kind === 'integer' ? new WholeBuilder('integer', name, name) : new WholeBuilder('date', name, name);
            return new ParquetColumnReader(builder, room => new WholeSlots(builder, room, read));
        };
        const text = (read: ReadText): ParquetColumnReader => {
            const builder = new TextBuilder(name, name);
            return new ParquetColumnReader(builder, room => new TextSlots(builder, room, read));
        };
        switch (annotation.id) {
            case 'NONE':
                switch (physical) {
                    case 'BOOLEAN': {
                        const builder = new BooleanBuilder(name, name);
                        return new ParquetColumnReader(builder, room => new FlagSlots(builder, room));
                    }
                    case 'INT32': return whole('integer', readInt32);
                    case 'INT64': return whole('integer', readInt64);
                    case 'INT96': return whole('date', readInt96);
                    case 'FLOAT':
                    case 'DOUBLE': {
                        const builder = new DoubleBuilder(name, name);
                        return new ParquetColumnReader(builder, room => new DoubleSlots(builder, room));
                    }
                    case 'BYTE_ARRAY':
                    case 'FIXED_LEN_BYTE_ARRAY':
                    default: return undefined;
                }
            case 'STRING':
            case 'ENUM':
            case 'JSON': return physical === 'BYTE_ARRAY' ? text(readText) : undefined;
            case 'UUID': return physical === 'FIXED_LEN_BYTE_ARRAY' && length === 16 ? text(readUuid) : undefined;
            case 'DATE': return physical === 'INT32' ? whole('date', readDay) : undefined;
            case 'INTEGER':
                if (physical === 'INT32') return whole('integer', annotation.signed ? readInt32 : readUint32);
                return physical === 'INT64' ? whole('integer', annotation.signed ? readInt64 : readUint64) : undefined;
            case 'TIMESTAMP': return physical === 'INT64' ? whole('date', readTimestamp(annotation.unit, type)) : undefined;
            case 'TIME': {
                if (physical !== (annotation.unit === 'MILLIS' ? 'INT32' : 'INT64')) return undefined;
                return whole('date', readTime(annotation.unit, type));
            }
            case 'DECIMAL': {
                if (physical !== 'INT32' && physical !== 'INT64' && physical !== 'BYTE_ARRAY' && physical !== 'FIXED_LEN_BYTE_ARRAY') return undefined;
                const builder = new DecimalBuilder(name, name);
                return new ParquetColumnReader(builder, room => new DecimalSlots(builder, room, annotation.scale, type));
            }
            case 'OTHER': return undefined;
            default: return undefined;
        }
    }
}

function fixed(values: PlainValues): FixedValues {
    if (values.kind !== 'fixed') throw new Error(`Internal: values of one width are held as ${values.kind}.`);
    return values;
}

function texts(values: PlainValues): TextValues {
    if (values.kind !== 'text') throw new Error(`Internal: values of any length are held as ${values.kind}.`);
    return values;
}

// ---- Integers and dates --------------------------------------------------------------------------

/** Reads value `index` into slot `at` of `out`, as an integer or a date's ticks; why it is refused, or nothing. */
type ReadWhole = (values: FixedValues, index: number, out: WholeWords, at: number) => string | undefined;

class WholeSlots extends Slots {
    readonly #builder: WholeBuilder<'integer'> | WholeBuilder<'date'>;
    readonly #words: WholeWords;
    readonly #read: ReadWhole;

    constructor(builder: WholeBuilder<'integer'> | WholeBuilder<'date'>, room: number, read: ReadWhole) {
        super();
        this.#builder = builder;
        this.#words = new WholeWords(room);
        this.#read = read;
    }

    read(values: PlainValues, index: number, at: number): string | undefined {
        return this.#read(fixed(values), index, this.#words, at);
    }

    gather(entries: WholeSlots, codes: Int32Array, first: number, count: number): void {
        const to = this.#words.values;
        const from = entries.#words.values;
        for (let i = 0; i < count; i++) to[i] = wholeAt(from, int32At(codes, first + i));
    }

    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        const { values } = this.#words;
        if (blanks !== undefined) {
            for (let row = rows - 1, from = held; row >= 0; row--) values[row] = blanks[row] === 1 ? 0n : wholeAt(values, --from);
        }
        this.#builder.appendValues(values, blanks, rows);
    }
}

function wholeAt(values: BigInt64Array, index: number): bigint {
    const value = values[index];
    if (value === undefined) throw new Error(`Internal: ${index} lies outside an array of ${values.length}.`);
    return value;
}

function readInt32({ view }: FixedValues, index: number, out: WholeWords, at: number): undefined {
    out.setSafe(at, view.getInt32(index * 4, true));
}

function readUint32({ view }: FixedValues, index: number, out: WholeWords, at: number): undefined {
    out.setSafe(at, view.getUint32(index * 4, true));
}

function readInt64({ view }: FixedValues, index: number, out: WholeWords, at: number): undefined {
    out.setWords(at, view.getUint32(index * 8, true), view.getUint32(index * 8 + 4, true));
}

function readUint64(values: FixedValues, index: number, out: WholeWords, at: number): string | undefined {
    const high = values.view.getUint32(index * 8 + 4, true);
    if (high >= 0x8000_0000) return `the UINT_64 value ${values.view.getBigUint64(index * 8, true)} lies beyond the range of a 64-bit integer.`;
    out.setWords(at, values.view.getUint32(index * 8, true), high);
    return undefined;
}

/** Where a date begins to count, 0001-01-01, and where Parquet does, 1970-01-01, in seconds between them. */
const epochSeconds = 62_135_596_800;
/** The last second a date holds, 9999-12-31T23:59:59, counted from 1970. */
const lastSecond = 253_402_300_799;
const daySeconds = 86_400;

const outside = 'lies outside the range of a date, 0001-01-01 to 9999-12-31.';

function readDay({ view }: FixedValues, index: number, out: WholeWords, at: number): string | undefined {
    const days = view.getInt32(index * 4, true);
    const seconds = days * daySeconds;
    if (seconds < -epochSeconds || seconds > lastSecond) return `the DATE value ${days} (days since 1970-01-01) ${outside}`;
    out.setTicks(at, seconds + epochSeconds, 0);
    return undefined;
}

const units: Readonly<Record<ParquetUnit, { readonly perSecond: number; readonly ticks: number; readonly name: string }>> = {
    MILLIS: { perSecond: 1e3, ticks: 10_000, name: 'milliseconds' },
    MICROS: { perSecond: 1e6, ticks: 10, name: 'microseconds' },
    // A nanosecond is a hundredth of a tick.
    NANOS: { perSecond: 1e9, ticks: 0.01, name: 'nanoseconds' },
};

/** A 64-bit count of a unit as whole seconds and the units past them, in numbers a double holds exactly: the count is
 * taken apart sixteen, sixteen and thirty-two bits at a time, each part divided, and the remainders gathered. */
class Seconds {
    readonly #perSecond: number;
    readonly #whole48: number;
    readonly #rest48: number;
    readonly #whole32: number;
    readonly #rest32: number;
    seconds = 0;
    rest = 0;

    constructor(perSecond: number) {
        this.#perSecond = perSecond;
        this.#rest48 = 2 ** 48 % perSecond;
        this.#whole48 = (2 ** 48 - this.#rest48) / perSecond;
        this.#rest32 = 2 ** 32 % perSecond;
        this.#whole32 = (2 ** 32 - this.#rest32) / perSecond;
    }

    read(view: DataView, at: number): void {
        const upper = view.getInt16(at + 6, true);
        const middle = view.getUint16(at + 4, true);
        const left = upper * this.#rest48 + middle * this.#rest32 + view.getUint32(at, true);
        const whole = Math.floor(left / this.#perSecond);
        this.seconds = upper * this.#whole48 + middle * this.#whole32 + whole;
        this.rest = left - whole * this.#perSecond;
    }
}

function finer(type: string, value: bigint, counted: string): string {
    return `the ${type} value ${value}${counted} is finer than the 100 nanoseconds a date holds.`;
}

/** A `TIMESTAMP`, the clock it shows: UTC's where it is adjusted to UTC, and the one written where it is not. */
function readTimestamp(unit: ParquetUnit, type: string): ReadWhole {
    const { perSecond, ticks, name } = units[unit];
    const clock = new Seconds(perSecond);
    return ({ view }, index, out, at) => {
        clock.read(view, index * 8);
        const { seconds, rest } = clock;
        if (seconds < -epochSeconds || seconds > lastSecond) {
            return `the ${type} value ${view.getBigInt64(index * 8, true)} (${name} since 1970-01-01) ${outside}`;
        }
        if (unit === 'NANOS' && rest % 100 !== 0) return finer(type, view.getBigInt64(index * 8, true), '');
        out.setTicks(at, seconds + epochSeconds, unit === 'NANOS' ? rest / 100 : rest * ticks);
        return undefined;
    };
}

/** A `TIME`, as the clock time on the first day a date holds, 0001-01-01. */
function readTime(unit: ParquetUnit, type: string): ReadWhole {
    const { perSecond, ticks, name } = units[unit];
    const clock = new Seconds(perSecond);
    return ({ view }, index, out, at) => {
        if (unit === 'MILLIS') {
            const value = view.getInt32(index * 4, true);
            clock.seconds = Math.floor(value / perSecond);
            clock.rest = value - clock.seconds * perSecond;
        } else {
            clock.read(view, index * 8);
        }
        const { seconds, rest } = clock;
        const written = (): bigint => (unit === 'MILLIS' ? BigInt(view.getInt32(index * 4, true)) : view.getBigInt64(index * 8, true));
        if (seconds < 0 || seconds >= daySeconds) return `the ${type} value ${written()} (${name} since midnight) lies outside a day, 00:00:00 to 23:59:59.9999999.`;
        if (unit === 'NANOS' && rest % 100 !== 0) return finer(type, written(), '');
        out.setTicks(at, seconds, unit === 'NANOS' ? rest / 100 : rest * ticks);
        return undefined;
    };
}

/** The Julian day of 1970-01-01. */
const epochJulianDay = 2_440_588;
const nanoseconds = new Seconds(1e9);

/** An `INT96`, which Impala and Spark wrote timestamps as: the nanoseconds into a day, and the Julian day. */
function readInt96({ view }: FixedValues, index: number, out: WholeWords, at: number): string | undefined {
    nanoseconds.read(view, index * 12);
    const seconds = (view.getInt32(index * 12 + 8, true) - epochJulianDay) * daySeconds + nanoseconds.seconds;
    if (seconds < -epochSeconds || seconds > lastSecond) return `the INT96 timestamp ${outside}`;
    if (nanoseconds.rest % 100 !== 0) return finer('INT96', view.getBigInt64(index * 12, true), ' (nanoseconds into its day)');
    out.setTicks(at, seconds + epochSeconds, nanoseconds.rest / 100);
    return undefined;
}

// ---- Decimals ------------------------------------------------------------------------------------

class DecimalSlots extends Slots {
    readonly #builder: DecimalBuilder;
    readonly #scale: number;
    readonly #type: string;
    readonly #mantissas: WholeWords;
    readonly #scales: Uint8Array;
    /** The digits of the slots whose Decimal is no 64-bit integer. */
    #long = new Map<number, bigint>();

    constructor(builder: DecimalBuilder, room: number, scale: number, type: string) {
        super();
        this.#builder = builder;
        this.#scale = scale;
        this.#type = type;
        this.#mantissas = new WholeWords(room);
        this.#scales = new Uint8Array(room);
    }

    read(values: PlainValues, index: number, at: number): string | undefined {
        const safe = this.#safe(values, index);
        if (Number.isNaN(safe)) return this.#read(wideOf(values, index), at);
        let digits = safe;
        let places = this.#scale;
        while (places > 0 && digits % 10 === 0 && digits !== 0) {
            digits /= 10;
            places--;
        }
        // More places than a Decimal holds are looked at digit by digit.
        if (places > 28 && digits !== 0) return this.#read(BigInt(safe), at);
        this.#mantissas.setSafe(at, digits);
        this.#scales[at] = digits === 0 ? 0 : places;
        return undefined;
    }

    /** The value's digits as a number that holds them exactly; NaN where none does. */
    #safe(values: PlainValues, index: number): number {
        if (values.kind === 'fixed' && values.width <= 8 && values.integers) {
            if (values.width === 4) return values.view.getInt32(index * 4, true);
            const high = values.view.getInt32(index * 8 + 4, true);
            return high >= -0x20_0000 && high < 0x20_0000 ? high * 0x1_0000_0000 + values.view.getUint32(index * 8, true) : Number.NaN;
        }
        const { bytes, start, length } = bigEndian(values, index);
        if (length === 0) return Number.NaN;
        const sign = byteAt(bytes, start) >= 0x80 ? 0xff : 0;
        let from = start;
        const end = start + length;
        while (from < end && byteAt(bytes, from) === sign) from++;
        if (end - from > 6) return Number.NaN;
        let digits = 0;
        for (let at = from; at < end; at++) digits = digits * 0x100 + byteAt(bytes, at);
        return sign === 0 ? digits : digits - 0x100 ** (end - from);
    }

    #read(value: bigint | undefined, at: number): string | undefined {
        if (value === undefined) return 'the Parquet file is malformed: the value holds no bytes.';
        const exact = exactDecimal(value < 0n ? -value : value, this.#scale);
        if (typeof exact === 'string') {
            const shown = unscaledText(value.toString(), this.#scale);
            return exact === 'places'
                ? `the ${this.#type} value ${shown} has more decimal places than the 28 a decimal holds.`
                : `the ${this.#type} value ${shown} lies beyond the range of a decimal.`;
        }
        const { mantissa, scale } = canonicalDecimal(value < 0n ? -exact.magnitude : exact.magnitude, exact.places);
        this.#scales[at] = scale;
        if (mantissa < int64Min || mantissa > int64Max) this.#long.set(at, mantissa);
        else this.#mantissas.values[at] = mantissa;
        return undefined;
    }

    gather(entries: DecimalSlots, codes: Int32Array, first: number, count: number): void {
        const to = this.#mantissas.values;
        const from = entries.#mantissas.values;
        for (let i = 0; i < count; i++) {
            const code = int32At(codes, first + i);
            to[i] = wholeAt(from, code);
            this.#scales[i] = byteAt(entries.#scales, code);
        }
        if (entries.#long.size === 0) return;
        for (let i = 0; i < count; i++) {
            const long = entries.#long.get(int32At(codes, first + i));
            if (long !== undefined) this.#long.set(i, long);
        }
    }

    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        const { values } = this.#mantissas;
        if (blanks !== undefined) {
            const long = new Map<number, bigint>();
            for (let row = rows - 1, from = held; row >= 0; row--) {
                const blank = blanks[row] === 1;
                if (!blank) from--;
                const digits = blank ? undefined : this.#long.get(from);
                if (digits !== undefined) long.set(row, digits);
                values[row] = blank ? 0n : wholeAt(values, from);
                this.#scales[row] = blank ? 0 : byteAt(this.#scales, from);
            }
            this.#long = long;
        }
        this.#builder.appendCanonical(values, this.#scales, this.#long, blanks, rows);
        if (this.#long.size > 0) this.#long = new Map();
    }
}

/** Where the bytes of a decimal's digits lie, highest first. */
function bigEndian(values: PlainValues, index: number): { readonly bytes: Uint8Array; readonly start: number; readonly length: number } {
    if (values.kind === 'fixed') return { bytes: values.bytes, start: index * values.width, length: values.width };
    const { bytes, starts, lengths } = texts(values);
    return { bytes, start: int32At(starts, index), length: int32At(lengths, index) };
}

/** A decimal's digits, whole; `undefined` where the value has no bytes. */
function wideOf(values: PlainValues, index: number): bigint | undefined {
    if (values.kind === 'fixed' && values.integers) return values.view.getBigInt64(index * 8, true);
    const { bytes, start, length } = bigEndian(values, index);
    if (length === 0) return undefined;
    let digits = 0n;
    for (let at = start; at < start + length; at++) digits = (digits << 8n) | BigInt(byteAt(bytes, at));
    return byteAt(bytes, start) >= 0x80 ? digits - (1n << BigInt(8 * length)) : digits;
}

// ---- Doubles, booleans and text ------------------------------------------------------------------

class DoubleSlots extends Slots {
    readonly #builder: DoubleBuilder;
    readonly #values: Float64Array;
    readonly #view: DataView;
    /** The values as two words each, so that a NaN's bits are moved as they are. */
    readonly #words: Uint32Array;

    constructor(builder: DoubleBuilder, room: number) {
        super();
        this.#builder = builder;
        this.#values = new Float64Array(room);
        this.#view = new DataView(this.#values.buffer);
        this.#words = new Uint32Array(this.#values.buffer);
    }

    read(values: PlainValues, index: number, at: number): undefined {
        const { view, width } = fixed(values);
        if (width === 4) {
            widenFloat(view.getUint32(index * 4, true), this.#view, at * 8);
            return;
        }
        this.#view.setUint32(at * 8, view.getUint32(index * 8, true), true);
        this.#view.setUint32(at * 8 + 4, view.getUint32(index * 8 + 4, true), true);
    }

    gather(entries: DoubleSlots, codes: Int32Array, first: number, count: number): void {
        for (let i = 0; i < count; i++) this.#move(entries.#words, int32At(codes, first + i), i);
    }

    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        if (blanks !== undefined) {
            for (let row = rows - 1, from = held; row >= 0; row--) {
                if (blanks[row] === 1) this.#values[row] = 0;
                else this.#move(this.#words, --from, row);
            }
        }
        this.#builder.appendValues(this.#values, blanks, rows);
    }

    #move(from: Uint32Array, index: number, to: number): void {
        const first = from[index * 2];
        const second = from[index * 2 + 1];
        if (first === undefined || second === undefined) throw new Error(`Internal: ${index} lies outside the doubles held.`);
        this.#words[to * 2] = first;
        this.#words[to * 2 + 1] = second;
    }
}

class FlagSlots extends Slots {
    readonly #builder: BooleanBuilder;
    readonly #flags: Uint8Array;

    constructor(builder: BooleanBuilder, room: number) {
        super();
        this.#builder = builder;
        this.#flags = new Uint8Array(room);
    }

    read(values: PlainValues, index: number, at: number): undefined {
        if (values.kind !== 'flags') throw new Error(`Internal: booleans are held as ${values.kind}.`);
        this.#flags[at] = byteAt(values.flags, index);
    }

    gather(entries: FlagSlots, codes: Int32Array, first: number, count: number): void {
        for (let i = 0; i < count; i++) this.#flags[i] = byteAt(entries.#flags, int32At(codes, first + i));
    }

    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        if (blanks !== undefined) {
            for (let row = rows - 1, from = held; row >= 0; row--) this.#flags[row] = blanks[row] === 1 ? 0 : byteAt(this.#flags, --from);
        }
        this.#builder.appendValues(this.#flags, blanks, rows);
    }
}

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** A text's value; `undefined` where its bytes are not valid UTF-8. */
function readText(values: PlainValues, index: number): string | undefined {
    const { bytes, starts, lengths } = texts(values);
    const start = int32At(starts, index);
    try {
        return strict.decode(bytes.subarray(start, start + int32At(lengths, index)));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- bytes that are no text are said as none, which the read refuses by their row
        if (error instanceof TypeError) return undefined;
        throw error;
    }
}

const hex = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));

/** A UUID as it is written: 550e8400-e29b-41d4-a716-446655440000. */
function readUuid(values: PlainValues, index: number): string {
    const { bytes, width } = fixed(values);
    const start = index * width;
    let text = '';
    for (let i = 0; i < 16; i++) text += (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + String(hex[byteAt(bytes, start + i)]);
    return text;
}

type ReadText = (values: PlainValues, index: number) => string | undefined;

class TextSlots extends Slots {
    readonly #builder: TextBuilder;
    readonly #codes: Int32Array;
    readonly #read: ReadText;
    /** The texts the page at hand has had, by their bytes. */
    #cache: { readonly bytes: Uint8Array; readonly kept: ByteTextCache } | undefined;

    constructor(builder: TextBuilder, room: number, read: ReadText) {
        super();
        this.#builder = builder;
        this.#codes = new Int32Array(room);
        this.#read = read;
    }

    read(values: PlainValues, index: number, at: number): string | undefined {
        const kept = values.kind === 'text' ? this.#keptOf(values.bytes) : undefined;
        if (values.kind === 'text' && kept !== undefined) {
            const code = kept.find(int32At(values.starts, index), int32At(values.lengths, index));
            if (code !== notKept) {
                this.#codes[at] = code;
                return undefined;
            }
        }
        const text = this.#read(values, index);
        if (text === undefined) return 'the text is not valid UTF-8.';
        const code = this.#builder.codeOf(text);
        this.#codes[at] = code;
        if (values.kind === 'text' && kept !== undefined) kept.add(int32At(values.starts, index), int32At(values.lengths, index), code);
        return undefined;
    }

    #keptOf(bytes: Uint8Array): ByteTextCache | undefined {
        if (this.#cache?.bytes !== bytes) this.#cache = { bytes, kept: new ByteTextCache(bytes, false) };
        return this.#cache.kept.enabled ? this.#cache.kept : undefined;
    }

    gather(entries: TextSlots, codes: Int32Array, first: number, count: number): void {
        for (let i = 0; i < count; i++) this.#codes[i] = int32At(entries.#codes, int32At(codes, first + i));
    }

    append(rows: number, blanks: Uint8Array | undefined, held: number): void {
        if (blanks !== undefined) {
            for (let row = rows - 1, from = held; row >= 0; row--) this.#codes[row] = blanks[row] === 1 ? -1 : int32At(this.#codes, --from);
        }
        this.#builder.appendCodes(this.#codes, rows);
    }
}
