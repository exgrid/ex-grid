// The text of a CSV as the tokenizer reads it, out of the file as it is (ADR-1001): unpacked when it is packed with
// gzip, past its byte-order mark, and rewritten as UTF-8 when it is in UTF-16 or Windows-1252. A file in UTF-8 or
// Shift-JIS that is not packed is read where its bytes lie.

import { isGzip, joined, maxUnpackedOf, unpackedPieces } from '../gzip';
import type { Pacer } from '../pacer';
import type { CsvEncoding } from './schema';
import { preamble, sourceOf } from './tokenizer';
import { Transcoder, isTranscoded } from './transcode';

/** The bytes rewritten as UTF-8 at a time. */
const piece = 1 << 20;

/** A file's text: UTF-8, or Shift-JIS as it is. */
export interface CsvBytes {
    readonly bytes: Uint8Array;
    /** Where the text begins, past a byte-order mark. */
    readonly start: number;
    /** The encoding the file is in, which its mark or its Schema says. */
    readonly encoding: CsvEncoding;
    /** The file's own length, packed or not. */
    readonly fileLength: number;
}

/** The whole of `file`'s text. */
export async function textOf(file: Uint8Array | ArrayBuffer | Blob, declared: CsvEncoding, maxUnpackedBytes: number | undefined, pacer: Pacer): Promise<CsvBytes> {
    const max = maxUnpackedOf(maxUnpackedBytes);
    const source = sourceOf(file);
    const raw = source.kind === 'bytes' ? source.bytes : new Uint8Array(await source.blob.arrayBuffer());
    pacer.cancelled();
    const fileLength = raw.length;
    const progress = { rows: 0, totalRows: undefined, bytes: 0, totalBytes: fileLength };
    let bytes = raw;
    if (isGzip(raw)) {
        const pieces: Uint8Array[] = [];
        let length = 0;
        for await (const each of unpackedPieces(raw, max)) {
            pieces.push(each);
            length += each.length;
            await pacer.checkpoint(progress);
        }
        bytes = joined(pieces, length);
    }
    const { encoding, length: start } = preamble(bytes, declared);
    if (!isTranscoded(encoding)) return { bytes, start, encoding, fileLength };
    const transcoder = new Transcoder(encoding);
    const pieces: Uint8Array[] = [];
    let length = 0;
    for (let at = start; at < bytes.length; at += piece) {
        const each = transcoder.push(bytes.subarray(at, at + piece), at + piece >= bytes.length);
        pieces.push(each);
        length += each.length;
        await pacer.checkpoint(progress);
    }
    return { bytes: joined(pieces, length), start: 0, encoding, fileLength };
}

/** The most a sample takes, as the longest record read. */
const maxSampleBytes = 64 << 20;
/** The bytes read first, doubling until the sample holds what is asked for. */
const firstRoom = 1 << 16;

/** The beginning of `file`'s text, read until `enough` says so of each piece, or it takes the most a sample does;
 * `eof` when it is the whole of it. */
export async function sampleOf(file: Uint8Array | ArrayBuffer | Blob, declared: CsvEncoding, enough: (fresh: Uint8Array) => boolean,
    signal: AbortSignal | undefined): Promise<CsvBytes & { readonly eof: boolean }> {
    const source = sourceOf(file);
    const held = source.kind === 'bytes' ? source.bytes : source.blob;
    const fileLength = source.kind === 'bytes' ? source.bytes.length : source.blob.size;
    const first = await sliceOf(held, 0, firstRoom);
    signal?.throwIfAborted();
    const pieces: Uint8Array[] = [];
    let length = 0;
    let start = 0;
    let encoding = declared;
    let transcoder: Transcoder | undefined;
    let eof = true;
    // The first piece holds the whole mark, unless the file ends before one could.
    let marked = false;
    for await (const fresh of isGzip(first) ? unpackedPieces(held, maxUnpackedOf(undefined)) : slicesOf(held, first, fileLength)) {
        signal?.throwIfAborted();
        let text: Uint8Array = fresh;
        if (!marked) {
            marked = true;
            const mark = preamble(fresh, declared);
            encoding = mark.encoding;
            if (isTranscoded(encoding)) {
                transcoder = new Transcoder(encoding);
                text = fresh.subarray(mark.length);
            } else {
                start = mark.length;
            }
        }
        if (transcoder !== undefined) text = transcoder.push(text, false);
        pieces.push(text);
        length += text.length;
        if (enough(text) || length >= maxSampleBytes) {
            eof = false;
            break;
        }
    }
    signal?.throwIfAborted();
    if (eof && transcoder !== undefined) {
        const rest = transcoder.push(new Uint8Array(0), true);
        pieces.push(rest);
        length += rest.length;
    }
    return { bytes: joined(pieces, length), start, encoding, fileLength, eof };
}

async function sliceOf(file: Uint8Array | Blob, from: number, to: number): Promise<Uint8Array> {
    return file instanceof Blob ? new Uint8Array(await file.slice(from, to).arrayBuffer()) : file.subarray(from, to);
}

/** A file's bytes a slice at a time after its `first`, each as long as all before it, so a Blob is read no further
 * than about twice what the sample needs. */
async function* slicesOf(file: Uint8Array | Blob, first: Uint8Array, length: number): AsyncGenerator<Uint8Array, void, undefined> {
    if (first.length > 0) yield first;
    let at = first.length;
    while (at < length) {
        const to = Math.min(length, at * 2);
        yield await sliceOf(file, at, to);
        at = to;
    }
}
