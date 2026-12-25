// A Tally (ADR-0880): the distinct values at a cell and how many records carry each. Distinct Count reads how many
// there are, over a field's Items; Median reads the numbers in their order. Two tallies merge by adding their counts, so
// a total's is the tally of its records, as every other part of a Leaf Aggregate combines (ADR-0060).

import type { SnapshotDecimal } from '@ex-grid/data';
import { elementAt } from '../must';
import { decimalAdd, decimalCanonical, decimalCompare, decimalDivide, decimalToNumber } from './exact-decimal';

/** A number a Tally holds: exact, or a double. */
export type TallyNumber =
    | { readonly kind: 'exact'; readonly value: SnapshotDecimal }
    | { readonly kind: 'double'; readonly value: number };

/** What the values of a Tally are numbered by: a value is named by its number, and the number means one value for as
 * long as the numbering lives. */
export interface Numbering<T extends object> {
    /** The value a number names. */
    at(number: number): T;
    /** The value's identity, which two numberings agree on. */
    idAt(number: number): string;
}

/** A numbering that numbers values as it meets them. */
export class MetNumbering<T extends object> implements Numbering<T> {
    readonly #values: T[] = [];
    readonly #ids: string[] = [];
    readonly #numberOf = new Map<string, number>();

    /** The number of the value `id` identifies, given the next where it is new. */
    numberOf(id: string, value: T): number {
        const held = this.#numberOf.get(id);
        if (held !== undefined) return held;
        const number = this.#values.length;
        this.#numberOf.set(id, number);
        this.#values.push(value);
        this.#ids.push(id);
        return number;
    }

    at(number: number): T {
        return elementAt(this.#values, number);
    }

    idAt(number: number): string {
        return elementAt(this.#ids, number);
    }
}

/** A number's identity in a Tally: an exact one by its value, whatever scale it was written at. */
export function tallyNumberId(number: TallyNumber): string {
    if (number.kind === 'double') return `d${number.value === 0 ? 0 : number.value}`;
    const { mantissa, scale } = decimalCanonical(number.value);
    return `${mantissa}e${scale}`;
}

/**
 * One cell's Tally. It is shared between the cells that hold the same one, a leaf's between the answer and the cube,
 * and copied when one of them adds to it.
 */
export class Tally<T extends object> {
    #numbering: Numbering<T>;
    #counts: Map<number, number>;
    #shared = false;
    #median: TallyNumber | undefined;

    constructor(numbering: Numbering<T>, counts = new Map<number, number>()) {
        this.#numbering = numbering;
        this.#counts = counts;
    }

    /** How many distinct values there are. */
    get size(): number {
        return this.#counts.size;
    }

    /** How many records' values were counted. */
    get total(): number {
        let total = 0;
        for (const count of this.#counts.values()) total += count;
        return total;
    }

    /** Each value and how many records carry it, in the order they were met. */
    *entries(): Generator<readonly [T, number], void> {
        for (const [number, count] of this.#counts) yield [this.#numbering.at(number), count];
    }

    /** This tally, for another cell to hold too. */
    share(): this {
        this.#shared = true;
        return this;
    }

    /** The tally with one more record of the value `number` names in `numbering`. */
    with(numbering: Numbering<T>, number: number, count = 1): Tally<T> {
        const own = this.#own();
        const named = own.#numberIn(numbering, number);
        const held = own.#counts.get(named);
        own.#counts.set(named, held === undefined ? count : held + count);
        own.#median = undefined;
        return own;
    }

    /** The tally with every record of `other` added. */
    merged(other: Tally<T>): Tally<T> {
        const own = this.#own();
        if (own.#numbering !== other.#numbering) own.#renumber();
        for (const [number, count] of other.#counts) {
            const named = own.#numberIn(other.#numbering, number);
            const held = own.#counts.get(named);
            own.#counts.set(named, held === undefined ? count : held + count);
        }
        own.#median = undefined;
        return own;
    }

    /** The median of a tally of numbers, read once: `read` finds it. */
    medianBy(read: (tally: Tally<T>) => TallyNumber): TallyNumber {
        this.#median ??= read(this);
        return this.#median;
    }

    #own(): Tally<T> {
        return this.#shared ? new Tally(this.#numbering, new Map(this.#counts)) : this;
    }

    #numberIn(numbering: Numbering<T>, number: number): number {
        if (numbering === this.#numbering) return number;
        if (!(this.#numbering instanceof MetNumbering)) this.#renumber();
        const met = this.#numbering;
        if (!(met instanceof MetNumbering)) throw new Error('Internal: a tally renumbered numbers its values as it meets them.');
        return met.numberOf(numbering.idAt(number), numbering.at(number));
    }

    // Values of two numberings meet: this tally numbers its own from here on, and another's numbering is not added to.
    #renumber(): void {
        const met = new MetNumbering<T>();
        const counts = new Map<number, number>();
        for (const [number, count] of this.#counts) counts.set(met.numberOf(this.#numbering.idAt(number), this.#numbering.at(number)), count);
        this.#numbering = met;
        this.#counts = counts;
    }
}

function numberOf(number: TallyNumber): number {
    return number.kind === 'exact' ? decimalToNumber(number.value) : number.value;
}

/**
 * The median of the numbers a tally holds, Excel's MEDIAN: the middle one, or of an even count the average of the two
 * in the middle, as Average averages two numbers. Exact while every number is; a tally that holds a double is ordered
 * and answered in doubles.
 */
export function medianOf(tally: Tally<TallyNumber>): TallyNumber {
    return tally.medianBy(readMedian);
}

function readMedian(tally: Tally<TallyNumber>): TallyNumber {
    const entries = [...tally.entries()];
    const exact = entries.every(([number]) => number.kind === 'exact');
    entries.sort(([a], [b]) => (a.kind === 'exact' && b.kind === 'exact' && exact ? decimalCompare(a.value, b.value) : numberOf(a) - numberOf(b)));
    const total = tally.total;
    const lower = atRank(entries, Math.floor((total - 1) / 2));
    const upper = atRank(entries, Math.floor(total / 2));
    if (exact && lower.kind === 'exact' && upper.kind === 'exact') {
        const sum = decimalAdd(lower.value, upper.value);
        // The two outgrow a decimal together, as C#'s overflow: their average is a double's.
        if (sum !== undefined) return { kind: 'exact', value: decimalDivide(sum, 2) };
    }
    const low = numberOf(lower);
    const high = numberOf(upper);
    const middle = (low + high) / 2;
    return { kind: 'double', value: Number.isFinite(middle) ? middle : low / 2 + high / 2 };
}

function atRank(entries: readonly (readonly [TallyNumber, number])[], rank: number): TallyNumber {
    let passed = 0;
    for (const [number, count] of entries) {
        passed += count;
        if (rank < passed) return number;
    }
    throw new Error('Internal: a rank is below how many numbers a tally holds.');
}
