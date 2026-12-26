// A workbook protected with a password as Excel protects one (MS-OFFCRYPTO, ADR-1006), written for the shared cases with the
// platform's own cipher and hashes, so that the package's are held to something it did not write; and the OLE compound file
// (MS-CFB) it is put in. ExGrid.Data.Xlsx's runner protects one the same way.
import { createCipheriv, createHash, createHmac } from 'node:crypto';

const utf8 = new TextEncoder();

export interface Protection {
    readonly password: string;
    readonly scheme: 'agile' | 'standard';
    /** Agile's hash, as `createHash` names it; Standard's is SHA-1. */
    readonly hash: string;
    readonly keyBits: number;
    readonly spinCount: number;
    /** Whether an Agile file carries the workbook's HMAC. */
    readonly integrity: boolean;
    /** Text replaced in Agile's XML after it is written. */
    readonly edits: readonly (readonly [string, string])[];
    /** What says how the file is encrypted, in place of what would be written. */
    readonly info: Uint8Array | undefined;
    /** `package`: one bit of the encrypted workbook turned; `length`: it says it is longer than it is; `chain`: its last sector is
     * missing from the chain; `circle`: its chain comes back to its first sector. */
    readonly damage: string | undefined;
    readonly sectorSize: number;
}

/** The bytes a file needs that would be random: counted, so that a case is the same file every time. */
function counted(length: number, from: number): Uint8Array {
    return Uint8Array.from({ length }, (_, i) => (from + i * 7) & 0xFF);
}

function u32(...numbers: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(numbers.length * 4);
    const view = new DataView(bytes.buffer);
    numbers.forEach((n, i) => { view.setUint32(i * 4, n, true); });
    return bytes;
}

function filled(bytes: Uint8Array, length: number, fill: number): Uint8Array {
    const result = new Uint8Array(length).fill(fill);
    result.set(bytes.subarray(0, length));
    return result;
}

function whole(bytes: Uint8Array): Uint8Array {
    return filled(bytes, Math.ceil(bytes.length / 16) * 16, 0);
}

function encrypt(key: Uint8Array, iv: Uint8Array | null, bytes: Uint8Array): Uint8Array {
    const cipher = createCipheriv(`aes-${String(key.length * 8)}-${iv === null ? 'ecb' : 'cbc'}`, key, iv);
    cipher.setAutoPadding(false);
    return new Uint8Array(Buffer.concat([cipher.update(whole(bytes)), cipher.final()]));
}

export function protect(file: Uint8Array, how: Protection): Uint8Array {
    const { info, encrypted } = how.scheme === 'agile' ? agile(file, how) : standard(file, how);
    if (how.damage === 'package') encrypted[encrypted.length >> 1] = (encrypted[encrypted.length >> 1] ?? 0) ^ 1; // oxlint-disable-line ex-grid/no-stand-in-default -- a byte of the middle of the workbook, which is never empty
    if (how.damage === 'length') encrypted.set(u32(encrypted.length), 0);
    return compound([['EncryptionInfo', how.info ?? info], ['EncryptedPackage', encrypted]], how.sectorSize, how.damage);
}

function agile(file: Uint8Array, how: Protection): { info: Uint8Array; encrypted: Uint8Array } {
    const digest = (...pieces: readonly Uint8Array[]): Uint8Array => {
        const hash = createHash(how.hash);
        for (const piece of pieces) hash.update(piece);
        return new Uint8Array(hash.digest());
    };
    const keyLength = how.keyBits / 8;
    const [dataSalt, passwordSalt, packageKey, verifier] = [counted(16, 1), counted(16, 2), counted(keyLength, 3), counted(16, 4)] as const;
    let spun = digest(passwordSalt, new Uint8Array(Buffer.from(how.password, 'utf16le')));
    for (let i = 0; i < how.spinCount; i++) spun = digest(u32(i), spun);
    const under = (purpose: string, bytes: Uint8Array): string => Buffer.from(encrypt(
        filled(digest(spun, new Uint8Array(Buffer.from(purpose, 'hex'))), keyLength, 0x36), passwordSalt, bytes)).toString('base64');
    const vector = (purpose: Uint8Array): Uint8Array => filled(digest(dataSalt, purpose), 16, 0x36);

    const pieces: Uint8Array[] = [u32(file.length, 0)];
    for (let at = 0, segment = 0; at < file.length; at += 4096, segment++) {
        pieces.push(encrypt(packageKey, vector(u32(segment)), file.subarray(at, at + 4096)));
    }
    const encrypted = new Uint8Array(Buffer.concat(pieces));
    const hashSize = digest().length;
    const hmacKey = counted(hashSize, 5);
    const hmac = new Uint8Array(createHmac(how.hash, hmacKey).update(encrypted).digest());
    const sealed = (purpose: string, bytes: Uint8Array): string =>
        Buffer.from(encrypt(packageKey, vector(new Uint8Array(Buffer.from(purpose, 'hex'))), bytes)).toString('base64');
    const cipher = (salt: Uint8Array): string => `saltSize="16" blockSize="16" keyBits="${String(how.keyBits)}" hashSize="${String(hashSize)}" cipherAlgorithm="AES" `
        + `cipherChaining="ChainingModeCBC" hashAlgorithm="${how.hash.toUpperCase()}" saltValue="${Buffer.from(salt).toString('base64')}"`;
    let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
        + '<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">'
        + `<keyData ${cipher(dataSalt)}/>`
        + (how.integrity ? `<dataIntegrity encryptedHmacKey="${sealed('5fb2ad010cb9e1f6', hmacKey)}" encryptedHmacValue="${sealed('a0677f02b22c8433', hmac)}"/>` : '')
        + '<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">'
        + `<p:encryptedKey spinCount="${String(how.spinCount)}" ${cipher(passwordSalt)} encryptedVerifierHashInput="${under('fea7d2763b4b9e79', verifier)}" `
        + `encryptedVerifierHashValue="${under('d7aa0f6d3061344e', digest(verifier))}" encryptedKeyValue="${under('146e0be7abacd0d6', packageKey)}"/>`
        + '</keyEncryptor></keyEncryptors></encryption>';
    for (const [from, to] of how.edits) {
        if (!xml.includes(from)) throw new Error(`What says how the file is encrypted does not hold '${from}'.`);
        xml = xml.replace(from, () => to);
    }
    return { info: new Uint8Array(Buffer.concat([u32(0x00040004, 0x40), utf8.encode(xml)])), encrypted };
}

const sha1 = (...pieces: readonly Uint8Array[]): Uint8Array => new Uint8Array(createHash('sha1').update(Buffer.concat(pieces)).digest());

function standard(file: Uint8Array, how: Protection): { info: Uint8Array; encrypted: Uint8Array } {
    const [salt, verifier] = [counted(16, 1), counted(16, 2)] as const;
    let spun = sha1(salt, new Uint8Array(Buffer.from(how.password, 'utf16le')));
    for (let i = 0; i < 50_000; i++) spun = sha1(u32(i), spun);
    const last = sha1(spun, u32(0));
    const half = (fill: number): Uint8Array => sha1(filled(last, 64, 0).map(b => b ^ fill));
    const key = new Uint8Array(Buffer.concat([half(0x36), half(0x5C)])).slice(0, how.keyBits / 8);
    const algorithm = new Map([[128, 0x660E], [192, 0x660F], [256, 0x6610]]).get(how.keyBits);
    if (algorithm === undefined) throw new Error(`${String(how.keyBits)} is not a key's length.`);
    const header = Buffer.concat([u32(0x24, 0, algorithm, 0x8004, how.keyBits, 0x18, 0, 0),
        Buffer.from('Microsoft Enhanced RSA and AES Cryptographic Provider\0', 'utf16le')]);
    const info = Buffer.concat([u32(0x00020004, 0x24, header.length), header, u32(16), salt, encrypt(key, null, verifier), u32(20), encrypt(key, null, sha1(verifier))]);
    return { info: new Uint8Array(info), encrypted: new Uint8Array(Buffer.concat([u32(file.length, 0), encrypt(key, null, file)])) };
}

/**
 * An OLE compound file of the streams given, each shorter than 4,096 bytes in the mini stream. The sectors of a longer one lie
 * in the file the other way round, so that its chain is followed and not only read on.
 */
function compound(streams: readonly (readonly [string, Uint8Array])[], size: number, damage: string | undefined): Uint8Array {
    const fat: number[] = [];
    const sectors: Uint8Array[] = [];
    const end = 0xFFFFFFFE;
    const chain = (bytes: Uint8Array, reversed: boolean): number => {
        const count = Math.ceil(bytes.length / size);
        if (count === 0) return end;
        const first = sectors.length;
        const at = (i: number): number => first + (reversed ? count - 1 - i : i);
        for (let i = 0; i < count; i++) {
            sectors[at(i)] = filled(bytes.subarray(i * size, (i + 1) * size), size, 0);
            fat[at(i)] = i === count - 1 ? end : at(i + 1);
        }
        if (reversed && damage === 'chain') fat[at(count - 2)] = end;
        if (reversed && damage === 'circle') fat[at(count - 2)] = at(0);
        return at(0);
    };
    const mini: Uint8Array[] = [];
    const miniFat: number[] = [];
    const placed = streams.map(([name, bytes]) => {
        if (bytes.length >= 4096) return { name, start: chain(bytes, true), size: bytes.length };
        const count = Math.ceil(bytes.length / 64);
        const start = mini.length;
        for (let i = 0; i < count; i++) {
            mini.push(filled(bytes.subarray(i * 64, (i + 1) * 64), 64, 0));
            miniFat.push(i === count - 1 ? end : start + i + 1);
        }
        return { name, start: count === 0 ? end : start, size: bytes.length };
    });
    const container = new Uint8Array(Buffer.concat(mini));
    const root = { name: 'Root Entry', start: chain(container, false), size: container.length };
    const miniFatStart = chain(filled(u32(...miniFat), Math.ceil(miniFat.length * 4 / size) * size, 0xFF), false);
    const directory = Buffer.concat([root, ...placed].map(({ name, start, size: length }, i) => {
        const entry = new Uint8Array(128);
        const view = new DataView(entry.buffer);
        const written = Buffer.from(`${name}\0`, 'utf16le');
        entry.set(written);
        view.setUint16(64, written.length, true);
        entry[66] = i === 0 ? 5 : 2;
        for (const link of [68, 72, 76]) view.setUint32(link, 0xFFFFFFFF, true);
        view.setUint32(116, start, true);
        view.setUint32(120, length, true);
        return entry;
    }));
    const directoryStart = chain(new Uint8Array(directory), false);
    // The FAT lists its own sectors and the DIFAT's, whose count depends on how many sectors there are to list.
    const perSector = size / 4;
    let fatCount = 0;
    let difatCount = 0;
    for (;;) {
        const needed = Math.ceil((sectors.length + fatCount + difatCount) / perSector);
        const more = Math.max(0, Math.ceil((needed - 109) / (perSector - 1)));
        if (needed === fatCount && more === difatCount) break;
        fatCount = needed;
        difatCount = more;
    }
    const fatStart = sectors.length;
    const listed = [...fat, ...Array.from({ length: fatCount }, () => 0xFFFFFFFD), ...Array.from({ length: difatCount }, () => 0xFFFFFFFC)];
    const fatSectors = Array.from({ length: fatCount }, (_, i) => fatStart + i);
    const difat = Array.from({ length: difatCount }, (_, i) => {
        const block = filled(u32(...fatSectors.slice(109 + i * (perSector - 1), 109 + (i + 1) * (perSector - 1))), size, 0xFF);
        block.set(u32(i === difatCount - 1 ? end : fatStart + fatCount + i + 1), size - 4);
        return block;
    });
    const header = new Uint8Array(size);
    header.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
    const view = new DataView(header.buffer);
    view.setUint16(24, 0x3E, true);
    view.setUint16(26, size === 512 ? 3 : 4, true);
    view.setUint16(28, 0xFFFE, true);
    view.setUint16(30, Math.log2(size), true);
    view.setUint16(32, 6, true);
    header.set(u32(fatCount, directoryStart, 0, 4096, miniFatStart, Math.ceil(miniFat.length * 4 / size), difatCount === 0 ? end : fatStart + fatCount, difatCount), 44);
    header.set(filled(u32(...fatSectors.slice(0, 109)), 436, 0xFF), 76);
    return new Uint8Array(Buffer.concat([header, ...sectors, filled(u32(...listed), fatCount * size, 0xFF), ...difat]));
}
