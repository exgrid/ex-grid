// A JSON file's values read into the declared columns' builders, a batch of rows at a time, as ExGrid.Data's
// JsonColumnReaders reads them (ADR-1007): from the value's bytes where they are enough, and from its text where they
// are not. A row a batch is given no value for is a Blank.

import { ByteTextCache, notKept } from '../csv/byte-text-cache';
import type { DateFormat } from '../csv/date-text';
import { ShortNumbers, dotnetNaN, shortDouble } from '../csv/number-text';
import { epochTicks, maxTicks } from '../dates';
import { article, decimalOfDigits, decimalOfNumber, integerOfText, shortened } from '../json-numbers';
import { int64Max, int64Min, unreachable } from '../must';
import type { AnyColumnBuilder, BooleanBuilder, DecimalBuilder, DoubleBuilder, TextBuilder, WholeBuilder } from '../snapshot';
import { WholeWords } from '../whole-words';
import type { JsonEpoch, PlannedJsonColumn } from './schema';
import { isFalse, isNull, isNumber, isString, isTrue, type JsonScanner } from './scanner';

/** How a JSON number writes its point, and that it groups no digits. */
const jsonNumbers = Object.freeze({ point: '.', thousands: '', groupSizes: Object.freeze([3]), minus: '', plus: '', plain: true });

const notUnicode = 'the text is not valid Unicode';

/** Reads one declared column's values into its builder. */
export abstract class JsonColumnReader {
    readonly column: PlannedJsonColumn;
    /** 1 for each row of the batch that has been given no value. */
    protected readonly blanks: Uint8Array;

    constructor(column: PlannedJsonColumn, rows: number) {
        this.column = column;
        this.blanks = new Uint8Array(rows).fill(1);
    }

    /** Reads the value the scanner has read as the batch's row `row`; why it is refused, or `undefined`. */
    read(scanner: JsonScanner, row: number): string | undefined {
        if (scanner.kind === isNull) return undefined;
        const refused = this.take(scanner, row);
        if (refused === undefined) this.blanks[row] = 0;
        return refused;
    }

    /** Appends the batch's first `rows` rows to the column, and begins the next batch. */
    append(rows: number): void {
        this.appendRows(rows);
        this.blanks.fill(1);
    }

    protected abstract take(scanner: JsonScanner, row: number): string | undefined;
    protected abstract appendRows(rows: number): void;

    /** The refusal of a value the column's kind does not read. */
    protected refused(scanner: JsonScanner): string {
        return `${shortened(scanner.written())} is not ${article(this.column.kind)}`;
    }
}

class TextReader extends JsonColumnReader {
    readonly #builder: TextBuilder;
    readonly #cache: ByteTextCache;
    readonly #codes: Int32Array;

    constructor(column: PlannedJsonColumn, builder: TextBuilder, data: Uint8Array, rows: number) {
        super(column, rows);
        this.#builder = builder;
        this.#cache = new ByteTextCache(data, false);
        this.#codes = new Int32Array(rows).fill(-1);
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        if (scanner.kind !== isString) return this.refused(scanner);
        const start = scanner.contentStart;
        const length = scanner.contentEnd - start;
        const cache = this.#cache;
        let code = cache.enabled ? cache.find(start, length) : notKept;
        if (code === notKept) {
            const text = scanner.text();
            if (text === undefined) return notUnicode;
            // Two spellings may be one text, one of them with an escape, so the bytes do not tell the texts apart.
            code = this.#builder.codeOf(text);
            if (cache.enabled) cache.add(start, length, code);
        }
        this.#codes[row] = code;
        return undefined;
    }

    protected appendRows(rows: number): void {
        this.#builder.appendCodes(this.#codes, rows);
        this.#codes.fill(-1);
    }
}

class DecimalReader extends JsonColumnReader {
    readonly #builder: DecimalBuilder;
    readonly #short = new ShortNumbers(jsonNumbers);
    readonly #mantissas: WholeWords;
    readonly #scales: Uint8Array;
    readonly #long = new Map<number, bigint>();

    constructor(column: PlannedJsonColumn, builder: DecimalBuilder, rows: number) {
        super(column, rows);
        this.#builder = builder;
        this.#mantissas = new WholeWords(rows);
        this.#scales = new Uint8Array(rows);
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        const { kind } = scanner;
        if (kind === isNumber) {
            const mantissa = this.#short.read(scanner.data, scanner.contentStart, scanner.contentEnd);
            if (!Number.isNaN(mantissa)) {
                this.#mantissas.setSafe(row, mantissa);
                this.#scales[row] = this.#short.scale;
                return undefined;
            }
        }
        const text = kind === isString ? scanner.text() : undefined;
        const value = kind === isNumber ? decimalOfNumber(scanner.written()) : text === undefined ? undefined : decimalOfDigits(text);
        if (value === undefined) return this.refused(scanner);
        if (value.mantissa < int64Min || value.mantissa > int64Max) this.#long.set(row, value.mantissa);
        else this.#mantissas.values[row] = value.mantissa;
        this.#scales[row] = value.scale;
        return undefined;
    }

    protected appendRows(rows: number): void {
        for (let r = 0; r < rows; r++) {
            if (this.blanks[r] !== 1) continue;
            this.#mantissas.values[r] = 0n;
            this.#scales[r] = 0;
        }
        this.#builder.appendCanonical(this.#mantissas.values, this.#scales, this.#long, this.blanks, rows);
        this.#long.clear();
    }
}

class DoubleReader extends JsonColumnReader {
    readonly #builder: DoubleBuilder;
    readonly #short = new ShortNumbers(jsonNumbers);
    readonly #values: Float64Array;
    readonly #bytes: Uint8Array;

    constructor(column: PlannedJsonColumn, builder: DoubleBuilder, rows: number) {
        super(column, rows);
        this.#builder = builder;
        this.#values = new Float64Array(rows);
        this.#bytes = new Uint8Array(this.#values.buffer);
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        const value = this.#value(scanner);
        if (value === undefined) return this.refused(scanner);
        if (Number.isNaN(value)) this.#bytes.set(dotnetNaN, row * 8);
        else this.#values[row] = value;
        return undefined;
    }

    #value(scanner: JsonScanner): number | undefined {
        if (scanner.kind === isNumber) {
            const mantissa = this.#short.read(scanner.data, scanner.contentStart, scanner.contentEnd);
            const near = Number.isNaN(mantissa) ? undefined : shortDouble(mantissa, this.#short.scale);
            const value = near === undefined ? Number(scanner.written()) : near;
            return Number.isFinite(value) ? value : undefined;
        }
        if (scanner.kind !== isString) return undefined;
        const name = scanner.text();
        if (name === 'NaN') return Number.NaN;
        if (name === 'Infinity') return Number.POSITIVE_INFINITY;
        return name === '-Infinity' ? Number.NEGATIVE_INFINITY : undefined;
    }

    protected appendRows(rows: number): void {
        for (let r = 0; r < rows; r++) {
            if (this.blanks[r] === 1) this.#values[r] = 0;
        }
        this.#builder.appendValues(this.#values, this.blanks, rows);
    }
}

abstract class WholeReader<K extends 'integer' | 'date'> extends JsonColumnReader {
    readonly #builder: WholeBuilder<K>;
    protected readonly whole: WholeWords;

    constructor(column: PlannedJsonColumn, builder: WholeBuilder<K>, rows: number) {
        super(column, rows);
        this.#builder = builder;
        this.whole = new WholeWords(rows);
    }

    protected appendRows(rows: number): void {
        for (let r = 0; r < rows; r++) {
            if (this.blanks[r] === 1) this.whole.values[r] = 0n;
        }
        this.#builder.appendValues(this.whole.values, this.blanks, rows);
    }
}

class IntegerReader extends WholeReader<'integer'> {
    readonly #short = new ShortNumbers(jsonNumbers);

    protected take(scanner: JsonScanner, row: number): string | undefined {
        const { kind } = scanner;
        if (kind === isNumber) {
            const value = this.#short.read(scanner.data, scanner.contentStart, scanner.contentEnd);
            if (!Number.isNaN(value) && !this.#short.hasPoint) {
                this.whole.setSafe(row, value);
                return undefined;
            }
        }
        const text = kind === isNumber ? scanner.written() : kind === isString ? scanner.text() : undefined;
        const value = text === undefined ? undefined : integerOfText(text);
        if (value === undefined) return this.refused(scanner);
        this.whole.values[row] = value;
        return undefined;
    }
}

/** A Date written as text, under the column's formats tried in order; a text seen before is not read again. */
class DateTextReader extends WholeReader<'date'> {
    readonly #formats: readonly DateFormat[];
    readonly #kept: bigint[] = [];
    readonly #cache: ByteTextCache;

    constructor(column: PlannedJsonColumn, builder: WholeBuilder<'date'>, data: Uint8Array, rows: number) {
        super(column, builder, rows);
        this.#formats = column.dateFormats;
        this.#cache = new ByteTextCache(data, false);
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        if (scanner.kind !== isString) return this.refused(scanner);
        const { data, contentStart: start, contentEnd: end } = scanner;
        if (!scanner.escaped) {
            for (const format of this.#formats) {
                if (format.readsBytes && format.readBytes(data, start, end, this.whole, row)) return undefined;
            }
        }
        const cache = this.#cache;
        const code = cache.enabled ? cache.find(start, end - start) : notKept;
        const known = code === notKept ? undefined : this.#kept[code];
        const ticks = known === undefined ? this.#fromText(scanner.text()) : known;
        if (ticks === undefined) return this.refused(scanner);
        if (known === undefined && cache.enabled) cache.add(start, end - start, this.#kept.push(ticks) - 1);
        this.whole.values[row] = ticks;
        return undefined;
    }

    #fromText(text: string | undefined): bigint | undefined {
        if (text === undefined) return undefined;
        for (const format of this.#formats) {
            const ticks = format.read(text);
            if (ticks !== undefined) return ticks;
        }
        return undefined;
    }
}

/** The ticks each unit is, but a nanosecond, of which a hundred are one. */
const ticksIn: { readonly [unit in Exclude<JsonEpoch, 'nanoseconds'>]: bigint } = Object.freeze({ seconds: 10_000_000n, milliseconds: 10_000n, microseconds: 10n });

/** A Date written as a number, counted from 1970-01-01 00:00. */
class DateNumberReader extends WholeReader<'date'> {
    readonly #epoch: JsonEpoch;

    constructor(column: PlannedJsonColumn, epoch: JsonEpoch, builder: WholeBuilder<'date'>, rows: number) {
        super(column, builder, rows);
        this.#epoch = epoch;
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        const count = scanner.kind === isNumber ? integerOfText(scanner.written()) : undefined;
        const ticks = count === undefined ? undefined : this.#ticks(count);
        if (ticks === undefined || ticks < 0n || ticks > maxTicks) return this.refused(scanner);
        this.whole.values[row] = ticks;
        return undefined;
    }

    #ticks(count: bigint): bigint | undefined {
        if (this.#epoch !== 'nanoseconds') return epochTicks + count * ticksIn[this.#epoch];
        return count % 100n === 0n ? epochTicks + count / 100n : undefined;
    }
}

class BooleanReader extends JsonColumnReader {
    readonly #builder: BooleanBuilder;
    readonly #values: Uint8Array;

    constructor(column: PlannedJsonColumn, builder: BooleanBuilder, rows: number) {
        super(column, rows);
        this.#builder = builder;
        this.#values = new Uint8Array(rows);
    }

    protected take(scanner: JsonScanner, row: number): string | undefined {
        if (scanner.kind !== isTrue && scanner.kind !== isFalse) return this.refused(scanner);
        this.#values[row] = scanner.kind === isTrue ? 1 : 0;
        return undefined;
    }

    protected appendRows(rows: number): void {
        for (let r = 0; r < rows; r++) {
            if (this.blanks[r] === 1) this.#values[r] = 0;
        }
        this.#builder.appendValues(this.#values, this.blanks, rows);
    }
}

/** The reader of a declared column into `builder`, which is of its kind, for batches of at most `rows` rows. */
export function jsonColumnReader(column: PlannedJsonColumn, builder: AnyColumnBuilder, data: Uint8Array, rows: number): JsonColumnReader {
    switch (builder.kind) {
        case 'text': return new TextReader(column, builder, data, rows);
        case 'decimal': return new DecimalReader(column, builder, rows);
        case 'double': return new DoubleReader(column, builder, rows);
        case 'integer': return new IntegerReader(column, builder, rows);
        case 'date': return column.epoch === undefined ? new DateTextReader(column, builder, data, rows) : new DateNumberReader(column, column.epoch, builder, rows);
        case 'boolean': return new BooleanReader(column, builder, rows);
        default: return unreachable(builder);
    }
}
