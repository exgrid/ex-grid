// The hashes a password-protected workbook is derived and checked with (MS-OFFCRYPTO, ADR-1006): SHA-1, SHA-256, SHA-384
// and SHA-512 (FIPS 180-4), and HMAC over them (RFC 2104). Written here because the browser's own, `crypto.subtle`, is
// missing from a page not served over HTTPS and answers through a promise per call, and a password takes 100,000 calls.
// Held against the platform's by the tests. For reading a file only: nothing here protects a secret of the reader's.

/** A hash being computed, a piece at a time; `reset` makes it ready for the next message. */
export interface Hasher {
    reset(): void;
    update(bytes: Uint8Array): void;
    /** The digest of what came since `reset`, written over the first bytes of `into`. */
    digest(into: Uint8Array): void;
}

/** A hash as a workbook's encryption names one. */
export interface HashAlgorithm {
    /** The bytes of its digest. */
    readonly size: number;
    /** The bytes of the block it works on, which HMAC pads a key to. */
    readonly blockSize: number;
    create(): Hasher;
}

/** The buffering every one of them shares: whole blocks compressed as they fill, and the length in bits at the end. */
abstract class BlockHasher implements Hasher {
    readonly #block: Uint8Array;
    protected readonly view: DataView;
    readonly #lengthBytes: number;
    #held = 0;
    #length = 0;

    protected constructor(blockSize: number) {
        this.#block = new Uint8Array(blockSize);
        this.view = new DataView(this.#block.buffer);
        this.#lengthBytes = blockSize / 8;
    }

    protected abstract start(): void;
    /** Takes in the block at `view`. */
    protected abstract compress(): void;
    protected abstract write(into: DataView): void;

    reset(): void {
        this.#held = 0;
        this.#length = 0;
        this.start();
    }

    update(bytes: Uint8Array): void {
        const size = this.#block.length;
        this.#length += bytes.length;
        let at = 0;
        while (at < bytes.length) {
            const take = Math.min(size - this.#held, bytes.length - at);
            this.#block.set(take === bytes.length ? bytes : bytes.subarray(at, at + take), this.#held);
            this.#held += take;
            at += take;
            if (this.#held === size) {
                this.compress();
                this.#held = 0;
            }
        }
    }

    digest(into: Uint8Array): void {
        const size = this.#block.length;
        this.#block.fill(0, this.#held);
        this.#block[this.#held] = 0x80;
        if (this.#held + 1 + this.#lengthBytes > size) {
            this.compress();
            this.#block.fill(0);
        }
        // A length past 2^53 bits is past what an array holds.
        this.view.setUint32(size - 8, Math.floor(this.#length / 0x20000000));
        this.view.setUint32(size - 4, (this.#length << 3) >>> 0);
        this.compress();
        this.write(new DataView(into.buffer, into.byteOffset, into.byteLength));
    }
}

/** The words of a hash's state, read and written without a miss: a DataView's read past its end throws. */
function words(count: number): DataView {
    return new DataView(new ArrayBuffer(count * 4));
}

class Sha1 extends BlockHasher {
    readonly #w = words(80);
    #a = 0;
    #b = 0;
    #c = 0;
    #d = 0;
    #e = 0;

    constructor() {
        super(64);
        this.start();
    }

    protected start(): void {
        this.#a = 0x67452301;
        this.#b = 0xEFCDAB89 | 0;
        this.#c = 0x98BADCFE | 0;
        this.#d = 0x10325476;
        this.#e = 0xC3D2E1F0 | 0;
    }

    protected compress(): void {
        const w = this.#w;
        for (let i = 0; i < 64; i += 4) w.setInt32(i, this.view.getInt32(i));
        for (let i = 64; i < 320; i += 4) {
            const x = w.getInt32(i - 12) ^ w.getInt32(i - 32) ^ w.getInt32(i - 56) ^ w.getInt32(i - 64);
            w.setInt32(i, (x << 1) | (x >>> 31));
        }
        let a = this.#a;
        let b = this.#b;
        let c = this.#c;
        let d = this.#d;
        let e = this.#e;
        for (let i = 0; i < 80; i++) {
            let f: number;
            if (i < 20) f = ((b & c) | (~b & d)) + 0x5A827999;
            else if (i < 40) f = (b ^ c ^ d) + 0x6ED9EBA1;
            else if (i < 60) f = ((b & c) | (b & d) | (c & d)) + 0x8F1BBCDC;
            else f = (b ^ c ^ d) + 0xCA62C1D6;
            const t = (((a << 5) | (a >>> 27)) + f + e + w.getInt32(i * 4)) | 0;
            e = d;
            d = c;
            c = (b << 30) | (b >>> 2);
            b = a;
            a = t;
        }
        this.#a = (this.#a + a) | 0;
        this.#b = (this.#b + b) | 0;
        this.#c = (this.#c + c) | 0;
        this.#d = (this.#d + d) | 0;
        this.#e = (this.#e + e) | 0;
    }

    protected write(into: DataView): void {
        into.setInt32(0, this.#a);
        into.setInt32(4, this.#b);
        into.setInt32(8, this.#c);
        into.setInt32(12, this.#d);
        into.setInt32(16, this.#e);
    }
}

/** The first `count` primes. */
function primes(count: number): bigint[] {
    const found: bigint[] = [];
    for (let n = 2n; found.length < count; n++) {
        if (found.every(p => n % p !== 0n)) found.push(n);
    }
    return found;
}

/** The first 64 bits of the fraction of the `degree`th root of each number, as FIPS 180-4 defines its constants: the
 * whole root of the number times 2^(64·degree), found by halving, less its whole part. */
function rootFractions(numbers: readonly bigint[], degree: bigint): DataView {
    const view = new DataView(new ArrayBuffer(numbers.length * 8));
    for (const [i, n] of numbers.entries()) {
        const target = n << (64n * degree);
        let low = 0n;
        let high = 1n << 72n;
        while (high - low > 1n) {
            const middle = (low + high) >> 1n;
            if (middle ** degree <= target) low = middle;
            else high = middle;
        }
        view.setBigUint64(i * 8, low & 0xFFFFFFFFFFFFFFFFn);
    }
    return view;
}

let roundConstants: DataView | undefined;
let startWords: DataView | undefined;

/** SHA-512's 80 round constants, 64 bits each; the first 32 bits of the first 64 are SHA-256's. Made on first asking. */
function k(): DataView {
    return roundConstants ??= rootFractions(primes(80), 3n);
}

/** The square roots of the first 16 primes: the first eight start SHA-512 and, by their first 32 bits, SHA-256; the rest SHA-384. */
function h(): DataView {
    return startWords ??= rootFractions(primes(16), 2n);
}

class Sha256 extends BlockHasher {
    readonly #k = k();
    readonly #w = words(64);
    readonly #state = words(8);

    constructor() {
        super(64);
        this.start();
    }

    protected start(): void {
        for (let i = 0; i < 8; i++) this.#state.setInt32(i * 4, h().getInt32(i * 8));
    }

    protected compress(): void {
        const w = this.#w;
        const s = this.#state;
        for (let i = 0; i < 64; i += 4) w.setInt32(i, this.view.getInt32(i));
        for (let i = 64; i < 256; i += 4) {
            const x = w.getInt32(i - 60);
            const y = w.getInt32(i - 8);
            const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
            const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
            w.setInt32(i, w.getInt32(i - 64) + s0 + w.getInt32(i - 28) + s1);
        }
        let a = s.getInt32(0);
        let b = s.getInt32(4);
        let c = s.getInt32(8);
        let d = s.getInt32(12);
        let e = s.getInt32(16);
        let f = s.getInt32(20);
        let g = s.getInt32(24);
        let j = s.getInt32(28);
        for (let i = 0; i < 64; i++) {
            const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            const t1 = (j + s1 + ((e & f) ^ (~e & g)) + this.#k.getInt32(i * 8) + w.getInt32(i * 4)) | 0;
            const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
            j = g;
            g = f;
            f = e;
            e = (d + t1) | 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) | 0;
        }
        for (const [i, v] of [a, b, c, d, e, f, g, j].entries()) s.setInt32(i * 4, s.getInt32(i * 4) + v);
    }

    protected write(into: DataView): void {
        for (let i = 0; i < 32; i += 4) into.setInt32(i, this.#state.getInt32(i));
    }
}

/** SHA-512, and SHA-384, which starts elsewhere and is cut short. Its 64-bit words are kept as two of 32. */
class Sha512 extends BlockHasher {
    readonly #size: number;
    readonly #k = k();
    readonly #w = words(160);
    readonly #state = words(16);

    constructor(size: 48 | 64) {
        super(128);
        this.#size = size;
        this.start();
    }

    protected start(): void {
        const from = this.#size === 64 ? 0 : 64;
        for (let i = 0; i < 64; i += 4) this.#state.setInt32(i, h().getInt32(from + i));
    }

    protected compress(): void {
        const w = this.#w;
        const s = this.#state;
        for (let i = 0; i < 128; i += 4) w.setInt32(i, this.view.getInt32(i));
        for (let i = 128; i < 640; i += 8) {
            const xh = w.getInt32(i - 120);
            const xl = w.getInt32(i - 116);
            const yh = w.getInt32(i - 16);
            const yl = w.getInt32(i - 12);
            const s0h = ((xh >>> 1) | (xl << 31)) ^ ((xh >>> 8) | (xl << 24)) ^ (xh >>> 7);
            const s0l = ((xl >>> 1) | (xh << 31)) ^ ((xl >>> 8) | (xh << 24)) ^ ((xl >>> 7) | (xh << 25));
            const s1h = ((yh >>> 19) | (yl << 13)) ^ ((yl >>> 29) | (yh << 3)) ^ (yh >>> 6);
            const s1l = ((yl >>> 19) | (yh << 13)) ^ ((yh >>> 29) | (yl << 3)) ^ ((yl >>> 6) | (yh << 26));
            const low = (s0l >>> 0) + (s1l >>> 0) + w.getUint32(i - 124) + w.getUint32(i - 52);
            w.setInt32(i, s0h + s1h + w.getInt32(i - 128) + w.getInt32(i - 56) + Math.floor(low / 0x100000000));
            w.setInt32(i + 4, low);
        }
        let ah = s.getInt32(0);
        let al = s.getInt32(4);
        let bh = s.getInt32(8);
        let bl = s.getInt32(12);
        let ch = s.getInt32(16);
        let cl = s.getInt32(20);
        let dh = s.getInt32(24);
        let dl = s.getInt32(28);
        let eh = s.getInt32(32);
        let el = s.getInt32(36);
        let fh = s.getInt32(40);
        let fl = s.getInt32(44);
        let gh = s.getInt32(48);
        let gl = s.getInt32(52);
        let jh = s.getInt32(56);
        let jl = s.getInt32(60);
        for (let i = 0; i < 640; i += 8) {
            const s1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
            const s1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
            const t1low = (jl >>> 0) + (s1l >>> 0) + (((el & fl) ^ (~el & gl)) >>> 0) + this.#k.getUint32(i + 4) + w.getUint32(i + 4);
            const t1h = (jh + s1h + ((eh & fh) ^ (~eh & gh)) + this.#k.getInt32(i) + w.getInt32(i) + Math.floor(t1low / 0x100000000)) | 0;
            const t1l = t1low | 0;
            const s0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
            const s0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
            const t2low = (s0l >>> 0) + (((al & bl) ^ (al & cl) ^ (bl & cl)) >>> 0);
            const t2h = s0h + ((ah & bh) ^ (ah & ch) ^ (bh & ch)) + Math.floor(t2low / 0x100000000);
            jh = gh;
            jl = gl;
            gh = fh;
            gl = fl;
            fh = eh;
            fl = el;
            const elow = (dl >>> 0) + (t1l >>> 0);
            eh = (dh + t1h + Math.floor(elow / 0x100000000)) | 0;
            el = elow | 0;
            dh = ch;
            dl = cl;
            ch = bh;
            cl = bl;
            bh = ah;
            bl = al;
            const alow = (t1l >>> 0) + ((t2low | 0) >>> 0);
            ah = (t1h + t2h + Math.floor(alow / 0x100000000)) | 0;
            al = alow | 0;
        }
        this.#add(0, ah, al);
        this.#add(8, bh, bl);
        this.#add(16, ch, cl);
        this.#add(24, dh, dl);
        this.#add(32, eh, el);
        this.#add(40, fh, fl);
        this.#add(48, gh, gl);
        this.#add(56, jh, jl);
    }

    #add(at: number, high: number, low: number): void {
        const sum = this.#state.getUint32(at + 4) + (low >>> 0);
        this.#state.setInt32(at, this.#state.getInt32(at) + high + Math.floor(sum / 0x100000000));
        this.#state.setInt32(at + 4, sum);
    }

    protected write(into: DataView): void {
        for (let i = 0; i < this.#size; i += 4) into.setInt32(i, this.#state.getInt32(i));
    }
}

export const sha1: HashAlgorithm = { size: 20, blockSize: 64, create: () => new Sha1() };
export const sha256: HashAlgorithm = { size: 32, blockSize: 64, create: () => new Sha256() };
export const sha384: HashAlgorithm = { size: 48, blockSize: 128, create: () => new Sha512(48) };
export const sha512: HashAlgorithm = { size: 64, blockSize: 128, create: () => new Sha512(64) };

/** The digest of the pieces, one after another. */
export function digestOf(algorithm: HashAlgorithm, ...pieces: readonly Uint8Array[]): Uint8Array {
    const hasher = algorithm.create();
    for (const piece of pieces) hasher.update(piece);
    const digest = new Uint8Array(algorithm.size);
    hasher.digest(digest);
    return digest;
}

/** HMAC over a message given a piece at a time, with the same shape as the hash under it. */
export class Hmac {
    readonly #inner: Hasher;
    readonly #outer: Hasher;
    readonly #size: number;

    constructor(algorithm: HashAlgorithm, key: Uint8Array) {
        const pad = new Uint8Array(algorithm.blockSize);
        pad.set(key.length > algorithm.blockSize ? digestOf(algorithm, key) : key);
        this.#size = algorithm.size;
        this.#inner = algorithm.create();
        this.#inner.update(pad.map(b => b ^ 0x36));
        this.#outer = algorithm.create();
        this.#outer.update(pad.map(b => b ^ 0x5C));
    }

    update(bytes: Uint8Array): void {
        this.#inner.update(bytes);
    }

    digest(): Uint8Array {
        const digest = new Uint8Array(this.#size);
        this.#inner.digest(digest);
        this.#outer.update(digest);
        this.#outer.digest(digest);
        return digest;
    }
}
