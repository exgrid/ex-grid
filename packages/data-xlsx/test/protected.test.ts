// What the shared cases of a password-protected workbook cannot hold (ADR-1006; the cases are tests/cases/xlsx/protected.json):
// the ciphers and the hashes held to the platform's, and the cancellation and the progress of the password's hashing.
import { createCipheriv, createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AesDecryptor } from '../src/aes';
import { digestOf, Hmac, sha1, sha256, sha384, sha512 } from '../src/hashes';
import { openXlsx, type XlsxProgress } from '../src/index';
import { fileOf } from './files';

/** Bytes that look random and are the same every time. */
function bytesFrom(seed: number, length: number): Uint8Array {
    let x = seed + 1;
    return Uint8Array.from({ length }, () => {
        x = Math.imul(x ^ (x >>> 15), 0x2C1B3C6D) + 0x6D2B79F5 | 0;
        return x >>> 24;
    });
}

describe('ADR-1006: what a page has no crypto.subtle for answers as the platform does', () => {
    it.each([['sha1', sha1], ['sha256', sha256], ['sha384', sha384], ['sha512', sha512]] as const)('%s', (name, algorithm) => {
        // Every length across two blocks and their padding, given in two pieces.
        for (let length = 0; length <= 260; length++) {
            const bytes = bytesFrom(length, length);
            const cut = length >> 1;
            expect(Buffer.from(digestOf(algorithm, bytes.subarray(0, cut), bytes.subarray(cut))).toString('hex')).toBe(createHash(name).update(bytes).digest('hex'));
        }
        for (const keyLength of [1, algorithm.blockSize, algorithm.blockSize + 1]) {
            const key = bytesFrom(keyLength, keyLength);
            const message = bytesFrom(9, 5000);
            const hmac = new Hmac(algorithm, key);
            hmac.update(message.subarray(0, 4096));
            hmac.update(message.subarray(4096));
            expect(Buffer.from(hmac.digest()).toString('hex')).toBe(createHmac(name, key).update(message).digest('hex'));
        }
    });

    it.each([128, 192, 256])('AES-%i, chained and not', bits => {
        for (let round = 0; round < 50; round++) {
            const key = bytesFrom(round, bits / 8);
            const iv = bytesFrom(round + 1000, 16);
            const plain = bytesFrom(round + 2000, 16 * (1 + round));
            for (const mode of ['cbc', 'ecb'] as const) {
                const cipher = createCipheriv(`aes-${String(bits)}-${mode}`, key, mode === 'cbc' ? iv : null);
                cipher.setAutoPadding(false);
                const data = new Uint8Array(Buffer.concat([cipher.update(plain), cipher.final()]));
                const decryptor = new AesDecryptor(key);
                if (mode === 'cbc') decryptor.decryptCbc(data, iv);
                else decryptor.decryptEcb(data);
                expect(Buffer.from(data).toString('hex')).toBe(Buffer.from(plain).toString('hex'));
            }
        }
    });
});

describe('ADR-1006: hashing a password', () => {
    it('is paced, reports no byte decrypted until the password is checked, and stops when it is cancelled', async () => {
        const file = await fileOf({ protected: { book: { sheetData: '<row r="1"><c r="A1"><v>1</v></c></row>' } }, password: 'Tiger 7', spinCount: 20_000 });
        const cancel = new AbortController();
        const reports: XlsxProgress[] = [];
        let yields = 0;
        const opening = openXlsx(file, {
            password: 'Tiger 7', sliceBudgetMs: 0, signal: cancel.signal, onProgress: progress => { reports.push(progress); },
            yield: () => {
                if (++yields === 5) cancel.abort(new Error('Enough.'));
                return Promise.resolve();
            },
        });
        await expect(opening).rejects.toThrow('Enough.');
        expect(reports).toHaveLength(5);
        expect(reports.every(({ sheet, sheets, cells, bytes, totalBytes }) => sheet === -1 && sheets === 0 && cells === 0 && bytes === 0 && totalBytes > 0)).toBe(true);
    });
});
