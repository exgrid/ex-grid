// What an AI's answer was to (ADR-0893, section 4): a digest of the question and of the values the row was read by, so that an answer
// to another question, or over a row that has changed, is known. 64-bit FNV-1a over the UTF-8 of a JSON text both sides write
// alike; C#'s RowDigest. It tells changes apart, and keeps nothing secret.

import { decimalCanonical, jsonDoubleText, jsonStringText, type EnteredColumn, type Snapshot, type SnapshotKind } from '@ex-grid/data';
import { valueJson } from './board-output';
import { valueAt, type BoardValue } from './link-condition';

/** The digest of `column`'s question over a row of `snapshot`, by the row's position. */
export function rowDigests({ ask, kind, choices, reads }: EnteredColumn, snapshot: Snapshot): (row: number) => string {
    const encoder = new TextEncoder();
    if (ask === undefined) throw new Error('Internal: a column an AI does not answer has no question.');
    const question = fnv(encoder.encode(`[${jsonStringText(ask)},${jsonStringText(kind)},${choices === undefined ? 'null' : texts(choices)},${texts(reads)},`), 0xcbf29ce4, 0x84222325);
    const columns = reads.map(name => snapshot.column(name));
    return row => {
        const [high, low] = fnv(encoder.encode(`[${columns.map(column => written(valueAt(column, row), column.kind)).join(',')}]]`), ...question);
        return high.toString(16).padStart(8, '0') + low.toString(16).padStart(8, '0');
    };
}

function texts(values: readonly string[]): string {
    return `[${values.map(jsonStringText).join(',')}]`;
}

// A value as its digest reads it: a decimal without the zeros it does not need, which say how it was stored.
function written(value: BoardValue, kind: SnapshotKind): string {
    return valueJson(typeof value === 'object' && value !== null ? decimalCanonical(value) : value, kind, jsonStringText, jsonDoubleText);
}

// The hash in two halves of 32 bits, each product below 2^53: the prime is 2^40 + 435.
function fnv(bytes: Uint8Array, high: number, low: number): readonly [high: number, low: number] {
    let [h, l] = [high, low];
    for (const byte of bytes) {
        l = (l ^ byte) >>> 0;
        const product = l * 435;
        h = (h * 435 + Math.floor(product / 0x1_0000_0000) + ((l << 8) >>> 0)) >>> 0;
        l = product >>> 0;
    }
    return [h, l];
}
