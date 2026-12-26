// A number's place on a scale of colours, as a cell is painted with it (ADR-0957): a function the grid never calls, held on both
// engines by tests/cases/cells/cell-colour-scale.json.

import { elementAt } from '../must';
import type { CellAppearance } from './cell-appearance';

/** One point of a `cellColourScale` (ADR-0957). */
export interface CellColourPoint {
    /** The number it stands at. */
    readonly at: number;
    /** The colour of that number, as `0xRRGGBB`. */
    readonly colour: number;
}

/** A number's paint on a scale (ADR-0957): its Fill and a text colour that reads on it. A missing number has none. */
export type CellColourScale = (value: number | null | undefined) => CellAppearance;

const nothing: CellAppearance = Object.freeze({});
const parts = [16, 8, 0] as const;
const isRgb = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffff;

// WCAG 2's relative luminance.
function luminance(rgb: number): number {
    const light = (shift: number): number => {
        const part = (rgb >> shift & 0xFF) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * light(16) + 0.7152 * light(8) + 0.0722 * light(0);
}

// Black's contrast to a ground is (L + 0.05) / 0.05 and white's is 1.05 / (L + 0.05): the greater of the two.
const textOn = (fill: number): number => ((luminance(fill) + 0.05) ** 2 >= 0.05 * 1.05 ? 0x000000 : 0xFFFFFF);

/**
 * A scale of colours over numbers (ADR-0957): what it answers for a number is a cell's `fill`, as far between the colours of the two
 * points around it as the number is between them, and the `fontColour`, black or white, that reads better on it. Beyond the first and
 * the last point it is that point's colour.
 *
 * The points are the Consumer's: two at least, their numbers ascending. A grid holds the rows it shows, so the lowest and
 * the highest of a column are worked out over the source, once, and named here.
 */
export function cellColourScale(points: readonly CellColourPoint[]): CellColourScale {
    if (points.length < 2) throw new RangeError('A scale of colours has two points at least (ADR-0957).');
    points.forEach(({ at, colour }, i) => {
        if (!Number.isFinite(at)) throw new RangeError('A point of a scale of colours stands at a finite number (ADR-0957).');
        if (!isRgb(colour)) throw new RangeError('The colours of a scale are RGB numbers, 0x000000 to 0xFFFFFF (ADR-0957).');
        if (i > 0 && elementAt(points, i - 1).at >= at) throw new RangeError('The points of a scale of colours ascend, no two at one number (ADR-0957).');
    });
    const held = points.map(({ at, colour }) => ({ at, colour }));
    const painted = new Map<number, CellAppearance>();
    return value => {
        if (value === null || value === undefined) return nothing;
        if (!Number.isFinite(value)) throw new RangeError('A scale of colours is asked for a finite number, or for a missing one (ADR-0957).');
        const fill = colourAt(held, value);
        const known = painted.get(fill);
        if (known !== undefined) return known;
        const made = Object.freeze({ fill, fontColour: textOn(fill) });
        painted.set(fill, made);
        return made;
    };
}

// As a Sheet's colour scale mixes (ADR-0770), so that a number has one colour in both.
function colourAt(points: readonly CellColourPoint[], value: number): number {
    const above = points.findIndex(({ at }) => value <= at);
    if (above === 0) return elementAt(points, 0).colour;
    if (above < 0) return elementAt(points, points.length - 1).colour;
    const [low, high] = [elementAt(points, above - 1), elementAt(points, above)];
    const share = Math.min(1, Math.max(0, (value - low.at) / (high.at - low.at)));
    return parts.reduce<number>((rgb, shift) => {
        const [start, end] = [low.colour >> shift & 0xFF, high.colour >> shift & 0xFF];
        return rgb | Math.floor(start + (end - start) * share + 0.5) << shift;
    }, 0);
}
