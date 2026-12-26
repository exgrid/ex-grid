// The declared columns' fields read into their builders, a batch of records at a time, as ExGrid.Data's
// FieldReaders reads them: column by column, each in one loop over the batch, from the fields' bytes where the bytes
// are enough. Most of a file's fields are read so, and no text is made of them. What the bytes do not settle — a
// number of more digits than a double holds, a sign or a separator of a culture's own, a doubled quote, a refusal — is
// read from the field's text, whose reading is the one the Schema declares; a reading from bytes answers only where
// it is the same (tests/cases/data, and csv-readings.test.ts, which holds the two to each other).

import { decimalLimit, maxDecimalScale } from '../decimal';
import { int64Max, int64Min } from '../must';
import type { AnyColumnBuilder, BooleanBuilder, DecimalBuilder, DoubleBuilder, TextBuilder, WholeBuilder } from '../snapshot';
import { WholeWords } from '../whole-words';
import { ByteTextCache, notKept } from './byte-text-cache';
import type { DateFormat } from './date-text';
import { ShortNumbers, hasDigit, nonFinite, normalizeDouble, numberReading, parseNumber, plainNumber, shortDouble, type NumberReading } from './number-text';
import { sameIgnoringCase, type PlannedColumn } from './schema';
import { Decoding, doubled, trimSpaces, writtenAsIs, type Tokenizer } from './tokenizer';
import { byteAt, doubleAt, int32At } from '../typed-reads';

/** The NaN .NET reads, whatever its sign: `double.NaN`, whose bits are 0xFFF8000000000000, little-endian. A
 * JavaScript NaN's are 0x7FF8000000000000, and the Snapshot keeps a double's bits as they are. */
const dotnetNaN = Uint8Array.of(0, 0, 0, 0, 0, 0, 0xf8, 0xff);

/** The longest field a refusal shows whole; a longer one is cut, ending in an ellipsis. */
const shownLength = 60;

/** A field's text in single quotes, as a refusal shows it, a long one cut short. */
export function shown(text: string): string {
    return text.length <= shownLength ? `'${text}'` : `'${text.slice(0, shownLength - 1)}…'`;
}

/** A field refused: its record's place in the batch, from zero, and why, as a sentence without its full stop. */
export interface Refusal {
    readonly record: number;
    readonly reason: string;
}

/**
 * The fields of a batch of records, as the tokenizer holds them, over the bytes they were cut from: field `f` of
 * record `r` is at `r × width + f`, since every record of a batch has the same number of fields. The batch's bytes are
 * decoded at once, and only when a field's text is first asked for; a batch that is not valid in the encoding is
 * decoded a field at a time, so that only a field that is not is refused.
 */
export class CsvBatch {
    readonly data: Uint8Array;
    readonly decoding: Decoding;
    /** A quote as a quoted field writes it, twice, and as it is read. */
    readonly #twice: string;
    readonly #quote: string;
    /** Where each field held begins in the file, how long it is, and what it is written with. */
    starts: Float64Array = new Float64Array(0);
    lengths: Int32Array = new Int32Array(0);
    flags: Uint8Array = new Uint8Array(0);
    /** The fields of a record. */
    width = 0;
    #from = 0;
    #fields = 0;
    /** The batch's text once decoded, `undefined` when its bytes are not valid in the encoding. */
    #decoded = false;
    #text: string | undefined;
    /** Where each field's text begins and ends in the batch's, when a character is not always one byte. */
    #charStarts: Int32Array | undefined;
    #charEnds: Int32Array | undefined;

    constructor(data: Uint8Array, decoding: Decoding, quote: number) {
        this.data = data;
        this.decoding = decoding;
        this.#quote = quote < 0 ? '' : String.fromCharCode(quote);
        this.#twice = this.#quote + this.#quote;
    }

    /** Takes the `records` records of `width` fields the tokenizer holds, the first of which begins at `from`. */
    take(tokenizer: Tokenizer, from: number, records: number, width: number): void {
        this.starts = tokenizer.heldStarts;
        this.lengths = tokenizer.heldLengths;
        this.flags = tokenizer.heldFlags;
        this.width = width;
        this.#from = from;
        this.#fields = records * width;
        this.#decoded = false;
        this.#text = undefined;
        this.#charStarts = undefined;
        this.#charEnds = undefined;
    }

    /** Field `index`'s content, with a doubled quote made single, or `undefined` when it is not valid in the encoding. */
    text(index: number): string | undefined {
        if (!this.#decoded) this.#decode();
        const start = doubleAt(this.starts, index);
        const length = int32At(this.lengths, index);
        const text = this.#text;
        let value: string | undefined;
        if (text === undefined) {
            value = this.decoding.strict(this.data.subarray(start, start + length));
        } else if (this.#charStarts === undefined || this.#charEnds === undefined) {
            value = text.slice(start - this.#from, start - this.#from + length);
        } else {
            value = text.slice(int32At(this.#charStarts, index), int32At(this.#charEnds, index));
        }
        return value !== undefined && (byteAt(this.flags, index) & doubled) !== 0 ? this.#undoubled(value) : value;
    }

    /** Field `index` as a refusal shows it: its text, or its bytes decoded leniently when they are not valid. */
    shown(index: number): string {
        const text = this.text(index);
        if (text !== undefined) return shown(text);
        const start = doubleAt(this.starts, index);
        const lenient = this.decoding.lenient(this.data.subarray(start, start + int32At(this.lengths, index)));
        return shown((byteAt(this.flags, index) & doubled) !== 0 ? this.#undoubled(lenient) : lenient);
    }

    #undoubled(text: string): string {
        return text.replaceAll(this.#twice, this.#quote);
    }

    #decode(): void {
        const { data, starts, lengths, decoding } = this;
        const from = this.#from;
        const last = this.#fields - 1;
        const to = doubleAt(starts, last) + int32At(lengths, last);
        const text = decoding.strict(data.subarray(from, to));
        this.#decoded = true;
        this.#text = text;
        if (text === undefined || text.length === to - from) return;
        // Where each field's text begins and ends in the batch's, counted on from the field before, so each byte is
        // counted once.
        const charStarts = new Int32Array(this.#fields);
        const charEnds = new Int32Array(this.#fields);
        let at = from;
        let chars = 0;
        for (let i = 0; i <= last; i++) {
            const start = doubleAt(starts, i);
            const end = start + int32At(lengths, i);
            chars += decoding.characters(data, at, start);
            charStarts[i] = chars;
            chars += decoding.characters(data, start, end);
            charEnds[i] = chars;
            at = end;
        }
        this.#charStarts = charStarts;
        this.#charEnds = charEnds;
    }
}

/**
 * Reads one declared column's field of each record of a batch into its builder: an empty field, or one of the
 * column's blank texts, as a Blank, and any other as a value of the column's kind.
 */
export abstract class FieldReader {
    readonly name: string;
    /** The column's blank texts but the empty one. */
    readonly #blankTexts: readonly string[];
    /** Those a field's bytes write as they are ({@link writtenAsIs}): the only ones a field read from its bytes can
     * be, since any other is read from its text. */
    readonly #blankBytes: readonly Uint8Array[];
    #blanks: Uint8Array;
    #anyBlank = false;

    constructor(column: PlannedColumn, records: number) {
        this.name = column.name;
        this.#blankTexts = column.blankText.filter(text => text !== '');
        this.#blankBytes = this.#blankTexts.filter(text => writtenAsIs(text)).map(text => new TextEncoder().encode(text));
        this.#blanks = new Uint8Array(records);
    }

    /**
     * Reads field `field` of the batch's first `rows` records, in order, and appends them to the column; or returns the
     * first refused, with nothing appended.
     */
    abstract read(batch: CsvBatch, field: number, rows: number): Refusal | undefined;

    /** Whether a field's text is a Blank; one that is not valid in the encoding is not. */
    protected isBlankText(text: string | undefined): boolean {
        return text === '' || (text !== undefined && this.#blankTexts.includes(text));
    }

    /** Whether the `length` bytes at `start` are a Blank its bytes tell. */
    protected isBlankAt(data: Uint8Array, start: number, length: number): boolean {
        if (length === 0) return true;
        const blanks = this.#blankBytes;
        for (let b = 0; b < blanks.length; b++) {
            const blank = blanks[b];
            if (blank?.length === length && startsWith(data, start, blank)) return true;
        }
        return false;
    }

    /** Begins a batch without a Blank. */
    protected clearBlanks(): void {
        if (this.#anyBlank) this.#blanks.fill(0);
        this.#anyBlank = false;
    }

    protected markBlank(record: number): void {
        this.#blanks[record] = 1;
        this.#anyBlank = true;
    }

    /** The batch's Blanks, a byte of 1 for each, or `undefined` when it has none. */
    protected get blanks(): Uint8Array | undefined {
        return this.#anyBlank ? this.#blanks : undefined;
    }
}

const blankKey = 'the Record Key is Blank';

function startsWith(data: Uint8Array, start: number, bytes: Uint8Array): boolean {
    for (let i = 0; i < bytes.length; i++) {
        if (data[start + i] !== bytes[i]) return false;
    }
    return true;
}

/**
 * Text, exactly as written, into the column's dictionary; bytes seen before are not decoded again. In UTF-8 two
 * different runs of bytes are two different texts, so the bytes alone tell the texts apart, and a text not seen before
 * joins the dictionary without being looked for there. Shift-JIS writes some characters two ways, so there each text
 * is looked up.
 */
class TextFieldReader extends FieldReader {
    readonly #builder: TextBuilder;
    readonly #isKey: boolean;
    readonly #encoding: string;
    readonly #byBytes: boolean;
    readonly #cache: ByteTextCache;
    readonly #codes: Int32Array;

    constructor(column: PlannedColumn, builder: TextBuilder, batch: CsvBatch, records: number, isKey: boolean) {
        super(column, records);
        this.#builder = builder;
        this.#isKey = isKey;
        this.#encoding = batch.decoding.name;
        this.#byBytes = batch.decoding.oneWay;
        this.#cache = new ByteTextCache(batch.data, this.#byBytes);
        this.#codes = new Int32Array(records);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { starts, lengths, width } = batch;
        const cache = this.#cache;
        const codes = this.#codes;
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            let code = -1;
            if (length > 0) {
                // A doubled quote is kept as it is written: no field holds two quotes together any other way.
                code = cache.enabled ? cache.find(start, length) : notKept;
                if (code === notKept) {
                    const text = batch.text(index);
                    if (text === undefined) return { record: r, reason: `the text is not valid ${this.#encoding}` };
                    if (this.isBlankText(text)) code = -1;
                    else code = this.#byBytes ? this.#builder.newCode(text) : this.#builder.codeOf(text);
                    if (cache.enabled) cache.add(start, length, code);
                }
            }
            if (code < 0 && this.#isKey) return { record: r, reason: blankKey };
            codes[r] = code;
        }
        this.#builder.appendCodes(codes, rows);
        return undefined;
    }
}

/** A Decimal, held exactly, and refused when it has more digits or places than a Decimal holds. */
class DecimalFieldReader extends FieldReader {
    readonly #builder: DecimalBuilder;
    readonly #reading: NumberReading;
    readonly #short: ShortNumbers;
    readonly #mantissas: WholeWords;
    readonly #scales: Uint8Array;
    /** The batch's digits that are no 64-bit integer, by record. */
    readonly #long = new Map<number, bigint>();

    constructor(column: PlannedColumn, builder: DecimalBuilder, records: number) {
        super(column, records);
        this.#builder = builder;
        this.#reading = numberReading(column);
        this.#short = new ShortNumbers(this.#reading);
        this.#mantissas = new WholeWords(records);
        this.#scales = new Uint8Array(records);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { data, starts, lengths, width } = batch;
        const short = this.#short;
        const mantissas = this.#mantissas;
        const scales = this.#scales;
        this.clearBlanks();
        this.#long.clear();
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            if (this.isBlankAt(data, start, length)) {
                this.#blank(r);
                continue;
            }
            const mantissa = short.read(data, start, start + length);
            if (!Number.isNaN(mantissa)) {
                mantissas.setSafe(r, mantissa);
                scales[r] = short.scale;
                continue;
            }
            const text = batch.text(index);
            if (this.isBlankText(text)) {
                this.#blank(r);
                continue;
            }
            const parsed = text === undefined ? undefined : parseNumber(trimSpaces(text), this.#reading);
            if (parsed === undefined || parsed.status === 'notANumber') return { record: r, reason: `${batch.shown(index)} is not a number` };
            const magnitude = parsed.status === 'ok' && parsed.scale <= maxDecimalScale ? wholeOf(parsed.digits) : undefined;
            if (parsed.status !== 'ok' || magnitude === undefined || magnitude >= decimalLimit) {
                return { record: r, reason: `${batch.shown(index)} has more digits than a Decimal holds exactly` };
            }
            const signed = parsed.negative ? -magnitude : magnitude;
            if (signed < int64Min || signed > int64Max) this.#long.set(r, signed);
            else mantissas.values[r] = signed;
            scales[r] = parsed.scale;
        }
        this.#builder.appendCanonical(mantissas.values, scales, this.#long, this.blanks, rows);
        return undefined;
    }

    #blank(record: number): void {
        this.markBlank(record);
        this.#mantissas.values[record] = 0n;
        this.#scales[record] = 0;
    }
}

/** The whole number the digits write, none of them being zero. */
function wholeOf(digits: string): bigint {
    return digits === '' ? 0n : BigInt(digits);
}

/** An Integer: a 64-bit integer, written without a decimal point. */
class IntegerFieldReader extends FieldReader {
    readonly #builder: WholeBuilder<'integer'>;
    readonly #isKey: boolean;
    readonly #reading: NumberReading;
    readonly #short: ShortNumbers;
    readonly #whole: WholeWords;

    constructor(column: PlannedColumn, builder: WholeBuilder<'integer'>, records: number, isKey: boolean) {
        super(column, records);
        this.#builder = builder;
        this.#isKey = isKey;
        this.#reading = numberReading(column);
        this.#short = new ShortNumbers(this.#reading);
        this.#whole = new WholeWords(records);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { data, starts, lengths, width } = batch;
        const short = this.#short;
        const whole = this.#whole;
        this.clearBlanks();
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            let blank = this.isBlankAt(data, start, length);
            if (!blank) {
                const value = short.read(data, start, start + length);
                if (!Number.isNaN(value) && !short.hasPoint) {
                    whole.setSafe(r, value);
                    continue;
                }
                const text = batch.text(index);
                blank = this.isBlankText(text);
                if (!blank) {
                    const parsed = text === undefined ? undefined : parseNumber(trimSpaces(text), this.#reading);
                    if (parsed === undefined || parsed.status === 'notANumber' || parsed.hasPoint) {
                        return { record: r, reason: `${batch.shown(index)} is not an integer` };
                    }
                    const magnitude = parsed.status === 'ok' ? wholeOf(parsed.digits) : undefined;
                    const signed = parsed.status === 'ok' && parsed.negative && magnitude !== undefined ? -magnitude : magnitude;
                    if (signed === undefined || signed < int64Min || signed > int64Max) {
                        return { record: r, reason: `${batch.shown(index)} is outside the range of a 64-bit Integer` };
                    }
                    whole.values[r] = signed;
                    continue;
                }
            }
            if (this.#isKey) return { record: r, reason: blankKey };
            this.markBlank(r);
            whole.values[r] = 0n;
        }
        this.#builder.appendValues(whole.values, this.blanks, rows);
        return undefined;
    }
}

/** A Double, as .NET reads one under the invariant culture once the column's separators are taken out: an exponent
 * is read, and so are NaN and Infinity; a finite number too large for a double is refused rather than read as infinity. */
class DoubleFieldReader extends FieldReader {
    readonly #builder: DoubleBuilder;
    readonly #reading: NumberReading;
    readonly #short: ShortNumbers;
    readonly #values: Float64Array;
    readonly #bytes: Uint8Array;

    constructor(column: PlannedColumn, builder: DoubleBuilder, records: number) {
        super(column, records);
        this.#builder = builder;
        this.#reading = numberReading(column);
        this.#short = new ShortNumbers(this.#reading);
        this.#values = new Float64Array(records);
        this.#bytes = new Uint8Array(this.#values.buffer);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { data, starts, lengths, width } = batch;
        const short = this.#short;
        const values = this.#values;
        this.clearBlanks();
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            let blank = this.isBlankAt(data, start, length);
            if (!blank) {
                const mantissa = short.read(data, start, start + length);
                const near = Number.isNaN(mantissa) ? undefined : shortDouble(mantissa, short.scale);
                if (near !== undefined) {
                    values[r] = near;
                    continue;
                }
                const text = batch.text(index);
                blank = this.isBlankText(text);
                if (!blank) {
                    const number = text === undefined ? undefined : this.#number(trimSpaces(text));
                    if (number === undefined) return { record: r, reason: `${batch.shown(index)} is not a number` };
                    if (number === 'outside') return { record: r, reason: `${batch.shown(index)} is outside the range of a Double` };
                    if (Number.isNaN(number)) this.#bytes.set(dotnetNaN, r * 8);
                    else values[r] = number;
                    continue;
                }
            }
            this.markBlank(r);
            values[r] = 0;
        }
        this.#builder.appendValues(values, this.blanks, rows);
        return undefined;
    }

    /** The number a value, already trimmed, writes; `undefined` for none, and `'outside'` for one no double is near. */
    #number(value: string): number | 'outside' | undefined {
        const plain = plainNumber(value, this.#reading);
        const normal = plain === undefined ? normalizeDouble(value, this.#reading) : undefined;
        // Only NaN and Infinity are read past the column's separators.
        const number = plain !== undefined ? plain : normal === undefined ? nonFinite(value) : Number(normal);
        const infinite = number === Number.POSITIVE_INFINITY || number === Number.NEGATIVE_INFINITY;
        return infinite && hasDigit(value) ? 'outside' : number;
    }
}

/**
 * A Date, under the column's formats tried in order, held as the clock value it shows. Formats of digits and ASCII
 * characters alone are read from the bytes; under any other, as one with a month's name, a value is read once from its
 * text and kept by its bytes, since a column of dates holds few that differ.
 */
class DateFieldReader extends FieldReader {
    readonly #builder: WholeBuilder<'date'>;
    readonly #formats: readonly DateFormat[];
    readonly #readsBytes: boolean;
    readonly #whole: WholeWords;
    /** The ticks of the texts read, by the code the cache keeps for each. */
    readonly #kept: bigint[] = [];
    readonly #cache: ByteTextCache;

    constructor(column: PlannedColumn, builder: WholeBuilder<'date'>, batch: CsvBatch, records: number) {
        super(column, records);
        this.#builder = builder;
        this.#formats = column.dateFormats;
        this.#readsBytes = column.dateFormats.every(format => format.readsBytes);
        this.#whole = new WholeWords(records);
        this.#cache = new ByteTextCache(batch.data, false);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { data, starts, lengths, width } = batch;
        const { values } = this.#whole;
        const cache = this.#cache;
        this.clearBlanks();
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            let blank = this.isBlankAt(data, start, length);
            if (!blank) {
                if (this.#readsBytes && this.#fromBytes(data, start, start + length, r)) continue;
                const code = !this.#readsBytes && cache.enabled ? cache.find(start, length) : notKept;
                const known = code === notKept ? undefined : this.#kept[code];
                if (known !== undefined) {
                    values[r] = known;
                    continue;
                }
                const text = batch.text(index);
                blank = this.isBlankText(text);
                if (!blank) {
                    const ticks = text === undefined ? undefined : this.#fromText(trimSpaces(text));
                    if (ticks === undefined) return { record: r, reason: `${batch.shown(index)} ${this.#notADate()}` };
                    values[r] = ticks;
                    if (!this.#readsBytes && cache.enabled) cache.add(start, length, this.#kept.push(ticks) - 1);
                    continue;
                }
            }
            this.markBlank(r);
            values[r] = 0n;
        }
        this.#builder.appendValues(values, this.blanks, rows);
        return undefined;
    }

    #fromBytes(data: Uint8Array, start: number, end: number, record: number): boolean {
        let from = start;
        let to = end;
        while (from < to && data[from] === 0x20) from++;
        while (to > from && data[to - 1] === 0x20) to--;
        for (const format of this.#formats) {
            if (format.readBytes(data, from, to, this.#whole, record)) return true;
        }
        return false;
    }

    #fromText(value: string): bigint | undefined {
        for (const format of this.#formats) {
            const ticks = format.read(value);
            if (ticks !== undefined) return ticks;
        }
        return undefined;
    }

    #notADate(): string {
        const formats = this.#formats.map(format => `'${format.format}'`);
        return formats.length === 1 ? `is not a date in the format ${formats.join('')}` : `is not a date in any of the formats ${formats.join(', ')}`;
    }
}

/** A Boolean, by the column's spellings of true and false, matched ignoring case; each way one is written is matched
 * once and kept by its bytes. */
class BooleanFieldReader extends FieldReader {
    readonly #builder: BooleanBuilder;
    readonly #trues: readonly string[];
    readonly #falses: readonly string[];
    readonly #values: Uint8Array;
    readonly #cache: ByteTextCache;

    constructor(column: PlannedColumn, builder: BooleanBuilder, batch: CsvBatch, records: number) {
        super(column, records);
        this.#builder = builder;
        this.#trues = column.trueText;
        this.#falses = column.falseText;
        this.#values = new Uint8Array(records);
        this.#cache = new ByteTextCache(batch.data, false);
    }

    read(batch: CsvBatch, field: number, rows: number): Refusal | undefined {
        const { starts, lengths, width } = batch;
        const values = this.#values;
        const cache = this.#cache;
        this.clearBlanks();
        for (let r = 0, index = field; r < rows; r++, index += width) {
            const start = doubleAt(starts, index);
            const length = int32At(lengths, index);
            // 1 for true, 0 for false and -1 for a Blank.
            let code = -1;
            if (length > 0) {
                code = cache.enabled ? cache.find(start, length) : notKept;
                if (code === notKept) {
                    const text = batch.text(index);
                    const read = this.isBlankText(text) ? -1 : this.#spelled(text);
                    if (read === undefined) return { record: r, reason: `${batch.shown(index)} is not a spelling of true or false (${this.#spellings()})` };
                    code = read;
                    if (cache.enabled) cache.add(start, length, code);
                }
            }
            if (code < 0) this.markBlank(r);
            values[r] = code === 1 ? 1 : 0;
        }
        this.#builder.appendValues(values, this.blanks, rows);
        return undefined;
    }

    #spelled(text: string | undefined): number | undefined {
        if (text === undefined) return undefined;
        const value = trimSpaces(text);
        if (isOne(value, this.#trues)) return 1;
        return isOne(value, this.#falses) ? 0 : undefined;
    }

    #spellings(): string {
        return [...this.#trues, ...this.#falses].map(spelling => `'${spelling}'`).join(', ');
    }
}

/** Whether `value` is one of `spellings`, ignoring case. */
function isOne(value: string, spellings: readonly string[]): boolean {
    for (const spelling of spellings) {
        if (value === spelling || sameIgnoringCase(value, spelling)) return true;
    }
    return false;
}

/** The reader of a declared column, by its kind, into `builder`, which is of that kind, for batches of at most
 * `records` records. */
export function fieldReader(column: PlannedColumn, builder: AnyColumnBuilder, batch: CsvBatch, records: number, isKey: boolean): FieldReader {
    switch (builder.kind) {
        case 'text': return new TextFieldReader(column, builder, batch, records, isKey);
        case 'decimal': return new DecimalFieldReader(column, builder, records);
        case 'integer': return new IntegerFieldReader(column, builder, records, isKey);
        case 'double': return new DoubleFieldReader(column, builder, records);
        case 'date': return new DateFieldReader(column, builder, batch, records);
        case 'boolean': return new BooleanFieldReader(column, builder, batch, records);
        default: throw new Error(`Internal: ${String(builder satisfies never)} is not a column builder of a kind.`);
    }
}
