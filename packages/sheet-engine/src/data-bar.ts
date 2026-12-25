// A Data Bar (C#'s DataBarCondition.cs; CONTEXT.md; ADR-0772): the condition of a Conditional Format that shows each number of its
// ranges as a bar in its cell, held as Excel's dialog and file hold it.
import { CellColour } from './cell-format';

/**
 * A place among the numbers of a rule's ranges (ADR-0770, ADR-0772): the lowest or the highest, a number, that many percent of
 * the way from the lowest to the highest, a percentile as `PERCENTILE.INC` answers it, or what a Formula answers. A percent
 * and a percentile are 0 to 100.
 */
export type ScalePlace =
    | { readonly at: 'min' | 'max' }
    | { readonly at: 'number' | 'percent' | 'percentile'; readonly value: number }
    | { readonly at: 'formula'; readonly formula: string };

/** An end of a Data Bar (ADR-0772): a place, or `auto`, the lowest (highest) number or 0, whichever is lower (higher). */
export type DataBarEnd = { readonly at: 'auto' } | ScalePlace;

/** Where a Data Bar's axis stands (ADR-0772): where 0 is among the numbers, in the middle of the cell, or nowhere. */
export type DataBarAxis = 'automatic' | 'middle' | 'none';

/** The places of an axis, in the order Excel lists them. */
export const dataBarAxes: readonly DataBarAxis[] = Object.freeze(['automatic', 'middle', 'none']);

/** Which way a Data Bar's positive numbers run (ADR-0772); by context is left to right. */
export type DataBarDirection = 'context' | 'leftToRight' | 'rightToLeft';

/** The directions, in the order Excel lists them. */
export const dataBarDirections: readonly DataBarDirection[] = Object.freeze(['context', 'leftToRight', 'rightToLeft']);

/** The parts a Data Bar is made of; each but its colour is Excel's own default unless given. */
export interface DataBarParts {
    /** The end the shortest bar stands for; `auto` unless given. Never `max`. */
    readonly min?: DataBarEnd | undefined;
    /** The end the longest bar stands for; `auto` unless given. Never `min`. */
    readonly max?: DataBarEnd | undefined;
    /** The colour of a positive number's bar. */
    readonly colour: CellColour;
    /** Whether the colour thins out towards the bar's tip; it does unless `false`. */
    readonly gradient?: boolean | undefined;
    /** The colour of the bar's outline; no outline unless given. */
    readonly borderColour?: CellColour | undefined;
    /** The colour of a negative number's bar; the positive one's unless given. */
    readonly negativeColour?: CellColour | undefined;
    /** The outline's colour on a negative number's bar; the positive one's unless given. Only with `borderColour`. */
    readonly negativeBorderColour?: CellColour | undefined;
    /** Where the axis stands; `automatic` unless given. */
    readonly axis?: DataBarAxis | undefined;
    /** The axis's colour; black unless given. */
    readonly axisColour?: CellColour | undefined;
    /** Which way positive numbers run; `context` unless given. */
    readonly direction?: DataBarDirection | undefined;
    /** Whether the number is shown over the bar; it is unless `false`. */
    readonly showsValue?: boolean | undefined;
    /** The shortest bar, in percent of the room it has, a whole number; 0 unless given. */
    readonly minLength?: number | undefined;
    /** The longest bar, as `minLength` is given and at least it; 100 unless given. */
    readonly maxLength?: number | undefined;
}

/** A Data Bar (CONTEXT.md; ADR-0772). Immutable. */
export class DataBar {
    /** The end the shortest bar stands for. */
    readonly min: DataBarEnd;
    /** The end the longest bar stands for. */
    readonly max: DataBarEnd;
    /** The colour of a positive number's bar. */
    readonly colour: CellColour;
    /** Whether the colour thins out towards the bar's tip. */
    readonly gradient: boolean;
    /** The colour of the bar's outline, or `undefined` for no outline. */
    readonly borderColour: CellColour | undefined;
    /** The colour of a negative number's bar, or `undefined` for the positive one's. */
    readonly negativeColour: CellColour | undefined;
    /** The outline's colour on a negative number's bar, or `undefined` for the positive one's. */
    readonly negativeBorderColour: CellColour | undefined;
    /** Where the axis stands. */
    readonly axis: DataBarAxis;
    /** The axis's colour. */
    readonly axisColour: CellColour;
    /** Which way positive numbers run. */
    readonly direction: DataBarDirection;
    /** Whether the number is shown over the bar. */
    readonly showsValue: boolean;
    /** The shortest bar, in percent of the room it has. */
    readonly minLength: number;
    /** The longest bar, in percent of the room it has. */
    readonly maxLength: number;

    /**
     * A Data Bar of the parts given. Throws a RangeError for an end or a length out of bounds, an Automatic colour, a negative
     * outline without an outline; a TypeError for a part that is not one.
     */
    constructor(parts: DataBarParts) {
        const { min = automatic, max = automatic, axis = 'automatic', direction = 'context', axisColour = black, minLength = 0, maxLength = 100 } = parts;
        this.min = checkedPlace(min, 'A Data Bar\'s end');
        this.max = checkedPlace(max, 'A Data Bar\'s end');
        if (this.min.at === 'max' || this.max.at === 'min') throw new RangeError('A Data Bar\'s shortest bar is not the highest number\'s, nor its longest the lowest\'s.');
        this.colour = ownColour(parts.colour);
        this.gradient = parts.gradient !== false;
        this.borderColour = parts.borderColour === undefined ? undefined : ownColour(parts.borderColour);
        this.negativeColour = parts.negativeColour === undefined ? undefined : ownColour(parts.negativeColour);
        this.negativeBorderColour = parts.negativeBorderColour === undefined ? undefined : ownColour(parts.negativeBorderColour);
        if (this.negativeBorderColour !== undefined && this.borderColour === undefined) throw new RangeError('A Data Bar with no outline has none on a negative number.');
        if (!dataBarAxes.includes(axis)) throw new TypeError(`${JSON.stringify(axis)} is no axis of a Data Bar.`);
        if (!dataBarDirections.includes(direction)) throw new TypeError(`${JSON.stringify(direction)} is no direction of a Data Bar.`);
        this.axis = axis;
        this.axisColour = ownColour(axisColour);
        this.direction = direction;
        this.showsValue = parts.showsValue !== false;
        if (!Number.isInteger(minLength) || !Number.isInteger(maxLength) || minLength < 0 || maxLength > 100 || minLength > maxLength) {
            throw new RangeError('A Data Bar\'s lengths are whole percents from 0 to 100, the shortest no longer than the longest.');
        }
        this.minLength = minLength;
        this.maxLength = maxLength;
        Object.freeze(this);
    }

    /** This Data Bar with the parts given in place of its own. */
    with(parts: Partial<DataBarParts>): DataBar {
        const { min, max, colour, gradient, borderColour, negativeColour, negativeBorderColour, axis, axisColour, direction, showsValue, minLength, maxLength } = this;
        return new DataBar({ min, max, colour, gradient, borderColour, negativeColour, negativeBorderColour, axis, axisColour, direction, showsValue, minLength, maxLength, ...parts });
    }

    /** This Data Bar with the Formulas its ends stand at mapped; this instance where neither changed. @internal */
    mapFormulas(map: (formula: string) => string): DataBar {
        const min = mappedPlace(this.min, map);
        const max = mappedPlace(this.max, map);
        return min === this.min && max === this.max ? this : this.with({ min, max });
    }

    /** Whether two are the same in every part. */
    equals(other: DataBar): boolean {
        return samePlace(this.min, other.min) && samePlace(this.max, other.max) && this.colour.equals(other.colour) && this.gradient === other.gradient
            && sameColour(this.borderColour, other.borderColour) && sameColour(this.negativeColour, other.negativeColour)
            && sameColour(this.negativeBorderColour, other.negativeBorderColour) && this.axis === other.axis && this.axisColour.equals(other.axisColour)
            && this.direction === other.direction && this.showsValue === other.showsValue && this.minLength === other.minLength
            && this.maxLength === other.maxLength;
    }
}

const automatic: DataBarEnd = Object.freeze({ at: 'auto' });
const black = CellColour.fromRgb(0);

function ownColour(colour: CellColour): CellColour {
    if (!(colour instanceof CellColour) || colour.isAutomatic) throw new RangeError('A Data Bar\'s colours are colours of their own.');
    return colour;
}

function sameColour(a: CellColour | undefined, b: CellColour | undefined): boolean {
    return a === undefined || b === undefined ? a === b : a.equals(b);
}

/** Whether two places are the same. @internal */
export function samePlace(a: DataBarEnd, b: DataBarEnd): boolean {
    return a.at === b.at && ('value' in a ? a.value : undefined) === ('value' in b ? b.value : undefined)
        && ('formula' in a ? a.formula : undefined) === ('formula' in b ? b.formula : undefined);
}

/** `place` with the Formula it stands at mapped; the same object where it did not change. @internal */
export function mappedPlace<P extends DataBarEnd>(place: P, map: (formula: string) => string): P {
    if (!('formula' in place)) return place;
    const formula = map(place.formula);
    return formula === place.formula ? place : { ...place, formula };
}

/** `place` as an untyped caller may hand it, checked, holding only what its kind does; its Formula is read by the rule. @internal */
export function checkedPlace(place: DataBarEnd, what: string): DataBarEnd {
    switch (place.at) {
        case 'auto':
        case 'min':
        case 'max':
            return Object.freeze({ at: place.at });
        case 'number':
        case 'percent':
        case 'percentile':
            if (!Number.isFinite(place.value)) throw new RangeError(`${what} stands at a finite number.`);
            if (place.at !== 'number' && (place.value < 0 || place.value > 100)) throw new RangeError(`${what} stands at a ${place.at} from 0 to 100.`);
            return Object.freeze({ at: place.at, value: place.value });
        case 'formula': return Object.freeze({ at: 'formula', formula: place.formula });
        default: throw new TypeError(`${what} does not stand at ${JSON.stringify(place)}.`);
    }
}

/** A bar one cell shows (ADR-0772), its ends shares of the cell's width from its left edge, 0 to 1. */
export interface ShownDataBar {
    /** Its left end. */
    readonly from: number;
    /** Its right end; equal to `from` for a bar of no length. */
    readonly to: number;
    /** Its colour. */
    readonly colour: CellColour;
    /** Which end its colour thins out towards, its tip; `undefined` for a solid bar. */
    readonly fade: 'left' | 'right' | undefined;
    /** Its outline's colour, or `undefined` for none. */
    readonly borderColour: CellColour | undefined;
    /** Where its axis stands and its colour, or `undefined` where none is drawn. */
    readonly axis: { readonly at: number; readonly colour: CellColour } | undefined;
}

/**
 * The bar `number` has between the ends `low` and `high` (ADR-0772 section 2), or `undefined` where the ends stand the wrong
 * way round. @internal
 */
export function placedBar(bar: DataBar, number: number, low: number, high: number): ShownDataBar | undefined {
    if (low > high) return undefined;
    // Ends too far apart for a number to say how far: half of each has the same shares.
    if (high - low === Infinity) return placedBar(bar, number / 2, low / 2, high / 2);
    // Where the axis stands, which side of it the bar runs to, and the bar's share of that side.
    let axis = 0;
    let isLeft = false;
    let share: number;
    if (bar.axis === 'none') {
        share = shareOf(number, low, high);
    } else if (bar.axis === 'middle') {
        axis = 0.5;
        isLeft = number < 0;
        share = shareOf(Math.abs(number), 0, Math.max(Math.abs(low), Math.abs(high)));
    } else if (low < 0 && high > 0) {
        axis = -low / (high - low);
        isLeft = number < 0;
        share = isLeft ? shareOf(-number, 0, -low) : shareOf(number, 0, high);
    } else {
        isLeft = low < 0;
        axis = isLeft ? 1 : 0;
        share = isLeft ? shareOf(-number, -high, -low) : shareOf(number, low, high);
    }
    const isAxisDrawn = bar.axis === 'middle' || (bar.axis === 'automatic' && low < 0 && high > 0);
    const room = isLeft ? axis : 1 - axis;
    const length = (room * (bar.minLength + (bar.maxLength - bar.minLength) * share)) / 100;
    // Rounding may end the longest bar a hair past the cell, which the grid refuses (ADR-0771): it ends at the edge.
    const from = isLeft ? Math.max(0, axis - length) : axis;
    const to = isLeft ? axis : Math.min(1, axis + length);
    const isMirrored = bar.direction === 'rightToLeft';
    const isNegative = number < 0;
    return Object.freeze({
        from: isMirrored ? 1 - to : from,
        to: isMirrored ? 1 - from : to,
        colour: isNegative && bar.negativeColour !== undefined ? bar.negativeColour : bar.colour,
        fade: !bar.gradient ? undefined : isLeft === isMirrored ? 'right' : 'left',
        borderColour: isNegative && bar.negativeBorderColour !== undefined ? bar.negativeBorderColour : bar.borderColour,
        axis: isAxisDrawn ? Object.freeze({ at: isMirrored ? 1 - axis : axis, colour: bar.axisColour }) : undefined,
    });
}

// How far `number` is from `from` to `to`, 0 to 1. Where the two are one number it is the whole way, and 0 none of it.
function shareOf(number: number, from: number, to: number): number {
    if (to <= from) return number === 0 ? 0 : 1;
    return Math.min(1, Math.max(0, (number - from) / (to - from)));
}
