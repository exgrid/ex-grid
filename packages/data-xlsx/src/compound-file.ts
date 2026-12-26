// The OLE compound file (MS-CFB) an Excel 97–2003 workbook is, and that a password-protected `.xlsx` is put in, read
// where its bytes lie: the header, the FAT sectors a chain passes through, the directory, and, asked for, the two streams a
// protected workbook has. A compound file is untrusted input: no stream is taken as longer than the file, so a chain that
// runs in a circle ends, and one that leaves the file is a stream that cannot be read.

import { u16, u32, type ByteSource } from './zip-read';

/** A stream of the file, as its directory lists it. */
export interface CompoundStream {
    readonly start: number;
    readonly size: number;
}

const lastSector = 0xFFFFFFFA;
const endOfChain = 0xFFFFFFFE;
/** The most sectors a chain of the file's own books is followed for. */
const guard = 1 << 16;
/** A stream shorter than this lies in the mini stream, 64 bytes to a sector. */
const miniCutoff = 4096;
const miniSize = 64;
/** The most bytes read at once. */
const piece = 1 << 20;

/** The bytes at `offset`, all `length` of them, or `undefined` when the file ends first. */
async function readExactly(source: ByteSource, offset: number, length: number): Promise<Uint8Array | undefined> {
    if (offset + length > source.size) return undefined;
    const bytes = await source.read(offset, length);
    return bytes.length === length ? bytes : undefined;
}

export class CompoundFile {
    readonly #source: ByteSource;
    readonly #sectorSize: number;
    /** The FAT's own sectors: the first 109 the header lists, the rest along the DIFAT chain, read only when a chain
     * reaches that far. */
    readonly #fatSectors: number[] = [];
    readonly #fat = new Map<number, Uint8Array | null>();
    readonly #miniFat: CompoundStream;
    #difat: number;
    #difatRead = 0;
    #root: CompoundStream | undefined;
    #encryptionInfo: CompoundStream | undefined;
    #encryptedPackage: CompoundStream | undefined;

    private constructor(source: ByteSource, header: Uint8Array, sectorSize: number) {
        this.#source = source;
        this.#sectorSize = sectorSize;
        for (let i = 0; i < 109; i++) {
            const sector = u32(header, 76 + i * 4);
            if (sector < lastSector) this.#fatSectors.push(sector);
        }
        this.#difat = u32(header, 68);
        this.#miniFat = { start: u32(header, 60), size: u32(header, 64) * sectorSize };
    }

    /** The file in `source`, its directory read as far as it can be followed; `undefined` when its header cannot be read. */
    static async open(source: ByteSource): Promise<CompoundFile | undefined> {
        const header = await readExactly(source, 0, 512);
        if (header === undefined) return undefined;
        const shift = u16(header, 30);
        if (shift !== 9 && shift !== 12) return undefined;
        const file = new CompoundFile(source, header, 1 << shift);
        await file.#readDirectory(u32(header, 48), shift === 9);
        return file;
    }

    /** How the file is encrypted; `undefined` when its directory names no such stream. */
    get encryptionInfo(): CompoundStream | undefined {
        return this.#encryptionInfo;
    }

    /** The encrypted workbook; `undefined` when its directory names no such stream. */
    get encryptedPackage(): CompoundStream | undefined {
        return this.#encryptedPackage;
    }

    /** The stream's bytes, or `undefined` when they cannot all be followed to. */
    async read(stream: CompoundStream): Promise<Uint8Array | undefined> {
        if (stream.size > this.#source.size) return undefined;
        if (stream.size >= miniCutoff) return this.#chain(stream);
        if (this.#root === undefined) return undefined;
        const container = await this.#chain(this.#root);
        const table = await this.#chain(this.#miniFat);
        if (container === undefined || table === undefined) return undefined;
        const bytes = new Uint8Array(stream.size);
        let sector = stream.start;
        for (let at = 0; at < bytes.length; at += miniSize) {
            const length = Math.min(miniSize, bytes.length - at);
            const from = sector * miniSize;
            if (from + length > container.length) return undefined;
            bytes.set(container.subarray(from, from + length), at);
            if (at + miniSize >= bytes.length) break;
            if (sector * 4 + 4 > table.length) return undefined;
            sector = u32(table, sector * 4);
        }
        return bytes;
    }

    #at(sector: number): number {
        return (sector + 1) * this.#sectorSize;
    }

    /** The bytes along a chain of the file's sectors, neighbours read together. */
    async #chain({ start, size }: CompoundStream): Promise<Uint8Array | undefined> {
        if (size > this.#source.size) return undefined;
        const bytes = new Uint8Array(size);
        let sector = start;
        let at = 0;
        while (at < size) {
            if (sector >= lastSector) return undefined;
            let count = 1;
            let next = await this.#next(sector);
            while (next === sector + count && at + count * this.#sectorSize < size && count * this.#sectorSize < piece) {
                count++;
                next = await this.#next(next);
            }
            const run = await readExactly(this.#source, this.#at(sector), Math.min(count * this.#sectorSize, size - at));
            if (run === undefined) return undefined;
            bytes.set(run, at);
            at += run.length;
            sector = next;
        }
        return bytes;
    }

    /** The sector after `sector`, as the FAT says; the end of the chain where the FAT cannot be read. */
    async #next(sector: number): Promise<number> {
        const perSector = this.#sectorSize / 4;
        const fat = Math.floor(sector / perSector);
        while (fat >= this.#fatSectors.length && this.#difat < lastSector && this.#difatRead < guard) {
            this.#difatRead++;
            const block = await readExactly(this.#source, this.#at(this.#difat), this.#sectorSize);
            if (block === undefined) return endOfChain;
            for (let i = 0; i < perSector - 1; i++) {
                const listed = u32(block, i * 4);
                if (listed < lastSector) this.#fatSectors.push(listed);
            }
            this.#difat = u32(block, this.#sectorSize - 4);
        }
        const fatSector = this.#fatSectors[fat];
        if (fatSector === undefined) return endOfChain;
        let entries = this.#fat.get(fat);
        if (entries === undefined) {
            const read = await readExactly(this.#source, this.#at(fatSector), this.#sectorSize);
            entries = read === undefined ? null : read;
            this.#fat.set(fat, entries);
        }
        return entries === null ? endOfChain : u32(entries, (sector % perSector) * 4);
    }

    /** The root entry, which holds the mini stream, and the two streams of a protected workbook. */
    async #readDirectory(first: number, version3: boolean): Promise<void> {
        const names = new TextDecoder('utf-16le');
        let sector = first;
        for (let step = 0; sector < lastSector && step < guard; step++) {
            const directory = await readExactly(this.#source, this.#at(sector), this.#sectorSize);
            if (directory === undefined) return;
            for (let e = 0; e < this.#sectorSize / 128; e++) {
                const entry = directory.subarray(e * 128, e * 128 + 128);
                // The high half of a size is meant only in a file of 4,096-byte sectors: an older writer leaves anything there.
                const stream = { start: u32(entry, 116), size: u32(entry, 120) + (version3 ? 0 : u32(entry, 124) * 0x100000000) };
                if (step === 0 && e === 0) this.#root = stream;
                const length = u16(entry, 64);
                if (length < 2 || length > 64) continue;
                const name = names.decode(entry.subarray(0, length - 2));
                if (name === 'EncryptionInfo') this.#encryptionInfo ??= stream;
                else if (name === 'EncryptedPackage') this.#encryptedPackage ??= stream;
            }
            if (this.#encryptionInfo !== undefined && this.#encryptedPackage !== undefined) return;
            sector = await this.#next(sector);
        }
    }
}
