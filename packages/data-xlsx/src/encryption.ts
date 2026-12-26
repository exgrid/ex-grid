// A workbook protected with a password (MS-OFFCRYPTO, ADR-1006): how its EncryptionInfo stream says it was encrypted, whether
// a password is the one, and the `.xlsx` inside, decrypted. Two of the format's schemes are read, the ones Excel writes: Agile
// (Excel 2010 and later) and Standard (Excel 2007). Every other is refused by name.
//
// The file says how much work a password takes. It is held to the format's own limit, and paced, so that a page keeps painting
// and a cancellation is seen.

import { AesDecryptor } from './aes';
import type { CompoundFile } from './compound-file';
import { digestOf, Hmac, sha1, sha256, sha384, sha512, type HashAlgorithm } from './hashes';
import type { Pacer, XlsxProgress } from './pacer';
import { grouped } from '../../shared/src/invariant';
import { XlsxError } from './xlsx-error';
import { XmlError, XmlReader } from './xml-reader';
import { u16, u32 } from './zip-read';

/** More than any program writes there: a hundred certificates beside the password would fit. */
const maxInfoLength = 1 << 20;
/** The most times a file may ask for a password to be hashed ([MS-OFFCRYPTO] 2.3.4.10, ST_SpinCount). */
const maxSpinCount = 10_000_000;
/** The times Standard encryption hashes it, always. */
const standardSpinCount = 50_000;
const segmentLength = 4096;
const blockSize = 16;

const encryptionNamespace = 'http://schemas.microsoft.com/office/2006/encryption';
const passwordNamespace = 'http://schemas.microsoft.com/office/2006/keyEncryptor/password';
const certificateNamespace = 'http://schemas.microsoft.com/office/2006/keyEncryptor/certificate';

/** What each key of Agile encryption is derived for: the bytes hashed last ([MS-OFFCRYPTO] 2.3.4.11 to 2.3.4.14). */
const verifierInputKey = Uint8Array.of(0xFE, 0xA7, 0xD2, 0x76, 0x3B, 0x4B, 0x9E, 0x79);
const verifierValueKey = Uint8Array.of(0xD7, 0xAA, 0x0F, 0x6D, 0x30, 0x61, 0x34, 0x4E);
const packageKeyKey = Uint8Array.of(0x14, 0x6E, 0x0B, 0xE7, 0xAB, 0xAC, 0xD0, 0xD6);
const integrityKeyKey = Uint8Array.of(0x5F, 0xB2, 0xAD, 0x01, 0x0C, 0xB9, 0xE1, 0xF6);
const integrityValueKey = Uint8Array.of(0xA0, 0x67, 0x7F, 0x02, 0xB2, 0x2C, 0x84, 0x33);

/** The cipher and the hash of one part of an Agile file: the workbook's, or the password's. */
interface AgileCipher {
    readonly hash: HashAlgorithm;
    readonly keyLength: number;
    readonly salt: Uint8Array;
}

interface AgileInfo {
    readonly kind: 'agile';
    readonly data: AgileCipher;
    /** What the encrypted workbook's HMAC is and is made with; `undefined` where the file writes none. */
    readonly integrity: { readonly key: Uint8Array; readonly value: Uint8Array } | undefined;
    readonly password: AgileCipher & {
        readonly spinCount: number;
        readonly verifierInput: Uint8Array;
        readonly verifierValue: Uint8Array;
        readonly packageKey: Uint8Array;
    };
}

interface StandardInfo {
    readonly kind: 'standard';
    readonly keyLength: number;
    readonly salt: Uint8Array;
    readonly verifier: Uint8Array;
    readonly verifierHash: Uint8Array;
}

function damaged(what: string, options?: ErrorOptions): XlsxError {
    return new XlsxError('malformed', `The encrypted file is damaged: ${what}`, {}, options);
}

function unsupported(how: string): XlsxError {
    return new XlsxError('unsupportedEncryption',
        `The file is encrypted with ${how}, which is not read. Remove its encryption in the program it was saved from, and save it again.`);
}

/**
 * The `.xlsx` inside a compound file whose directory names an encrypted workbook, decrypted with `password`; or the refusal it
 * stands for: `encrypted` when no password is given for a file that a password opens, `wrongPassword`, `unsupportedEncryption`,
 * or `malformed`.
 */
export async function decryptWorkbook(file: CompoundFile, password: string | undefined, maxBytes: number, pacer: Pacer): Promise<Uint8Array> {
    if (file.encryptionInfo === undefined) throw unsupported('rights management (IRM)');
    if (file.encryptedPackage === undefined) throw damaged('it holds no encrypted workbook.');
    if (file.encryptionInfo.size > maxInfoLength) throw damaged('what says how it is encrypted is too long.');
    const info = await file.read(file.encryptionInfo);
    if (info === undefined) throw damaged('what says how it is encrypted cannot be read.');
    const read = await readInfo(info);
    if (password === undefined) {
        throw new XlsxError('encrypted', 'The file is protected with a password, and none was given.');
    }
    if (file.encryptedPackage.size > maxBytes) {
        throw new XlsxError('tooLarge', `The file is larger than the ${grouped(maxBytes)} uncompressed bytes a read is allowed (XlsxReadOptions.MaxUncompressedBytes).`);
    }
    const encrypted = await file.read(file.encryptedPackage);
    if (encrypted === undefined) throw damaged('the encrypted workbook is cut short.');
    const progress = (bytes: number): XlsxProgress => ({ sheet: -1, sheets: 0, cells: 0, bytes, totalBytes: encrypted.length });
    const work: Work = { password: utf16(password), pacer, progress };
    return read.kind === 'agile' ? decryptAgile(read, encrypted, work) : decryptStandard(read, encrypted, work);
}

interface Work {
    readonly password: Uint8Array;
    readonly pacer: Pacer;
    readonly progress: (bytes: number) => XlsxProgress;
}

// ---- what the file says of its encryption -------------------------------------------------------

async function readInfo(info: Uint8Array): Promise<AgileInfo | StandardInfo> {
    if (info.length < 8) throw damaged('what says how it is encrypted is cut short.');
    const major = u16(info, 0);
    const minor = u16(info, 2);
    if (major === 4 && minor === 4) return readAgile(info.subarray(8));
    if (minor === 2 && major >= 2 && major <= 4) return readStandard(info.subarray(4));
    if (minor === 3 && (major === 3 || major === 4)) throw unsupported('an extensible encryption');
    if (major === 1 && minor === 1) throw unsupported('RC4');
    throw unsupported(`an encryption of version ${String(major)}.${String(minor)}`);
}

/** Standard encryption's header and verifier, after the version ([MS-OFFCRYPTO] 2.3.4.5). */
function readStandard(info: Uint8Array): StandardInfo {
    const headerLength = info.length < 8 ? 0 : u32(info, 4);
    // The flags twice, the header's length, eight numbers of it, the salt's length, the salt, the verifier, its hash.
    if (headerLength < 32 || info.length < 8 + headerLength + 4 + 16 + 16 + 4 + 32) throw damaged('what says how it is encrypted is cut short.');
    const flags = u32(info, 8);
    const algorithm = u32(info, 16);
    const hash = u32(info, 20);
    const bits = u32(info, 24);
    if ((flags & 0x10) !== 0) throw unsupported('a provider of its own');
    if (algorithm === 0x6801 || (algorithm === 0 && (flags & 0x20) === 0)) throw unsupported('RC4');
    const keyBits = new Map([[0x660E, 128], [0x660F, 192], [0x6610, 256], [0, 128]]).get(algorithm);
    if (keyBits === undefined) throw unsupported(`the algorithm 0x${algorithm.toString(16).toUpperCase()}`);
    if (hash !== 0 && hash !== 0x8004) throw unsupported(`the hash 0x${hash.toString(16).toUpperCase()}`);
    if (bits !== 0 && bits !== keyBits) throw damaged(`its key has ${String(bits)} bits, and its algorithm takes ${String(keyBits)}.`);
    const at = 8 + headerLength;
    if (u32(info, at) !== 16) throw damaged('its salt is not 16 bytes.');
    return {
        kind: 'standard',
        keyLength: keyBits / 8,
        salt: info.subarray(at + 4, at + 20),
        verifier: info.subarray(at + 20, at + 36),
        verifierHash: info.subarray(at + 40, at + 72),
    };
}

type Attributes = ReadonlyMap<string, string>;

/** Agile encryption's own XML, after the version ([MS-OFFCRYPTO] 2.3.4.10). Three of its elements are read, wherever they
 * stand, and none is descended into, so no depth of nesting costs more than its length. */
async function readAgile(bytes: Uint8Array): Promise<AgileInfo> {
    let data: Attributes | undefined;
    let integrity: Attributes | undefined;
    let password: Attributes | undefined;
    let certificate = false;
    try {
        const xml = XmlReader.of(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        await xml.fill(Number.POSITIVE_INFINITY);
        while (xml.read()) {
            if (xml.nodeType() !== 'element') continue;
            const name = xml.localName();
            const namespace = xml.namespaceUri();
            if (namespace === encryptionNamespace && name === 'keyData') data ??= attributesOf(xml);
            else if (namespace === encryptionNamespace && name === 'dataIntegrity') integrity ??= attributesOf(xml);
            else if (namespace === passwordNamespace && name === 'encryptedKey') password ??= attributesOf(xml);
            else if (namespace === certificateNamespace && name === 'encryptedKey') certificate = true;
        }
    } catch (error) {
        if (error instanceof XmlError || error instanceof TypeError) throw damaged(`what says how it is encrypted is not well-formed XML: ${error.message}`, { cause: error });
        throw error;
    }
    if (data === undefined) throw damaged('it does not say how the workbook is encrypted.');
    if (password === undefined) {
        if (certificate) throw unsupported('a certificate and no password');
        throw damaged('it does not say how its password is checked.');
    }
    const spinCount = whole(password, 'spinCount');
    if (spinCount > maxSpinCount) throw damaged(`it asks for a password to be hashed ${grouped(spinCount)} times, and ${grouped(maxSpinCount)} is the format's limit.`);
    const dataCipher = cipherOf(data);
    const passwordCipher = cipherOf(password);
    const hashLength = blocksOf(passwordCipher.hash.size);
    return {
        kind: 'agile',
        data: dataCipher,
        integrity: integrity === undefined ? undefined : {
            key: base64(integrity, 'encryptedHmacKey', blocksOf(dataCipher.hash.size)),
            value: base64(integrity, 'encryptedHmacValue', blocksOf(dataCipher.hash.size)),
        },
        password: {
            ...passwordCipher,
            spinCount,
            verifierInput: base64(password, 'encryptedVerifierHashInput', blocksOf(passwordCipher.salt.length)),
            verifierValue: base64(password, 'encryptedVerifierHashValue', hashLength),
            packageKey: base64(password, 'encryptedKeyValue', blocksOf(dataCipher.keyLength)),
        },
    };
}

function attributesOf(xml: XmlReader): Attributes {
    return new Map(xml.attributes().filter(a => a.prefix === '').map(a => [a.localName, a.value]));
}

/** The whole blocks `length` bytes take. */
function blocksOf(length: number): number {
    return Math.ceil(length / blockSize) * blockSize;
}

function attribute(from: Attributes, name: string): string {
    const value = from.get(name);
    if (value === undefined) throw damaged(`it does not give its ${name}.`);
    return value;
}

function whole(from: Attributes, name: string): number {
    const text = attribute(from, name).trim();
    if (!/^[0-9]{1,9}$/.test(text)) throw damaged(`its ${name} is '${text}', which is not a number it can have.`);
    return Number(text);
}

/** Bytes written in base64, exactly `length` of them. */
function base64(from: Attributes, name: string, length: number): Uint8Array {
    const text = attribute(from, name).replaceAll(/[ \t\r\n]/g, '');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) throw damaged(`its ${name} is not base64.`);
    const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
    if (bytes.length !== length) throw damaged(`its ${name} is ${String(bytes.length)} bytes, and ${String(length)} are needed.`);
    return bytes;
}

function cipherOf(from: Attributes): AgileCipher {
    const cipher = attribute(from, 'cipherAlgorithm');
    if (cipher !== 'AES') throw unsupported(cipher);
    const chaining = attribute(from, 'cipherChaining');
    if (chaining !== 'ChainingModeCBC') throw unsupported(`AES chained as ${chaining}`);
    const name = attribute(from, 'hashAlgorithm');
    const hash = new Map([['SHA1', sha1], ['SHA256', sha256], ['SHA384', sha384], ['SHA512', sha512]]).get(name);
    if (hash === undefined) throw unsupported(`the hash ${name}`);
    const hashSize = whole(from, 'hashSize');
    if (hashSize !== hash.size) throw damaged(`its hashSize is ${String(hashSize)}, and ${name}'s is ${String(hash.size)}.`);
    const keyBits = whole(from, 'keyBits');
    if (keyBits !== 128 && keyBits !== 192 && keyBits !== 256) throw damaged(`its keyBits is ${String(keyBits)}, which AES does not take.`);
    if (whole(from, 'blockSize') !== blockSize) throw damaged('its blockSize is not AES\'s 16.');
    const saltSize = whole(from, 'saltSize');
    if (saltSize < 1 || saltSize > 65_536) throw damaged(`its saltSize is ${String(saltSize)}, which is not one it can have.`);
    return { hash, keyLength: keyBits / 8, salt: base64(from, 'saltValue', saltSize) };
}

// ---- the password -------------------------------------------------------------------------------

/** The password as it is hashed: UTF-16, each unit's low byte first. */
function utf16(password: string): Uint8Array {
    const bytes = new Uint8Array(password.length * 2);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < password.length; i++) view.setUint16(i * 2, password.charCodeAt(i), true);
    return bytes;
}

/** The salt and the password hashed, and that hashed again `spinCount` times, each time after its number. */
async function spin(hash: HashAlgorithm, salt: Uint8Array, spinCount: number, { password, pacer, progress }: Work): Promise<Uint8Array> {
    const buffer = new Uint8Array(4 + hash.size);
    const counter = new DataView(buffer.buffer);
    const digest = buffer.subarray(4);
    digest.set(digestOf(hash, salt, password));
    const hasher = hash.create();
    for (let i = 0; i < spinCount; i++) {
        counter.setUint32(0, i, true);
        hasher.reset();
        hasher.update(buffer);
        hasher.digest(digest);
        if (i % 1000 === 999) await pacer.checkpoint(() => progress(0));
    }
    return digest.slice();
}

/** `bytes` cut to `length`, or filled out to it with the format's 0x36. */
function fitted(bytes: Uint8Array, length: number): Uint8Array {
    if (bytes.length >= length) return bytes.slice(0, length);
    const filled = new Uint8Array(length).fill(0x36);
    filled.set(bytes);
    return filled;
}

function same(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && a.every((byte, i) => b[i] === byte);
}

function wrongPassword(): XlsxError {
    return new XlsxError('wrongPassword', 'The password is not the one the file is protected with. Capital and small letters are told apart.');
}

// ---- Agile ([MS-OFFCRYPTO] 2.3.4.10 to 2.3.4.15) -------------------------------------------------

async function decryptAgile(info: AgileInfo, encrypted: Uint8Array, work: Work): Promise<Uint8Array> {
    const { data, password } = info;
    const spun = await spin(password.hash, password.salt, password.spinCount, work);
    const open = (bytes: Uint8Array, purpose: Uint8Array): Uint8Array => {
        const opened = bytes.slice();
        new AesDecryptor(fitted(digestOf(password.hash, spun, purpose), password.keyLength)).decryptCbc(opened, fitted(password.salt, blockSize));
        return opened;
    };
    const input = open(password.verifierInput, verifierInputKey).subarray(0, password.salt.length);
    const value = open(password.verifierValue, verifierValueKey).subarray(0, password.hash.size);
    if (!same(digestOf(password.hash, input), value)) throw wrongPassword();
    const cipher = new AesDecryptor(open(password.packageKey, packageKeyKey).slice(0, data.keyLength));
    const vector = (purpose: Uint8Array): Uint8Array => fitted(digestOf(data.hash, data.salt, purpose), blockSize);

    if (info.integrity !== undefined) {
        // Checked over the workbook as it is encrypted, before any of it is decrypted: a file changed since it was saved is
        // refused, not read as something else.
        const key = info.integrity.key.slice();
        cipher.decryptCbc(key, vector(integrityKeyKey));
        const expected = info.integrity.value.slice();
        cipher.decryptCbc(expected, vector(integrityValueKey));
        const hmac = new Hmac(data.hash, key.subarray(0, data.hash.size));
        for (let at = 0; at < encrypted.length; at += 16 * segmentLength) {
            hmac.update(encrypted.subarray(at, at + 16 * segmentLength));
            await work.pacer.checkpoint(() => work.progress(0));
        }
        if (!same(hmac.digest(), expected.subarray(0, data.hash.size))) throw damaged('it was changed after it was encrypted.');
    }

    const { body, length } = bodyOf(encrypted);
    const number = new Uint8Array(4);
    for (let at = 0, segment = 0; at < body.length; at += segmentLength, segment++) {
        new DataView(number.buffer).setUint32(0, segment, true);
        cipher.decryptCbc(body.subarray(at, at + segmentLength), vector(number));
        if (segment % 16 === 15) await work.pacer.checkpoint(() => work.progress(at));
    }
    work.pacer.report(work.progress(encrypted.length));
    return body.subarray(0, length);
}

/** The encrypted workbook's whole blocks, after the eight bytes that say how long it is decrypted. */
function bodyOf(encrypted: Uint8Array): { readonly body: Uint8Array; readonly length: number } {
    if (encrypted.length < 8) throw damaged('the encrypted workbook is cut short.');
    const length = u32(encrypted, 0) + u32(encrypted, 4) * 0x100000000;
    const blocks = Math.floor((encrypted.length - 8) / blockSize) * blockSize;
    if (length > blocks) throw damaged('the encrypted workbook is cut short.');
    return { body: encrypted.subarray(8, 8 + blocks), length };
}

// ---- Standard ([MS-OFFCRYPTO] 2.3.4.5 to 2.3.4.9) -----------------------------------------------

async function decryptStandard(info: StandardInfo, encrypted: Uint8Array, work: Work): Promise<Uint8Array> {
    const spun = await spin(sha1, info.salt, standardSpinCount, work);
    const last = digestOf(sha1, spun, new Uint8Array(4));
    const half = (fill: number): Uint8Array => {
        const block = new Uint8Array(sha1.blockSize).fill(fill);
        for (const [i, byte] of last.entries()) block[i] = byte ^ fill;
        return digestOf(sha1, block);
    };
    const key = new Uint8Array(sha1.size * 2);
    key.set(half(0x36));
    key.set(half(0x5C), sha1.size);
    const cipher = new AesDecryptor(key.slice(0, info.keyLength));
    const verifier = info.verifier.slice();
    cipher.decryptEcb(verifier);
    const expected = info.verifierHash.slice();
    cipher.decryptEcb(expected);
    if (!same(digestOf(sha1, verifier), expected.subarray(0, sha1.size))) throw wrongPassword();

    const { body, length } = bodyOf(encrypted);
    for (let at = 0; at < body.length; at += 16 * segmentLength) {
        cipher.decryptEcb(body.subarray(at, at + 16 * segmentLength));
        await work.pacer.checkpoint(() => work.progress(at));
    }
    work.pacer.report(work.progress(encrypted.length));
    return body.subarray(0, length);
}
