// The checksums LZ4's and ZSTD's frames carry of what they hold: XXH32 and the low half of XXH64
// (github.com/Cyan4973/xxHash, doc/xxhash_spec.md), both with the seed 0. A frame that carries one is held to it
// (ADR-1000). XXH64 is computed on halves of 32 bits, which JavaScript multiplies without a BigInt a step.

import { elementAt } from '../must';
import { uint32At } from '../typed-reads';

const p1 = 0x9e3779b1;
const p2 = 0x85ebca77;
const p3 = 0xc2b2ae3d;
const p4 = 0x27d4eb2f;
const p5 = 0x165667b1;

function rotl(value: number, bits: number): number {
    return (value << bits) | (value >>> (32 - bits));
}

/** XXH32 of `bytes`, as an unsigned number. */
export function xxh32(bytes: Uint8Array): number {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const length = bytes.byteLength;
    let at = 0;
    let hash: number;
    if (length >= 16) {
        let a = (p1 + p2) | 0;
        let b = p2 | 0;
        let c = 0;
        let d = -p1 | 0;
        for (; at + 16 <= length; at += 16) {
            a = Math.imul(rotl((a + Math.imul(view.getUint32(at, true), p2)) | 0, 13), p1);
            b = Math.imul(rotl((b + Math.imul(view.getUint32(at + 4, true), p2)) | 0, 13), p1);
            c = Math.imul(rotl((c + Math.imul(view.getUint32(at + 8, true), p2)) | 0, 13), p1);
            d = Math.imul(rotl((d + Math.imul(view.getUint32(at + 12, true), p2)) | 0, 13), p1);
        }
        hash = (rotl(a, 1) + rotl(b, 7) + rotl(c, 12) + rotl(d, 18)) | 0;
    } else {
        hash = p5;
    }
    hash = (hash + length) | 0;
    for (; at + 4 <= length; at += 4) hash = Math.imul(rotl((hash + Math.imul(view.getUint32(at, true), p3)) | 0, 17), p4);
    for (; at < length; at++) hash = Math.imul(rotl((hash + Math.imul(view.getUint8(at), p5)) | 0, 11), p1);
    hash = Math.imul(hash ^ (hash >>> 15), p2);
    hash = Math.imul(hash ^ (hash >>> 13), p3);
    return (hash ^ (hash >>> 16)) >>> 0;
}

/** A 64-bit register, held as its two halves so that a step writes no object of its own. */
class Register {
    readonly halves = new Uint32Array(2);

    constructor(high: number, low: number) {
        this.set(high, low);
    }

    get high(): number {
        return uint32At(this.halves, 1);
    }

    get low(): number {
        return uint32At(this.halves, 0);
    }

    set(high: number, low: number): void {
        this.halves[0] = low;
        this.halves[1] = high;
    }

    add(high: number, low: number): void {
        const sum = this.low + low;
        this.set(this.high + high + (sum > 0xffffffff ? 1 : 0), sum);
    }

    xor(high: number, low: number): void {
        this.set(this.high ^ high, this.low ^ low);
    }

    rotate(bits: number): void {
        const { high, low } = this;
        if (bits === 32) this.set(low, high);
        else if (bits < 32) this.set((high << bits) | (low >>> (32 - bits)), (low << bits) | (high >>> (32 - bits)));
        else this.set((low << (bits - 32)) | (high >>> (64 - bits)), (high << (bits - 32)) | (low >>> (64 - bits)));
    }

    /** `this ^= this >>> bits`. */
    foldRight(bits: number): void {
        const { high, low } = this;
        if (bits === 32) this.set(high, low ^ high);
        else if (bits < 32) this.set(high ^ (high >>> bits), low ^ ((low >>> bits) | (high << (32 - bits))));
        else this.set(high, low ^ (high >>> (bits - 32)));
    }

    multiply(high: number, low: number): void {
        const { high: aHigh, low: aLow } = this;
        const a0 = aLow & 0xffff;
        const a1 = aLow >>> 16;
        const b0 = low & 0xffff;
        const b1 = low >>> 16;
        const middle = a1 * b0 + ((a0 * b0) >>> 16);
        const other = a0 * b1 + (middle & 0xffff);
        const carried = a1 * b1 + (middle >>> 16) + (other >>> 16);
        this.set(carried + Math.imul(aLow, high) + Math.imul(aHigh, low), Math.imul(aLow, low));
    }

    /** One round: `this = rotl(this + input * PRIME64_2, 31) * PRIME64_1`. */
    round(scratch: Register, high: number, low: number): void {
        scratch.set(high, low);
        scratch.multiply(0xc2b2ae3d, 0x27d4eb4f);
        this.add(scratch.high, scratch.low);
        this.rotate(31);
        this.multiply(0x9e3779b1, 0x85ebca87);
    }
}

/** The low 32 bits of XXH64 of `bytes`, as an unsigned number: what a ZSTD frame ends with. */
export function xxh64Low(bytes: Uint8Array): number {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const length = bytes.byteLength;
    const scratch = new Register(0, 0);
    const hash = new Register(0x27d4eb2f, 0x165667c5);
    let at = 0;
    if (length >= 32) {
        const lanes = [
            new Register(0x60ea27ee, 0xadc0b5d6), new Register(0xc2b2ae3d, 0x27d4eb4f),
            new Register(0, 0), new Register(0x61c8864e, 0x7a143579),
        ];
        for (; at + 32 <= length; at += 32) {
            let from = at;
            for (const lane of lanes) {
                lane.round(scratch, view.getUint32(from + 4, true), view.getUint32(from, true));
                from += 8;
            }
        }
        hash.set(0, 0);
        const turned = new Register(0, 0);
        for (const [i, turn] of [1, 7, 12, 18].entries()) {
            const lane = elementAt(lanes, i);
            turned.set(lane.high, lane.low);
            turned.rotate(turn);
            hash.add(turned.high, turned.low);
        }
        for (const lane of lanes) {
            turned.set(0, 0);
            turned.round(scratch, lane.high, lane.low);
            hash.xor(turned.high, turned.low);
            hash.multiply(0x9e3779b1, 0x85ebca87);
            hash.add(0x85ebca77, 0xc2b2ae63);
        }
    }
    hash.add(0, length);
    for (; at + 8 <= length; at += 8) {
        const lane = new Register(0, 0);
        lane.round(scratch, view.getUint32(at + 4, true), view.getUint32(at, true));
        hash.xor(lane.high, lane.low);
        hash.rotate(27);
        hash.multiply(0x9e3779b1, 0x85ebca87);
        hash.add(0x85ebca77, 0xc2b2ae63);
    }
    if (at + 4 <= length) {
        scratch.set(0, view.getUint32(at, true));
        scratch.multiply(0x9e3779b1, 0x85ebca87);
        hash.xor(scratch.high, scratch.low);
        hash.rotate(23);
        hash.multiply(0xc2b2ae3d, 0x27d4eb4f);
        hash.add(0x165667b1, 0x9e3779f9);
        at += 4;
    }
    for (; at < length; at++) {
        scratch.set(0, view.getUint8(at));
        scratch.multiply(0x27d4eb2f, 0x165667c5);
        hash.xor(scratch.high, scratch.low);
        hash.rotate(11);
        hash.multiply(0x9e3779b1, 0x85ebca87);
    }
    hash.foldRight(33);
    hash.multiply(0xc2b2ae3d, 0x27d4eb4f);
    hash.foldRight(29);
    hash.multiply(0x165667b1, 0x9e3779f9);
    hash.foldRight(32);
    return hash.low;
}
