// Thrift's compact protocol (github.com/apache/thrift, doc/specs/thrift-compact-protocol.md), as much as reading a
// Parquet file's metadata takes (ADR-1008): a struct is read whole, field by field, whatever fields it has, and what the
// caller needs is asked of it by number. Every length is checked against the bytes that are left.

import { byteAt } from '../typed-reads';

/** Bytes that are not what the format says. Internal: a reader refuses its file where it knows what was read. */
export class BrokenParquet extends Error {
    constructor(reason: string) {
        super(reason);
        this.name = 'BrokenParquet';
    }
}

type ThriftValue = boolean | number | Uint8Array | ThriftStruct | readonly ThriftValue[];

/** The deepest a value nests: Parquet's metadata nests about eight deep. */
const maxDepth = 64;

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** A struct's fields, by their numbers. A field of another type than the one asked for is refused. */
export class ThriftStruct {
    readonly #fields: ReadonlyMap<number, ThriftValue>;

    constructor(fields: ReadonlyMap<number, ThriftValue>) {
        this.#fields = fields;
    }

    /** The numbers of the fields it has; a union has one. */
    get ids(): readonly number[] {
        return [...this.#fields.keys()];
    }

    /** A whole number, or `undefined` when the field is left out. */
    integer(id: number): number | undefined {
        const value = this.#fields.get(id);
        if (value === undefined) return undefined;
        if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw wrongField(id);
        return value;
    }

    /** A whole number that must be there, from 0. */
    count(id: number): number {
        const value = this.integer(id);
        if (value === undefined || value < 0) throw wrongField(id);
        return value;
    }

    flag(id: number): boolean | undefined {
        const value = this.#fields.get(id);
        if (value !== undefined && typeof value !== 'boolean') throw wrongField(id);
        return value;
    }

    text(id: number): string {
        const value = this.#fields.get(id);
        if (!(value instanceof Uint8Array)) throw wrongField(id);
        try {
            return utf8.decode(value);
        } catch (error) {
            if (error instanceof TypeError) throw wrongField(id);
            throw error;
        }
    }

    struct(id: number): ThriftStruct | undefined {
        const value = this.#fields.get(id);
        if (value !== undefined && !(value instanceof ThriftStruct)) throw wrongField(id);
        return value;
    }

    /** A struct that must be there. */
    needed(id: number): ThriftStruct {
        const value = this.struct(id);
        if (value === undefined) throw wrongField(id);
        return value;
    }

    /** A list of structs that must be there. */
    structs(id: number): readonly ThriftStruct[] {
        const value = this.#fields.get(id);
        if (!isList(value)) throw wrongField(id);
        return value.map(each => {
            if (!(each instanceof ThriftStruct)) throw wrongField(id);
            return each;
        });
    }

    has(id: number): boolean {
        return this.#fields.has(id);
    }
}

function isList(value: ThriftValue | undefined): value is readonly ThriftValue[] {
    return Array.isArray(value);
}

function wrongField(id: number): BrokenParquet {
    return new BrokenParquet(`its field ${id} is missing or is not what the format says`);
}

/** Reads the struct at `start` of `bytes`, and says where it ends. */
export function readThrift(bytes: Uint8Array, start: number): { readonly value: ThriftStruct; readonly end: number } {
    const reader = new CompactReader(bytes, start);
    const value = reader.struct(0);
    return { value, end: reader.at };
}

class CompactReader {
    readonly #bytes: Uint8Array;
    at: number;

    constructor(bytes: Uint8Array, start: number) {
        this.#bytes = bytes;
        this.at = start;
    }

    struct(depth: number): ThriftStruct {
        if (depth > maxDepth) throw new BrokenParquet('it nests too deep');
        const fields = new Map<number, ThriftValue>();
        let id = 0;
        for (;;) {
            const head = this.#byte();
            if (head === 0) return new ThriftStruct(fields);
            const type = head & 15;
            id = head >>> 4 === 0 ? this.#zigzag() : id + (head >>> 4);
            // A field that is true or false says so in its type.
            fields.set(id, type === 1 || type === 2 ? type === 1 : this.#value(type, depth));
        }
    }

    #value(type: number, depth: number): ThriftValue {
        switch (type) {
            case 1:
            case 2: return this.#byte() === 1;
            case 3: return (this.#byte() << 24) >> 24;
            case 4:
            case 5:
            case 6: return this.#zigzag();
            case 7: return this.#take(8);
            case 8: return this.#take(this.#varint());
            case 9:
            case 10: {
                const head = this.#byte();
                const size = head >>> 4 === 15 ? this.#varint() : head >>> 4;
                this.#fits(size);
                const items: ThriftValue[] = [];
                for (let i = 0; i < size; i++) items.push(this.#value(head & 15, depth + 1));
                return items;
            }
            case 11: {
                const size = this.#varint();
                if (size === 0) return [];
                this.#fits(size);
                const types = this.#byte();
                const items: ThriftValue[] = [];
                for (let i = 0; i < size; i++) items.push(this.#value(types >>> 4, depth + 1), this.#value(types & 15, depth + 1));
                return items;
            }
            case 12: return this.struct(depth + 1);
            case 13: return this.#take(16);
            default: throw new BrokenParquet(`it holds a value of the type ${type}, which Thrift does not have`);
        }
    }

    #byte(): number {
        if (this.at >= this.#bytes.length) throw new BrokenParquet('it ends early');
        return byteAt(this.#bytes, this.at++);
    }

    /** Refuses a length no bytes are left for: each item takes one at least. */
    #fits(length: number): void {
        if (length > this.#bytes.length - this.at) throw new BrokenParquet('it ends early');
    }

    #take(length: number): Uint8Array {
        this.#fits(length);
        this.at += length;
        return this.#bytes.subarray(this.at - length, this.at);
    }

    /** An unsigned number. One past 2^53 is not held exactly, and is refused where it is asked for. */
    #varint(): number {
        let value = 0;
        for (let i = 0, place = 1; i < 10; i++, place *= 0x80) {
            const byte = this.#byte();
            value += (byte & 0x7f) * place;
            if (byte < 0x80) return value;
        }
        throw new BrokenParquet('it holds a number longer than Thrift writes');
    }

    #zigzag(): number {
        const value = this.#varint();
        return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
    }
}
