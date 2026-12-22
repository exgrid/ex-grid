// The figures of a Selection Summary over the cells folded in (ADR-0130), the counterpart of C#'s GridSummary over
// ExGrid.Data's AggregateAccumulator. Each figure is the Aggregation of the same name, as @ex-grid/data defines it
// once for the Summary and for ExPivot alike (DA-18): a number is in every figure; text, a boolean, a date and
// anything else are counted and never a number; a blank (`null` or `undefined`) is in none.
//
// A number is summed exactly, as C#'s decimal sums (ADR-0350 §16): a `number` read as C# reads a double into a
// decimal, a `bigint` as itself. Only where no decimal can hold a value, or a sum outgrows one, do the figures leave
// exactness for Excel's double arithmetic, compensated as C#'s are; a value that is not finite makes every figure
// that reads numbers #NUM!, and an error among the cells leaves only the counts.

import { AggregateAccumulator, aggregateParts, type Aggregation, type AggregateErrorKind, type AggregateResult } from '@ex-grid/data';
import { unreachable } from '../must';
import { decimalOf, type ExactDecimal } from './exact-decimal';

export type { AggregateErrorKind, AggregateResult };

/** The figures a Selection Summary can show, as Excel's status bar names them. */
export type SummaryFigure = 'average' | 'count' | 'numericalCount' | 'min' | 'max' | 'sum';

/** The figures in the order Excel's status bar shows them. */
export const summaryFigureOrder: readonly SummaryFigure[] = Object.freeze(['average', 'count', 'numericalCount', 'min', 'max', 'sum']);

/** Excel's default: Average, Count and Sum. */
export const defaultSummaryFigures: readonly SummaryFigure[] = Object.freeze(['average', 'count', 'sum']);

/** Whether a name is one of the figures. */
export function isSummaryFigure(name: string): name is SummaryFigure {
    return summaryFigureOrder.some(figure => figure === name);
}

/** Whether a figure counts cells, Count and Numerical Count, rather than reading their numbers. */
export function isCountFigure(figure: SummaryFigure): boolean {
    return figure === 'count' || figure === 'numericalCount';
}

const empty: AggregateResult = Object.freeze({ kind: 'empty' });

/** The Aggregation a figure is. */
function aggregationOf(figure: SummaryFigure): Aggregation {
    switch (figure) {
        case 'average': return 'average';
        case 'count': return 'count';
        case 'numericalCount': return 'countNumbers';
        case 'min': return 'min';
        case 'max': return 'max';
        case 'sum': return 'sum';
        default: return unreachable(figure);
    }
}

/** Folds a Consumer's value into an accumulator by what it is, for a Selection Summary and for a group's Aggregation
 * (ADR-0710) alike: `null` and `undefined` are blank, a `number` and a `bigint` numbers, anything else counted and
 * never summed. */
export function foldValue(accumulator: AggregateAccumulator, value: unknown): void {
    if (value === null || value === undefined) return;
    if (typeof value === 'number' || typeof value === 'bigint') {
        // A number not finite, or one no decimal holds (a bigint past 96 bits), is Excel's double.
        const exact = typeof value === 'number' && !Number.isFinite(value) ? undefined : decimalOf(value);
        if (exact === undefined) accumulator.addDouble(Number(value));
        else accumulator.addExact(exact);
        return;
    }
    accumulator.addOther();
}

/** The cells of one Selection Summary, folded in one at a time into the one definition's accumulator. */
export class SummaryAccumulator {
    // The figures read the counts, the sum and the extremes, and never the product or the variance.
    readonly #accumulator = new AggregateAccumulator(aggregateParts.sum | aggregateParts.extremes);

    /** How many cells are not blank. */
    get values(): number {
        return this.#accumulator.values;
    }

    /** How many cells hold numbers. */
    get numbers(): number {
        return this.#accumulator.numbers;
    }

    /** Adds a value by what it is: `null` and `undefined` are blank, a `number` and a `bigint` numbers,
     * anything else counted and never summed. */
    add(value: unknown): void {
        foldValue(this.#accumulator, value);
    }

    /** Adds an exact number, a decimal: what a `number` or a `bigint` given to {@link SummaryAccumulator.add} is read
     * as, where a decimal holds it. */
    addExact(value: ExactDecimal): void {
        this.#accumulator.addExact(value);
    }

    /** Adds a number in Excel's double arithmetic, as C#'s `AddDouble` does: never read as a decimal, so a Sheet's
     * figures are the doubles Excel's are (ADR-0047). One that is not finite makes every figure that reads numbers
     * #NUM!. */
    addDouble(value: number): void {
        this.#accumulator.addDouble(value);
    }

    /** Adds a cell that holds something other than a number: counted, never summed. */
    addOther(): void {
        this.#accumulator.addOther();
    }

    /** Adds a cell holding an error value: counted and never a number. Average, Min, Max and Sum are then
     * shown nowhere; Count and Numerical Count still are, as in Excel's status bar. */
    addError(): void {
        this.#accumulator.addError();
    }

    /** A figure's answer over the cells added, as C#'s `GridSummary` reads it: a figure that reads numbers
     * is empty where no cell holds one, and only the counts are shown. */
    read(figure: SummaryFigure): AggregateResult {
        if (!isCountFigure(figure) && this.#accumulator.numbers === 0) return empty;
        return this.#accumulator.read(aggregationOf(figure));
    }
}
