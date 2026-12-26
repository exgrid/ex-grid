// Runs the shared unpacking cases of tests/cases/compression/ (ADR-1000, ADR-1008): what the codecs' own libraries packed
// is unpacked to the bytes it was, or refused with its reason.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BrokenCompression } from '../src/compression/broken-compression';
import { unpackGzip } from '../src/compression/gzip';
import { unpackLz4Frame, unpackLz4Raw } from '../src/compression/lz4';
import { unpackSnappy } from '../src/compression/snappy';
import { unpackZstd } from '../src/compression/zstd';
import { isObject, key, list, text, type Json } from './case-json';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/compression');
type Unpack = (packed: Uint8Array, size: number) => Uint8Array | Promise<Uint8Array>;
const codecs = new Map<string, Unpack>([
    ['zstd', unpackZstd], ['lz4Frame', unpackLz4Frame], ['lz4Raw', unpackLz4Raw], ['snappy', unpackSnappy], ['gzip', unpackGzip],
]);
const cases = list(key(JSON.parse(fs.readFileSync(path.join(root, 'unpack.json'), 'utf8')) as Json, 'cases')).filter(isObject);

function unpackerOf(entry: Json): Unpack {
    const unpack = codecs.get(text(key(entry, 'codec')));
    if (unpack === undefined) throw new Error(`No codec is called ${text(key(entry, 'codec'))}.`);
    return unpack;
}

/** The case's bytes at an odd place in a larger buffer, as a file holds them. */
function packedOf(entry: Json): Uint8Array {
    const bytes = fs.readFileSync(path.join(root, text(key(entry, 'packed'))));
    const larger = new Uint8Array(bytes.byteLength + 6).fill(0xff);
    larger.set(bytes, 3);
    return larger.subarray(3, 3 + bytes.byteLength);
}

function sizeOf(entry: Json): number {
    const size = key(entry, 'size');
    if (typeof size !== 'number') throw new Error('A case says its size as a number.');
    return size;
}

describe('unpack', () => {
    for (const entry of cases) {
        it(text(key(entry, 'name')), async () => {
            expect.hasAssertions();
            const unpack = unpackerOf(entry);
            const packed = packedOf(entry);
            if (entry['refused'] !== undefined) {
                await expect(Promise.resolve().then(() => unpack(packed, sizeOf(entry)))).rejects.toThrow(new BrokenCompression(text(entry['refused'])));
                return;
            }
            const bytes = await unpack(packed, sizeOf(entry));
            expect(bytes.byteLength).toBe(sizeOf(entry));
            expect(createHash('sha256').update(bytes).digest('hex')).toBe(text(key(entry, 'sha256')));
        });
    }

    it('ADR-1000, ADR-1008: bytes changed on the way are refused with a reason or unpacked to the length said, and never read outside', async () => {
        // The same changes every run: a small generator with a seed, not the machine's own.
        let state = 1;
        const below = (limit: number): number => {
            state = (Math.imul(state, 1103515245) + 12345) >>> 0;
            return Math.floor((state / 4294967296) * limit);
        };
        const whole = cases.filter(entry => entry['refused'] === undefined && packedOf(entry).byteLength < 4000);
        expect(whole.length).toBeGreaterThan(7);
        let refused = 0;
        for (const entry of whole) {
            for (let i = 0; i < 400; i++) {
                const changed = packedOf(entry).slice(0, i % 3 === 0 ? below(packedOf(entry).byteLength) : undefined);
                for (let c = i % 3; c > 0 && changed.byteLength > 0; c--) changed[below(changed.byteLength)] = below(256);
                try {
                    expect((await unpackerOf(entry)(changed, sizeOf(entry))).byteLength).toBe(sizeOf(entry));
                // oxlint-disable-next-line ex-grid/no-catch -- a refusal is one of the two right answers, and is counted
                } catch (error) {
                    if (!(error instanceof BrokenCompression)) throw error;
                    refused++;
                }
            }
        }
        expect(refused).toBeGreaterThan(whole.length * 200);
    });
});
