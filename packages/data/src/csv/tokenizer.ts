// Cutting a CSV's bytes into records under RFC 4180, finding its encoding, and decoding a field's, as ExGrid.Data's CsvTokenizer and
// CsvText do: shared by the read under a Schema (csv-read.ts) and the suggestion of one (suggest.ts).

import { byteAt, doubleAt, int32At } from '../typed-reads';
import { encodingName, type CsvEncoding, type CsvForm } from './schema';

/** The longest record read. Excel holds at most 32,767 characters in a cell, so a record this long is a quote
 * left open, and the file is not read to its end to find that out. ExGrid.Data's CsvLoad.MaxRecordBytes. */
export const maxRecordBytes = 64 << 20;

const doubleQuote = 0x22;
const singleQuote = 0x27;
export const cr = 0x0d;
export const lf = 0x0a;

/** A field in quotes. */
export const quoted = 1;
/** A quoted field holding a doubled quote, which stands for one. */
export const doubled = 2;

/** What cutting a record from the bytes came to. */
export type Cut = 'record' | 'needMore' | 'end' | 'malformed';

/** How a record broke RFC 4180. */
export type Fault = 'unclosed' | 'quoteInside' | 'afterQuote';

/** The encoding a file that begins with `data` is read in, and how long its byte-order mark is: the mark's, which is
 * the file's own declaration and wins over the Schema's, or the declared one. */
export function preamble(data: Uint8Array, declared: CsvEncoding): { readonly encoding: CsvEncoding; readonly length: number } {
    if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return { encoding: 'utf-8', length: 3 };
    if (data[0] === 0xff && data[1] === 0xfe) return { encoding: 'utf-16le', length: 2 };
    if (data[0] === 0xfe && data[1] === 0xff) return { encoding: 'utf-16be', length: 2 };
    return { encoding: declared, length: 0 };
}

/** A file a CSV is read from: bytes held, or a Blob read as far as needed. */
export type CsvSource = { readonly kind: 'bytes'; readonly bytes: Uint8Array } | { readonly kind: 'blob'; readonly blob: Blob };

/** The file as bytes held or a Blob, or a `TypeError` for anything else. */
export function sourceOf(file: Uint8Array | ArrayBuffer | Blob): CsvSource {
    if (file instanceof Uint8Array) return { kind: 'bytes', bytes: file };
    if (file instanceof ArrayBuffer) return { kind: 'bytes', bytes: new Uint8Array(file) };
    if (file instanceof Blob) return { kind: 'blob', blob: file };
    throw new TypeError('A CSV is read from a Uint8Array, an ArrayBuffer or a Blob.');
}

/** The text without the ASCII spaces around it, which the kinds other than Text set aside. */
export function trimSpaces(text: string): string {
    let from = 0;
    let to = text.length;
    while (from < to && text.charCodeAt(from) === 0x20) from++;
    while (to > from && text.charCodeAt(to - 1) === 0x20) to--;
    return from === 0 && to === text.length ? text : text.slice(from, to);
}

/** Whether a field's bytes write `text` as its characters' own codes: ASCII, in UTF-8 and in Shift-JIS alike, but a
 * quote, which a field may write twice. */
export function writtenAsIs(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code >= 0x80 || code === doubleQuote || code === singleQuote) return false;
    }
    return true;
}

/** The file's text in its encoding: decoded strictly for a value, shown leniently for a refusal. A file in UTF-16 or
 * Windows-1252 is held as UTF-8 (transcode.ts), and named as what it was. */
export class Decoding {
    readonly name: string;
    /** Whether two different runs of bytes are two different texts, as in UTF-8. */
    readonly oneWay: boolean;
    readonly #shiftJis: boolean;
    readonly #strict: TextDecoder;
    readonly #lenient: TextDecoder;

    constructor(encoding: CsvEncoding) {
        this.name = encodingName(encoding);
        this.#shiftJis = encoding === 'shift-jis';
        this.oneWay = !this.#shiftJis;
        const label = this.#shiftJis ? 'shift_jis' : 'utf-8';
        // A byte-order mark inside the file is a character of it, as .NET keeps it.
        this.#strict = new TextDecoder(label, { fatal: true, ignoreBOM: true });
        this.#lenient = new TextDecoder(label, { ignoreBOM: true });
    }

    /** The bytes as text, or `undefined` when they are not valid in the encoding. */
    strict(bytes: Uint8Array): string | undefined {
        try {
            return this.#strict.decode(bytes);
        } catch { // oxlint-disable-line ex-grid/no-catch -- TextDecoder says bytes are not valid only by throwing; the caller refuses the field by row and column
            return undefined;
        }
    }

    /** The bytes as a refusal shows them: an invalid byte as UTF-8's replacement character, or as the `?` .NET's
     * code page 932 puts in its place. */
    lenient(bytes: Uint8Array): string {
        const text = this.#lenient.decode(bytes);
        return this.#shiftJis ? text.replaceAll('�', '?') : text;
    }

    /**
     * The characters the valid bytes from `from` to `to` decode to, both on a character's boundary. In UTF-8 a
     * byte that is not a continuation begins one, and one of four bytes begins two, a surrogate pair; in
     * Shift-JIS a lead byte and its trail are one character.
     */
    characters(data: Uint8Array, from: number, to: number): number {
        let count = 0;
        if (this.#shiftJis) {
            for (let i = from; i < to; i++) {
                const b = data[i];
                if (b === undefined) break;
                if ((b >= 0x81 && b <= 0x9f) || (b >= 0xe0 && b <= 0xfc)) i++;
                count++;
            }
            return count;
        }
        for (let i = from; i < to; i++) {
            const b = data[i];
            if (b === undefined) break;
            if ((b & 0xc0) !== 0x80) count += b >= 0xf0 ? 2 : 1;
        }
        return count;
    }
}

/** The lowest byte the second byte of a Shift-JIS character may be, `@`. */
const firstAsciiTrailByte = 0x40;

/**
 * Whether the byte at `at` is the second of a Shift-JIS character, in a field that begins at `from`. A byte that
 * cannot begin a character of two ends one, so the bytes in a row before this one that could begin one pair up from
 * there, and an odd one left over takes this byte.
 */
function isTrailByte(data: Uint8Array, from: number, at: number): boolean {
    let lead = at;
    while (lead > from) {
        const b = byteAt(data, lead - 1);
        if (!((b >= 0x81 && b <= 0x9f) || (b >= 0xe0 && b <= 0xfc))) break;
        lead--;
    }
    return ((at - lead) & 1) === 1;
}

/**
 * Cuts records into fields under RFC 4180, over bytes, as ExGrid.Data's CsvTokenizer does: a field in
 * quotes may hold the separator, a line break and a doubled quote; a record ends at CR LF, LF or CR outside
 * quotes. It keeps only where each field lies. A record is cut from at most {@link maxRecordBytes} of the
 * file: one that needs more is not cut (`needMore`), and refused as too long.
 */
export class Tokenizer {
    readonly #data: Uint8Array;
    readonly #separator: number;
    /** The quote's code, which no byte is when nothing is quoted. */
    readonly #quote: number;
    readonly #comment: number;
    readonly #skipEmptyLines: boolean;
    /** Whether a byte equal to the separator may be the second of a character: a pipe in Shift-JIS. */
    readonly #separatorTrails: boolean;
    /** 1 for each byte an unquoted field may end at: the separator, CR, LF, and a quote, which may not stand in it. */
    readonly #stops = new Uint8Array(256);
    /** Where each field begins in the file: a double, since a file a browser holds may be longer than 2 GiB. */
    #starts = new Float64Array(64);
    #lengths = new Int32Array(64);
    #flags = new Uint8Array(64);
    /** Where the fields of the record last cut begin among those held. */
    #first = 0;
    /** The fields held: those of the records appended since `clear`. */
    held = 0;
    /** The fields of the record last cut. */
    fieldCount = 0;
    /** The line breaks inside the quoted fields of the record last cut. */
    breaks = 0;
    /** Where the next record begins, once a record is cut. */
    next = 0;
    fault: Fault = 'unclosed';
    /** The field where the record broke RFC 4180, from zero. */
    faultField = 0;
    /** Where in the file the record broke RFC 4180. */
    faultAt = 0;

    /** Whether the bytes run to the end of the file: a sample's do not, so a record at its end is not cut. */
    readonly #eof: boolean;

    constructor(data: Uint8Array, form: CsvForm, encoding: CsvEncoding, eof = true) {
        const { separator, quote, comment, skipEmptyLines } = form;
        this.#data = data;
        this.#separator = separator;
        this.#quote = quote;
        this.#comment = comment;
        this.#skipEmptyLines = skipEmptyLines;
        this.#separatorTrails = encoding === 'shift-jis' && separator >= firstAsciiTrailByte;
        this.#eof = eof;
        for (const byte of [separator, cr, lf]) this.#stops[byte] = 1;
        if (quote >= 0) this.#stops[quote] = 1;
    }

    start(field: number): number {
        return doubleAt(this.#starts, this.#first + field);
    }

    length(field: number): number {
        return int32At(this.#lengths, this.#first + field);
    }

    flags(field: number): number {
        return byteAt(this.#flags, this.#first + field);
    }

    /** Where each field held begins, those of every record appended one after another; good until the next is cut. */
    get heldStarts(): Float64Array {
        return this.#starts;
    }

    /** How long each field held is, in bytes. */
    get heldLengths(): Int32Array {
        return this.#lengths;
    }

    /** What each field held is written with. */
    get heldFlags(): Uint8Array {
        return this.#flags;
    }

    /** Whether the record last cut is an empty line. */
    get isEmptyLine(): boolean {
        return this.fieldCount === 1 && this.length(0) === 0 && this.flags(0) === 0;
    }

    clear(): void {
        this.held = 0;
    }

    /** The lines `skip` passed over. */
    skipped = 0;

    /** Where the next record begins from `pos`, a line's beginning: past the comments, and the empty lines the Schema
     * skips. A comment is a line whatever it holds, a quote included. */
    skip(pos: number): number {
        const data = this.#data;
        this.skipped = 0;
        if (this.#comment < 0 && !this.#skipEmptyLines) return pos;
        let p = pos;
        while (p < data.length) {
            const byte = data[p];
            if (byte !== this.#comment && !(this.#skipEmptyLines && (byte === cr || byte === lf))) break;
            p = this.lineAfter(p);
            this.skipped++;
        }
        return p;
    }

    /** Where the line after the one `pos` is in begins: past its CR LF, LF or CR, or the end of the bytes. */
    lineAfter(pos: number): number {
        const data = this.#data;
        let p = pos;
        while (p < data.length && data[p] !== lf && data[p] !== cr) p++;
        if (data[p] === cr && data[p + 1] === lf) return p + 2;
        return Math.min(data.length, p + 1);
    }

    /** Cuts the record that begins at `pos`, letting go of the fields held before. */
    cut(pos: number): Cut {
        this.held = 0;
        return this.append(pos);
    }

    /** Cuts the record that begins at `pos`, and holds its fields after those of the records appended before it. */
    append(pos: number): Cut {
        const data = this.#data;
        const separator = this.#separator;
        const quote = this.#quote;
        const separatorTrails = this.#separatorTrails;
        // The bytes a record may take: the file's, up to the longest record read.
        const end = Math.min(data.length, pos + maxRecordBytes);
        const final = this.#eof && data.length - pos < maxRecordBytes;
        this.next = pos;
        if (pos >= end) return final ? 'end' : 'needMore';
        this.fieldCount = 0;
        this.breaks = 0;
        const first = this.held;
        this.#first = first;
        const stops = this.#stops;
        let starts = this.#starts;
        let lengths = this.#lengths;
        let flags = this.#flags;
        let fieldsCut = 0;
        let breaks = 0;
        let p = pos;
        for (;;) {
            let start = p;
            let length: number;
            let flag = 0;
            if (p < end && data[p] === quote) {
                // A quoted field runs to a quote that is not doubled. Its line breaks are counted, CR LF as one.
                flag = quoted;
                start = p + 1;
                let q = start;
                for (;;) {
                    while (q < end && data[q] !== quote && data[q] !== lf && data[q] !== cr) q++;
                    if (q >= end) return final ? this.#malformed('unclosed', p, fieldsCut) : 'needMore';
                    const found = data[q];
                    if (found !== quote) {
                        if (found === cr || q === start || data[q - 1] !== cr) breaks++;
                        q++;
                        continue;
                    }
                    // The quote may be the last byte at hand: the next byte would say whether it is doubled.
                    if (q + 1 >= end) {
                        if (!final) return 'needMore';
                        break;
                    }
                    if (data[q + 1] !== quote) break;
                    flag = quoted | doubled;
                    q += 2;
                }
                length = q - start;
                p = q + 1;
                if (p < end) {
                    const after = data[p];
                    if (after !== separator && after !== cr && after !== lf) return this.#malformed('afterQuote', p, fieldsCut);
                }
            } else {
                // An unquoted field runs to the separator or a line end; a quote may not stand in it.
                while (p < end && stops[byteAt(data, p)] === 0) p++;
                if (separatorTrails) {
                    while (p < end && data[p] === separator && isTrailByte(data, start, p)) {
                        p++;
                        while (p < end && stops[byteAt(data, p)] === 0) p++;
                    }
                }
                if (p < end && data[p] === quote) return this.#malformed('quoteInside', p, fieldsCut);
                if (p >= end && !final) return 'needMore';
                length = p - start;
            }

            const index = first + fieldsCut;
            if (index === starts.length) {
                this.#grow();
                starts = this.#starts;
                lengths = this.#lengths;
                flags = this.#flags;
            }
            starts[index] = start;
            lengths[index] = length;
            flags[index] = flag;
            fieldsCut++;
            if (p >= end) {
                this.next = p;
                return this.#done(fieldsCut, breaks);
            }
            const b = data[p];
            if (b === separator) {
                p++;
                continue;
            }
            if (b === lf) {
                this.next = p + 1;
                return this.#done(fieldsCut, breaks);
            }
            // CR, alone or before LF.
            if (p + 1 < end) {
                this.next = data[p + 1] === lf ? p + 2 : p + 1;
                return this.#done(fieldsCut, breaks);
            }
            if (!final) return 'needMore';
            this.next = p + 1;
            return this.#done(fieldsCut, breaks);
        }
    }

    #done(fieldsCut: number, breaks: number): Cut {
        this.fieldCount = fieldsCut;
        this.breaks = breaks;
        this.held = this.#first + fieldsCut;
        return 'record';
    }

    #malformed(fault: Fault, at: number, field: number): Cut {
        this.fieldCount = field;
        this.fault = fault;
        this.faultField = field;
        this.faultAt = at;
        return 'malformed';
    }

    #grow(): void {
        const length = this.#starts.length * 2;
        const starts = new Float64Array(length);
        starts.set(this.#starts);
        this.#starts = starts;
        const lengths = new Int32Array(length);
        lengths.set(this.#lengths);
        this.#lengths = lengths;
        const flags = new Uint8Array(length);
        flags.set(this.#flags);
        this.#flags = flags;
    }
}
