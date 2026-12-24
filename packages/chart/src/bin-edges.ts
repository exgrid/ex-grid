// Where a bin's edges stand about its middle (ADR-0903), as ExChart.Engine's `Bins` puts them: rounded to a billionth of the width, so that the
// bin about 0.15 that is 0.1 wide is said to start at 0.1 and not a hair below it.
import { roundToDigits } from './numbers';

/** A number that stands on the grid of bins `width` wide, rounded to a billionth of it, or as it is where that is finer than fifteen places. Never "-0". */
export function onGrid(value: number, width: number): number {
    const digits = Math.max(0, 9 - Math.floor(Math.log10(width)));
    return (digits > 15 ? value : roundToDigits(value, digits)) + 0;
}

/** The edges of the bin whose middle is `middle`. */
export const edgesOf = (middle: number, width: number): readonly [from: number, to: number] => [onGrid(middle - width / 2, width), onGrid(middle + width / 2, width)];
