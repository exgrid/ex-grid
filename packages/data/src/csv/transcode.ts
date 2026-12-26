// Text in UTF-16 or Windows-1252 rewritten as UTF-8 before it is cut into records (ADR-1001), as ExGrid.Data's
// Utf8Stream rewrites it: the tokenizer and the field readers then read UTF-8 and Shift-JIS alone. What the file's
// encoding does not hold is rewritten as bytes UTF-8 does not hold either, so it is refused where it is read, by row
// and column, as an invalid byte of a UTF-8 file is.

import { byteAt, uint16At } from '../typed-reads';
import type { CsvEncoding } from './schema';

/** What Windows-1252 writes from 0x80 to 0x9F. The five bytes that write nothing are 0xFFFF. */
const upper1252 = Uint16Array.of(
    0x20ac, 0xffff, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0xffff, 0x017d, 0xffff,
    0xffff, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0xffff, 0x017e, 0x0178,
);

/** A byte no UTF-8 text holds. */
const invalid = 0xff;

/** Whether a file in `encoding` is rewritten as UTF-8 before it is read. */
export function isTranscoded(encoding: CsvEncoding): boolean {
    return encoding !== 'utf-8' && encoding !== 'shift-jis';
}

/** Rewrites text of one encoding as UTF-8, a piece of any length at a time. */
export class Transcoder {
    readonly #windows: boolean;
    readonly #high: 0 | 1;
    /** The byte of a UTF-16 unit whose other byte the next piece begins with, or -1. */
    #odd = -1;
    /** The first half of a surrogate pair whose other half the next piece holds, or 0. */
    #lead = 0;

    constructor(encoding: CsvEncoding) {
        this.#windows = encoding === 'windows-1252';
        this.#high = encoding === 'utf-16be' ? 0 : 1;
    }

    /** `piece` as UTF-8; `last` when the text ends with it. */
    push(piece: Uint8Array, last: boolean): Uint8Array {
        // A byte of Windows-1252 takes at most three of UTF-8, and so does a unit of UTF-16; what was held back adds six.
        const out = new Uint8Array((this.#windows ? piece.length * 3 : Math.ceil(piece.length / 2) * 3) + 6);
        return out.subarray(0, this.#windows ? windows1252(piece, out) : this.#utf16(piece, out, last));
    }

    #utf16(piece: Uint8Array, out: Uint8Array, last: boolean): number {
        const high = this.#high;
        let lead = this.#lead;
        let n = 0;
        let i = 0;
        let odd = this.#odd;
        while (i < piece.length) {
            let unit: number;
            if (odd >= 0) {
                const next = byteAt(piece, i);
                unit = high === 0 ? (odd << 8) | next : (next << 8) | odd;
                odd = -1;
                i++;
            } else if (i + 1 < piece.length) {
                unit = (byteAt(piece, i + high) << 8) | byteAt(piece, i + 1 - high);
                i += 2;
            } else {
                odd = byteAt(piece, i);
                break;
            }
            if (lead !== 0) {
                if (unit >= 0xdc00 && unit <= 0xdfff) {
                    const point = 0x10000 + ((lead - 0xd800) << 10) + (unit - 0xdc00);
                    out[n++] = 0xf0 | (point >> 18);
                    out[n++] = 0x80 | ((point >> 12) & 0x3f);
                    out[n++] = 0x80 | ((point >> 6) & 0x3f);
                    out[n++] = 0x80 | (point & 0x3f);
                    lead = 0;
                    continue;
                }
                out[n++] = invalid;
                lead = 0;
            }
            if (unit < 0x80) out[n++] = unit;
            else if (unit >= 0xd800 && unit <= 0xdbff) lead = unit;
            else if (unit >= 0xdc00 && unit <= 0xdfff) out[n++] = invalid;
            else n = write(unit, out, n);
        }
        if (last) {
            if (lead !== 0) out[n++] = invalid;
            if (odd >= 0) out[n++] = invalid;
            lead = 0;
            odd = -1;
        }
        this.#lead = lead;
        this.#odd = odd;
        return n;
    }
}

function windows1252(piece: Uint8Array, out: Uint8Array): number {
    let n = 0;
    for (let i = 0; i < piece.length; i++) {
        const byte = byteAt(piece, i);
        if (byte < 0x80) {
            out[n++] = byte;
            continue;
        }
        const point = byte < 0xa0 ? uint16At(upper1252, byte - 0x80) : byte;
        if (point === 0xffff) out[n++] = invalid;
        else n = write(point, out, n);
    }
    return n;
}

/** Writes a character of the Basic Multilingual Plane past ASCII at `n`; answers where the next goes. */
function write(point: number, out: Uint8Array, n: number): number {
    if (point < 0x800) {
        out[n] = 0xc0 | (point >> 6);
        out[n + 1] = 0x80 | (point & 0x3f);
        return n + 2;
    }
    out[n] = 0xe0 | (point >> 12);
    out[n + 1] = 0x80 | ((point >> 6) & 0x3f);
    out[n + 2] = 0x80 | (point & 0x3f);
    return n + 3;
}
