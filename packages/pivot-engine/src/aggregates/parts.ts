// The parts a Leaf Aggregate is made of, held column by column (ADR-0060/0066/0130). What each Aggregation counts and
// includes, how one number is folded into each part, how two parts merge, how a part is finished and how an
// Aggregation is read from the parts are @ex-grid/data's one definition, which ExGrid's Selection Summary answers
// through too (DA-18): this module only keeps the parts of many cells side by side, as C#'s PartColumns keeps them
// over ExGrid.Data's AggregateArithmetic, and words an error as ExPivot shows it.

import {
    addDoubleToExtremes, addDoubleToSum, addExactToExtremes, addExactToSum, addToVariance, aggregateParts, aggregatePartsOf, finishExtremes,
    finishSum, mergeExtremes, mergeSum, mergeVariance, noCounts, noExtremes, noSum, noVariance, readAggregate,
    type AggregateCounts, type AggregateExtremes, type AggregateResult, type AggregateSum, type AggregateVariance, type SnapshotDecimal,
} from '@ex-grid/data';
import { pivotErrorText, type PivotItemKey } from '../items/item-key';
import type { PivotAggregation } from '../layout/pivot-enums';
import { elementAt } from '../must';
import { decimalCanonical, decimalOfWhole, decimalToNumber } from './exact-decimal';
import { medianOf, type Tally, type TallyNumber } from './tally';

export { addCompensated as neumaier, noExtremes, noSum, sumToInexact } from '@ex-grid/data';

/** The text of a division by zero. */
export const divideByZeroText = '#DIV/0!';

/** The parts a question asks of one field in Values, as bits: the counts always travel, and are 0. */
export const partSum = aggregateParts.sum;
/** Max and Min read the extremes. */
export const partExtremes = aggregateParts.extremes;
/** Product reads the product. */
export const partProduct = aggregateParts.product;
/** StdDev, StdDevp, Var and Varp read the running variance. */
export const partVariance = aggregateParts.variance;
/** Every part every Aggregation shared with ExGrid's Selection Summary reads. */
export const allParts = aggregateParts.all;
/** Distinct Count reads the Tally of Items (ADR-0880). */
export const partItemTally = 16;
/** Median reads the Tally of numbers (ADR-0880). */
export const partNumberTally = 32;

/** The parts an Aggregation reads. */
export function partsOf(aggregation: PivotAggregation): number {
    if (aggregation === 'distinctCount') return partItemTally;
    return aggregation === 'median' ? partNumberTally : aggregatePartsOf(aggregation);
}

/** The parts' names as C#'s PivotParts writes them: `Sum, Extremes`, or `Counts` for none. */
export function partsText(parts: number): string {
    const names: string[] = [];
    if ((parts & partSum) !== 0) names.push('Sum');
    if ((parts & partExtremes) !== 0) names.push('Extremes');
    if ((parts & partProduct) !== 0) names.push('Product');
    if ((parts & partVariance) !== 0) names.push('Variance');
    if ((parts & partItemTally) !== 0) names.push('ItemTally');
    if ((parts & partNumberTally) !== 0) names.push('NumberTally');
    return names.length === 0 ? 'Counts' : names.join(', ');
}

/** The counts every summarised set of values carries. */
export type CountsPart = AggregateCounts;
/** The sum part: exact while every number was, double once one was not or the exact sum overflowed. */
export type SumPart = AggregateSum;
/** The extremes part: exact while every number was, double once one was not. */
export type ExtremesPart = AggregateExtremes;
/** The running variance: Welford's mean and sum of squared deviations, merged by Chan's rule. */
export type VariancePart = AggregateVariance;

// ---- Reading an Aggregation ---------------------------------------------------------------------

/** An Aggregation's answer before it is shown: nothing, a number (exact where it could be) or an error
 * value's text. */
export type AggregateValue =
    | { readonly kind: 'empty' }
    | { readonly kind: 'error'; readonly error: string }
    | { readonly kind: 'number'; readonly number: number; readonly exact: SnapshotDecimal | undefined };

/** No value at all: an empty cell. */
export const emptyValue: AggregateValue = Object.freeze({ kind: 'empty' });

/** #DIV/0!. */
export const divideByZeroValue: AggregateValue = Object.freeze({ kind: 'error', error: divideByZeroText });

/** #NUM!. */
export const numberErrorValue: AggregateValue = Object.freeze({ kind: 'error', error: pivotErrorText });

/** #N/A: what a Show Values As is calculated in, or against, is not there (ADR-0780). */
export const notAvailableValue: AggregateValue = Object.freeze({ kind: 'error', error: '#N/A' });

/** #NULL!: a percentage of a value that is not there (ADR-0780). */
export const nullValue: AggregateValue = Object.freeze({ kind: 'error', error: '#NULL!' });

/** An exact number. */
export function exactValue(value: SnapshotDecimal): AggregateValue {
    const exact = decimalCanonical(value);
    return Object.freeze({ kind: 'number', number: decimalToNumber(exact), exact });
}

/** No value at all, as the one definition's answer says it. */
const emptyResult: AggregateResult = Object.freeze({ kind: 'empty' });

/** An exact number, as the one definition's answer says it. */
function exactResult(value: SnapshotDecimal): AggregateResult {
    const exact = decimalCanonical(value);
    return Object.freeze({ kind: 'number', number: decimalToNumber(exact), exact });
}

/** A double. */
export function doubleValue(value: number): AggregateValue {
    return Object.freeze({ kind: 'number', number: value, exact: undefined });
}

/** The one definition's answer as ExPivot shows it: an error as its text. A pivot's values carry no error value, so
 * an error among them is a defect. */
function valueOf(result: AggregateResult): AggregateValue {
    if (result.kind !== 'error') return result;
    switch (result.error) {
        case 'divideByZero': return divideByZeroValue;
        case 'notANumber': return numberErrorValue;
        case 'errorAmongValues': throw new Error('Internal: a pivot\'s values hold no error value.');
        default: throw new Error(`Internal: '${String(result.error satisfies never)}' is no aggregate error.`);
    }
}

// ---- Column by column ---------------------------------------------------------------------------

/**
 * One field in Values, held column by column over a set of cells — a question's leaves, or every cell of a
 * cube (ADR-0066). Only the parts asked for have columns, and only they are accumulated.
 */
export class PartColumns {
    readonly parts: number;
    readonly counts: CountsPart[] = [];
    readonly sums: SumPart[] | undefined;
    readonly extremes: ExtremesPart[] | undefined;
    readonly products: number[] | undefined;
    readonly variances: VariancePart[] | undefined;
    /** The sum of the magnitudes of each cell's numbers, as doubles added in the records' order: what bounds
     * the rounding of a sum that is a double, which a level answer carries with it (ADR-0370 section 3).
     * Kept only where {@link trackAbsolutes} asked for it, beside a sum. */
    absolutes: number[] | undefined;
    /** Each cell's Tally of Items; undefined at a cell of no value (ADR-0880). Not kept where {@link figures}. */
    readonly itemTallies: (Tally<PivotItemKey> | undefined)[] | undefined;
    /** Each cell's Tally of numbers; undefined at a cell of no number (ADR-0880). Not kept where {@link figures}. */
    readonly numberTallies: (Tally<TallyNumber> | undefined)[] | undefined;
    /** Each cell's Distinct Count, where {@link figures}. */
    readonly distinctCounts: number[] | undefined;
    /** Each cell's Median, where {@link figures}; undefined at a cell of no number or of #NUM!. */
    readonly medians: (TallyNumber | undefined)[] | undefined;
    /** Whether the cells hold what their Tallies answer in place of the Tallies: a cell of Level Aggregates is a total
     * already, and is merged into none (ADR-0880). */
    readonly figures: boolean;

    constructor(parts: number, figures = false) {
        this.parts = parts;
        this.sums = (parts & partSum) !== 0 ? [] : undefined;
        this.extremes = (parts & partExtremes) !== 0 ? [] : undefined;
        this.products = (parts & partProduct) !== 0 ? [] : undefined;
        this.variances = (parts & partVariance) !== 0 ? [] : undefined;
        this.figures = figures;
        const items = (parts & partItemTally) !== 0;
        const numbers = (parts & partNumberTally) !== 0;
        this.itemTallies = items && !figures ? [] : undefined;
        this.numberTallies = numbers && !figures ? [] : undefined;
        this.distinctCounts = items && figures ? [] : undefined;
        this.medians = numbers && figures ? [] : undefined;
    }

    /** These cells with what their Tallies answer in place of the Tallies, as a level answer carries them (ADR-0880); these
     * themselves where they hold none. */
    withFigures(): PartColumns {
        if (this.figures || (this.itemTallies === undefined && this.numberTallies === undefined)) return this;
        const made = new PartColumns(this.parts, true);
        if (this.absolutes !== undefined) made.trackAbsolutes();
        for (let cell = 0; cell < this.count; cell++) made.copyCell(this, cell);
        return made;
    }

    /** How many cells there are. */
    get count(): number {
        return this.counts.length;
    }

    /** Keeps {@link absolutes} beside the sum from now on; the cells hold none yet. */
    trackAbsolutes(): void {
        if (this.sums === undefined) throw new Error('Internal: magnitudes are kept beside a sum.');
        this.absolutes ??= this.counts.map(() => 0);
    }

    /** Adds a number's magnitude to a cell's, where they are kept. */
    addAbsolute(cell: number, value: number): void {
        if (this.absolutes !== undefined) this.absolutes[cell] = elementAt(this.absolutes, cell) + Math.abs(value);
    }

    /** A new cell, holding no value; its index. */
    addCell(): number {
        const cell = this.counts.length;
        this.counts.push(noCounts());
        this.sums?.push(noSum());
        this.extremes?.push(noExtremes());
        this.products?.push(0);
        this.variances?.push(noVariance());
        this.absolutes?.push(0);
        this.itemTallies?.push(undefined);
        this.numberTallies?.push(undefined);
        this.distinctCounts?.push(0);
        this.medians?.push(undefined);
        return cell;
    }

    /** Empties a cell, as {@link addCell} makes it. */
    resetCell(cell: number): void {
        if (cell < 0 || cell >= this.counts.length) throw new RangeError(`There is no cell ${cell} of ${this.counts.length}.`);
        this.counts[cell] = noCounts();
        if (this.sums !== undefined) this.sums[cell] = noSum();
        if (this.extremes !== undefined) this.extremes[cell] = noExtremes();
        if (this.products !== undefined) this.products[cell] = 0;
        if (this.variances !== undefined) this.variances[cell] = noVariance();
        if (this.absolutes !== undefined) this.absolutes[cell] = 0;
        if (this.itemTallies !== undefined) this.itemTallies[cell] = undefined;
        if (this.numberTallies !== undefined) this.numberTallies[cell] = undefined;
        if (this.distinctCounts !== undefined) this.distinctCounts[cell] = 0;
        if (this.medians !== undefined) this.medians[cell] = undefined;
    }

    /** Cells until there are `count`. */
    ensureCells(count: number): void {
        while (this.counts.length < count) this.addCell();
    }

    /** Cell `from` of `other`, which holds at least these parts, as a new cell of this one. */
    copyCell(other: PartColumns, from: number): number {
        const cell = this.counts.length;
        this.counts.push({ ...elementAt(other.counts, from) });
        if (this.sums !== undefined) this.sums.push({ ...elementAt(must(other.sums), from) });
        if (this.extremes !== undefined) this.extremes.push({ ...elementAt(must(other.extremes), from) });
        if (this.products !== undefined) this.products.push(elementAt(must(other.products), from));
        if (this.variances !== undefined) this.variances.push({ ...elementAt(must(other.variances), from) });
        if (this.absolutes !== undefined) this.absolutes.push(elementAt(must(other.absolutes), from));
        this.#copyTallies(cell, other, from);
        return cell;
    }

    /** Writes over cell `cell` a copy of `other`'s cell `from`, which holds at least these parts. */
    setCell(cell: number, other: PartColumns, from: number): void {
        if (cell < 0 || cell >= this.counts.length) throw new RangeError(`There is no cell ${cell} of ${this.counts.length}.`);
        this.counts[cell] = { ...elementAt(other.counts, from) };
        if (this.sums !== undefined) this.sums[cell] = { ...elementAt(must(other.sums), from) };
        if (this.extremes !== undefined) this.extremes[cell] = { ...elementAt(must(other.extremes), from) };
        if (this.products !== undefined) this.products[cell] = elementAt(must(other.products), from);
        if (this.variances !== undefined) this.variances[cell] = { ...elementAt(must(other.variances), from) };
        if (this.absolutes !== undefined) this.absolutes[cell] = elementAt(must(other.absolutes), from);
        this.#copyTallies(cell, other, from);
    }

    #copyTallies(cell: number, other: PartColumns, from: number): void {
        if (this.itemTallies !== undefined) this.itemTallies[cell] = must(other.itemTallies)[from]?.share();
        if (this.numberTallies !== undefined) this.numberTallies[cell] = must(other.numberTallies)[from]?.share();
        if (this.distinctCounts !== undefined) this.distinctCounts[cell] = other.distinctCountAt(from);
        if (this.medians !== undefined) this.medians[cell] = other.medianAt(from);
    }

    /** How many distinct Items are among a cell's values, whether the cell holds their Tally or the figure. */
    distinctCountAt(cell: number): number {
        if (this.distinctCounts !== undefined) return elementAt(this.distinctCounts, cell);
        const tally = must(this.itemTallies)[cell];
        return tally === undefined ? 0 : tally.size;
    }

    /** The median of a cell's numbers, whether the cell holds their Tally or the figure; undefined for a cell of no number
     * or of #NUM!. */
    medianAt(cell: number): TallyNumber | undefined {
        if (this.medians !== undefined) return this.medians[cell];
        const tally = must(this.numberTallies)[cell];
        return tally === undefined || elementAt(this.counts, cell).nonFinite ? undefined : medianOf(tally);
    }

    /** What a cell's Tallies, or the figures in their place, hold that its counts do not allow, in words; undefined where
     * they agree. A source answers them beside the counts, and a figure over a Tally that lost a value would look right. */
    tallyProblem(cell: number): string | undefined {
        const counts = elementAt(this.counts, cell);
        if ((this.parts & partItemTally) !== 0) {
            const distinct = this.distinctCountAt(cell);
            const tallied = this.itemTallies === undefined ? undefined : this.itemTallies[cell];
            const total = tallied === undefined ? 0 : tallied.total;
            if (!this.figures && total !== counts.values) return `holds ${counts.values} values, and its Tally of Items counts ${total}`;
            if (distinct > counts.values || (distinct === 0) !== (counts.values === 0)) return `holds ${counts.values} values, and ${distinct} distinct Items`;
        }
        // The numbers of a cell of #NUM! are not read.
        if ((this.parts & partNumberTally) !== 0 && !counts.nonFinite) {
            const tallied = this.numberTallies === undefined ? undefined : this.numberTallies[cell];
            const total = tallied === undefined ? 0 : tallied.total;
            if (!this.figures && total !== counts.numbers) return `holds ${counts.numbers} numbers, and its Tally of numbers counts ${total}`;
            if (this.figures && (this.medianAt(cell) === undefined) !== (counts.numbers === 0)) {
                return counts.numbers === 0 ? 'holds no number, and carries a median' : `holds ${counts.numbers} numbers, and carries no median`;
            }
        }
        return undefined;
    }

    /** Folds in a value that is neither Blank nor a number: counted, never a number. */
    addOther(cell: number): void {
        elementAt(this.counts, cell).values++;
    }

    /** Folds in an exact number. */
    addExact(cell: number, value: SnapshotDecimal): void {
        const counts = elementAt(this.counts, cell);
        counts.values++;
        // Once a non-finite number is in, every numeric Aggregation is #NUM! and no part is read.
        if (!counts.nonFinite) {
            const first = counts.numbers === 0;
            if (this.sums !== undefined) addExactToSum(elementAt(this.sums, cell), value, first);
            this.addAbsolute(cell, decimalToNumber(value));
            if (this.extremes !== undefined) addExactToExtremes(elementAt(this.extremes, cell), value, first);
            if (this.products !== undefined || this.variances !== undefined) {
                this.addInexactParts(cell, decimalToNumber(value), counts.numbers + 1);
            }
        }
        counts.numbers++;
    }

    /** Folds in a double: not exact, and #NUM! when it is not finite. */
    addDouble(cell: number, value: number): void {
        const counts = elementAt(this.counts, cell);
        counts.values++;
        if (!Number.isFinite(value)) {
            counts.nonFinite = true;
            counts.numbers++;
            return;
        }
        if (!counts.nonFinite) {
            const first = counts.numbers === 0;
            if (this.sums !== undefined) addDoubleToSum(elementAt(this.sums, cell), value, first);
            this.addAbsolute(cell, value);
            if (this.extremes !== undefined) addDoubleToExtremes(elementAt(this.extremes, cell), value, first);
            this.addInexactParts(cell, value, counts.numbers + 1);
        }
        counts.numbers++;
    }

    /** Folds one number into the parts kept in double — the product and the running variance; `count` is
     * the cell's numbers with this one. */
    addInexactParts(cell: number, value: number, count: number): void {
        if (this.products !== undefined) this.products[cell] = count === 1 ? value : elementAt(this.products, cell) * value;
        if (this.variances !== undefined) addToVariance(elementAt(this.variances, cell), value, count);
    }

    /** Ends accumulation: a double sum takes its compensation in, and the figures a part does not use are
     * zeroed, so a part is one value whatever path it took. */
    finish(): void {
        this.sums?.forEach(finishSum);
        this.extremes?.forEach(finishExtremes);
    }

    /** Writes each exact sum and exact extreme of cells [from, to) without trailing zeros (ADR-0064); every
     * cell when no range is given. */
    canonicalize(from = 0, to = this.counts.length): void {
        for (let cell = from; cell < to; cell++) {
            const sum = this.sums?.[cell];
            if (sum !== undefined && !sum.inexact) sum.exact = decimalCanonical(sum.exact);
            const extremes = this.extremes?.[cell];
            if (extremes !== undefined && !extremes.inexact) {
                extremes.exactMin = decimalCanonical(extremes.exactMin);
                extremes.exactMax = decimalCanonical(extremes.exactMax);
            }
        }
    }

    /** Folds `other`'s cell `from`, of the same field, into cell `cell`. */
    merge(cell: number, other: PartColumns, from: number): void {
        const counts = elementAt(this.counts, cell);
        const theirs = elementAt(other.counts, from);
        counts.values += theirs.values;
        counts.nonFinite ||= theirs.nonFinite;
        if (this.figures) throw new Error('Internal: a cell of figures is merged into no other (ADR-0880).');
        if (this.itemTallies !== undefined) this.itemTallies[cell] = joined(this.itemTallies[cell], must(other.itemTallies)[from]);
        if (this.numberTallies !== undefined) this.numberTallies[cell] = joined(this.numberTallies[cell], must(other.numberTallies)[from]);
        if (theirs.numbers === 0) return;
        const first = counts.numbers === 0;
        if (this.sums !== undefined) mergeSum(elementAt(this.sums, cell), elementAt(must(other.sums), from), first);
        if (this.absolutes !== undefined) this.absolutes[cell] = elementAt(this.absolutes, cell) + elementAt(must(other.absolutes), from);
        if (this.extremes !== undefined) mergeExtremes(elementAt(this.extremes, cell), elementAt(must(other.extremes), from), first);
        if (this.products !== undefined) {
            const product = elementAt(must(other.products), from);
            this.products[cell] = first ? product : elementAt(this.products, cell) * product;
        }
        if (this.variances !== undefined) {
            mergeVariance(elementAt(this.variances, cell), elementAt(must(other.variances), from), counts.numbers, theirs.numbers);
        }
        counts.numbers += theirs.numbers;
    }

    /** Whether this holds every part `aggregation` reads. */
    answers(aggregation: PivotAggregation): boolean {
        const needed = partsOf(aggregation);
        return (this.parts & needed) === needed;
    }

    /** An Aggregation's answer at a cell, by the table in ADR-0060, as a report shows it. */
    read(cell: number, aggregation: PivotAggregation): AggregateValue {
        return valueOf(this.result(cell, aggregation));
    }

    /** An Aggregation's answer at a cell, by the table in ADR-0060. */
    result(cell: number, aggregation: PivotAggregation): AggregateResult {
        const counts = elementAt(this.counts, cell);
        const reads = aggregation !== 'count' && aggregation !== 'countNumbers';
        if (counts.values !== 0 && reads && !this.answers(aggregation)) {
            throw new Error(`${aggregation} reads a part this field was not aggregated with (${partsText(this.parts)}); ask again with its parts (ADR-0066).`);
        }
        if (aggregation === 'distinctCount') return counts.values === 0 ? emptyResult : exactResult(decimalOfWhole(BigInt(this.distinctCountAt(cell))));
        if (aggregation === 'median') {
            if (counts.values === 0) return emptyResult;
            // Excel's MEDIAN of no number is #NUM!, as of one that is not finite.
            const median = this.medianAt(cell);
            if (median === undefined) return { kind: 'error', error: 'notANumber' };
            return median.kind === 'exact' ? exactResult(median.value) : { kind: 'number', number: median.value, exact: undefined };
        }
        return readAggregate(aggregation, counts,
            this.sums === undefined ? undefined : elementAt(this.sums, cell),
            this.extremes === undefined ? undefined : elementAt(this.extremes, cell),
            this.products === undefined ? undefined : elementAt(this.products, cell),
            this.variances === undefined ? undefined : elementAt(this.variances, cell));
    }
}

function joined<T extends object>(held: Tally<T> | undefined, other: Tally<T> | undefined): Tally<T> | undefined {
    if (other === undefined) return held;
    return held === undefined ? other.share() : held.merged(other);
}

function must<T>(part: T | undefined): T {
    if (part === undefined) throw new Error('Internal: a part the cells merge from is not held.');
    return part;
}
