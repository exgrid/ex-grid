// AES's inverse cipher (FIPS 197), which a password-protected workbook is decrypted with (MS-OFFCRYPTO, ADR-1006). Written
// here because `crypto.subtle` is missing from a page not served over HTTPS, offers no ECB, and refuses CBC without PKCS#7's
// padding, which these files do not write. Held against the platform's by the tests. It decrypts only.

const size = 16;

interface Tables {
    readonly sbox: DataView;
    readonly inverse: DataView;
    /** For each byte of the state, InvSubBytes and InvMixColumns of it in one word; the other three columns are this one turned. */
    readonly columns: DataView;
}

let made: Tables | undefined;

/** A byte times 2 in the cipher's field. */
const double = (x: number): number => ((x << 1) ^ ((x & 0x80) === 0 ? 0 : 0x11B)) & 0xFF;

/** The cipher's tables, made on first asking from the field's own arithmetic. */
function tables(): Tables {
    if (made !== undefined) return made;
    const sbox = new DataView(new ArrayBuffer(256));
    const inverse = new DataView(new ArrayBuffer(256));
    const columns = new DataView(new ArrayBuffer(1024));
    // Every byte but 0 as a power of 3 (`p`) beside its inverse (`q`), as FIPS 197 §5.1.1 builds the S-box.
    let p = 1;
    let q = 1;
    do {
        p = p ^ double(p);
        q ^= q << 1;
        q ^= q << 2;
        q ^= q << 4;
        q &= 0xFF;
        if ((q & 0x80) !== 0) q ^= 0x09;
        const turned = q ^ (q << 1) ^ (q << 2) ^ (q << 3) ^ (q << 4);
        sbox.setUint8(p, (turned ^ (turned >>> 8) ^ 0x63) & 0xFF);
    } while (p !== 1);
    sbox.setUint8(0, 0x63);
    for (let i = 0; i < 256; i++) inverse.setUint8(sbox.getUint8(i), i);
    for (let i = 0; i < 256; i++) {
        const x = inverse.getUint8(i);
        const x2 = double(x);
        const x4 = double(x2);
        const x8 = double(x4);
        columns.setInt32(i * 4, ((x8 ^ x4 ^ x2) << 24) | ((x8 ^ x) << 16) | ((x8 ^ x4 ^ x) << 8) | (x8 ^ x2 ^ x));
    }
    made = { sbox, inverse, columns };
    return made;
}

/** Blocks decrypted under one key, in place. */
export class AesDecryptor {
    readonly #tables = tables();
    readonly #rounds: number;
    /** The round keys of the equivalent inverse cipher (FIPS 197 §5.3.5), the last round's first. */
    readonly #keys: DataView;

    /** @param key - 16, 24 or 32 bytes. */
    constructor(key: Uint8Array) {
        if (key.length !== 16 && key.length !== 24 && key.length !== 32) throw new RangeError(`Internal: an AES key of ${String(key.length)} bytes.`);
        const { sbox } = this.#tables;
        const n = key.length / 4;
        const rounds = n + 6;
        this.#rounds = rounds;
        const w = new DataView(new ArrayBuffer((rounds + 1) * size));
        new Uint8Array(w.buffer).set(key);
        const substitute = (x: number): number =>
            (sbox.getUint8(x >>> 24) << 24) | (sbox.getUint8((x >>> 16) & 0xFF) << 16) | (sbox.getUint8((x >>> 8) & 0xFF) << 8) | sbox.getUint8(x & 0xFF);
        let rcon = 1;
        for (let i = n; i < (rounds + 1) * 4; i++) {
            let t = w.getInt32((i - 1) * 4);
            if (i % n === 0) {
                t = substitute((t << 8) | (t >>> 24)) ^ (rcon << 24);
                rcon = (rcon << 1) ^ ((rcon & 0x80) === 0 ? 0 : 0x11B);
            } else if (n > 6 && i % n === 4) {
                t = substitute(t);
            }
            w.setInt32(i * 4, w.getInt32((i - n) * 4) ^ t);
        }
        this.#keys = new DataView(new ArrayBuffer((rounds + 1) * size));
        for (let round = 0; round <= rounds; round++) {
            for (let c = 0; c < 4; c++) {
                const x = w.getInt32((rounds - round) * size + c * 4);
                // InvMixColumns of a round key is the column table of what the S-box makes of it.
                const mixed = round === 0 || round === rounds ? x : this.#mix(substitute(x));
                this.#keys.setInt32(round * size + c * 4, mixed);
            }
        }
    }

    #mix(x: number): number {
        const t = this.#tables.columns;
        const b = t.getInt32(((x >>> 16) & 0xFF) * 4);
        const c = t.getInt32(((x >>> 8) & 0xFF) * 4);
        const d = t.getInt32((x & 0xFF) * 4);
        return t.getInt32((x >>> 24) * 4) ^ ((b >>> 8) | (b << 24)) ^ ((c >>> 16) | (c << 16)) ^ ((d >>> 24) | (d << 8));
    }

    /** Decrypts each block of `bytes` by itself (ECB). */
    decryptEcb(bytes: Uint8Array): void {
        const view = viewOf(bytes);
        for (let at = 0; at < bytes.length; at += size) this.#block(view, at);
    }

    /** Decrypts `bytes`, each block chained to the one before it and the first to `iv` (CBC). */
    decryptCbc(bytes: Uint8Array, iv: Uint8Array): void {
        const view = viewOf(bytes);
        const first = new DataView(iv.buffer, iv.byteOffset, size);
        let p0 = first.getInt32(0);
        let p1 = first.getInt32(4);
        let p2 = first.getInt32(8);
        let p3 = first.getInt32(12);
        for (let at = 0; at < bytes.length; at += size) {
            const c0 = view.getInt32(at);
            const c1 = view.getInt32(at + 4);
            const c2 = view.getInt32(at + 8);
            const c3 = view.getInt32(at + 12);
            this.#block(view, at);
            view.setInt32(at, view.getInt32(at) ^ p0);
            view.setInt32(at + 4, view.getInt32(at + 4) ^ p1);
            view.setInt32(at + 8, view.getInt32(at + 8) ^ p2);
            view.setInt32(at + 12, view.getInt32(at + 12) ^ p3);
            p0 = c0;
            p1 = c1;
            p2 = c2;
            p3 = c3;
        }
    }

    #block(view: DataView, at: number): void {
        const { columns: t, inverse } = this.#tables;
        const keys = this.#keys;
        let a = view.getInt32(at) ^ keys.getInt32(0);
        let b = view.getInt32(at + 4) ^ keys.getInt32(4);
        let c = view.getInt32(at + 8) ^ keys.getInt32(8);
        let d = view.getInt32(at + 12) ^ keys.getInt32(12);
        const end = this.#rounds * size;
        // Each new column takes its four bytes from four of the old ones, as InvShiftRows moves them.
        const column = (w: number, x: number, y: number, z: number, key: number): number => {
            const second = t.getInt32(((x >>> 16) & 0xFF) * 4);
            const third = t.getInt32(((y >>> 8) & 0xFF) * 4);
            const fourth = t.getInt32((z & 0xFF) * 4);
            return t.getInt32((w >>> 24) * 4) ^ ((second >>> 8) | (second << 24)) ^ ((third >>> 16) | (third << 16))
                ^ ((fourth >>> 24) | (fourth << 8)) ^ keys.getInt32(key);
        };
        for (let key = size; key < end; key += size) {
            const na = column(a, d, c, b, key);
            const nb = column(b, a, d, c, key + 4);
            const nc = column(c, b, a, d, key + 8);
            const nd = column(d, c, b, a, key + 12);
            a = na;
            b = nb;
            c = nc;
            d = nd;
        }
        const last = (w: number, x: number, y: number, z: number, key: number): number =>
            ((inverse.getUint8(w >>> 24) << 24) | (inverse.getUint8((x >>> 16) & 0xFF) << 16)
                | (inverse.getUint8((y >>> 8) & 0xFF) << 8) | inverse.getUint8(z & 0xFF)) ^ keys.getInt32(key);
        view.setInt32(at, last(a, d, c, b, end));
        view.setInt32(at + 4, last(b, a, d, c, end + 4));
        view.setInt32(at + 8, last(c, b, a, d, end + 8));
        view.setInt32(at + 12, last(d, c, b, a, end + 12));
    }
}

/** `bytes` as words, which are whole blocks. */
function viewOf(bytes: Uint8Array): DataView {
    if (bytes.length % size !== 0) throw new RangeError(`Internal: ${String(bytes.length)} bytes are not whole AES blocks.`);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
}
