// A CSV's records as the texts written in them, under no Schema (ADR-1003), as ExGrid.Data's CsvRecordReader reads
// them: what a spreadsheet opens a CSV from, and what an application shows the first lines of a file with. Nothing is
// read out of a text here, and a record may have more or fewer fields than another.

import { Pacer, type SnapshotReadOptions } from '../pacer';
import { SnapshotError, grouped } from '../snapshot-error';
import { localeRefusal } from './culture';
import { shown } from './field-readers';
import {
    commentCode, encodingOf, quoteCode, separatorCode, skippedLinesOf, type CsvEncoding, type CsvForm, type CsvQuote, type CsvSeparator,
} from './schema';
import { separatorFound } from './suggest';
import { textOf, type CsvBytes } from './text-bytes';
import { Decoding, Tokenizer, cr, doubled, lf, maxRecordBytes } from './tokenizer';

/** The records handed over at a time. */
const batchSize = 1024;

/** The bytes a separator nobody declared is looked for in. */
const sampleBytes = 1 << 20;

/** How a CSV's records are cut, and how the read paces itself. */
export interface CsvRecordOptions extends SnapshotReadOptions {
    /**
     * The character between fields. Left out, it is the one the file declares in a first line of its own, as Excel reads
     * one (`sep=;`, which is then no record), or else the one that parts the file's first records best.
     */
    readonly separator?: CsvSeparator;
    /** The encoding of a file that does not begin with a byte-order mark; UTF-8 when left out. */
    readonly encoding?: CsvEncoding;
    /** The character a field is quoted with, as `CsvSchema.quote` says it; `double` when left out. */
    readonly quote?: CsvQuote;
    /** The character a comment line begins with, as `CsvSchema.comment` says it; none when left out. */
    readonly comment?: string;
    /** The lines at the top of the file that are skipped, whatever they hold. None when left out. */
    readonly skipLines?: number;
    /** Whether an empty line is skipped; false when left out, and an empty line is then a record of one empty field. */
    readonly skipEmptyLines?: boolean;
    /** The locale whose list separator is taken where the file's first records are parted alike by more than one. .NET's
     * invariant culture when left out. */
    readonly culture?: string;
}

/** The records of a CSV, read a batch at a time. */
export interface CsvRecordReader {
    /** The character the fields are parted at: the one declared, or the one found. */
    readonly separator: CsvSeparator;
    /** The encoding the file is read in: its byte-order mark's, or the one declared. */
    readonly encoding: CsvEncoding;
    /**
     * The next records, each its fields' texts as written between their quotes; `undefined` once the file has ended. A
     * batch holds at most 1,024. Rejects with a {@link SnapshotError} naming the line at a record that breaks RFC 4180, or
     * a text not valid in the encoding.
     */
    read(): Promise<readonly (readonly string[])[] | undefined>;
}

/**
 * Opens a CSV to read its records as texts, under no Schema (ADR-1003): every field as written, a leading zero kept, and
 * nothing read as a number or a date. A record may have more or fewer fields than another, and a line break after the last
 * begins no other. `readCsvSnapshot` reads a file whose columns are known.
 *
 * The file is held whole; one packed with gzip is unpacked, to at most `maxUnpackedBytes`. Options that contradict
 * themselves are refused with a `TypeError` before a byte is read.
 */
export async function openCsvRecords(file: Uint8Array | ArrayBuffer | Blob, options: CsvRecordOptions = {}): Promise<CsvRecordReader> {
    const declared = options.separator === undefined ? -1 : separatorCode(options.separator);
    const quote = quoteCode(options.quote);
    const comment = commentCode(options.comment, declared);
    const skipLines = skippedLinesOf(options.skipLines);
    const skipEmptyLines: unknown = options.skipEmptyLines;
    if (skipEmptyLines !== undefined && typeof skipEmptyLines !== 'boolean') throw new TypeError(`Whether empty lines are skipped is true or false, not ${JSON.stringify(skipEmptyLines)}.`);
    if (options.culture !== undefined) {
        const refusal = localeRefusal(options.culture);
        if (refusal !== undefined) throw new TypeError(`The separator is looked for in ${refusal}.`);
    }
    const encoding = encodingOf(options.encoding);
    const pacer = new Pacer(options);
    pacer.cancelled();
    const text = await textOf(file, encoding, options.maxUnpackedBytes, pacer);
    pacer.cancelled();

    let start = text.start;
    let line = 1;
    let { separator } = options;
    if (separator === undefined) {
        const own = declaredSeparator(text.bytes, start);
        if (own !== undefined) {
            separator = own.separator;
            start = own.next;
            line = 2;
        }
    }
    const lines = new Tokenizer(text.bytes, { separator: declared, quote, comment, skipEmptyLines: false }, text.encoding);
    for (let i = 0; i < skipLines && start < text.bytes.length; i++, line++) start = lines.lineAfter(start);
    if (separator === undefined) {
        const sample = text.bytes.subarray(start, start + sampleBytes);
        separator = separatorFound(sample, text.encoding, text.bytes.length - start <= sampleBytes, quote, comment, options.culture);
    }
    return new Records(text, { separator: separatorCode(separator), quote, comment, skipEmptyLines: skipEmptyLines === true }, separator, start, line, pacer);
}

/** The separator a file declares in a first line that says nothing else, `sep=;`, and where the line after it begins. */
function declaredSeparator(data: Uint8Array, start: number): { readonly separator: CsvSeparator; readonly next: number } | undefined {
    const head = String.fromCharCode(...data.subarray(start, start + 5));
    if (head.length < 5 || head.slice(0, 4).toLowerCase() !== 'sep=') return undefined;
    const code = head.charCodeAt(4);
    const separator = (['comma', 'tab', 'semicolon', 'pipe'] as const).find(each => separatorCode(each) === code);
    const after = data[start + 5];
    if (separator === undefined || (after !== undefined && after !== cr && after !== lf)) return undefined;
    return { separator, next: Math.min(data.length, start + (after === cr && data[start + 6] === lf ? 7 : 6)) };
}

class Records implements CsvRecordReader {
    readonly separator: CsvSeparator;
    readonly encoding: CsvEncoding;
    readonly #text: CsvBytes;
    readonly #tokenizer: Tokenizer;
    readonly #decoding: Decoding;
    readonly #pacer: Pacer;
    /** A quote as it is read, and as a quoted field writes it: twice. */
    readonly #quote: string;
    /** Where the next record begins, and on which line of the file, from one. */
    #pos: number;
    #line: number;
    #rows = 0;
    #ended = false;

    constructor(text: CsvBytes, form: CsvForm, separator: CsvSeparator, start: number, line: number, pacer: Pacer) {
        this.separator = separator;
        this.encoding = text.encoding;
        this.#text = text;
        this.#tokenizer = new Tokenizer(text.bytes, form, text.encoding);
        this.#decoding = new Decoding(text.encoding);
        this.#quote = form.quote < 0 ? '' : String.fromCharCode(form.quote);
        this.#pacer = pacer;
        this.#pos = start;
        this.#line = line;
    }

    async read(): Promise<readonly (readonly string[])[] | undefined> {
        const tokenizer = this.#tokenizer;
        const { bytes, fileLength } = this.#text;
        const records: string[][] = [];
        while (!this.#ended && records.length < batchSize) {
            this.#pos = tokenizer.skip(this.#pos);
            this.#line += tokenizer.skipped;
            const cut = tokenizer.cut(this.#pos);
            if (cut === 'end') {
                this.#ended = true;
                break;
            }
            if (cut === 'needMore') throw this.#refused(`the record is longer than ${maxRecordBytes >> 20} MiB, which no spreadsheet writes; a quote may be left open.`);
            if (cut === 'malformed') throw this.#malformed();
            records.push(this.#fields());
            this.#line += 1 + tokenizer.breaks;
            this.#pos = tokenizer.next;
        }
        this.#rows += records.length;
        if (records.length === 0) {
            this.#pacer.cancelled();
            return undefined;
        }
        // The bytes of the file, which are as far along as the text's when the text is not the file's own bytes.
        const read = this.#ended ? fileLength : Math.round(fileLength * (this.#pos / bytes.length));
        const progress = { rows: this.#rows, totalRows: this.#ended ? this.#rows : undefined, bytes: read, totalBytes: fileLength };
        if (this.#ended) this.#pacer.report(progress);
        else await this.#pacer.checkpoint(progress);
        return records;
    }

    /** The texts of the record last cut. */
    #fields(): string[] {
        const tokenizer = this.#tokenizer;
        const { bytes } = this.#text;
        const from = this.#pos;
        const record = bytes.subarray(from, tokenizer.next);
        const whole = this.#decoding.strict(record);
        // A character for each byte: the fields lie in the text where they lie in the bytes.
        const single = whole !== undefined && whole.length === record.length;
        const fields: string[] = [];
        for (let f = 0; f < tokenizer.fieldCount; f++) {
            const at = tokenizer.start(f);
            const length = tokenizer.length(f);
            const text = single ? whole.slice(at - from, at - from + length) : this.#decoding.strict(bytes.subarray(at, at + length));
            if (text === undefined) {
                throw this.#refused(`field ${f + 1} is not valid ${this.#decoding.name}: ${shown(this.#decoding.lenient(bytes.subarray(at, at + length)))}. `
                    + 'If the file is in another encoding, say which.');
            }
            fields.push((tokenizer.flags(f) & doubled) === 0 ? text : text.replaceAll(this.#quote + this.#quote, this.#quote));
        }
        return fields;
    }

    #malformed(): SnapshotError {
        const tokenizer = this.#tokenizer;
        const field = `in field ${tokenizer.faultField + 1},`;
        switch (tokenizer.fault) {
            case 'unclosed': return this.#refused(`${field} a quoted field is not closed before the file ends.`);
            case 'quoteInside': return this.#refused(`${field} a quote stands inside a field that does not begin with one.`);
            case 'afterQuote': {
                const after = shown(this.#decoding.lenient(this.#text.bytes.subarray(tokenizer.faultAt, tokenizer.faultAt + 1)));
                return this.#refused(`${field} a quoted field's closing quote is followed by ${after} rather than a separator or a line end.`);
            }
            default: return tokenizer.fault satisfies never;
        }
    }

    #refused(reason: string): SnapshotError {
        return new SnapshotError(`Line ${grouped(this.#line)}: ${reason}`);
    }
}
