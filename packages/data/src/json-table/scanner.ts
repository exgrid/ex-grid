// JSON read a token at a time from its bytes (RFC 8259), as System.Text.Json's Utf8JsonReader reads it for
// ExGrid.Data: strictly, to 64 levels deep, and without a text or an object made of what no column reads. The page's
// own JSON.parse makes an object of every row, and loses a number's digits past what a double holds.

import { Decoding } from '../csv/tokenizer';
import { byteAt } from '../typed-reads';

/** What a value read is. */
export const isNull = 0;
export const isTrue = 1;
export const isFalse = 2;
export const isNumber = 3;
export const isString = 4;
export const isObject = 5;
export const isArray = 6;

export const openBrace = 0x7b;
export const closeBrace = 0x7d;
export const openBracket = 0x5b;
export const closeBracket = 0x5d;
export const comma = 0x2c;
export const colon = 0x3a;
export const quote = 0x22;
const backslash = 0x5c;
const lf = 0x0a;

/** How deeply a document nests at most, as System.Text.Json reads one by default. */
const maxDepth = 64;

/** What {@link JsonScanner} throws where the bytes are not JSON; the read says it as a refusal of the file. */
export class MalformedJson extends Error {
    /** Where the bytes stop being JSON. */
    readonly at: number;

    constructor(at: number) {
        super('The bytes are not JSON.');
        this.name = 'MalformedJson';
        this.at = at;
    }
}

const words: readonly (readonly [kind: number, bytes: Uint8Array])[] = [
    [isNull, new TextEncoder().encode('null')],
    [isTrue, new TextEncoder().encode('true')],
    [isFalse, new TextEncoder().encode('false')],
];

/** Reads the values of the JSON in `data` from {@link at} to {@link end}. */
export class JsonScanner {
    readonly data: Uint8Array;
    /** Where the scanner stands. */
    at: number;
    /** Where the text at hand ends. */
    end: number;
    /** What the value last read is, and where its content lies: a string's without its quotes. */
    kind = isNull;
    contentStart = 0;
    contentEnd = 0;
    /** Whether the string last read holds an escape. */
    escaped = false;
    readonly #decoding = new Decoding('utf-8');

    constructor(data: Uint8Array, at: number, end: number) {
        this.data = data;
        this.at = at;
        this.end = end;
    }

    /** Passes over white space, and answers the byte after it, or -1 at the end. */
    next(): number {
        const { data, end } = this;
        let i = this.at;
        while (i < end) {
            const byte = byteAt(data, i);
            if (byte !== 0x20 && byte !== lf && byte !== 0x0d && byte !== 0x09) {
                this.at = i;
                return byte;
            }
            i++;
        }
        this.at = i;
        return -1;
    }

    /** Refuses the bytes, from where the scanner stands. */
    malformed(): never {
        throw new MalformedJson(this.at);
    }

    /** Takes `byte`, which comes next but for white space. */
    take(byte: number): void {
        if (this.next() !== byte) this.malformed();
        this.at++;
    }

    /** Reads the value that comes next, inside `depth` objects and arrays. */
    value(depth: number): void {
        const first = this.next();
        const start = this.at;
        if (first === quote) {
            this.string();
            return;
        }
        if (first === openBrace || first === openBracket) {
            this.#nested(first, depth);
            this.kind = first === openBrace ? isObject : isArray;
        } else if (first === 0x2d || (first >= 0x30 && first <= 0x39)) {
            this.#number();
            this.kind = isNumber;
        } else {
            this.kind = this.#word(first);
        }
        this.contentStart = start;
        this.contentEnd = this.at;
    }

    /** Reads the string whose opening quote the scanner stands at. */
    string(): void {
        const { data, end } = this;
        const start = this.at + 1;
        let i = start;
        this.escaped = false;
        for (;;) {
            if (i >= end) {
                this.at = end;
                this.malformed();
            }
            const byte = byteAt(data, i);
            if (byte === quote) break;
            if (byte === backslash) {
                this.escaped = true;
                i = this.#escape(i + 1);
            } else if (byte < 0x20) {
                this.at = i;
                this.malformed();
            } else {
                i++;
            }
        }
        this.kind = isString;
        this.contentStart = start;
        this.contentEnd = i;
        this.at = i + 1;
    }

    /** The text of the string last read, or `undefined` where it is not valid: bytes that are not UTF-8, or half of a
     * surrogate pair written as an escape. */
    text(): string | undefined {
        const written = this.#decoding.strict(this.data.subarray(this.contentStart, this.contentEnd));
        if (written === undefined || !this.escaped) return written;
        const read: unknown = JSON.parse(`"${written}"`);
        return typeof read === 'string' && !/\p{Surrogate}/u.test(read) ? read : undefined;
    }

    /** The value last read as the file writes it, a string in its quotes. */
    written(): string {
        const around = this.kind === isString ? 1 : 0;
        return this.#decoding.lenient(this.data.subarray(this.contentStart - around, this.contentEnd + around));
    }

    /** Past the escape whose letter is at `at`. */
    #escape(at: number): number {
        const letter = at < this.end ? byteAt(this.data, at) : -1;
        // \" \\ \/ \b \f \n \r \t
        if (letter === quote || letter === backslash || letter === 0x2f || letter === 0x62 || letter === 0x66 || letter === 0x6e || letter === 0x72 || letter === 0x74) return at + 1;
        if (letter === 0x75) {
            let i = at + 1;
            while (i < at + 5 && i < this.end && isHexDigit(byteAt(this.data, i))) i++;
            if (i === at + 5) return i;
        }
        this.at = at;
        return this.malformed();
    }

    #digits(): void {
        const { data, end } = this;
        const start = this.at;
        let i = start;
        while (i < end && byteAt(data, i) >= 0x30 && byteAt(data, i) <= 0x39) i++;
        this.at = i;
        if (i === start) this.malformed();
    }

    /** The byte at hand, or -1 at the end. */
    #here(): number {
        return this.at < this.end ? byteAt(this.data, this.at) : -1;
    }

    #number(): void {
        if (this.#here() === 0x2d) this.at++;
        if (this.#here() === 0x30) this.at++;
        else this.#digits();
        if (this.#here() === 0x2e) {
            this.at++;
            this.#digits();
        }
        if (this.#here() === 0x65 || this.#here() === 0x45) {
            this.at++;
            if (this.#here() === 0x2b || this.#here() === 0x2d) this.at++;
            this.#digits();
        }
        // A digit or a letter against a number belongs to nothing.
        const after = this.#here();
        if (after !== -1 && after !== comma && after !== closeBrace && after !== closeBracket && after > 0x20) this.malformed();
    }

    #word(first: number): number {
        for (const [kind, bytes] of words) {
            if (bytes[0] !== first) continue;
            for (let i = 0; i < bytes.length; i++) {
                if (this.#here() !== bytes[i]) this.malformed();
                this.at++;
            }
            return kind;
        }
        return this.malformed();
    }

    /** Passes over the object or the array the scanner stands at, inside `depth` others. */
    #nested(open: number, depth: number): void {
        if (depth >= maxDepth) this.malformed();
        const close = open === openBrace ? closeBrace : closeBracket;
        this.at++;
        if (this.next() === close) {
            this.at++;
            return;
        }
        for (;;) {
            if (open === openBrace) {
                if (this.next() !== quote) this.malformed();
                this.string();
                this.take(colon);
            }
            this.value(depth + 1);
            const after = this.next();
            if (after !== comma && after !== close) this.malformed();
            this.at++;
            if (after === close) return;
        }
    }
}

function isHexDigit(byte: number): boolean {
    return (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x46) || (byte >= 0x61 && byte <= 0x66);
}

/** The line of the file `at` is on, from one, a line ending at LF. */
export function lineOf(data: Uint8Array, at: number): number {
    let line = 1;
    for (let i = data.indexOf(lf); i >= 0 && i < at; i = data.indexOf(lf, i + 1)) line++;
    return line;
}
